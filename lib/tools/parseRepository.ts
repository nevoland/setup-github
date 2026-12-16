/**
 * Returns the `owner/name` of a repository from a Git remote address, such as `git@github.com:owner/name.git`, or from `[host/]owner/name`.
 */
export function parseRepository(value: string): string | undefined {
  const match = /([^/:]+)\/([^/]+?)(?:\.git)?\/*$/.exec(value.trim());
  return match == null ? undefined : `${match[1]}/${match[2]}`;
}
