import { readFile, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";

import type {
  BotFile,
  BotManifest,
  PackageFile,
  PackageManifest,
  RepositorySettings,
  Ruleset,
  RulesetFile,
  Setup,
} from "../types.ts";
import { topicFromKeyword } from "./topicFromKeyword.ts";
import { withoutSchema } from "./withoutSchema.ts";

const SETTING_TYPE_MAP: Record<
  keyof RepositorySettings,
  "array" | "boolean" | "object"
> = {
  automated_security_fixes: "boolean",
  pages: "object",
  repository: "object",
  topics: "array",
  variables: "object",
  vulnerability_alerts: "boolean",
  workflow_permissions: "object",
};

/**
 * Names that GitHub accepts for a variable, in upper case, as GitHub stores them.
 */
const VARIABLE_NAME_PATTERN = /^(?!GITHUB_)[A-Z_][A-Z0-9_]*$/;

/**
 * Topics that GitHub accepts: at most 50 lower case letters, digits and dashes, starting with a letter or a digit.
 */
const TOPIC_PATTERN = /^[a-z0-9][a-z0-9-]{0,49}$/;

/**
 * Number of topics that a GitHub repository takes at most.
 */
const TOPIC_COUNT_LIMIT = 20;

interface JsonFile {
  name: string;
  path: string;
  value: Record<string, unknown>;
}

function orUndefinedWhenMissing(error: unknown): undefined {
  if ((error as { code?: unknown }).code === "ENOENT") {
    return undefined;
  }
  throw error;
}

function parseJson(text: string, path: string): Record<string, unknown> {
  const value: unknown = (() => {
    try {
      return JSON.parse(text);
    } catch (error) {
      throw new Error(`${path}: ${(error as Error).message}`, { cause: error });
    }
  })();
  if (typeof value !== "object" || value == null || Array.isArray(value)) {
    throw new Error(`${path} must hold a JSON object.`);
  }
  return withoutSchema(value as Record<string, unknown>);
}

async function readJsonFile(path: string): Promise<JsonFile | undefined> {
  const text = await readFile(path, "utf8").catch(orUndefinedWhenMissing);
  if (text === undefined) {
    return undefined;
  }
  const name = path.slice(path.lastIndexOf("/") + 1).replace(/\.json$/, "");
  return { name, path, value: parseJson(text, path) };
}

/**
 * Reads the JSON files of a folder, in the order of their names, or returns `undefined` when the folder doesn't exist.
 */
async function readJsonFolder(path: string): Promise<JsonFile[] | undefined> {
  const nameList = await readdir(path).catch(orUndefinedWhenMissing);
  if (nameList === undefined) {
    return undefined;
  }
  const fileList = await Promise.all(
    nameList
      .filter((name) => name.endsWith(".json"))
      .sort()
      .map((name) => readJsonFile(`${path}/${name}`)),
  );
  return fileList.filter((file) => file !== undefined);
}

function toRulesetFile({ path, value }: JsonFile): RulesetFile {
  if (typeof value.name !== "string" || value.name === "") {
    throw new Error(`${path} must set the name of the ruleset.`);
  }
  if (
    value.bypass_actors !== undefined &&
    (!Array.isArray(value.bypass_actors) ||
      value.bypass_actors.some(
        (actor) =>
          typeof actor !== "object" ||
          actor == null ||
          ("actor_slug" in actor && typeof actor.actor_slug !== "string"),
      ))
  ) {
    throw new Error(
      `${path} must list objects in bypass_actors, whose "actor_slug" is the slug of a GitHub App.`,
    );
  }
  return { path, ruleset: value as Ruleset };
}

function toBotFile({ name, path, value }: JsonFile): BotFile {
  if (typeof value.name !== "string" || value.name === "") {
    throw new Error(`${path} must set the name of the GitHub App.`);
  }
  return { manifest: value as BotManifest, name, path };
}

function checkVariables(path: string, variables: object): void {
  Object.entries(variables).forEach(([name, value]) => {
    if (!VARIABLE_NAME_PATTERN.test(name)) {
      throw new Error(
        `${path} sets the "${name}" variable, whose name must only hold upper case letters, digits and underscores, and start with neither a digit nor GITHUB_.`,
      );
    }
    if (typeof value !== "string") {
      throw new Error(`${path} must set the "${name}" variable to a string.`);
    }
  });
}

/**
 * Checks that `repository` leaves the topics to `topics`, or to `package.json` when `packagePath` is set, which also sets the description.
 */
function checkRepository(
  path: string,
  repository: object,
  packagePath: string | undefined,
): void {
  const topicKey = Object.keys(repository).find(
    (key) => key === "keywords" || key === "topics",
  );
  if (topicKey !== undefined) {
    throw new Error(
      packagePath === undefined
        ? `${path} sets "${topicKey}" in "repository": list the topics in "topics" instead.`
        : `${path} sets "${topicKey}" in "repository", which ${packagePath} sets instead, in "keywords".`,
    );
  }
  if (packagePath !== undefined && Object.hasOwn(repository, "description")) {
    throw new Error(
      `${path} sets "description" in "repository", which ${packagePath} sets instead, in "description".`,
    );
  }
}

/**
 * Checks that `topicList` holds at most 20 distinct topics that GitHub takes as they are, unless `packagePath` is set, whose keywords set the topics instead.
 */
function checkTopics(
  path: string,
  topicList: unknown[],
  packagePath: string | undefined,
): void {
  if (packagePath !== undefined) {
    throw new Error(
      `${path} sets "topics", which ${packagePath} sets instead, in "keywords".`,
    );
  }
  const invalid = topicList.find(
    (topic) => typeof topic !== "string" || !TOPIC_PATTERN.test(topic),
  );
  if (invalid !== undefined) {
    throw new Error(
      `${path} lists ${JSON.stringify(invalid)} in "topics", which GitHub can't take as a topic: a topic holds at most 50 lower case letters, digits and dashes, and starts with a letter or a digit.`,
    );
  }
  const repeated = topicList.find(
    (topic, index) => topicList.indexOf(topic) !== index,
  );
  if (repeated !== undefined) {
    throw new Error(`${path} lists the "${repeated}" topic twice.`);
  }
  if (topicList.length > TOPIC_COUNT_LIMIT) {
    throw new Error(
      `${path} lists ${topicList.length} topics, while a GitHub repository takes at most ${TOPIC_COUNT_LIMIT}.`,
    );
  }
}

/**
 * Returns the settings of a `repository-settings.json` file, once checked. `packagePath` is the path of the `package.json` next to its folder, if any, which sets the description and topics instead.
 */
function toRepositorySettings(
  { path, value }: JsonFile,
  packagePath: string | undefined,
): RepositorySettings {
  Object.entries(value).forEach(([key, setting]) => {
    const type = SETTING_TYPE_MAP[key as keyof RepositorySettings];
    if (type === undefined) {
      throw new Error(
        `${path} sets "${key}", which is none of ${Object.keys(SETTING_TYPE_MAP).join(", ")}.`,
      );
    }
    const actualType = Array.isArray(setting)
      ? "array"
      : setting == null
        ? "other"
        : typeof setting;
    if (actualType !== type) {
      throw new Error(`${path} must set "${key}" to a JSON ${type}.`);
    }
    if (key === "variables") {
      checkVariables(path, setting as object);
    }
    if (key === "repository") {
      checkRepository(path, setting as object, packagePath);
    }
    if (key === "topics") {
      checkTopics(path, setting as unknown[], packagePath);
    }
  });
  return value as RepositorySettings;
}

function toPackageFile({ path, value }: JsonFile): PackageFile {
  const { description = "", keywords = [] } = value;
  if (typeof description !== "string") {
    throw new Error(`${path} must set its description to a string.`);
  }
  if (
    !Array.isArray(keywords) ||
    keywords.some((keyword) => typeof keyword !== "string")
  ) {
    throw new Error(`${path} must list its keywords as strings.`);
  }
  const topicList = (keywords as string[]).map(topicFromKeyword);
  const invalidIndex = topicList.findIndex(
    (topic) => !TOPIC_PATTERN.test(topic),
  );
  if (invalidIndex !== -1) {
    throw new Error(
      `${path} lists the "${keywords[invalidIndex]}" keyword, which GitHub can't take as a topic, even in lower case with dashes for spaces: a topic holds at most 50 lower case letters, digits and dashes, and starts with a letter or a digit.`,
    );
  }
  const topicCount = new Set(topicList).size;
  if (topicCount > TOPIC_COUNT_LIMIT) {
    throw new Error(
      `${path} lists ${topicCount} keywords, while a GitHub repository takes at most ${TOPIC_COUNT_LIMIT} topics.`,
    );
  }
  return { manifest: value as PackageManifest, path };
}

function checkUniqueNames(rulesetList: RulesetFile[]): void {
  rulesetList.forEach(({ path, ruleset }, index) => {
    const other = rulesetList.find(
      (item, otherIndex) =>
        otherIndex < index && item.ruleset.name === ruleset.name,
    );
    if (other !== undefined) {
      throw new Error(
        `${path} and ${other.path} both describe the ${ruleset.name} ruleset.`,
      );
    }
  });
}

/**
 * Reads the setup described in `directory`, without the `$schema` key of each file: `rulesets/*.json` and `repository-settings.json`, both optional, along with the `package.json` of the folder that holds `directory`, also optional, whose description must be a string, and whose keywords must stand for at most 20 GitHub topics, as `topicFromKeyword` turns them into topics. `repository-settings.json` lists the topics in `topics`, and its `repository` settings can't set them. When `package.json` exists, it sets the description and topics instead, so `repository-settings.json` can't set `topics`, nor `description` in `repository`. With `bots`, it only reads `bots/*.json`, whose folder must exist, since `--bots` deletes the bots that have no file.
 */
export async function readSetup(
  directory = ".github",
  { bots = false }: { bots?: boolean } = {},
): Promise<Setup> {
  if (bots) {
    const botFileList = await readJsonFolder(`${directory}/bots`);
    if (botFileList === undefined) {
      throw new Error(
        `${directory}/bots doesn't exist: create it with a file per bot, since --bots deletes the bots that have none.`,
      );
    }
    return {
      botList: botFileList.map(toBotFile),
      directory,
      repositorySettings: undefined,
      rulesetList: [],
    };
  }
  const [rulesetFileList = [], settingsFile, packageJsonFile] =
    await Promise.all([
      readJsonFolder(`${directory}/rulesets`),
      readJsonFile(`${directory}/repository-settings.json`),
      readJsonFile(join(dirname(directory), "package.json")),
    ]);
  const rulesetList = rulesetFileList.map(toRulesetFile);
  checkUniqueNames(rulesetList);
  return {
    botList: [],
    directory,
    packageFile:
      packageJsonFile === undefined
        ? undefined
        : toPackageFile(packageJsonFile),
    repositorySettings:
      settingsFile === undefined
        ? undefined
        : toRepositorySettings(settingsFile, packageJsonFile?.path),
    rulesetList,
  };
}
