import type { GitHub, RepositorySettings, Target } from "../types.ts";

export interface RepositorySettingsFetch {
  github: GitHub;
  /**
   * The repository as GitHub returns it, which holds the `repository` settings.
   */
  repository: Record<string, unknown>;
  /**
   * Sections to read, such as `repository` or `pages`.
   */
  sectionList: readonly (keyof RepositorySettings)[];
  target: Target;
}

type SectionReaderMap = {
  [Key in keyof RepositorySettings]-?: (
    source: Omit<RepositorySettingsFetch, "sectionList">,
  ) => Promise<RepositorySettings[Key]>;
};

const SECTION_READER_MAP: SectionReaderMap = {
  async automated_security_fixes({ github, target }) {
    const result = await github.attempt<{ enabled?: boolean }>(
      "GET",
      `repos/${target.fullName}/automated-security-fixes`,
    );
    return result.data?.enabled === true;
  },
  async pages({ github, target }) {
    const result = await github.attempt<Record<string, unknown>>(
      "GET",
      `repos/${target.fullName}/pages`,
    );
    // Missing when GitHub Pages is off
    return result.ok ? result.data : undefined;
  },
  repository({ repository }) {
    return Promise.resolve(repository);
  },
  async vulnerability_alerts({ github, target }) {
    const result = await github.attempt(
      "GET",
      `repos/${target.fullName}/vulnerability-alerts`,
    );
    // 204 when turned on, 404 otherwise
    return result.status === 204;
  },
  workflow_permissions({ github, target }) {
    return github.request<Record<string, unknown>>(
      "GET",
      `repos/${target.fullName}/actions/permissions/workflow`,
    );
  },
};

/**
 * Returns GitHub's current settings of the repository for the sections of `sectionList`, in their order, in the structure of `.github/repository-settings.json`: `vulnerability_alerts` and `automated_security_fixes` as `true` or `false`, and no `pages` when GitHub Pages is off. Each section holds every field that GitHub returns, which comparing it with the file or `alignActual` narrows down to the keys that the file sets.
 */
export async function fetchRepositorySettings({
  sectionList,
  ...source
}: RepositorySettingsFetch): Promise<RepositorySettings> {
  const entryList = await Promise.all(
    sectionList.map(
      async (key) => [key, await SECTION_READER_MAP[key](source)] as const,
    ),
  );
  return Object.fromEntries(
    entryList.filter(([, value]) => value !== undefined),
  ) as RepositorySettings;
}
