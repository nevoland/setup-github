import { readFile } from "node:fs/promises";

import type { App, BotFile, GitHub, Reporter, Target } from "../types.ts";
import { createApp } from "./createApp.ts";
import { credentialNames } from "./credentialNames.ts";
import { errorMessage } from "./errorMessage.ts";
import { findApp } from "./findApp.ts";
import { keyRecovery } from "./keyRecovery.ts";
import { privateKeyReaches } from "./privateKeyReaches.ts";
import { replacePlaceholders } from "./replacePlaceholders.ts";
import { reportInstallation } from "./reportInstallation.ts";
import { slugify } from "./slugify.ts";
import { storeCredentials } from "./storeCredentials.ts";
import { visibleClientId } from "./visibleClientId.ts";

export interface BotSync {
  bot: BotFile;
  /**
   * Reports what the run would do, without creating the app or storing its credentials.
   */
  dryRun?: boolean;
  github: GitHub;
  openBrowser: (address: string) => void;
  /**
   * Path of a private key generated on the app's settings page, to store.
   */
  privateKeyPath?: string;
  reporter: Reporter;
  target: Target;
}

/**
 * Makes a bot's client identifier and private key reach the repository: skipped when they already do, otherwise stores the private key at `privateKeyPath`, or creates the GitHub App from its manifest. Returns the app, whose identifier the rulesets that name the bot need, or `undefined` when a dry run skips creating it.
 */
export async function syncBot({
  bot,
  dryRun = false,
  github,
  openBrowser,
  privateKeyPath,
  reporter,
  target,
}: BotSync): Promise<App | undefined> {
  const names = credentialNames(bot.name);
  const manifest = replacePlaceholders(bot.manifest, { owner: target.owner });
  const slug = slugify(manifest.name);
  const recovery = keyRecovery({
    botName: bot.name,
    serverUrl: github.serverUrl,
    slug,
    target,
  });
  const clientId = await visibleClientId({
    github,
    name: names.clientId,
    target,
  });
  if (
    privateKeyPath === undefined &&
    clientId !== undefined &&
    (await privateKeyReaches({ github, name: names.privateKey, target }))
  ) {
    const app = (await findApp({ github, slug, target })) ?? { clientId, slug };
    if (target.isOrganization) {
      await reportInstallation({ app, github, reporter, target });
    }
    return app;
  }
  const found =
    (await findApp({ github, slug, target })) ??
    (clientId === undefined ? undefined : { clientId, slug });
  if (privateKeyPath === undefined && found !== undefined) {
    throw new Error(
      `The ${found.slug} GitHub App of ${bot.path} exists, but its private key doesn't reach ${target.fullName}. ${recovery}`,
    );
  }
  if (target.isOrganization) {
    const access = await github.attempt(
      "GET",
      `orgs/${target.owner}/actions/variables`,
    );
    if (!access.ok) {
      throw new Error(
        `Storing the organization variable and secrets of ${bot.path} needs more access: ${access.error}. Then run setup-github again.`,
      );
    }
  }
  if (privateKeyPath !== undefined) {
    if (found === undefined) {
      throw new Error(
        `No ${slug} GitHub App found: run setup-github without --private-key to create it from ${bot.path}.`,
      );
    }
    const privateKey = await readFile(privateKeyPath, "utf8");
    if (dryRun) {
      reporter.change(
        `Would store ${names.clientId} and ${names.privateKey} of ${found.slug} from ${privateKeyPath}`,
      );
    } else {
      await storeCredentials({
        clientId: found.clientId,
        github,
        names,
        privateKey,
        target,
      });
      reporter.change(
        `Stored ${names.clientId} and ${names.privateKey} of ${found.slug}: delete ${privateKeyPath} now`,
      );
    }
    if (target.isOrganization) {
      await reportInstallation({ app: found, github, reporter, target });
    } else {
      reporter.info(
        `Make sure ${found.slug} is installed on ${target.fullName}: ${github.serverUrl}/apps/${found.slug}/installations/new`,
      );
    }
    return found;
  }
  if (dryRun) {
    reporter.change(
      `Would create the ${slug} GitHub App from ${bot.path} in the browser, and store ${names.clientId} and ${names.privateKey}`,
    );
    return undefined;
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
  reporter.change(
    `Created ${created.slug} from ${bot.path} and stored ${names.clientId} and ${names.privateKey}: install it on all repositories in the page that just opened`,
  );
  return {
    appId: created.appId,
    clientId: created.clientId,
    slug: created.slug,
  };
}
