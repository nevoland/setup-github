import { readFile, readdir } from "node:fs/promises";

import type {
  BotFile,
  BotManifest,
  RepositorySettings,
  Ruleset,
  RulesetFile,
  Setup,
} from "../types.ts";
import { withoutSchema } from "./withoutSchema.ts";

const SETTING_TYPE_MAP: Record<keyof RepositorySettings, "boolean" | "object"> =
  {
    automated_security_fixes: "boolean",
    pages: "object",
    repository: "object",
    variables: "object",
    vulnerability_alerts: "boolean",
    workflow_permissions: "object",
  };

/**
 * Names that GitHub accepts for a variable, in upper case, as GitHub stores them.
 */
const VARIABLE_NAME_PATTERN = /^(?!GITHUB_)[A-Z_][A-Z0-9_]*$/;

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

function toRepositorySettings({ path, value }: JsonFile): RepositorySettings {
  Object.entries(value).forEach(([key, setting]) => {
    const type = SETTING_TYPE_MAP[key as keyof RepositorySettings];
    if (type === undefined) {
      throw new Error(
        `${path} sets "${key}", which is none of ${Object.keys(SETTING_TYPE_MAP).join(", ")}.`,
      );
    }
    const actualType =
      setting == null || Array.isArray(setting) ? "other" : typeof setting;
    if (actualType !== type) {
      throw new Error(`${path} must set "${key}" to a JSON ${type}.`);
    }
    if (key === "variables") {
      checkVariables(path, setting as object);
    }
  });
  return value as RepositorySettings;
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
 * Reads the setup described in `directory`, without the `$schema` key of each file: `rulesets/*.json` and `repository-settings.json`, both optional, or, with `bots`, only `bots/*.json`, whose folder must exist, since `--bots` deletes the bots that have no file.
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
  const [rulesetFileList = [], settingsFile] = await Promise.all([
    readJsonFolder(`${directory}/rulesets`),
    readJsonFile(`${directory}/repository-settings.json`),
  ]);
  const rulesetList = rulesetFileList.map(toRulesetFile);
  checkUniqueNames(rulesetList);
  return {
    botList: [],
    directory,
    repositorySettings:
      settingsFile === undefined
        ? undefined
        : toRepositorySettings(settingsFile),
    rulesetList,
  };
}
