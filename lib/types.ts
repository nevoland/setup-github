/**
 * A bypass actor of a ruleset file: GitHub's format, in which a GitHub App may be named by its slug instead of its identifier, such as `{ "actor_slug": "{owner}", "actor_type": "Integration", "bypass_mode": "exempt" }`.
 */
export interface BypassActor {
  actor_id?: number | null;
  /**
   * Slug of a GitHub App, which may hold the `{owner}` placeholder, replaced by the app's `actor_id` before the ruleset goes to GitHub.
   */
  actor_slug?: string;
  actor_type?: string;
  bypass_mode?: string;
}

/**
 * The content of a ruleset file: the request body of GitHub's endpoint that creates a repository ruleset, whose bypass actors may name GitHub Apps by their slug.
 */
export interface Ruleset {
  [name: string]: unknown;
  bypass_actors?: BypassActor[];
  name: string;
}

export interface RulesetFile {
  path: string;
  ruleset: Ruleset;
}

/**
 * A ruleset as GitHub returns it, with fields that a ruleset file leaves out, such as `id` or `_links`.
 */
export interface GitHubRuleset {
  [name: string]: unknown;
  id: number;
  name: string;
}

/**
 * A classic branch protection rule of the repository, which ruleset files can't describe, with the branch it protects.
 */
export interface BranchProtection {
  branch: string;
  /**
   * The rule as GitHub returns it, such as `{ "enforce_admins": { "enabled": true, "url": "…" } }`.
   */
  rule: Record<string, unknown>;
}

/**
 * The content of a bot file: a GitHub App manifest, whose strings may hold the `{owner}` placeholder.
 */
export interface BotManifest {
  [name: string]: unknown;
  name: string;
}

export interface BotFile {
  manifest: BotManifest;
  /**
   * File name without its extension, such as `bot` for `.github/bots/bot.json`.
   */
  name: string;
  path: string;
}

/**
 * The content of `.github/repository-settings.json`: each key holds the request body of a GitHub endpoint.
 */
export interface RepositorySettings {
  automated_security_fixes?: boolean;
  pages?: Record<string, unknown>;
  repository?: Record<string, unknown>;
  /**
   * Topics of the repository, such as `["cli", "github"]`, unless `package.json` sets them in its keywords. In the file, a missing `topics` stands for no topics.
   */
  topics?: string[];
  /**
   * Value of each variable of the repository for GitHub Actions, keyed by name, such as `{ "PACKAGE_REGISTRY": "https://registry.npmjs.org" }`. In the file, a missing `variables` stands for no variables.
   */
  variables?: Record<string, string>;
  vulnerability_alerts?: boolean;
  workflow_permissions?: Record<string, unknown>;
}

/**
 * The content of `package.json`, whose `description` and `keywords` stand for the description and topics of the repository.
 */
export interface PackageManifest {
  [name: string]: unknown;
  description?: string;
  keywords?: string[];
}

export interface PackageFile {
  manifest: PackageManifest;
  path: string;
}

/**
 * The description and topics of a repository, which GitHub shows in the About section of its page.
 */
export interface RepositoryAbout {
  /**
   * Empty when the repository has no description.
   */
  description: string;
  topicList: string[];
}

/**
 * The files of the `.github` folder that a run reads: the bot files for `--bots`, or else the rulesets and the repository settings, along with the `package.json` next to the folder.
 */
export interface Setup {
  botList: BotFile[];
  directory: string;
  /**
   * The `package.json` of the folder that holds `directory`, whose description and keywords stand for the description and topics of the repository, missing when there is none, and for `--bots`.
   */
  packageFile?: PackageFile;
  repositorySettings?: RepositorySettings;
  rulesetList: RulesetFile[];
}

export interface Context {
  apiUrl: string;
  /**
   * The repository to sync, as `owner/name`.
   */
  repository: string;
  serverUrl: string;
  token: string;
}

export interface Target {
  fullName: string;
  isOrganization: boolean;
  owner: string;
}

/**
 * What a run and a pull work with, once `syncRepository` has read the files and checked the access to the repository.
 */
export interface Session {
  /**
   * Reports each change without making it.
   */
  dryRun: boolean;
  github: GitHub;
  /**
   * The repository as GitHub returns it.
   */
  repository: Record<string, unknown>;
  reporter: Reporter;
  setup: Setup;
  target: Target;
}

/**
 * A GitHub App found on GitHub.
 */
export interface App {
  appId: number;
  clientId: string;
  slug: string;
}

export interface NewApp extends App {
  privateKey: string;
}

/**
 * A GitHub App as GitHub returns it, with the only fields of its manifest that GitHub returns: `name`, `description`, `external_url` for `url`, `permissions` for `default_permissions` and `events` for `default_events`.
 */
export interface GitHubApp {
  client_id: string;
  description?: string | null;
  events?: string[];
  external_url?: string | null;
  id: number;
  name: string;
  owner?: { login?: string } | null;
  permissions?: Record<string, string>;
  slug: string;
}

/**
 * The names of the variables and secrets of the organization, or else of the repository, where the credentials of bots are stored.
 */
export interface CredentialStore {
  /**
   * Names of the secrets for Actions.
   */
  actionsSecretList: string[];
  /**
   * Names of the secrets for Dependabot.
   */
  dependabotSecretList: string[];
  /**
   * Value of each variable for Actions, keyed by name.
   */
  variableMap: Record<string, string>;
}

export interface Reporter {
  /**
   * Reports a change made on GitHub, or one that a dry run would make, followed by the lines of its diff, if any.
   */
  change(line: string, diffLineList?: readonly string[]): void;
  info(line: string): void;
  warn(line: string): void;
}

export interface Attempt<Data> {
  data: Data | undefined;
  /**
   * GitHub's error message, empty when the request succeeded.
   */
  error: string;
  ok: boolean;
  status: number;
}

export interface RequestOptions {
  /**
   * Sends the request without the token.
   */
  anonymous?: boolean;
}

/**
 * A client of GitHub's REST endpoints, whose paths are relative to its `apiUrl`, such as `repos/owner/name/rulesets`.
 */
export interface GitHub {
  apiUrl: string;
  /**
   * Sends a request and returns its outcome, even when it fails.
   */
  attempt<Data = unknown>(
    method: string,
    path: string,
    body?: unknown,
    options?: RequestOptions,
  ): Promise<Attempt<Data>>;
  /**
   * Sends a request and returns the data of its response, or throws GitHub's error message.
   */
  request<Data = unknown>(
    method: string,
    path: string,
    body?: unknown,
    options?: RequestOptions,
  ): Promise<Data>;
  /**
   * Returns the items of every page of a list, picked from each page by `pick` when the list is a property of the response.
   */
  requestAll<Item>(path: string, pick?: (page: any) => Item[]): Promise<Item[]>;
  serverUrl: string;
}
