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
    vulnerability_alerts: "boolean",
    workflow_permissions: "object",
  };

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

async function readJsonFolder(path: string): Promise<JsonFile[]> {
  const nameList = (await readdir(path).catch(orUndefinedWhenMissing)) ?? [];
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
          ("bot" in actor && typeof actor.bot !== "string"),
      ))
  ) {
    throw new Error(
      `${path} must list objects in bypass_actors, whose "bot" names a file of .github/bots.`,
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
 * Reads the setup described in `directory`: `rulesets/*.json`, `bots/*.json` and `repository-settings.json`, each optional, without their `$schema` key.
 */
export async function readSetup(directory = ".github"): Promise<Setup> {
  const [rulesetFileList, botFileList, settingsFile] = await Promise.all([
    readJsonFolder(`${directory}/rulesets`),
    readJsonFolder(`${directory}/bots`),
    readJsonFile(`${directory}/repository-settings.json`),
  ]);
  const rulesetList = rulesetFileList.map(toRulesetFile);
  checkUniqueNames(rulesetList);
  return {
    botList: botFileList.map(toBotFile),
    directory,
    repositorySettings:
      settingsFile === undefined
        ? undefined
        : toRepositorySettings(settingsFile),
    rulesetList,
  };
}
