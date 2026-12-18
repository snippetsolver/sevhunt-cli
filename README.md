# sevhunt-cli

A CLI for interacting with [SevHunt](https://sevhunt.com/) reports, in particular
fetching and decrypting client-side encrypted reports without using the web app.

## Requirements

- npm `^11`
- Node `^22.18.0 || >=23.6.0`
- Any valid SevHunt API key

## Setup

To provide your API key and decryption password(s), run:

`npx github:snippetsolver/sevhunt-cli login`

Which will store credentials securely using [keyring-rs](https://github.com/open-source-cooperative/keyring-rs).

Alternatively, you can set the `SEVHUNT_API_KEY` and `SEVHUNT_DECRYPTION_PASSWORD_N`,
environment variables, where `N` is your key version. If you prefer to store secrets
in a file, you can write an `.env` file to `~/.sevhunt-cli/.env` which will be
loaded at startup.

## Commands

### List reports

```bash
Usage: sevhunt list-reports [options]

Lists reports for your API key's organization

Options:
  -v, --verbose             Show silenced encryption errors (default: false)
  --needs-reply             If the report is awaiting a reply by triage
  --needs-award             If the report hasn't been awarded yet
  --limit <number>          The number of items to return (default: "10")
  --after <reportId>        The report ID to paginate results after, from a previous query
  --tags <tags...>          Tags you would like to filter by
  --sort <sort>             Sort direction (by creation date) (choices: "asc", "desc")
  --origin <origin>         The origin of the report (choices: "external", "internal")
  --severity <severity...>  The report severity (choices: "none", "low", "medium", "high", "critical")
  --status <status...>      The status of the report (choices: "fixed", "draft", "deleted", "new", "accepted", "rejected")
  --output-format <format>  Format for reports (choices: "json", "human", default: "human")
  -h, --help                display help for command
```

### Get single report

```bash
Usage: sevhunt get-report [options] <report-id>

Gets a report for your API key's organization

Arguments:
  report-id                 The report ID you want to fetch

Options:
  -v, --verbose             Show silenced encryption errors (default: false)
  --output-format <format>  Format for reports (choices: "json", "human", default: "human")
  -h, --help                display help for command
```

## Development (reference)

### Updating GitHub action lockfiles

```bash
gh extension install github/gh-actions-lock
gh actions-lock
```
