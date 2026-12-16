import type { App, GitHub, Reporter, Target } from "../types.ts";

/**
 * Tells where to install the GitHub App when the organization hasn't installed it, or only on selected repositories. Says nothing when the installations can't be read.
 */
export async function reportInstallation({
  app,
  github,
  reporter,
  target,
}: {
  app: App;
  github: GitHub;
  reporter: Reporter;
  target: Target;
}): Promise<void> {
  const installationList = await github
    .requestAll<{ client_id: string; repository_selection: string }>(
      `orgs/${target.owner}/installations`,
      (page: {
        installations: { client_id: string; repository_selection: string }[];
      }) => page.installations,
    )
    .catch(() => undefined);
  if (installationList === undefined) {
    return;
  }
  const installation = installationList.find(
    ({ client_id }) => client_id === app.clientId,
  );
  if (installation?.repository_selection === "all") {
    return;
  }
  reporter.info(
    installation === undefined
      ? `Install ${app.slug} on all repositories: ${github.serverUrl}/apps/${app.slug}/installations/new`
      : `${app.slug} covers selected repositories only: make sure ${target.fullName} is one of them at ${github.serverUrl}/organizations/${target.owner}/settings/installations`,
  );
}
