import type { GitHub, Reporter, RepositorySettings, Target } from "../types.ts";
import { matches } from "./matches.ts";

export interface RepositorySettingsSync {
  /**
   * The repository as GitHub returns it, to compare with the `repository` settings.
   */
  current: Record<string, unknown>;
  github: GitHub;
  reporter: Reporter;
  settings: RepositorySettings;
  target: Target;
}

type Section = Omit<RepositorySettingsSync, "settings">;

function differences(
  expected: Record<string, unknown>,
  actual: Record<string, unknown> | undefined,
): [string, unknown][] {
  return Object.entries(expected).filter(
    ([name, value]) => !matches(value, actual?.[name]),
  );
}

function describe(changeList: [string, unknown][]): string {
  return changeList
    .map(([name, value]) => `${name} to ${JSON.stringify(value)}`)
    .join(", ");
}

async function syncRepository(
  expected: Record<string, unknown>,
  { current, github, reporter, target }: Section,
): Promise<void> {
  const changeList = differences(expected, current);
  if (changeList.length === 0) {
    return;
  }
  await github.request(
    "PATCH",
    `repos/${target.fullName}`,
    Object.fromEntries(changeList),
  );
  reporter.change(`Set ${describe(changeList)}`);
}

async function syncWorkflowPermissions(
  expected: Record<string, unknown>,
  { github, reporter, target }: Section,
): Promise<void> {
  const path = `repos/${target.fullName}/actions/permissions/workflow`;
  const current = await github.request<Record<string, unknown>>("GET", path);
  const changeList = differences(expected, current);
  if (changeList.length === 0) {
    return;
  }
  const result = await github.attempt("PUT", path, {
    ...current,
    ...expected,
  });
  if (result.ok) {
    reporter.change(`Set the default workflow token's ${describe(changeList)}`);
  } else {
    reporter.warn(
      `Default workflow token unchanged, probably set by the organization: ${result.error}`,
    );
  }
}

async function syncVulnerabilityAlerts(
  expected: boolean,
  { github, reporter, target }: Section,
): Promise<void> {
  const path = `repos/${target.fullName}/vulnerability-alerts`;
  // 204 when turned on, 404 otherwise
  const isOn = (await github.attempt("GET", path)).status === 204;
  if (isOn === expected) {
    return;
  }
  await github.request(expected ? "PUT" : "DELETE", path);
  reporter.change(`Turned ${expected ? "on" : "off"} Dependabot alerts`);
}

async function syncAutomatedSecurityFixes(
  expected: boolean,
  { github, reporter, target }: Section,
): Promise<void> {
  const path = `repos/${target.fullName}/automated-security-fixes`;
  const result = await github.attempt<{ enabled?: boolean }>("GET", path);
  // Skipped when already on: turning them on again wakes a paused Dependabot, even before `.github/dependabot.yml` reaches the default branch
  if ((result.data?.enabled === true) === expected) {
    return;
  }
  await github.request(expected ? "PUT" : "DELETE", path);
  reporter.change(
    `Turned ${expected ? "on" : "off"} Dependabot security updates`,
  );
}

async function syncPages(
  expected: Record<string, unknown>,
  { github, reporter, target }: Section,
): Promise<void> {
  const path = `repos/${target.fullName}/pages`;
  const current = await github.attempt<Record<string, unknown>>("GET", path);
  const changeList = differences(expected, current.data);
  if (current.ok && changeList.length === 0) {
    return;
  }
  const result = await github.attempt(
    current.ok ? "PUT" : "POST",
    path,
    expected,
  );
  if (!result.ok) {
    reporter.warn(`GitHub Pages unchanged: ${result.error}`);
  } else if (current.ok) {
    reporter.change(`Set GitHub Pages' ${describe(changeList)}`);
  } else {
    reporter.change(`Turned on GitHub Pages, setting ${describe(changeList)}`);
  }
}

/**
 * Applies the repository settings that differ from the current ones, in this order: `repository`, `workflow_permissions`, `vulnerability_alerts`, `automated_security_fixes` and `pages`. Settings that `settings` doesn't mention stay as they are.
 */
export async function syncRepositorySettings({
  settings,
  ...section
}: RepositorySettingsSync): Promise<void> {
  if (settings.repository !== undefined) {
    await syncRepository(settings.repository, section);
  }
  if (settings.workflow_permissions !== undefined) {
    await syncWorkflowPermissions(settings.workflow_permissions, section);
  }
  if (settings.vulnerability_alerts !== undefined) {
    await syncVulnerabilityAlerts(settings.vulnerability_alerts, section);
  }
  if (settings.automated_security_fixes !== undefined) {
    await syncAutomatedSecurityFixes(
      settings.automated_security_fixes,
      section,
    );
  }
  if (settings.pages !== undefined) {
    await syncPages(settings.pages, section);
  }
}
