import process from "node:process";

import type { Reporter, Session, Target } from "../types.ts";
import { createGitHub } from "./createGitHub.ts";
import { createReporter } from "./createReporter.ts";
import { openBrowser as defaultOpenBrowser } from "./openBrowser.ts";
import { parsePrivateKeyList } from "./parsePrivateKeyList.ts";
import { pullSetup } from "./pullSetup.ts";
import { pushSetup } from "./pushSetup.ts";
import { readSetup } from "./readSetup.ts";
import { type ContextOptions, resolveContext } from "./resolveContext.ts";
import { syncBotList } from "./syncBotList.ts";

export interface SyncOptions extends ContextOptions {
  /**
   * Makes the GitHub Apps of the owner match the bot files instead, as `syncBotList` does, and leaves the rulesets, settings, description and topics as they are.
   */
  bots?: boolean;
  /**
   * Folder of the JSON files, `.github` by default, next to the `package.json` whose description and keywords stand for the description and topics of the repository.
   */
  directory?: string;
  /**
   * Changes nothing: reports each change that a run, a pull or a bot sync would make, with the diff between GitHub and its file, through a client that refuses every request other than `GET`.
   */
  dryRun?: boolean;
  /**
   * Replaces the global `fetch`, for tests.
   */
  fetch?: typeof globalThis.fetch;
  /**
   * Replaces the browser opener, for tests.
   */
  openBrowser?: (address: string) => void;
  /**
   * Values of `--private-key`, such as `bot=key.pem`, which only go with `bots`.
   */
  privateKeyList?: readonly string[];
  /**
   * Makes the files match GitHub instead, as `pullSetup` does, through a client that refuses every request other than `GET`.
   */
  pull?: boolean;
  reporter?: Reporter;
}

interface RepositoryData {
  [name: string]: unknown;
  full_name: string;
  owner: { login: string; type: string };
  permissions?: { admin?: boolean };
}

/**
 * Makes the GitHub repository match the JSON files of `.github` and the description and keywords of `package.json`, as `pushSetup` does, or, with `pull`, makes the files match the repository, as `pullSetup` does, or, with `bots`, makes the GitHub Apps of the owner match the bot files, as `syncBotList` does. Each first checks that the account has admin access to the repository. Returns whether anything changed, or would change in a dry run.
 */
export async function syncRepository({
  bots = false,
  directory = ".github",
  dryRun = false,
  fetch,
  openBrowser = defaultOpenBrowser,
  privateKeyList = [],
  pull = false,
  reporter = createReporter(),
  ...contextOptions
}: SyncOptions = {}): Promise<boolean> {
  if (bots && pull) {
    throw new Error(
      "--pull never writes bot files, so it doesn't go with --bots.",
    );
  }
  if (!bots && privateKeyList.length > 0) {
    throw new Error(
      "--private-key stores the private key of a bot, which only --bots syncs.",
    );
  }
  const context = resolveContext(contextOptions);
  const github = createGitHub({
    ...context,
    fetch,
    readOnly: dryRun || pull,
  });
  const setup = await readSetup(directory, { bots });
  const privateKeyMap = parsePrivateKeyList(
    privateKeyList,
    setup.botList.map(({ name }) => name),
    (contextOptions.env ?? process.env).INIT_CWD ?? process.cwd(),
  );
  const repository = await github.request<RepositoryData>(
    "GET",
    `repos/${context.repository}`,
  );
  const target: Target = {
    fullName: repository.full_name,
    isOrganization: repository.owner.type === "Organization",
    owner: repository.owner.login,
  };
  // What changes, and what it matches
  const [changing, source] = bots
    ? [
        `the bots of ${target.isOrganization ? target.owner : target.fullName}`,
        `${directory}/bots`,
      ]
    : pull
      ? [directory, target.fullName]
      : [target.fullName, directory];
  reporter.info(
    dryRun
      ? `Comparing ${changing} with ${source} (dry run: nothing changes)`
      : `Syncing ${changing} with ${source}`,
  );
  if (repository.permissions?.admin !== true) {
    throw new Error(
      `${pull ? "Reading the setup of" : "Syncing"} ${target.fullName} needs admin access to it.`,
    );
  }
  let changeCount = 0;
  const session: Session = {
    dryRun,
    github,
    reporter: {
      ...reporter,
      change(line, diffLineList) {
        changeCount += 1;
        reporter.change(line, diffLineList);
      },
    },
    repository,
    setup,
    target,
  };
  if (bots) {
    await syncBotList({ ...session, openBrowser, privateKeyMap });
  } else {
    await (pull ? pullSetup(session) : pushSetup(session));
  }
  if (changeCount === 0) {
    reporter.info(`Everything already matches ${source}`);
  } else if (dryRun) {
    const option = bots ? " --bots" : pull ? " --pull" : "";
    reporter.info(
      `Nothing changed: run setup-github${option} without --dry-run to make these changes`,
    );
  }
  return changeCount > 0;
}
