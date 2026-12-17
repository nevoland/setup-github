# setup-github

🐈‍⬛ Sync rulesets, bots and settings of GitHub repositories with JSON files.

Describe the rulesets, bots (GitHub Apps) and settings of a repository in JSON files of its `.github` folder, then run `setup-github`: it makes GitHub match the files, prints each change, and skips what already matches. With `--pull`, it does the reverse: it writes the files from the repository's current setup. It only relies on standard JavaScript and the `node:` modules that Node, Deno and Bun all implement, so it runs on each of them.

## Usage

Install it as a development dependency:

```bash
npm install --save-dev setup-github
```

Add a script to the `package.json`, which finds the command in `node_modules/.bin`:

```json
{
  "scripts": {
    "setup:github": "setup-github"
  }
}
```

Then, as an admin of the repository, run it once and after each change to the files:

```bash
npm run setup:github
```

To see first what it would change, without changing anything, add `--dry-run`:

```bash
npm run setup:github -- --dry-run
```

To write the files from the repository's current setup instead, such as a setup made on github.com, add `--pull`, along with `--dry-run` to see first what it would change:

```bash
npm run setup:github -- --pull
```

It also runs without an install, with `npx setup-github`, `bunx --bun setup-github` or `deno run -A npm:setup-github`. `setup-github --help` prints a summary of its usage.

### Access

It needs a token of an admin of the repository, with the `repo` and `workflow` scopes, plus `admin:org` to store the variable and secrets of a bot in an organization. It takes the first one set among:

- the `GH_TOKEN` environment variable
- the `GITHUB_TOKEN` environment variable
- the token of the [GitHub command line tool](https://cli.github.com), from `gh auth token`

It syncs the repository of `--repository <owner>/<name>`, of the `GH_REPO` environment variable, or else of the `origin` remote of the current folder. On GitHub Enterprise Server, set `GITHUB_API_URL` and `GITHUB_SERVER_URL`, as GitHub Actions does.

## Files

Each file may start with a `$schema` key pointing to its JSON Schema, so that editors complete and check it. `setup-github` removes the key before sending the file to GitHub. The schemas come from GitHub's [OpenAPI description](https://github.com/github/rest-api-description):

- `https://cdn.jsdelivr.net/npm/setup-github@1/schemas/ruleset.json`
- `https://cdn.jsdelivr.net/npm/setup-github@1/schemas/bot.json`
- `https://cdn.jsdelivr.net/npm/setup-github@1/schemas/repository-settings.json`

### Rulesets

Each `.github/rulesets/<name>.json` file describes a ruleset of the repository, matched with GitHub's by its `name`. Its format is the request body of [GitHub's endpoint that creates a repository ruleset](https://docs.github.com/en/rest/repos/rules#create-a-repository-ruleset), which is also the format GitHub uses to import and export rulesets:

```json
{
  "$schema": "https://cdn.jsdelivr.net/npm/setup-github@1/schemas/ruleset.json",
  "name": "main",
  "target": "branch",
  "enforcement": "active",
  "conditions": {
    "ref_name": { "include": ["~DEFAULT_BRANCH"], "exclude": [] }
  },
  "bypass_actors": [
    { "actor_id": 5, "actor_type": "RepositoryRole", "bypass_mode": "always" }
  ],
  "rules": [{ "type": "non_fast_forward" }, { "type": "deletion" }]
}
```

A bypass actor may name a bot of `.github/bots` by its file name, instead of giving the identifier of its GitHub App, which differs per owner:

```json
{ "actor_type": "Integration", "bot": "bot", "bypass_mode": "exempt" }
```

### Bots

Each `.github/bots/<name>.json` file describes a bot: the [manifest of a GitHub App](https://docs.github.com/en/apps/sharing-github-apps/registering-a-github-app-from-a-manifest) owned by the repository's owner. Its strings may hold the `{owner}` placeholder, and `setup-github` sets its `redirect_url` itself:

```json
{
  "$schema": "https://cdn.jsdelivr.net/npm/setup-github@1/schemas/bot.json",
  "name": "{owner}-bot",
  "url": "https://github.com/{owner}",
  "public": false,
  "default_permissions": { "contents": "write", "pull_requests": "write" },
  "hook_attributes": { "active": false, "url": "https://github.com/{owner}" }
}
```

Workflows use a bot through the variable and secret named after its file, in upper case with dashes as underscores: `<NAME>_CLIENT_ID` holds the client identifier of its GitHub App, and `<NAME>_PRIVATE_KEY` its private key. For `bot.json`:

```yaml
- name: Create bot token
  id: bot
  uses: actions/create-github-app-token@v3
  with:
    client-id: ${{ vars.BOT_CLIENT_ID }}
    private-key: ${{ secrets.BOT_PRIVATE_KEY }}
```

Both are stored for Actions and for Dependabot, since the workflows that Dependabot starts only see Dependabot secrets. In an organization, they are stored once for all its repositories; otherwise, on the repository.

When the GitHub App is missing, `setup-github` creates it from its manifest: it opens a local page in the browser, which posts the manifest to GitHub, where you confirm. GitHub then sends back the app's identifiers and private key, which `setup-github` stores, and the browser goes to the page that installs the app. If the app exists but its private key doesn't reach the repository, generate one on the app's settings page, then store it with `setup-github --private-key bot=<file>`, and delete the file.

The manifest only serves to create the app: change the permissions of an existing app on its settings page, as GitHub offers no endpoint for that.

### Repository settings

`.github/repository-settings.json` describes settings of the repository. Each key holds the request body of a GitHub endpoint:

| Key                        | Endpoint                                                                                                                                                                                                   |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `repository`               | [Update a repository](https://docs.github.com/en/rest/repos/repos#update-a-repository)                                                                                                                     |
| `workflow_permissions`     | [Set default workflow permissions](https://docs.github.com/en/rest/actions/permissions#set-default-workflow-permissions-for-a-repository)                                                                  |
| `vulnerability_alerts`     | `true` or `false`: [Dependabot alerts](https://docs.github.com/en/rest/repos/repos#enable-vulnerability-alerts)                                                                                            |
| `automated_security_fixes` | `true` or `false`: [Dependabot security updates](https://docs.github.com/en/rest/repos/repos#enable-dependabot-security-updates)                                                                           |
| `pages`                    | [Create](https://docs.github.com/en/rest/pages/pages#create-a-github-pages-site) or [update](https://docs.github.com/en/rest/pages/pages#update-information-about-a-github-pages-site) a GitHub Pages site |

```json
{
  "$schema": "https://cdn.jsdelivr.net/npm/setup-github@1/schemas/repository-settings.json",
  "repository": {
    "allow_auto_merge": true,
    "allow_merge_commit": false,
    "allow_rebase_merge": false,
    "allow_squash_merge": true,
    "delete_branch_on_merge": true
  },
  "workflow_permissions": {
    "can_approve_pull_request_reviews": false,
    "default_workflow_permissions": "read"
  },
  "vulnerability_alerts": true,
  "automated_security_fixes": true,
  "pages": { "build_type": "workflow" }
}
```

## Sync

Each run makes GitHub match the files, in this order:

1. Rulesets that name no bot: created, or replaced when they differ from their file.
2. Repository settings: applied when they differ from the current ones.
3. Bots: created when missing, and their credentials stored when they don't reach the repository.
4. Rulesets whose bypass list names a bot.
5. Rulesets of the repository that have no file: deleted.

That way, required checks exist before auto-merge turns on, each bot exists before a ruleset refers to it, and no ruleset goes away before its replacement is in place.

Only the keys that a file sets are compared, so the fields that GitHub adds, such as `id` or `_links`, don't count as differences, and settings that `repository-settings.json` doesn't mention stay as they are. Each ruleset that the repository holds without a file is deleted, including one created on github.com, so describe every ruleset in a file, as `--pull` does. Rulesets inherited from the organization stay as they are. GitHub Apps, variables and secrets are never deleted, since every repository of the owner shares them. Dependabot security updates that are already on aren't turned on again, which would wake a paused Dependabot.

### Dry run

With `--dry-run`, `setup-github` reads what a run reads and changes nothing, so it needs the same access. It prints each change that a run would make, followed by a unified diff from GitHub's current state to the file:

```diff
Would update the reviews ruleset from .github/rulesets/reviews.json, changing rules
--- GitHub
+++ .github/rulesets/reviews.json
@@ -39,7 +39,7 @@
         "require_code_owner_review": false,
         "require_extra_approval_for_unattributed_changes": true,
         "require_last_push_approval": false,
-        "required_approving_review_count": 1,
+        "required_approving_review_count": 2,
         "required_review_thread_resolution": true,
         "required_reviewers": []
       }
```

The diff compares what a run compares: GitHub's side only keeps the keys that the file sets, in the file's order, and array items pair up whatever their order, so that only what a run would change shows up. Both sides are rendered as indented JSON, so line numbers count lines of that rendering, not of the file. A ruleset to create shows its whole file, and a ruleset to delete shows its content on GitHub, ready to save as a file. `repository-settings.json` shows as a whole, with `vulnerability_alerts` and `automated_security_fixes` as `true` or `false`, and without `pages` when GitHub Pages is off. Bots show as one line each, since their manifest only serves to create them.

A dry run opens no browser to create a missing bot, and can't tell when GitHub would refuse a change, such as an invalid ruleset, workflow permissions that the organization sets, or GitHub Pages on a plan that lacks it.

## Pull

With `--pull`, `setup-github` makes the files match GitHub instead, and GitHub stays as it is. It turns a setup made on github.com into files, or brings back the changes made there since the last run:

- Rulesets: each ruleset of the repository is written whole to the file that describes it, with the keys and array items of the file first, in its order. A ruleset without a file goes to a new one named after it, such as `.github/rulesets/main.json`, followed by `-2`, `-3`… when that name is taken. A bypass actor that is the GitHub App of a bot of `.github/bots` names that bot. Each ruleset file whose ruleset the repository doesn't have is deleted. Rulesets inherited from the organization aren't written.
- Repository settings: the settings that `repository-settings.json` sets take GitHub's values, and settings that it doesn't mention stay out of it. When it's missing, it's created with the settings of the example above. It leaves out `pages` when GitHub Pages is off.
- Bots: their files stay as they are, since their manifest only serves to create the app.

Files that already match GitHub aren't rewritten. Each file keeps its `$schema` key, and a new file gets one. Files are written as JSON indented with 2 spaces: run the project's formatter on them if it formats JSON otherwise.

A pull overwrites and deletes files without asking, so commit your edits first: `git diff` then shows what the pull changed, and `git restore` brings back your version of a file.

With `--pull --dry-run`, it writes nothing, and prints each file that would change, followed by a unified diff from the file to GitHub's current state:

```diff
Would update .github/rulesets/reviews.json from the reviews ruleset, changing rules
--- .github/rulesets/reviews.json
+++ GitHub
@@ -39,7 +39,7 @@
         "require_code_owner_review": false,
         "require_extra_approval_for_unattributed_changes": true,
         "require_last_push_approval": false,
-        "required_approving_review_count": 1,
+        "required_approving_review_count": 2,
         "required_review_thread_resolution": true,
         "required_reviewers": []
       }
```

A pull only reads, through a client that refuses every request other than `GET`. It still needs admin access to the repository, since GitHub only shows the bypass list of a ruleset to those who can edit it, and the Dependabot settings to admins. `--private-key` doesn't go with `--pull`, since it stores a private key on GitHub.

## Development

- `nvm install`
- `npm install`
- Install the Oxc extension in your editor to format and fix files on save: the recommended extensions in VS Code, or [Oxc](https://zed.dev/extensions/oxc) in Zed
- `npm run setup:github`, as an admin of this repository, syncs it with its own `.github` files

`npm run build:schemas` regenerates the JSON Schemas of `schemas/` from GitHub's OpenAPI description, fetched from its repository, or read from the path given as argument: run it when GitHub adds settings or rules, and commit the result.

### Tests

The "Checks" workflow runs `npm test` (lint, format check and unit tests with coverage) when a pull request is opened and on every push to it. A new push cancels the run still in progress for the same pull request. When the pull request only changes Markdown files, `.vscode/`, `.zed/` or workflows other than its own (listed in `.github/actions/changes/action.yml`), it passes at once without testing. To run it again, use "Re-run all jobs" on its run or in the pull request's Checks tab.

`npm test` runs the unit tests through `npm run test:unit:coverage`, which measures the line, function, branch and statement coverage of `lib/`, and fails when one falls below its threshold in `vite.config.ts`. When coverage improves, it raises those thresholds: commit them with your change. When a change has to lower coverage, lower the thresholds in the same pull request. `npm run test:unit` runs the unit tests alone, without coverage.

### Dependencies

Dependabot looks every week for versions released at least 3 days earlier (its default), and opens pull requests: for npm, one with every minor and patch update and one per major update; for GitHub Actions, one with every update. Security updates skip the wait. The "Update Node" workflow checks every day for a newer Node long-term support release, and opens a pull request that moves `.nvmrc` to it, along with `@types/node` when the major changes. Their titles release nothing, and they merge on their own once the required checks pass, without the approval that other pull requests need.

- To skip an update, close its pull request: Dependabot skips that version, and "Update Node" waits for the next release. Closing a grouped pull request skips nothing: comment `@dependabot ignore <dependency>` on it instead, optionally followed by `major version`, `minor version` or `patch version`.
- To take an update over, push to its pull request: it still merges on its own once the checks pass, without approval.
- To retry an update, use "Re-run failed jobs" on its failed run, or comment `@dependabot recreate` on a Dependabot pull request.

Nobody gets notified when the checks of an automated pull request fail, since a bot started them: look at the open pull requests now and then, as Dependabot also pauses itself when its pull requests stay untouched for 90 days.

Nothing merges on its own until `npm run setup:github` has run. The `<owner>-bot` app can write code and workflow files in every repository it is installed on, and, in those whose rulesets let it bypass them, merge without approval and create, move or delete `v*` tags. In an organization, every repository's workflows can read the app's private key, so anyone who can push a workflow to one of them can do the same.

### Automatic release

Each pull request merged into `main`, or into a maintenance branch such as `1.x` or `1.2.x`, publishes a new version of the package with [Release from pull request](https://github.com/nevoland/action-release-from-pull-request):

- The pull request title, such as `feat: Add a feature`, sets the version bump: `feat` releases a minor version, `fix` and `perf` a patch version, and `!` after the type (`feat!:`) a major version. Other types, such as `docs` or `chore`, release nothing.
- The `# Release notes` section of the pull request description becomes the notes of the GitHub release, on the `vX.Y.Z` tag of the version. Writing `BREAKING CHANGE` in it releases a major version.
- The "Check release" workflow checks the title and release notes of each pull request, and shows in its summary whether merging releases a major, minor or patch version. The "Publish release" workflow releases on each push.
- Each release bumps the highest `vX.Y.Z` tag reachable from its commit. Once `npm run setup:github` has run, only admins and the `<owner>-bot` app can create, move or delete `v*` tags, so "Publish release" creates them with the app's token.

The [package.json](./package.json) stays at version `0.0.0` and flagged `private`. The workflow sets the version and removes the `private` flag at release time only, so the package is never mistakenly published by hand. To enable releases, once per repository:

- Set the `PACKAGE_REGISTRY` repository variable to `https://registry.npmjs.org`.
- Either [add this repository's `release-publish.yml` workflow as a trusted publisher](https://docs.npmjs.com/trusted-publishers) of the package, or set the `NPM_TOKEN` repository secret to an npm automation token. Trusted publishing only works once the package exists on npm, so publish the first version with a token.

To fix an older version, have an admin create a maintenance branch from its tag (`git switch --create 1.x v1.4.2`, then push it), and open pull requests against it: the `main` and `reviews` rulesets also cover `X.x` and `X.Y.x` branches, which only admins can create or delete. Its versions are published with the `release-1.x` dist-tag, so `latest` keeps pointing to the newest version.
