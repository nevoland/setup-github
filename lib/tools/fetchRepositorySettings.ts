import type { GitHub, RepositorySettings, Target } from "../types.ts";
import { aboutFromRepository } from "./aboutFromRepository.ts";
import { fetchVariableMap } from "./fetchVariableMap.ts";
import { storedCredentialList } from "./storedCredentialList.ts";

export interface RepositorySettingsFetch {
  github: GitHub;
  /**
   * Names of the variables that the file lists, which `variables` holds even when they hold the credentials of a bot.
   */
  listedVariableList?: readonly string[];
  /**
   * The repository as GitHub returns it, which holds the `repository` settings and the topics.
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
  topics({ repository }) {
    return Promise.resolve(aboutFromRepository(repository).topicList);
  },
  async variables({ github, listedVariableList = [], target }) {
    const scope = `repos/${target.fullName}`;
    const [variableMap, actionsSecretList] = await Promise.all([
      fetchVariableMap(github, scope),
      github.requestAll<string>(
        `${scope}/actions/secrets`,
        (page: { secrets: { name: string }[] }) =>
          page.secrets.map(({ name }) => name),
      ),
    ]);
    const credentialList = storedCredentialList({
      actionsSecretList,
      variableMap,
    })
      .map(({ names }) => names.clientId)
      .filter((name) => !listedVariableList.includes(name));
    return Object.fromEntries(
      Object.entries(variableMap).filter(
        ([name]) => !credentialList.includes(name),
      ),
    );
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
 * Returns GitHub's current settings of the repository for the sections of `sectionList`, in their order, in the structure of `.github/repository-settings.json`: `vulnerability_alerts` and `automated_security_fixes` as `true` or `false`, no `pages` when GitHub Pages is off, in `topics` every topic of the repository, and in `variables` every variable of the repository, apart from the credentials of bots that `listedVariableList` doesn't name: each `<NAME>_CLIENT_ID` variable that goes with a `<NAME>_PRIVATE_KEY` secret, which `--bots` manages. Each section holds every field that GitHub returns, which comparing it with the file or `alignActual` narrows down to the keys that the file sets.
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
