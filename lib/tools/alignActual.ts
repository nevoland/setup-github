import { matches } from "./matches.ts";

type Score = (expected: unknown, actual: unknown) => number;

export interface AlignOptions {
  /**
   * Keeps the keys of objects that only `actual` has, after those of `expected`, as when writing GitHub's whole value in the order of the file.
   */
  allKeys?: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value != null && !Array.isArray(value);
}

function isPlainValue(value: unknown): boolean {
  return typeof value !== "object" || value == null;
}

function exactness(expected: unknown, actual: unknown): number {
  return matches(expected, actual) ? 1 : 0;
}

/**
 * Counts the plain values that an item of GitHub's array shares with an item of the file's, such as the `type` of a rule, when they are at least half of those of the file's item, or else returns 0.
 */
function closeness(expected: unknown, actual: unknown): number {
  if (!isRecord(expected) || !isRecord(actual)) {
    return 0;
  }
  const plainList = Object.entries(expected).filter(([, value]) =>
    isPlainValue(value),
  );
  const sharedCount = plainList.filter(([key, value]) =>
    Object.is(value, actual[key]),
  ).length;
  return sharedCount * 2 >= plainList.length ? sharedCount : 0;
}

/**
 * Pairs each item of `expectedList` that `pairedList` leaves unpaired with the unpaired item of `actualList` that scores highest above 0, the first one on a tie. `pairedList` holds, for each item of `expectedList`, the index of its pair in `actualList`.
 */
function pairIndexList(
  expectedList: readonly unknown[],
  actualList: readonly unknown[],
  score: Score,
  pairedList: readonly (number | undefined)[],
): (number | undefined)[] {
  return expectedList.reduce<(number | undefined)[]>(
    (indexList, expected, index) => {
      if (indexList[index] !== undefined) {
        return indexList;
      }
      const best = actualList.reduce<{ index?: number; score: number }>(
        (candidate, actual, actualIndex) => {
          const value = indexList.includes(actualIndex)
            ? 0
            : score(expected, actual);
          return value > candidate.score
            ? { index: actualIndex, score: value }
            : candidate;
        },
        { score: 0 },
      );
      return indexList.with(index, best.index);
    },
    [...pairedList],
  );
}

function alignList(
  actualList: readonly unknown[],
  expectedList: readonly unknown[],
  options: AlignOptions,
): unknown[] {
  const pairedList = pairIndexList(
    expectedList,
    actualList,
    closeness,
    pairIndexList(
      expectedList,
      actualList,
      exactness,
      Array.from({ length: expectedList.length }),
    ),
  );
  return [
    ...pairedList.flatMap((actualIndex, index) =>
      actualIndex === undefined
        ? []
        : [alignActual(actualList[actualIndex], expectedList[index], options)],
    ),
    ...actualList.filter((_, index) => !pairedList.includes(index)),
  ];
}

/**
 * Returns GitHub's value `actual` in the shape of the file's value `expected`, so that comparing them line by line only shows what a run would change. Objects keep only the keys of `expected`, in its order, or, with `allKeys`, every key of `actual`, those of `expected` first. Arrays list the items paired with those of `expected`, in their order, then the unpaired ones. Items pair when they match, as `matches` compares them, or else when they share at least half of the plain values of the item of `expected`.
 */
export function alignActual(
  actual: unknown,
  expected: unknown,
  options: AlignOptions = {},
): unknown {
  if (Array.isArray(actual) && Array.isArray(expected)) {
    return alignList(actual, expected, options);
  }
  if (isRecord(actual) && isRecord(expected)) {
    const keyList = [
      ...Object.keys(expected).filter((key) => Object.hasOwn(actual, key)),
      ...(options.allKeys === true
        ? Object.keys(actual).filter((key) => !Object.hasOwn(expected, key))
        : []),
    ];
    return Object.fromEntries(
      keyList.map((key) => [
        key,
        alignActual(actual[key], expected[key], options),
      ]),
    );
  }
  return actual;
}
