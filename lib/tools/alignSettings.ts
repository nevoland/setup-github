import type { RepositorySettings } from "../types.ts";
import { alignActual } from "./alignActual.ts";

/**
 * Returns GitHub's settings `actual` in the shape of `shape`, the settings of a file, as `alignActual` does, apart from `variables`, which lists every variable of `actual`, those of `shape` first, in its order, since a run deletes the others.
 */
export function alignSettings(
  actual: RepositorySettings,
  shape: object,
): Record<string, unknown> {
  const aligned = alignActual(actual, shape) as Record<string, unknown>;
  return "variables" in shape
    ? {
        ...aligned,
        variables: alignActual(actual.variables, shape.variables, {
          allKeys: true,
        }),
      }
    : aligned;
}
