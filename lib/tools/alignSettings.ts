import type { RepositorySettings } from "../types.ts";
import { alignActual } from "./alignActual.ts";

/**
 * Returns GitHub's settings `actual` in the shape of `shape`, the settings of a file, as `alignActual` does, apart from `variables`, which lists every variable of `actual`, those of `shape` first, in its order, since a run deletes the others. It comes last when `shape` doesn't set it, and stays out only when `actual` has no variables either.
 */
export function alignSettings(
  actual: RepositorySettings,
  shape: object,
): Record<string, unknown> {
  const aligned = alignActual(actual, shape) as Record<string, unknown>;
  const hasVariables = "variables" in shape;
  const variables = alignActual(
    actual.variables ?? {},
    hasVariables ? shape.variables : {},
    { allKeys: true },
  ) as Record<string, unknown>;
  return hasVariables || Object.keys(variables).length > 0
    ? { ...aligned, variables }
    : aligned;
}
