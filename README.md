# setup-github

🐈‍⬛ Sync rulesets, bots and settings of GitHub repositories with JSON files.

Describe the rulesets and settings of a repository, its description and topics included, in JSON files of its `.github` folder, or its description and topics in the `description` and `keywords` of its `package.json` when it has one, then run `setup-github`: it makes GitHub match the files, prints each change, and skips what already matches. With `--pull`, it does the reverse: it writes the files from the repository's current setup. With `--bots`, it syncs the bots (GitHub Apps) of the repository's owner with their files instead. It only relies on standard JavaScript and the `node:` modules that Node, Deno and Bun all implement, so it runs on each of them.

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

Bots belong to the owner of the repository rather than to the repository itself, so they sync on their own, with `--bots`, from the repository of your choice where you keep their files (see [Bots](#bots)):

```bash
npm run setup:github -- --bots
```

It also runs without an install, with `npx setup-github`, `bunx --bun setup-github` or `deno run -A npm:setup-github`. `setup-github --help` prints a summary of its usage, and `setup-github --version` its version.

Once installed, it also runs as `sgh`: `npx sgh --dry-run` in the project, or `sgh --dry-run` anywhere after `npm install --global setup-github`. Without an install, `npx sgh` runs another package, named `sgh`, so keep to `npx setup-github` there.

### Access

It needs a token of an admin of the repository, with the `repo` and `workflow` scopes, plus `admin:org` for `--bots` in an organization, to manage the variables and secrets of the organization. It takes the first one set among:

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

A bypass actor may name a GitHub App by its slug, with `actor_slug`, instead of giving its identifier with `actor_id`. The slug may hold the `{owner}` placeholder, so that the file suits every owner:

```json
{
  "actor_slug": "{owner}",
  "actor_type": "Integration",
  "bypass_mode": "exempt"
}
```

Before sending the ruleset to GitHub, `setup-github` replaces the slug with the identifier of the app. A slug names one app across GitHub, since app names are unique: an app created again under the same name keeps its slug, but gets a new identifier, so run `setup-github` again to update the rulesets that name it. The app has to exist first, created with `--bots` for a bot of the owner, and GitHub only shows a private app to the accounts that manage it, such as the owners of an organization.

The ruleset files are the only source of truth for the protection of the repository. A repository may also hold [classic branch protection rules](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches), which GitHub applies along with its rulesets, so that a leftover one adds restrictions that no file shows, such as pushes restricted to admins, or a required approval that no bot can bypass. Ruleset files can't describe these rules, so each run deletes them, and `--pull` warns about them. Before the first run, move what they enforce to ruleset files: `--dry-run` shows the content of each one.

### Bots

Each `.github/bots/<name>.json` file describes a bot: the [manifest of a GitHub App](https://docs.github.com/en/apps/sharing-github-apps/registering-a-github-app-from-a-manifest) owned by the repository's owner. Only `setup-github --bots` reads these files, which list every bot of the owner, so keep them in one repository of your choice, such as `<owner>/<owner>`, with a script that runs `setup-github --bots`. Their strings may hold the `{owner}` placeholder, and `setup-github` sets their `redirect_url` itself. An app may take the name of its owner, which no other account can give an app, as in this file, whose bot shows as `<owner>[bot]`:

```json
{
  "$schema": "https://cdn.jsdelivr.net/npm/setup-github@1/schemas/bot.json",
  "name": "{owner}",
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

Both are stored for Actions and for Dependabot, since the workflows that Dependabot starts only see Dependabot secrets. In an organization, they are stored once for all its repositories, although private repositories can't use them on the GitHub Free plan. On a personal account, they are stored on the repository: run `setup-github --bots` with the same bot files in each repository that uses a bot.

With `--bots`, `setup-github` makes the GitHub Apps of the owner match the files, and leaves the rulesets, settings, description and topics as they are:

- A missing app is created from its manifest: `setup-github` opens a local page in the browser, which posts the manifest to GitHub, where you confirm. GitHub then sends back the app's identifiers and private key, which `setup-github` stores, and the browser goes to the page that installs the app.
- An app that differs from its file is created again, as GitHub offers no endpoint to change an app: `setup-github` opens the advanced settings page of the app, where you delete it with "Delete GitHub App", then creates it as above, and stores its new credentials under the same names. Only the fields that GitHub returns count: `name`, `description`, `url`, `default_permissions` and `default_events`, apart from the `metadata` read permission that GitHub gives every app. The app gets a new identifier, so run `setup-github` again in each repository whose rulesets name it.
- A `<NAME>_CLIENT_ID` variable and `<NAME>_PRIVATE_KEY` secret that no file goes with are deleted when their client identifier is that of an app of the organization, along with that app, in the browser as above, unless another file describes it. On a personal account, whose apps can't be listed, `setup-github` only prints them.
- When the name in a bot file changes, its new app replaces the one whose credentials it held, which is deleted the same way.

If an app exists but its credentials aren't stored, generate a private key on the app's settings page, then store it with `setup-github --bots --private-key bot=<file>`, and delete the file.

Without a `.github/bots` folder, `--bots` stops rather than delete every bot.

### Repository settings

`.github/repository-settings.json` describes settings of the repository. Each key holds the request body of a GitHub endpoint:

| Key                        | Endpoint                                                                                                                                                                                                   |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `repository`               | [Update a repository](https://docs.github.com/en/rest/repos/repos#update-a-repository)                                                                                                                     |
| `topics`                   | [Replace all repository topics](https://docs.github.com/en/rest/repos/repos#replace-all-repository-topics)                                                                                                 |
| `workflow_permissions`     | [Set default workflow permissions](https://docs.github.com/en/rest/actions/permissions#set-default-workflow-permissions-for-a-repository)                                                                  |
| `vulnerability_alerts`     | `true` or `false`: [Dependabot alerts](https://docs.github.com/en/rest/repos/repos#enable-vulnerability-alerts)                                                                                            |
| `automated_security_fixes` | `true` or `false`: [Dependabot security updates](https://docs.github.com/en/rest/repos/repos#enable-dependabot-security-updates)                                                                           |
| `pages`                    | [Create](https://docs.github.com/en/rest/pages/pages#create-a-github-pages-site) or [update](https://docs.github.com/en/rest/pages/pages#update-information-about-a-github-pages-site) a GitHub Pages site |
| `variables`                | [Create](https://docs.github.com/en/rest/actions/variables#create-a-repository-variable), [update](https://docs.github.com/en/rest/actions/variables#update-a-repository-variable) or delete variables     |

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
  "pages": { "build_type": "workflow" },
  "variables": { "PACKAGE_REGISTRY": "https://registry.npmjs.org" }
}
```

Without a `package.json` next to the `.github` folder, `description` in `repository` sets the description of the repository, and `topics` lists its topics, such as `"topics": ["github", "configuration-as-code"]`. The topics of the repository then match `topics` exactly, whatever their order, and a file without `topics` stands for a repository without topics: each one that it doesn't list is removed, so write the existing ones to it first with `--pull`. A topic holds at most 50 lower case letters, digits and dashes, and starts with a letter or a digit, and a repository takes at most 20 topics. With a `package.json`, its `description` and `keywords` set them instead (see [Description and topics](#description-and-topics)), so a file that sets `description` in `repository`, or `topics`, stops the run before any change. `repository` never takes `keywords` or `topics`.

`variables` holds the value of each variable for GitHub Actions, keyed by its name in upper case, as GitHub stores it, and workflows read it as `${{ vars.PACKAGE_REGISTRY }}`. The variables of the repository then match it exactly, and a file without `variables` stands for a repository without variables: each one that it doesn't list is deleted, so write the existing ones to it first with `--pull`. Only the credentials of bots that it doesn't list stay, since `--bots` manages them: on a personal account, each `<NAME>_CLIENT_ID` variable that goes with a `<NAME>_PRIVATE_KEY` secret. Anyone who can read the file sees the values, so keep secrets out of it.

### Description and topics

The `description` and `keywords` of the `package.json` next to the `.github` folder set the description and topics of the repository, which GitHub shows in the About section of its page. Each keyword stands for a topic in lower case, with a dash for each run of spaces, since GitHub only takes lower case letters, digits and dashes: `State machine` stands for `state-machine`.

```json
{
  "name": "setup-github",
  "description": "🐈‍⬛ Sync rulesets, bots and settings of GitHub repositories with JSON files.",
  "keywords": ["github", "rulesets", "configuration-as-code"]
}
```

The description of the repository then matches that of `package.json`, and its topics match the keywords exactly, whatever their order. A `package.json` without `description` or `keywords` stands for a repository without a description or topics: the description and each topic that no keyword stands for are removed, so write the existing ones to it first with `--pull`. A keyword that GitHub can't take as a topic, such as `node.js`, or more than 20 keywords, stop the run before any change. Without a `package.json`, `repository-settings.json` sets the description and topics instead (see [Repository settings](#repository-settings)), and they stay as they are when it's missing too.

## Sync

Each run makes GitHub match the files, in this order:

1. Rulesets: created, or replaced when they differ from their file.
2. Repository settings: applied when they differ from the current ones.
3. Description and topics, when a `package.json` sets them: set from its `description` and `keywords`, when they differ.
4. Rulesets of the repository that have no file: deleted.
5. Classic branch protection rules: deleted.

That way, required checks exist before auto-merge turns on, and no ruleset or classic branch protection rule goes away before its replacement is in place. Before any change, it finds the GitHub App that each `actor_slug` names, and stops when one is missing.

Only the keys that a file sets are compared, so the fields that GitHub adds, such as `id` or `_links`, don't count as differences, and settings that `repository-settings.json` doesn't mention stay as they are. Each ruleset that the repository holds without a file is deleted, including one created on github.com, so describe every ruleset in a file, as `--pull` does. Rulesets inherited from the organization stay as they are. Each classic branch protection rule of the repository is deleted too, since ruleset files can't describe it (see [Rulesets](#rulesets)). Likewise, when `repository-settings.json` exists, each variable of the repository that it doesn't list is deleted, even when it doesn't set `variables`, apart from the credentials of bots, and the variables of the organization stay as they are. In the same way, when `package.json` exists, each topic that none of its keywords stands for is removed, even when it has no `keywords`, and so is the description when it has no `description`. Without it, each topic that `repository-settings.json` doesn't list is removed, even when it doesn't set `topics`. Only `--bots` deletes GitHub Apps and the credentials of bots, since every repository of the owner shares them. Dependabot security updates that are already on aren't turned on again, which would wake a paused Dependabot.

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

The diff compares what a run compares: GitHub's side only keeps the keys that the file sets, in the file's order, and array items pair up whatever their order, so that only what a run would change shows up. Both sides are rendered as indented JSON, so line numbers count lines of that rendering, not of the file. A ruleset to create shows its whole file, and a ruleset to delete shows its content on GitHub, ready to save as a file. A classic branch protection rule to delete shows its content on GitHub, without the links to other endpoints that GitHub adds to it. `repository-settings.json` shows as a whole, with `vulnerability_alerts` and `automated_security_fixes` as `true` or `false`, without `pages` when GitHub Pages is off, with every variable of the repository in `variables`, apart from the credentials of bots that the file doesn't list, and, without a `package.json`, with every topic of the repository in `topics`, so that the variables and topics to delete show as removed lines. With a `package.json`, its `description` and `keywords` show in one diff, from those that `--pull` would write to the file: GitHub's side keeps each keyword whose topic the repository has, as the file spells it, and adds the other topics, so that only the keywords to add or remove show up.

In a terminal, diffs are in the colors of `git diff`, unless the `NO_COLOR` environment variable is set.

With `--bots --dry-run`, a bot to create shows its whole manifest, a bot to create again shows the fields that GitHub returns, from its app to its file, and an app to delete shows those fields as removed lines.

A dry run opens no browser to create or delete an app, and can't tell when GitHub would refuse a change, such as an invalid ruleset, workflow permissions that the organization sets, or GitHub Pages on a plan that lacks it.

## Pull

With `--pull`, `setup-github` makes the files match GitHub instead, and GitHub stays as it is. It turns a setup made on github.com into files, or brings back the changes made there since the last run:

- Rulesets: each ruleset of the repository is written whole to the file that describes it, with the keys and array items of the file first, in its order. A ruleset without a file goes to a new one named after it, such as `.github/rulesets/main.json`, followed by `-2`, `-3`… when that name is taken. A bypass actor that is a GitHub App keeps the `actor_slug` that its file gives it. In a new file, an app that another file names by `actor_slug`, or that the organization installed, is named by its slug, and other apps by their `actor_id`. Each ruleset file whose ruleset the repository doesn't have is deleted. Rulesets inherited from the organization aren't written.
- Repository settings: the settings that `repository-settings.json` sets take GitHub's values, and settings that it doesn't mention stay out of it. When it's missing, it's created with the settings of the example above, along with the description and topics of the repository when there's no `package.json`. It leaves out `pages` when GitHub Pages is off. Its `variables` list every variable of the repository, those that it lists first, apart from the credentials of bots that it doesn't list, and are added to it when the repository has variables. Without a `package.json`, its `topics` likewise list every topic of the repository, those that it lists first, and are added to it when the repository has topics.
- Description and topics, when a `package.json` exists: it takes the description of the repository in `description`, and its `keywords` keep those that stand for a topic of the repository, in their order, followed by the other topics, and lose the others. When it has no `description` or `keywords`, they're added when the repository has a description or topics, in the order of npm's documentation, after `name` and `version`. A `package.json` is never created.

Ruleset files can't describe classic branch protection rules, so `--pull` warns about each one that the repository holds, which a run without `--pull` deletes (see [Rulesets](#rulesets)).

Bot files are never written, so `--pull` doesn't go with `--bots`.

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

A pull only reads, through a client that refuses every request other than `GET`. It still needs admin access to the repository, since GitHub only shows the bypass list of a ruleset to those who can edit it, and the Dependabot settings to admins.

## Repository variables

The workflows of this repository read these variables:

- `BOT_CLIENT_ID`: Client identifier of the `<owner>` GitHub App, stored with its `BOT_PRIVATE_KEY` secret by `setup-github --bots` (see [Bots](#bots)). Without it, Dependabot updates don't merge on their own, "Update Node" doesn't run, and releases use the workflow's token.
- `PACKAGE_REGISTRY`: Address of the registry that releases publish the package to: `https://registry.npmjs.org`. Without it, [releases](CONTRIBUTING.md#automatic-release) are off. Releases also need the `NPM_TOKEN` secret, unless "Publish release" is a trusted publisher of the package (see [Repository setup](CONTRIBUTING.md#repository-setup)).

`.github/repository-settings.json` sets `PACKAGE_REGISTRY` in its [`variables`](#repository-settings): `npm run setup:github` deletes the repository variables that the file doesn't list, apart from the credentials of bots.

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) describes how to set up, test and release this project, and the conventions its code follows.
