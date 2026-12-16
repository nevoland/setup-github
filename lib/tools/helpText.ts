/**
 * Returns the summary of the command's usage. The version of the package sets the major version of the schema addresses.
 */
export function helpText(version: string): string {
  const [major = "0"] = version.split(".");
  const schemas = `https://cdn.jsdelivr.net/npm/setup-github@${version === "0.0.0" ? "latest" : major}/schemas`;
  return `setup-github ${version}
Syncs the rulesets, bots and settings of a GitHub repository with the JSON files of its .github folder.

Usage:
  setup-github [--repository <owner>/<name>] [--private-key [<bot>=]<file>]
               [--dry-run]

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

Options:
  --repository <owner>/<name>   Repository to sync, instead of GH_REPO or the
                                origin remote
  --private-key [<bot>=]<file>  Stores a private key generated on the app's
                                settings page, for the bot of .github/bots/<bot>.json,
                                optional when there is only one bot
  --dry-run                     Prints what a run would change, with the diff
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
  ${schemas}/ruleset.json
  ${schemas}/bot.json
  ${schemas}/repository-settings.json
`;
}
