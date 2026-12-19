import type { RepositorySettings } from "../types.ts";
import { alignActual } from "./alignActual.ts";

/**
 * Value that stands for none in each section that lists every entry of GitHub, since a run deletes those that the file doesn't list.
 */
const SECTION_EMPTY_VALUE_MAP = { topics: [], variables: {} };

/**
 * Returns GitHub's settings `actual` in the shape of `shape`, the settings of a file, as `alignActual` does, apart from `topics` and `variables`, which list every topic and variable of `actual`, those of `shape` first, in its order, since a run deletes the others. Each comes last when `shape` doesn't set it, and stays out only when `actual` has none either.
 */
export function alignSettings(
  actual: RepositorySettings,
  shape: object,
): Record<string, unknown> {
  return Object.entries(SECTION_EMPTY_VALUE_MAP).reduce(
    (aligned, [key, emptyValue]) => {
      const hasSection = key in shape;
      const value = alignActual(
        actual[key as keyof RepositorySettings] ?? emptyValue,
        hasSection ? (shape as Record<string, unknown>)[key] : emptyValue,
        { allKeys: true },
      ) as object;
      return hasSection || Object.keys(value).length > 0
        ? { ...aligned, [key]: value }
        : aligned;
    },
    alignActual(actual, shape) as Record<string, unknown>,
  );
}
