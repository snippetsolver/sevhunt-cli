import { Command, Option } from "@commander-js/extra-typings";
import { Entry } from "@napi-rs/keyring";
import inquirer from "inquirer";
import createClient from "openapi-fetch";
import Table from "cli-table3";
import { webcrypto } from "node:crypto";
import { loadEnvFile } from "node:process";
import process from "node:process";
import { homedir } from "node:os";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { inspect } from "node:util";
import type { paths, components } from "./openapi.d.ts";
import packageJson from "./package.json" with { type: "json" };
import {
  decryptData,
  decryptDataEncryptionKeyECDH,
  decryptPrivateKey,
  getDataEncryptionKeyFromShares,
  getKeyringPassword,
  getWrappingKeyFromPassword,
} from "./encryption.ts";

const envPath = join(homedir(), ".sevhunt-cli", ".env");
if (existsSync(envPath)) {
  try {
    loadEnvFile(envPath);
  } catch {
    console.error(`Could not parse .env file at ${envPath}`);
  }
}

const program = new Command();

const BASE_URL = process.env.SEVHUNT_BASE_URL || "https://sevhunt.com/api";
const API_KEY_HEADER_NAME = "x-api-key";
const VERSION = packageJson.version;

const client = createClient<paths>({ baseUrl: BASE_URL });

type GIDOrganization = components["schemas"]["GIDOrganization"];
type PublicReport = components["schemas"]["PublicReport"];
type ApiError = components["responses"]["Error"]["content"]["application/json"];

const sanitizeForTerminal = (value: unknown): string =>
  String(value ?? "")
    .replace(/\r\n?/g, "\n")
    // oxlint-disable-next-line no-control-regex -- matching control chars is the point
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g, "");

const logVerboseError = (e: unknown): void => {
  console.error(sanitizeForTerminal(inspect(e)));
};

const apiErrorMessage = (error: ApiError | string | undefined, response: Response): string => {
  const message = error && typeof error === "object" ? error.error?.message : undefined;
  return typeof message === "string"
    ? sanitizeForTerminal(message)
    : `HTTP ${response.status} ${sanitizeForTerminal(response.statusText)}`;
};

program
  .name("sevhunt")
  .description("CLI for automating reporting and triaging in SevHunt")
  .version(VERSION);

const apiPreflight = async (): Promise<{
  apiHeaders: Record<string, string>;
  organizationInfo: GIDOrganization;
}> => {
  let apiKey: string | null;
  if (process.env.SEVHUNT_API_KEY) {
    apiKey = process.env.SEVHUNT_API_KEY;
  } else {
    apiKey = getKeyringPassword("api_key");
  }
  if (!apiKey) {
    program.error(
      "Please run the login command or set an SEVHUNT_API_KEY environment variable to continue",
    );
    throw new Error();
  }
  const apiHeaders = {
    [API_KEY_HEADER_NAME]: apiKey,
    "User-Agent": "sevhunt-cli/" + VERSION,
  };
  const { data, error, response } = await client.POST("/apiStatus", {
    body: {},
    headers: apiHeaders,
  });
  if (!data) {
    program.error(`Failed to get status for API key, got: ${apiErrorMessage(error, response)}`);
    throw new Error();
  }
  return {
    apiHeaders: apiHeaders,
    organizationInfo: data.result.data.organizationInfo,
  };
};

const decryptReport = async (
  verbose: boolean,
  keyMeta: GIDOrganization["encryptionKeyMeta"],
  oldReport: PublicReport,
): Promise<PublicReport> => {
  const report = { ...oldReport };
  try {
    const key = await getDataEncryptionKeyFromShares(webcrypto, keyMeta, report.keyShares);
    report.title = await decryptData(webcrypto, report.title, key);
    report.summary = await decryptData(webcrypto, report.summary, key);
    report.replicationSteps = await decryptData(webcrypto, report.replicationSteps, key);
    report.decryptionStatus = { status: "decrypted" };
  } catch (e) {
    if (verbose) {
      logVerboseError(e);
    }
    report.title = "ENCRYPTED";
    report.summary = "ENCRYPTED";
    report.replicationSteps = "ENCRYPTED";
    report.decryptionStatus = { status: "failed" };
  }
  return report;
};

program
  .command("login")
  .description("Stores your API key in secure storage")
  .option("-v, --verbose", "Show silenced encryption errors")
  .action(async ({ verbose }) => {
    const { apiKey } = await inquirer.prompt([
      {
        type: "password",
        name: "apiKey",
        message: "Your API Key",
        validate: (i) => (i.length === 0 ? "Empty key provided" : true),
      },
    ]);
    // Validate that key works
    const { data, error, response } = await client.POST("/apiStatus", {
      body: {},
      headers: {
        [API_KEY_HEADER_NAME]: apiKey,
        "User-Agent": "sevhunt-cli/" + VERSION,
      },
    });
    if (!data) {
      program.error(`Failed to get status for API key, got: ${apiErrorMessage(error, response)}`);
      return;
    }
    console.log(`API key validated for organization ${data.result.data.organizationInfo.slug}`);
    const entry = new Entry("sevhunt_cli", "api_key");
    entry.setPassword(apiKey);
    for (const version in data.result.data.organizationInfo.encryptionKeyMeta) {
      const keyMeta = data.result.data.organizationInfo.encryptionKeyMeta[version];
      // This state should not be reachable for organization API keys
      if (!keyMeta?.ownerMeta) {
        continue;
      }
      const { password } = await inquirer.prompt([
        {
          type: "password",
          name: "password",
          message: `Password for key version ${version}`,
          validate: async (i) => {
            if (i.length === 0) {
              return "Empty password provided";
            }
            if (i.toLowerCase() === "skip") {
              return true;
            }
            try {
              const ownerMeta = keyMeta.ownerMeta!;
              const kek = await getWrappingKeyFromPassword(webcrypto, i, ownerMeta.salt);
              const pkey = await decryptPrivateKey(webcrypto, ownerMeta.encryptedPrivateKey, {
                kek,
                id: keyMeta.id,
              });
              const dek = await decryptDataEncryptionKeyECDH(
                webcrypto,
                ownerMeta.testKey,
                pkey,
                ownerMeta.testPublicKey,
              );
              await decryptData(webcrypto, ownerMeta.testValue, dek);
            } catch (e) {
              if (verbose) {
                logVerboseError(e);
              }
              return `There was an error validating your password for key version ${version}. Type "skip" to skip to the next key version.`;
            }
            return true;
          },
        },
      ]);
      if (password.toLowerCase() === "skip") {
        console.log(`Skipping password for key version ${version}`);
        continue;
      }
      console.log(`Decryption password validated for key version ${version}`);
      const entry = new Entry("sevhunt_cli", `decryption_password:${keyMeta.id}`);
      entry.setPassword(password);
    }
    console.log("Login complete and credentials stored securely");
  });

program
  .command("list-reports")
  .description("Lists reports for your API key's organization")
  .option("-v, --verbose", "Show silenced encryption errors", false)
  .option("--needs-reply", "If the report is awaiting a reply by triage")
  .option("--needs-award", "If the report hasn't been awarded yet")
  .option("--limit <number>", "The number of items to return", "10")
  .option("--after <reportId>", "The report ID to paginate results after, from a previous query")
  .option("--tags <tags...>", "Tags you would like to filter by")
  .addOption(
    new Option("--sort <sort>", "Sort direction (by creation date)").choices(["asc", "desc"]),
  )
  .addOption(
    new Option("--origin <origin>", "The origin of the report").choices(["external", "internal"]),
  )
  .addOption(
    new Option("--severity <severity...>", "The report severity").choices([
      "none",
      "low",
      "medium",
      "high",
      "critical",
    ]),
  )
  .addOption(
    new Option("--status <status...>", "The status of the report").choices([
      "fixed",
      "draft",
      "deleted",
      "new",
      "accepted",
      "rejected",
    ]),
  )
  .addOption(
    new Option("--output-format <format>", "Format for reports")
      .choices(["json", "human"])
      .default("human"),
  )
  .action(
    async ({
      limit: limitStr,
      tags,
      origin,
      needsReply,
      needsAward,
      severity,
      status,
      after,
      sort,
      verbose,
      outputFormat,
    }) => {
      const limit = Number(limitStr);
      if (!Number.isSafeInteger(limit) || limit <= 0) {
        program.error(`Invalid limit provided: ${limitStr}`);
        return;
      }
      const { organizationInfo, apiHeaders } = await apiPreflight();
      const tagIds: string[] = [];
      if (tags && tags.length > 0) {
        const {
          data: tagResponse,
          error,
          response,
        } = await client.POST("/listOrganizationTags", {
          body: {
            organizationId: organizationInfo.id,
          },
          headers: apiHeaders,
        });
        if (!tagResponse) {
          program.error(`Failed to list tags, got: ${apiErrorMessage(error, response)}`);
          return;
        }
        for (const label of tags) {
          const tagId = tagResponse.result.data.items.find((i) => i.label === label)?.id;
          if (!tagId) {
            program.error(`Unknown tag: ${label}`);
            return;
          }
          tagIds.push(tagId);
        }
      }
      const { data, error, response } = await client.POST("/listReports", {
        body: {
          organizationId: organizationInfo.id,
          filters: {
            tags: tags
              ? {
                  operator: "inArray",
                  value: tagIds,
                }
              : undefined,
            origin: origin
              ? {
                  operator: "inArray",
                  value: [origin],
                }
              : undefined,
            needsReplyStatus: needsReply
              ? {
                  operator: "inArray",
                  value: ["needs_reply_triage"],
                }
              : undefined,
            firstAwardedAt: needsAward
              ? {
                  operator: "isNull",
                }
              : undefined,
            severity: severity
              ? {
                  operator: "inArray",
                  value: severity,
                }
              : undefined,
            status: status
              ? {
                  operator: "inArray",
                  value: status,
                }
              : undefined,
          },
          limit: limit,
          cursor: after ? after : undefined,
          sortDirection: sort ? sort : undefined,
        },
        headers: apiHeaders,
      });
      if (!data) {
        program.error(`Failed to list reports, got: ${apiErrorMessage(error, response)}`);
        return;
      }
      const table = new Table({
        head: ["id", "status", "title"],
        style: {
          head: ["green"],
        },
      });
      const reports = await Promise.all(
        data.result.data.items.map(async (oldReport) => {
          const report = await decryptReport(
            verbose,
            organizationInfo.encryptionKeyMeta,
            oldReport,
          );
          return report;
        }),
      );
      reports.forEach((report) => {
        table.push([
          sanitizeForTerminal(report.id),
          sanitizeForTerminal(report.status),
          sanitizeForTerminal(report.title),
        ]);
      });
      if (outputFormat === "json") {
        console.log(JSON.stringify(reports));
      } else {
        console.log(table.toString());
      }
    },
  );

program
  .command("get-report")
  .description("Gets a report for your API key's organization")
  .option("-v, --verbose", "Show silenced encryption errors", false)
  .addOption(
    new Option("--output-format <format>", "Format for reports")
      .choices(["json", "human"])
      .default("human"),
  )
  .argument("<report-id>", "The report ID you want to fetch")
  .action(async (reportId, { verbose, outputFormat }) => {
    const { organizationInfo, apiHeaders } = await apiPreflight();
    const { data, error, response } = await client.POST("/getReport", {
      body: {
        organizationId: organizationInfo.id,
        reportId: reportId,
      },
      headers: apiHeaders,
    });
    if (!data) {
      program.error(`Failed to get report, got: ${apiErrorMessage(error, response)}`);
      throw new Error();
    }
    const report = await decryptReport(
      verbose,
      organizationInfo.encryptionKeyMeta,
      data.result.data,
    );
    if (outputFormat === "json") {
      console.log(JSON.stringify(report));
    } else {
      const s = sanitizeForTerminal;
      console.log(`Report ID:    ${s(report.id)}`);
      console.log(`Submitted at: ${s(report.firstSubmittedAt || report.createdAt)}`);
      console.log(`Status:       ${s(report.status)}`);
      console.log(`Severity:     ${s(report.severity)}`);
      console.log(`Author:       ${s(report.author.email)}`);
      console.log(`Award total:  ${s(report.awardTotal || 0)}`);
      console.log(`Tags:         ${report.tags.map((t) => s(t.label)).join(", ")}`);
      console.log();
      console.log(`# ${s(report.title)}`);
      console.log();
      console.log(`## Summary`);
      console.log(s(report.summary));
      console.log();
      console.log(`## Replication steps`);
      console.log(s(report.replicationSteps));
    }
  });

program.parseAsync().catch((e: unknown) => {
  if (!(e instanceof Error)) {
    console.error(`Error: ${sanitizeForTerminal(e)}`);
    process.exit(1);
  }
  if (e.name === "ExitPromptError") {
    process.exit(130);
  }
  const cause = e.cause instanceof Error && e.cause.message ? ` (${e.cause.message})` : "";
  console.error(`Error: ${sanitizeForTerminal(e.message + cause)}`);
  process.exit(1);
});
