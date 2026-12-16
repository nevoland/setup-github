import type { GitHub, Reporter, RepositorySettings, Target } from "../types.ts";
import { differenceList } from "./differenceList.ts";
import { diffLineList } from "./diffLineList.ts";
import { matches } from "./matches.ts";

export interface RepositorySettingsSync {
  /**
   * The repository as GitHub returns it, to compare with the `repository` settings.
   */
  current: Record<string, unknown>;
  /**
   * Applies no setting, and reports the diff between GitHub's settings and the file instead.
   */
  dryRun?: boolean;
  github: GitHub;
  /**
   * Path of the settings file, which labels its side of the diff.
   */
  path: string;
  reporter: Reporter;
  settings: RepositorySettings;
  target: Target;
}

type Section = Omit<RepositorySettingsSync, "path" | "settings">;

function describe(changeList: [string, unknown][]): string {
  return changeList
    .map(([name, value]) => `${name} to ${JSON.stringify(value)}`)
    .join(", ");
}

async function syncRepository(
  expected: Record<string, unknown>,
  { current, dryRun, github, reporter, target }: Section,
): Promise<unknown> {
  const changeList = differenceList(expected, current);
  if (dryRun || changeList.length === 0) {
    return current;
  }
  await github.request(
    "PATCH",
    `repos/${target.fullName}`,
    Object.fromEntries(changeList),
  );
  reporter.change(`Set ${describe(changeList)}`);
  return current;
}

async function syncWorkflowPermissions(
  expected: Record<string, unknown>,
  { dryRun, github, reporter, target }: Section,
): Promise<unknown> {
  const path = `repos/${target.fullName}/actions/permissions/workflow`;
  const current = await github.request<Record<string, unknown>>("GET", path);
  const changeList = differenceList(expected, current);
  if (dryRun || changeList.length === 0) {
    return current;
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
  return current;
}

async function syncVulnerabilityAlerts(
  expected: boolean,
  { dryRun, github, reporter, target }: Section,
): Promise<unknown> {
  const path = `repos/${target.fullName}/vulnerability-alerts`;
  // 204 when turned on, 404 otherwise
  const isOn = (await github.attempt("GET", path)).status === 204;
  if (dryRun || isOn === expected) {
    return isOn;
  }
  await github.request(expected ? "PUT" : "DELETE", path);
  reporter.change(`Turned ${expected ? "on" : "off"} Dependabot alerts`);
  return isOn;
}

async function syncAutomatedSecurityFixes(
  expected: boolean,
  { dryRun, github, reporter, target }: Section,
): Promise<unknown> {
  const path = `repos/${target.fullName}/automated-security-fixes`;
  const result = await github.attempt<{ enabled?: boolean }>("GET", path);
  const isOn = result.data?.enabled === true;
  // Skipped when already on: turning them on again wakes a paused Dependabot, even before `.github/dependabot.yml` reaches the default branch
  if (dryRun || isOn === expected) {
    return isOn;
  }
  await github.request(expected ? "PUT" : "DELETE", path);
  reporter.change(
    `Turned ${expected ? "on" : "off"} Dependabot security updates`,
  );
  return isOn;
}

async function syncPages(
  expected: Record<string, unknown>,
  { dryRun, github, reporter, target }: Section,
): Promise<unknown> {
  const path = `repos/${target.fullName}/pages`;
  const current = await github.attempt<Record<string, unknown>>("GET", path);
  // Absent when GitHub Pages is off
  const actual = current.ok ? current.data : undefined;
  const changeList = differenceList(expected, current.data);
  if (dryRun || (current.ok && changeList.length === 0)) {
    return actual;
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
  return actual;
}

/**
 * Syncs a section that `settings` sets, and returns its key with GitHub's value before the sync, or nothing when `settings` doesn't set it.
 */
async function sectionEntryList<Value>(
  key: keyof RepositorySettings,
  expected: Value | undefined,
  sync: (expected: Value, section: Section) => Promise<unknown>,
  section: Section,
): Promise<[string, unknown][]> {
  return expected === undefined ? [] : [[key, await sync(expected, section)]];
}

/**
 * Applies the repository settings that differ from the current ones, in this order: `repository`, `workflow_permissions`, `vulnerability_alerts`, `automated_security_fixes` and `pages`. Settings that `settings` doesn't mention stay as they are. A dry run applies none, and reports the diff between GitHub's settings and the file instead, when they differ.
 */
export async function syncRepositorySettings({
  path,
  settings,
  ...section
}: RepositorySettingsSync): Promise<void> {
  const actual = Object.fromEntries([
    ...(await sectionEntryList(
      "repository",
      settings.repository,
      syncRepository,
      section,
    )),
    ...(await sectionEntryList(
      "workflow_permissions",
      settings.workflow_permissions,
      syncWorkflowPermissions,
      section,
    )),
    ...(await sectionEntryList(
      "vulnerability_alerts",
      settings.vulnerability_alerts,
      syncVulnerabilityAlerts,
      section,
    )),
    ...(await sectionEntryList(
      "automated_security_fixes",
      settings.automated_security_fixes,
      syncAutomatedSecurityFixes,
      section,
    )),
    ...(await sectionEntryList("pages", settings.pages, syncPages, section)),
  ]);
  if (section.dryRun === true && !matches(settings, actual)) {
    section.reporter.change(
      `Would update the settings of ${section.target.fullName} from ${path}`,
      diffLineList({ actual, expected: settings, path }),
    );
  }
}
