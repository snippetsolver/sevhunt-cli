export interface paths {
  "/getReport": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post: operations["getReport"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/listReports": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post: operations["listReports"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/apiStatus": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post: operations["apiStatus"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/listOrganizationTags": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post: operations["listOrganizationTags"];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
}
export type webhooks = Record<string, never>;
export interface components {
  schemas: {
    ReportCollabMessages: {
      title: components["schemas"]["SignedMessage"];
      summary: components["schemas"]["SignedMessage"];
      replicationSteps: components["schemas"]["SignedMessage"];
    };
    SignedMessage: {
      message: string;
      signature: string;
      expiresAt: number;
      headers: {
        [key: string]: string;
      };
    };
    PublicReport: {
      id: string;
      title: string;
      summary: string;
      replicationSteps: string;
      /** @enum {string} */
      severity: "none" | "low" | "medium" | "high" | "critical";
      /** @enum {string} */
      status: "fixed" | "draft" | "deleted" | "new" | "accepted" | "rejected";
      author: components["schemas"]["PublicUser"];
      createdAt: string;
      updatedAt: string;
      files: {
        [key: string]: components["schemas"]["PublicFile"];
      };
      firstAwardedAt?: string;
      firstFixedAt?: string;
      firstAcceptedAt?: string;
      firstSubmittedAt?: string;
      firstRejectedAt?: string;
      awardTotal?: number;
      /** @enum {string} */
      needsReplyStatus?: "needs_reply_triage" | "needs_reply_reporter" | "dismissed";
      /** @constant */
      isPublic: true;
      decryptionStatus:
        | {
            /** @constant */
            status: "encrypted";
          }
        | {
            /** @constant */
            status: "decrypted";
          }
        | {
            /** @constant */
            status: "failed";
          };
      keyShares: components["schemas"]["PublicKeyShare"][];
      tags: components["schemas"]["PublicOrganizationTag"][];
      /** @enum {string} */
      origin: "internal" | "external";
    };
    PublicUser: {
      id: string;
      email: string;
      name: string;
      alias?: string | null;
      isAdmin: boolean;
      image?: string | null;
      /** @constant */
      isPublic: true;
    };
    PublicFile: {
      fileName: string;
      id: string;
      fileUrl: string;
      fileType: string;
      updatedAt: string;
      sortBefore?: string;
      /** @enum {string} */
      status: "deleted" | "new" | "upload_complete";
      /** @constant */
      isPublic: true;
    };
    PublicKeyShare: {
      dataEncryptionKey: string;
      publicKeyA: string;
      privateKeyIdA: string;
      publicKeyB: string;
      privateKeyIdB: string;
      meta?: {
        keyAVersion: number;
        /** @enum {string} */
        keyAKind: "organization" | "user";
        keyAName: string;
        keyASlug: string;
        keyBVersion: number;
        /** @enum {string} */
        keyBKind: "organization" | "user";
        keyBName: string;
        keyBSlug: string;
        createdAt: string;
      };
      /** @constant */
      isPublic: true;
    };
    PublicOrganizationTag: {
      id: string;
      label: string;
      /** @enum {string} */
      status: "active" | "inactive";
    };
    InfiniteQueryResponse: {
      items: components["schemas"]["PublicReport"][];
      nextCursor?: string;
    };
    GIDOrganization: {
      id: string;
      slug: string;
      name: string;
      permissions: components["schemas"]["OrganizationPermissions"];
      encryptionKeyMeta: {
        [key: string]: components["schemas"]["EncryptionKeyMeta"];
      };
      /** @enum {string} */
      externalReportStatus: "paused" | "disallowed" | "allowed";
    };
    OrganizationPermissions: {
      report: ("create" | "triage")[];
      member: ("create" | "update" | "delete")[];
      organization: ("update" | "delete")[];
      update: "manage"[];
      store: "manage"[];
      invitation: ("create" | "cancel")[];
      team: ("create" | "update" | "delete")[];
      ac: ("create" | "read" | "update" | "delete")[];
    };
    EncryptionKeyMeta: {
      id: string;
      version: number;
      publicKey: string;
      ownerMeta?: {
        salt: string;
        encryptedPrivateKey: string;
        testPublicKey: string;
        testValue: string;
        testKey: string;
      };
    };
    InfiniteQueryResponse2: {
      items: components["schemas"]["PublicOrganizationTag"][];
      nextCursor?: string;
    };
  };
  responses: {
    /** @description Error response */
    Error: {
      headers: {
        [name: string]: unknown;
      };
      content: {
        "application/json": {
          error: {
            /** @enum {number} */
            code:
              | -32600
              | -32001
              | -32002
              | -32003
              | -32004
              | -32009
              | -32012
              | -32013
              | -32015
              | -32028
              | -32029
              | -32603
              | -32700
              | -32005
              | -32008
              | -32022
              | -32099;
            message: string;
            data: {
              /** @enum {string} */
              code:
                | "BAD_REQUEST"
                | "UNAUTHORIZED"
                | "PAYMENT_REQUIRED"
                | "FORBIDDEN"
                | "NOT_FOUND"
                | "CONFLICT"
                | "PRECONDITION_FAILED"
                | "PAYLOAD_TOO_LARGE"
                | "UNSUPPORTED_MEDIA_TYPE"
                | "PRECONDITION_REQUIRED"
                | "TOO_MANY_REQUESTS"
                | "INTERNAL_SERVER_ERROR"
                | "NOT_IMPLEMENTED"
                | "BAD_GATEWAY"
                | "SERVICE_UNAVAILABLE"
                | "GATEWAY_TIMEOUT"
                | "PARSE_ERROR"
                | "METHOD_NOT_SUPPORTED"
                | "TIMEOUT"
                | "UNPROCESSABLE_CONTENT"
                | "CLIENT_CLOSED_REQUEST";
              httpStatus: number;
              path: string;
              zodError: {
                errors: string[];
              } | null;
            };
          };
        };
      };
    };
  };
  parameters: never;
  requestBodies: never;
  headers: never;
  pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
  getReport: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          organizationId: string;
          reportId: string;
        };
      };
    };
    responses: {
      /** @description Successful response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": {
            result: {
              data: {
                collab?: components["schemas"]["ReportCollabMessages"];
              } & components["schemas"]["PublicReport"];
            };
          };
        };
      };
      default: components["responses"]["Error"];
    };
  };
  listReports: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          organizationId: string;
          filters: {
            status?: {
              value: ("fixed" | "draft" | "deleted" | "new" | "accepted" | "rejected")[];
              /** @enum {string} */
              operator: "inArray" | "notInArray";
            };
            severity?: {
              value: ("none" | "low" | "medium" | "high" | "critical")[];
              /** @enum {string} */
              operator: "inArray" | "notInArray";
            };
            firstAwardedAt?: {
              /** @enum {string} */
              operator: "isNull" | "isNotNull";
            };
            userId?: {
              value: string[];
              /** @enum {string} */
              operator: "inArray" | "notInArray";
            };
            tags?: {
              value: string[];
              /** @enum {string} */
              operator: "inArray" | "notInArray";
            };
            needsReplyStatus?: {
              value: ("needs_reply_triage" | "needs_reply_reporter" | "dismissed")[];
              /** @enum {string} */
              operator: "inArray" | "notInArray";
            };
            origin?: {
              value: ("internal" | "external")[];
              /** @enum {string} */
              operator: "inArray" | "notInArray";
            };
          };
          limit?: number | null;
          /** @enum {string} */
          sortDirection?: "asc" | "desc";
          cursor?: string | null;
        };
      };
    };
    responses: {
      /** @description Successful response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": {
            result: {
              data: components["schemas"]["InfiniteQueryResponse"];
            };
          };
        };
      };
      default: components["responses"]["Error"];
    };
  };
  apiStatus: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          [key: string]: unknown;
        };
      };
    };
    responses: {
      /** @description Successful response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": {
            result: {
              data: {
                organizationInfo: components["schemas"]["GIDOrganization"];
              };
            };
          };
        };
      };
      default: components["responses"]["Error"];
    };
  };
  listOrganizationTags: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        "application/json": {
          organizationId: string;
          cursor?: string | null;
          limit?: number | null;
        };
      };
    };
    responses: {
      /** @description Successful response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          "application/json": {
            result: {
              data: components["schemas"]["InfiniteQueryResponse2"];
            };
          };
        };
      };
      default: components["responses"]["Error"];
    };
  };
}
