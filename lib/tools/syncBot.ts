import { readFile } from "node:fs/promises";

import type {
  BotFile,
  CredentialStore,
  GitHub,
  Reporter,
  Target,
} from "../types.ts";
import { alignActual } from "./alignActual.ts";
import { comparableManifest } from "./comparableManifest.ts";
import { createApp } from "./createApp.ts";
import { credentialNames } from "./credentialNames.ts";
import { deleteApp } from "./deleteApp.ts";
import { diffLineList } from "./diffLineList.ts";
import { errorMessage } from "./errorMessage.ts";
import { fetchOwnedApp } from "./fetchOwnedApp.ts";
import { keyRecovery } from "./keyRecovery.ts";
import { manifestFromGitHub } from "./manifestFromGitHub.ts";
import { matches } from "./matches.ts";
import { replacePlaceholders } from "./replacePlaceholders.ts";
import { reportInstallation } from "./reportInstallation.ts";
import { slugify } from "./slugify.ts";
import { storeCredentials } from "./storeCredentials.ts";

export interface BotSync {
  bot: BotFile;
  /**
   * Reports what the sync would do, without creating, deleting or storing anything.
   */
  dryRun?: boolean;
  github: GitHub;
  /**
   * Time between two checks of an app deleted in the browser, in milliseconds.
   */
  interval?: number;
  openBrowser: (address: string) => void;
  /**
   * Path of a private key generated on the app's settings page, to store.
   */
  privateKeyPath?: string;
  reporter: Reporter;
  /**
   * The variables and secrets stored before the sync, as `fetchCredentialStore` returns them.
   */
  store: CredentialStore;
  target: Target;
}

/**
 * Lists the fields whose value differs between two manifests, as `comparableManifest` returns them, those of `expected` first.
 */
function changedFieldList(
  expected: Record<string, unknown>,
  actual: Record<string, unknown>,
): string[] {
  return [
    ...new Set([...Object.keys(expected), ...Object.keys(actual)]),
  ].filter(
    (field) =>
      !matches(expected[field], actual[field]) ||
      !matches(actual[field], expected[field]),
  );
}

/**
 * Makes the GitHub App of a bot match its file, along with its credentials, for `--bots`:
 *
 * - An app that matches its file stays as it is, once its client identifier and private key are stored, or else stores the private key at `privateKeyPath`.
 * - An app that differs from its file on the fields that GitHub returns, as `comparableManifest` keeps them, is deleted in the browser, then created again.
 * - A missing app is created from its manifest in the browser.
 *
 * Creating an app stores its client identifier and private key. A dry run reports each change instead, with the diff from the app to its file. Returns whether the sync stores credentials, or would in a dry run.
 */
export async function syncBot({
  bot,
  dryRun = false,
  github,
  interval,
  openBrowser,
  privateKeyPath,
  reporter,
  store,
  target,
}: BotSync): Promise<boolean> {
  const names = credentialNames(bot.name);
  const credentials = `${names.clientId} and ${names.privateKey}`;
  const manifest = replacePlaceholders(bot.manifest, { owner: target.owner });
  const slug = slugify(manifest.name);
  const recovery = keyRecovery({
    botName: bot.name,
    serverUrl: github.serverUrl,
    slug,
    target,
  });
  const app = await fetchOwnedApp({ github, slug, target });
  const fileFields = comparableManifest(manifest);
  const appFields = app === undefined ? undefined : manifestFromGitHub(app);
  const changedList =
    appFields === undefined ? [] : changedFieldList(fileFields, appFields);
  if (app !== undefined && changedList.length === 0) {
    const found = { appId: app.id, clientId: app.client_id, slug };
    if (privateKeyPath === undefined) {
      if (
        store.variableMap[names.clientId] !== app.client_id ||
        !store.actionsSecretList.includes(names.privateKey) ||
        !store.dependabotSecretList.includes(names.privateKey)
      ) {
        throw new Error(
          `The ${slug} GitHub App of ${bot.path} exists, but its credentials aren't stored in ${target.isOrganization ? `the ${target.owner} organization` : target.fullName}, as ${credentials}. ${recovery}`,
        );
      }
      if (target.isOrganization) {
        await reportInstallation({ app: found, github, reporter, target });
      }
      return false;
    }
    const privateKey = await readFile(privateKeyPath, "utf8");
    if (dryRun) {
      reporter.change(
        `Would store ${credentials} of ${slug} from ${privateKeyPath}`,
      );
    } else {
      await storeCredentials({
        clientId: app.client_id,
        github,
        names,
        privateKey,
        target,
      });
      reporter.change(
        `Stored ${credentials} of ${slug}: delete ${privateKeyPath} now`,
      );
    }
    if (target.isOrganization) {
      await reportInstallation({ app: found, github, reporter, target });
    } else {
      reporter.info(
        `Make sure ${slug} is installed on ${target.fullName}: ${github.serverUrl}/apps/${slug}/installations/new`,
      );
    }
    return true;
  }
  if (privateKeyPath !== undefined) {
    throw new Error(
      app === undefined
        ? `No ${slug} GitHub App found: run setup-github --bots without --private-key to create it from ${bot.path}.`
        : `The ${slug} GitHub App differs from ${bot.path}, so setup-github --bots creates it again, with a new private key: run it without --private-key.`,
    );
  }
  const changing = changedList.join(", ");
  if (dryRun) {
    reporter.change(
      app === undefined
        ? `Would create the ${slug} GitHub App from ${bot.path} in the browser, and store ${credentials}`
        : `Would recreate the ${slug} GitHub App from ${bot.path} in the browser, changing ${changing}, and store ${credentials}`,
      diffLineList(
        appFields === undefined
          ? { after: { label: bot.path, value: manifest } }
          : {
              after: { label: bot.path, value: fileFields },
              before: {
                label: "GitHub",
                value: alignActual(appFields, fileFields, { allKeys: true }),
              },
            },
      ),
    );
    return true;
  }
  if (app !== undefined) {
    await deleteApp({ github, interval, openBrowser, reporter, slug, target });
  }
  const created = await createApp({
    github,
    manifest,
    openBrowser,
    reporter,
    target,
  }).catch((error: unknown) => {
    throw new Error(
      `${errorMessage(error)}\nIf GitHub created the app: ${recovery}`,
      { cause: error },
    );
  });
  await storeCredentials({
    clientId: created.clientId,
    github,
    names,
    privateKey: created.privateKey,
    target,
  }).catch((error: unknown) => {
    throw new Error(`${errorMessage(error)}\n${recovery}`, { cause: error });
  });
  const installation =
    "install it on all repositories in the page that just opened";
  reporter.change(
    app === undefined
      ? `Created ${created.slug} from ${bot.path} and stored ${credentials}: ${installation}`
      : `Recreated ${created.slug} from ${bot.path}, changing ${changing}, and stored ${credentials}: ${installation}`,
  );
  return true;
}
