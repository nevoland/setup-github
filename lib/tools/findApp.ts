import type { App, GitHub, Target } from "../types.ts";

interface AppData {
  client_id: string;
  id: number;
  owner?: { login?: string };
}

interface InstallationData {
  app_id: number;
  app_slug: string;
  client_id: string;
}

/**
 * Finds the GitHub App of the owner with this slug: through its public page, or else through the installations of the organization.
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
  const result = await github.attempt<AppData>("GET", `apps/${slug}`);
  if (
    result.data !== undefined &&
    result.ok &&
    result.data.owner?.login?.toLowerCase() === target.owner.toLowerCase()
  ) {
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
