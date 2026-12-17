import { schemaUrl } from "./schemaUrl.ts";

/**
 * Returns the summary of the command's usage. The version of the package sets the major version of the schema addresses.
 */
export function helpText(version: string): string {
  return `setup-github ${version}
Syncs the rulesets, bots and settings of a GitHub repository with the JSON files of its .github folder.

Usage:
  setup-github [--repository <owner>/<name>] [--private-key [<bot>=]<file>]
               [--dry-run]
  setup-github --pull [--repository <owner>/<name>] [--dry-run]

Each run makes GitHub match the files, in this order:
  1. .github/rulesets/<name>.json      Rulesets that name no bot: created, or
                                       replaced when they differ from their file
  2. .github/repository-settings.json  Repository settings: applied when they
                                       differ, others stay as they are
  3. .github/bots/<name>.json          GitHub Apps: created from their manifest
                                       when missing, with the <NAME>_CLIENT_ID
                                       variable and <NAME>_PRIVATE_KEY secret,
                                       for Actions and Dependabot
  4. .github/rulesets/<name>.json      Rulesets whose bypass list names a bot
  5. Rulesets of the repository that have no file are deleted.

With --pull, the files match GitHub instead, and GitHub stays as it is:
  .github/rulesets/<name>.json         One file per ruleset, the one that
                                       describes it or a new one named after
                                       it, naming bots by their file; files of
                                       rulesets that GitHub doesn't have are
                                       deleted
  .github/repository-settings.json     The settings it sets, updated, or those
                                       of the README's example when missing
  .github/bots/<name>.json             Left as they are

Options:
  --repository <owner>/<name>   Repository to sync, instead of GH_REPO or the
                                origin remote
  --private-key [<bot>=]<file>  Stores a private key generated on the app's
                                settings page, for the bot of .github/bots/<bot>.json,
                                optional when there is only one bot
  --pull                        Writes the files from GitHub, as above
  --dry-run                     Prints what would change, with the diff
                                between GitHub and each file, without
                                changing anything
  -h, --help                    Prints this summary

Environment:
  GH_TOKEN, GITHUB_TOKEN        Token with the repo and workflow scopes, plus
                                admin:org for organization variables and
                                secrets, instead of \`gh auth token\`
  GH_REPO                       Repository to sync, as <owner>/<name>
  GITHUB_API_URL                GitHub Enterprise Server addresses
  GITHUB_SERVER_URL

Run with:
  npx setup-github
  bunx --bun setup-github
  deno run -A npm:setup-github

JSON schemas, for the "$schema" key of each file:
  ${schemaUrl(version, "ruleset")}
  ${schemaUrl(version, "bot")}
  ${schemaUrl(version, "repository-settings")}
`;
}
