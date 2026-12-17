import type { GitHub, Reporter, Target } from "../types.ts";

/**
 * Has the user delete a GitHub App of the owner in the browser, since GitHub offers no endpoint for that: opens the app's advanced settings page, then waits until GitHub no longer has the app, checking every `interval` milliseconds.
 */
export async function deleteApp({
  github,
  interval = 2000,
  openBrowser,
  reporter,
  slug,
  target,
}: {
  github: GitHub;
  interval?: number;
  openBrowser: (address: string) => void;
  reporter: Reporter;
  slug: string;
  target: Target;
}): Promise<void> {
  const address = target.isOrganization
    ? `${github.serverUrl}/organizations/${target.owner}/settings/apps/${slug}/advanced`
    : `${github.serverUrl}/settings/apps/${slug}/advanced`;
  reporter.info(
    `Delete the ${slug} GitHub App with "Delete GitHub App" at ${address}, opening in your browser. Waiting for GitHub (Ctrl+C to cancel)`,
  );
  openBrowser(address);
  async function waitForDeletion(): Promise<void> {
    const result = await github.attempt("GET", `apps/${slug}`);
    if (result.status === 404) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, interval));
    await waitForDeletion();
  }
  await waitForDeletion();
}
