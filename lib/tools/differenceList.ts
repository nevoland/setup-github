import { matches } from "./matches.ts";

/**
 * Lists the entries of `expected` that `actual` doesn't match, such as the keys of a file whose values differ from GitHub's.
 */
export function differenceList(
  expected: Record<string, unknown>,
  actual: Record<string, unknown> | undefined,
): [string, unknown][] {
  return Object.entries(expected).filter(
    ([name, value]) => !matches(value, actual?.[name]),
  );
}
