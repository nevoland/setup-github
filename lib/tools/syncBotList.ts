import type { GitHub, GitHubApp, Reporter, Session, Target } from "../types.ts";
import { credentialNames } from "./credentialNames.ts";
import { deleteApp } from "./deleteApp.ts";
import { deleteCredentials } from "./deleteCredentials.ts";
import { diffLineList } from "./diffLineList.ts";
import { fetchCredentialStore } from "./fetchCredentialStore.ts";
import { fetchOwnedApp } from "./fetchOwnedApp.ts";
import { manifestFromGitHub } from "./manifestFromGitHub.ts";
import { mapInSequence } from "./mapInSequence.ts";
import { replacePlaceholders } from "./replacePlaceholders.ts";
import { slugify } from "./slugify.ts";
import { syncBot } from "./syncBot.ts";

const CLIENT_ID_SUFFIX = "_CLIENT_ID";
const PRIVATE_KEY_SUFFIX = "_PRIVATE_KEY";

export interface BotListSync extends Session {
  /**
   * Time between two checks of an app deleted in the browser, in milliseconds.
   */
  interval?: number;
  openBrowser: (address: string) => void;
  /**
   * Private key file of each bot, keyed by bot file name, to store.
   */
  privateKeyMap: Record<string, string>;
}

interface Credentials {
  clientId: string;
  privateKey: string;
}

interface AppDeletion {
  app: GitHubApp;
  dryRun: boolean;
  github: GitHub;
  interval?: number;
  /**
   * Credentials of the app, deleted along with it, if any.
   */
  names?: Credentials;
  openBrowser: (address: string) => void;
  /**
   * Why the app goes, ending the line that reports it.
   */
  reason: string;
  reporter: Reporter;
  target: Target;
}

/**
 * Returns the GitHub App of the organization whose client identifier is `clientId`, found through the installations of the organization, or `undefined` when there is none, as on a personal account, whose apps can't be listed.
 */
async function findAppByClientId({
  clientId,
  github,
  target,
}: {
  clientId: string;
  github: GitHub;
  target: Target;
}): Promise<GitHubApp | undefined> {
  if (!target.isOrganization) {
    return undefined;
  }
  const installationList = await github.requestAll<{
    app_slug: string;
    client_id: string;
  }>(
    `orgs/${target.owner}/installations`,
    (page: { installations: { app_slug: string; client_id: string }[] }) =>
      page.installations,
  );
  const installation = installationList.find(
    ({ client_id }) => client_id === clientId,
  );
  if (installation === undefined) {
    return undefined;
  }
  const app = await fetchOwnedApp({
    github,
    slug: installation.app_slug,
    target,
  });
  return app?.client_id === clientId ? app : undefined;
}

/**
 * Has the user delete a GitHub App in the browser, then deletes its credentials, if any, and reports it. A dry run reports it, with the app's fields as removed lines, instead.
 */
async function deleteBotApp({
  app,
  dryRun,
  github,
  interval,
  names,
  openBrowser,
  reason,
  reporter,
  target,
}: AppDeletion): Promise<void> {
  const credentials =
    names === undefined
      ? ""
      : `, with ${names.clientId} and ${names.privateKey}`;
  if (dryRun) {
    reporter.change(
      `Would delete the ${app.slug} GitHub App in the browser${credentials}, ${reason}`,
      diffLineList({
        before: { label: "GitHub", value: manifestFromGitHub(app) },
      }),
    );
    return;
  }
  await deleteApp({
    github,
    interval,
    openBrowser,
    reporter,
    slug: app.slug,
    target,
  });
  if (names !== undefined) {
    await deleteCredentials({ github, names, target });
  }
  reporter.change(
    `Deleted the ${app.slug} GitHub App${credentials}, ${reason}`,
  );
}

/**
 * Makes the GitHub Apps of the owner match the bot files, its full list of bots, for `--bots`:
 *
 * - Syncs each bot as `syncBot` does, which creates its app when missing, creates it again when it differs from its file, and stores its credentials.
 * - Deletes the app whose credentials a bot held before, once they are replaced, unless a file describes it, as when the name of the bot changed.
 * - Deletes each `<NAME>_CLIENT_ID` variable and `<NAME>_PRIVATE_KEY` secret that no file names, whose client identifier is that of a GitHub App of the organization, along with that app, unless a file describes it. On a personal account, whose apps can't be listed, it only reports them.
 *
 * In an organization, the credentials are those of the organization, which needs the `admin:org` scope. A dry run reports each change instead.
 */
export async function syncBotList({
  dryRun,
  github,
  interval,
  openBrowser,
  privateKeyMap,
  reporter,
  setup,
  target,
}: BotListSync): Promise<void> {
  if (target.isOrganization) {
    const access = await github.attempt(
      "GET",
      `orgs/${target.owner}/actions/variables`,
    );
    if (!access.ok) {
      throw new Error(
        `Syncing the bots of ${target.owner} needs the admin:org scope, to manage its variables and secrets: ${access.error}`,
      );
    }
  }
  const store = await fetchCredentialStore({ github, target });
  const folder = `${setup.directory}/bots`;
  const describedSlugList = setup.botList.map(({ manifest }) =>
    slugify(replacePlaceholders(manifest.name, { owner: target.owner })),
  );
  const deletion = { dryRun, github, interval, openBrowser, reporter, target };
  await mapInSequence(setup.botList, async (bot) => {
    const replaced = await syncBot({
      bot,
      dryRun,
      github,
      interval,
      openBrowser,
      privateKeyPath: privateKeyMap[bot.name],
      reporter,
      store,
      target,
    });
    const names = credentialNames(bot.name);
    const previousClientId = store.variableMap[names.clientId];
    if (!replaced || previousClientId === undefined) {
      return;
    }
    const previous = await findAppByClientId({
      clientId: previousClientId,
      github,
      target,
    });
    if (previous !== undefined && !describedSlugList.includes(previous.slug)) {
      await deleteBotApp({
        ...deletion,
        app: previous,
        reason: `whose credentials ${names.clientId} and ${names.privateKey} held, since no file of ${folder} describes it`,
      });
    }
  });
  const nameList = setup.botList.map(({ name }) => credentialNames(name));
  const absentList = Object.entries(store.variableMap).flatMap(
    ([variable, clientId]) => {
      const names = {
        clientId: variable,
        privateKey: `${variable.slice(0, -CLIENT_ID_SUFFIX.length)}${PRIVATE_KEY_SUFFIX}`,
      };
      return variable.endsWith(CLIENT_ID_SUFFIX) &&
        store.actionsSecretList.includes(names.privateKey) &&
        !nameList.some((botNames) => botNames.clientId === variable)
        ? [{ clientId, names }]
        : [];
    },
  );
  await mapInSequence(absentList, async ({ clientId, names }) => {
    const credentials = `${names.clientId} and ${names.privateKey}`;
    if (!target.isOrganization) {
      reporter.info(
        `${folder} has no file for ${credentials}: delete them, along with their GitHub App at ${github.serverUrl}/settings/apps once no repository uses it`,
      );
      return;
    }
    const app = await findAppByClientId({ clientId, github, target });
    if (app === undefined) {
      return;
    }
    const reason = `since ${folder} has no file for them`;
    if (!describedSlugList.includes(app.slug)) {
      await deleteBotApp({ ...deletion, app, names, reason });
      return;
    }
    if (dryRun) {
      reporter.change(`Would delete ${credentials}, ${reason}`);
      return;
    }
    await deleteCredentials({ github, names, target });
    reporter.change(`Deleted ${credentials}, ${reason}`);
  });
}
