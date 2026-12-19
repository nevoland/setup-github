import { schemaUrl } from "./schemaUrl.ts";

/**
 * Returns the summary of the command's usage. The version of the package sets the major version of the schema addresses.
 */
export function helpText(version: string): string {
  return `setup-github ${version}
Syncs the rulesets, settings, description and topics of a GitHub repository,
or the bots of its owner, with the JSON files of its .github folder and its
package.json.

Usage:
  setup-github [--repository <owner>/<name>] [--dry-run]
  setup-github --bots [--repository <owner>/<name>]
               [--private-key [<bot>=]<file>] [--dry-run]
  setup-github --pull [--repository <owner>/<name>] [--dry-run]

Each run makes GitHub match the files, in this order:
  1. .github/rulesets/<name>.json      Rulesets: created, or replaced when they
                                       differ from their file, with each
                                       "actor_slug" replaced by the "actor_id"
                                       of its GitHub App
  2. .github/repository-settings.json  Repository settings: applied when they
                                       differ, others stay as they are;
                                       variables that "variables" doesn't
                                       list are deleted, even without it,
                                       apart from bot credentials, and so are
                                       the topics that "topics" doesn't list
                                       when there's no package.json
  3. package.json                      Description and topics, which
                                       repository-settings.json sets without
                                       it: set from "description" and
                                       "keywords", in lower case with dashes
                                       for spaces, when they differ; none
                                       without them
  4. Rulesets of the repository that have no file are deleted.
  5. Classic branch protection rules are deleted, since ruleset files
     can't describe them.

With --bots, the GitHub Apps of the owner match .github/bots/<name>.json
instead, and rulesets, settings, description and topics stay as they are.
Each bot gets the <NAME>_CLIENT_ID variable and <NAME>_PRIVATE_KEY secret, for
Actions and Dependabot, in the organization, or else in the repository:
  Missing bots                         Created from their manifest, in the
                                       browser
  Bots that differ from their file     Deleted in the browser, then created
                                       again
  Credentials that no file names       Deleted, along with their GitHub App,
                                       in an organization

With --pull, the files match GitHub instead, and GitHub stays as it is:
  .github/rulesets/<name>.json         One file per ruleset, the one that
                                       describes it or a new one named after
                                       it; files of rulesets that GitHub
                                       doesn't have are deleted
  .github/repository-settings.json     The settings it sets, updated, or those
                                       of the README's example when missing,
                                       with every variable of the repository
                                       but bot credentials in "variables",
                                       and every topic in "topics" when
                                       there's no package.json
  package.json                         "description" and "keywords" set from
                                       GitHub, keeping the keywords that
                                       stand for a topic
Classic branch protection rules, which a run without --pull deletes, get a
warning.

Options:
  --repository <owner>/<name>   Repository to sync, instead of GH_REPO or the
                                origin remote
  --bots                        Syncs the bots, as above
  --private-key [<bot>=]<file>  With --bots, stores a private key generated on
                                the app's settings page, for the bot of
                                .github/bots/<bot>.json, optional when there
                                is only one bot
  --pull                        Writes the files from GitHub, as above
  --dry-run                     Prints what would change, with the diff
                                between GitHub and each file, without
                                changing anything
  -h, --help                    Prints this summary
  --version                     Prints the version

Environment:
  GH_TOKEN, GITHUB_TOKEN        Token with the repo and workflow scopes, plus
                                admin:org for --bots in an organization,
                                instead of \`gh auth token\`
  GH_REPO                       Repository to sync, as <owner>/<name>
  GITHUB_API_URL                GitHub Enterprise Server addresses
  GITHUB_SERVER_URL

Run with:
  npx setup-github
  bunx --bun setup-github
  deno run -A npm:setup-github
  npx sgh                       Once installed in the project
  sgh                           Once installed globally

JSON schemas, for the "$schema" key of each file:
  ${schemaUrl(version, "ruleset")}
  ${schemaUrl(version, "bot")}
  ${schemaUrl(version, "repository-settings")}
`;
}
