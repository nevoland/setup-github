import { mkdir, readFile, writeFile } from "node:fs/promises";
import process from "node:process";

type Schema = Record<string, unknown>;

interface Description {
  components: { schemas: Record<string, Schema> };
  paths: Record<string, Record<string, Operation>>;
}

interface Operation {
  operationId?: string;
  requestBody?: { content?: Record<string, { schema?: Schema }> };
}

const DESCRIPTION_URL =
  "https://raw.githubusercontent.com/github/rest-api-description/main/descriptions/api.github.com/api.github.com.json";
const DRAFT = "http://json-schema.org/draft-07/schema#";
const OUTPUT_DIRECTORY = "schemas";
// Keywords of OpenAPI that JSON Schema doesn't know
const OPENAPI_KEYWORD_LIST = [
  "discriminator",
  "example",
  "externalDocs",
  "xml",
];

const SCHEMA_PROPERTY: Schema = {
  description:
    "Address of this file's JSON Schema, for editors: setup-github removes it before sending the file to GitHub.",
  type: "string",
};

async function loadDescription(source: string): Promise<Description> {
  if (!/^https?:/.test(source)) {
    return JSON.parse(await readFile(source, "utf8")) as Description;
  }
  const response = await fetch(source);
  if (!response.ok) {
    throw new Error(`Fetching ${source} failed (HTTP ${response.status})`);
  }
  return (await response.json()) as Description;
}

/**
 * Inlines the references of a schema of the description and turns its OpenAPI keywords into JSON Schema: `nullable` becomes a `null` type, and the keywords JSON Schema doesn't know are dropped.
 */
function toJsonSchema(
  schema: unknown,
  description: Description,
  referenceList: readonly string[] = [],
): unknown {
  if (Array.isArray(schema)) {
    return schema.map((item) => toJsonSchema(item, description, referenceList));
  }
  if (typeof schema !== "object" || schema == null) {
    return schema;
  }
  const { $ref: reference, nullable, ...rest } = schema as Schema;
  if (typeof reference === "string") {
    if (referenceList.includes(reference)) {
      throw new Error(`Circular reference: ${reference}`);
    }
    const name = reference.replace("#/components/schemas/", "");
    const target = description.components.schemas[name];
    if (target === undefined) {
      throw new Error(`Unknown reference: ${reference}`);
    }
    return toJsonSchema(target, description, [...referenceList, reference]);
  }
  const converted = Object.fromEntries(
    Object.entries(rest)
      .filter(
        ([key]) => !key.startsWith("x-") && !OPENAPI_KEYWORD_LIST.includes(key),
      )
      .map(([key, value]) => [
        key,
        key === "properties"
          ? Object.fromEntries(
              Object.entries(value as Schema).map(([name, property]) => [
                name,
                toJsonSchema(property, description, referenceList),
              ]),
            )
          : toJsonSchema(value, description, referenceList),
      ]),
  );
  if (nullable !== true) {
    return converted;
  }
  if (typeof converted.type === "string") {
    return {
      ...converted,
      ...(Array.isArray(converted.enum)
        ? { enum: [...converted.enum, null] }
        : {}),
      type: [converted.type, "null"],
    };
  }
  return { anyOf: [converted, { type: "null" }] };
}

function requestBody(description: Description, operationId: string): Schema {
  const operation = Object.values(description.paths)
    .flatMap((pathItem) => Object.values(pathItem))
    .find((item) => item.operationId === operationId);
  const schema = operation?.requestBody?.content?.["application/json"]?.schema;
  if (schema === undefined) {
    throw new Error(`No JSON request body found for ${operationId}`);
  }
  return toJsonSchema(schema, description) as Schema;
}

function component(description: Description, name: string): Schema {
  return toJsonSchema(
    { $ref: `#/components/schemas/${name}` },
    description,
  ) as Schema;
}

function rulesetSchema(description: Description): Schema {
  const body = requestBody(description, "repos/create-repo-ruleset");
  const properties = body.properties as Record<string, Schema>;
  const bypassActors = properties.bypass_actors as Schema;
  const actor = bypassActors.items as Schema;
  const actorProperties = actor.properties as Record<string, Schema>;
  const app: Schema = {
    additionalProperties: false,
    description:
      "A GitHub App named by its slug, whose identifier setup-github fills in.",
    properties: {
      actor_slug: {
        description:
          "Slug of the GitHub App, which may hold the `{owner}` placeholder, such as `{owner}`: setup-github replaces it with the `actor_id` of the app.",
        type: "string",
      },
      actor_type: { const: "Integration" },
      bypass_mode: actorProperties.bypass_mode,
    },
    required: ["actor_slug"],
    type: "object",
  };
  return {
    $schema: DRAFT,
    ...body,
    description:
      "A ruleset of the repository, synced by setup-github: the request body of GitHub's endpoint that creates a repository ruleset, whose bypass actors may name a GitHub App by its slug.",
    properties: {
      $schema: SCHEMA_PROPERTY,
      ...properties,
      bypass_actors: { ...bypassActors, items: { anyOf: [actor, app] } },
    },
    title: "setup-github ruleset",
  };
}

function repositorySettingsSchema(description: Description): Schema {
  const variable = requestBody(description, "actions/create-repo-variable");
  const variableProperties = variable.properties as Record<string, Schema>;
  const repository = requestBody(description, "repos/update");
  return {
    $schema: DRAFT,
    additionalProperties: false,
    description:
      "Settings of the repository, synced by setup-github: each key holds the request body of a GitHub endpoint, and settings that the file doesn't mention stay as they are, apart from the variables and topics of the repository, which match `variables` and `topics` even when the file leaves them out.",
    properties: {
      $schema: SCHEMA_PROPERTY,
      automated_security_fixes: {
        description:
          "Turns Dependabot security updates on or off. Once on, they aren't turned on again, which would wake a paused Dependabot.",
        type: "boolean",
      },
      pages: {
        anyOf: [
          requestBody(description, "repos/create-pages-site"),
          requestBody(description, "repos/update-information-about-pages-site"),
        ],
        description:
          "Turns GitHub Pages on, or updates its settings: the request body of `POST /repos/{owner}/{repo}/pages` or `PUT /repos/{owner}/{repo}/pages`.",
      },
      repository: {
        ...repository,
        description:
          "Settings of the repository: the request body of `PATCH /repos/{owner}/{repo}`. When a `package.json` sits next to the `.github` folder, its `description` sets the description of the repository instead, so `description` can't be set here. The topics go in `topics`.",
        properties: {
          ...(repository.properties as Record<string, Schema>),
          // Refused, rather than left out, since the request body takes other keys
          keywords: false,
          topics: false,
        },
      },
      topics: {
        description:
          "Topics of the repository, which match them exactly, whatever their order, and none when the file leaves out `topics`, set with `PUT /repos/{owner}/{repo}/topics`. When a `package.json` sits next to the `.github` folder, its `keywords` set the topics instead, so `topics` can't be set here.",
        items: {
          description:
            "A topic: at most 50 lower case letters, digits and dashes, starting with a letter or a digit.",
          pattern: "^[a-z0-9][a-z0-9-]{0,49}$",
          type: "string",
        },
        maxItems: 20,
        type: "array",
        uniqueItems: true,
      },
      variables: {
        additionalProperties: variableProperties.value,
        description:
          "Variables of the repository for GitHub Actions, each with its value, keyed by its name in upper case, such as `PACKAGE_REGISTRY`, which the variables of the repository match exactly: each one is created with `POST /repos/{owner}/{repo}/actions/variables` when missing, or updated with `PATCH /repos/{owner}/{repo}/actions/variables/{name}` when its value differs, and each other variable is deleted with `DELETE /repos/{owner}/{repo}/actions/variables/{name}`, even when the file leaves out `variables`, apart from the credentials of bots that `setup-github --bots` manages. Anyone who can read the file sees their values, so keep secrets out of it.",
        propertyNames: {
          description:
            "Name of the variable: upper case letters, digits and underscores, starting with neither a digit nor `GITHUB_`.",
          pattern: "^(?!GITHUB_)[A-Z_][A-Z0-9_]*$",
        },
        type: "object",
      },
      vulnerability_alerts: {
        description: "Turns Dependabot alerts on or off.",
        type: "boolean",
      },
      workflow_permissions: {
        ...requestBody(
          description,
          "actions/set-github-actions-default-workflow-permissions-repository",
        ),
        description:
          "Permissions of the default workflow token: the request body of `PUT /repos/{owner}/{repo}/actions/permissions/workflow`.",
      },
    },
    title: "setup-github repository settings",
    type: "object",
  };
}

function botSchema(description: Description): Schema {
  const permissions = component(description, "app-permissions");
  const url: Schema = { format: "uri", type: "string" };
  return {
    $schema: DRAFT,
    additionalProperties: false,
    description:
      "A bot of the owner, synced by setup-github --bots: the manifest of the GitHub App that setup-github creates when it's missing, and creates again when it differs from the file. Its strings may hold the `{owner}` placeholder, and setup-github sets its `redirect_url`.",
    properties: {
      $schema: SCHEMA_PROPERTY,
      callback_urls: {
        description:
          "Addresses to send users to after they authorize the app, at most 10.",
        items: url,
        maxItems: 10,
        type: "array",
      },
      default_events: {
        description:
          "Webhook events the app subscribes to, such as `pull_request`.",
        items: { type: "string" },
        type: "array",
      },
      default_permissions: {
        ...permissions,
        description:
          "Permissions of the app: the name of each permission with its access level.",
      },
      description: {
        description: "Description of the app, shown on its page.",
        type: "string",
      },
      hook_attributes: {
        additionalProperties: false,
        description:
          "Webhook of the app. GitHub requires its `url` even when `active` is false.",
        properties: {
          active: {
            default: true,
            description: "Whether GitHub sends webhook events.",
            type: "boolean",
          },
          url: { ...url, description: "Address that receives the events." },
        },
        required: ["url"],
        type: "object",
      },
      name: {
        description:
          "Name of the app, unique across GitHub, such as `{owner}`. Its slug is the name in lower case with dashes.",
        type: "string",
      },
      public: {
        description:
          "Whether any account can install the app, rather than only its owner.",
        type: "boolean",
      },
      request_oauth_on_install: {
        description: "Whether to ask users to authorize the app on install.",
        type: "boolean",
      },
      setup_on_update: {
        description: "Whether to send users to `setup_url` after updates.",
        type: "boolean",
      },
      setup_url: {
        ...url,
        description:
          "Address to send users to after they install the app, for more setup.",
      },
      url: { ...url, description: "Homepage of the app." },
    },
    required: ["name", "url"],
    title: "setup-github bot",
    type: "object",
  };
}

async function writeSchema(name: string, schema: Schema): Promise<void> {
  const path = `${OUTPUT_DIRECTORY}/${name}.json`;
  await writeFile(path, `${JSON.stringify(schema, null, 2)}\n`);
  process.stdout.write(`Wrote ${path}\n`);
}

/**
 * Writes the JSON Schemas of the files that setup-github reads, from GitHub's OpenAPI description, fetched from the `github/rest-api-description` repository or read from the path given as argument.
 */
async function buildSchemas(): Promise<void> {
  const description = await loadDescription(process.argv[2] ?? DESCRIPTION_URL);
  await mkdir(OUTPUT_DIRECTORY, { recursive: true });
  await writeSchema("ruleset", rulesetSchema(description));
  await writeSchema("bot", botSchema(description));
  await writeSchema(
    "repository-settings",
    repositorySettingsSchema(description),
  );
}

try {
  await buildSchemas();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
