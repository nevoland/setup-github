import type { App, GitHub, GitHubApp, Target } from "../types.ts";

interface InstallationData {
  app_id: number;
  app_slug: string;
  client_id: string;
}

/**
 * Finds the GitHub App with this slug, whoever owns it: through its page, which shows a private app only to the accounts that manage it, or else through the installations of the organization.
 */
export async function findApp({
  github,
  slug,
  target,
}: {
  github: GitHub;
  slug: string;
  target: Target;
}): Promise<App | undefined> {
  const result = await github.attempt<GitHubApp>("GET", `apps/${slug}`);
  if (result.ok && result.data !== undefined) {
    return { appId: result.data.id, clientId: result.data.client_id, slug };
  }
  if (!target.isOrganization) {
    return undefined;
  }
  const installationList = await github
    .requestAll<InstallationData>(
      `orgs/${target.owner}/installations`,
      (page: { installations: InstallationData[] }) => page.installations,
    )
    .catch(() => []);
  const installation = installationList.find(
    ({ app_slug }) => app_slug === slug,
  );
  return installation === undefined
    ? undefined
    : { appId: installation.app_id, clientId: installation.client_id, slug };
}
