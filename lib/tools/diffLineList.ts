import { alignActual } from "./alignActual.ts";

const CONTEXT_SIZE = 3;

interface Edit {
  line: string;
  /**
   * ` ` for a line of both sides, `-` for a line of GitHub's side only, `+` for a line of the file's side only.
   */
  mark: " " | "+" | "-";
}

interface NumberedEdit extends Edit {
  /**
   * Number of lines of GitHub's side before this one.
   */
  actualBefore: number;
  /**
   * Number of lines of the file's side before this one.
   */
  expectedBefore: number;
}

function renderLineList(value: unknown): string[] {
  return value === undefined ? [] : JSON.stringify(value, null, 2).split("\n");
}

/**
 * Returns the length of the longest common subsequence of `actualList.slice(i)` and `expectedList.slice(j)` at `[i][j]`.
 */
function suffixLengthTable(
  actualList: readonly string[],
  expectedList: readonly string[],
): number[][] {
  const lastRow = [...expectedList.map(() => 0), 0];
  return actualList.reduceRight<number[][]>(
    (rowList, actualLine) => {
      const [nextRow = lastRow] = rowList;
      const row = expectedList.reduceRight<number[]>(
        (rightList, expectedLine, index) => [
          actualLine === expectedLine
            ? (nextRow[index + 1] ?? 0) + 1
            : Math.max(nextRow[index] ?? 0, rightList[0] ?? 0),
          ...rightList,
        ],
        [0],
      );
      return [row, ...rowList];
    },
    [lastRow],
  );
}

/**
 * Lists the fewest removed and added lines that turn `actualList` into `expectedList`, removed lines first.
 */
function lineEditList(
  actualList: readonly string[],
  expectedList: readonly string[],
): Edit[] {
  const table = suffixLengthTable(actualList, expectedList);
  function walk(actualIndex: number, expectedIndex: number): Edit[] {
    const actualLine = actualList[actualIndex];
    const expectedLine = expectedList[expectedIndex];
    if (actualLine !== undefined && actualLine === expectedLine) {
      return [
        { line: actualLine, mark: " " },
        ...walk(actualIndex + 1, expectedIndex + 1),
      ];
    }
    if (
      actualLine !== undefined &&
      (expectedLine === undefined ||
        (table[actualIndex + 1]?.[expectedIndex] ?? 0) >=
          (table[actualIndex]?.[expectedIndex + 1] ?? 0))
    ) {
      return [
        { line: actualLine, mark: "-" },
        ...walk(actualIndex + 1, expectedIndex),
      ];
    }
    if (expectedLine !== undefined) {
      return [
        { line: expectedLine, mark: "+" },
        ...walk(actualIndex, expectedIndex + 1),
      ];
    }
    return [];
  }
  return walk(0, 0);
}

function numberedEditList(editList: readonly Edit[]): NumberedEdit[] {
  return editList.reduce<NumberedEdit[]>((numberedList, edit) => {
    const previous = numberedList.at(-1);
    return [
      ...numberedList,
      {
        ...edit,
        actualBefore:
          previous === undefined
            ? 0
            : previous.actualBefore + (previous.mark === "+" ? 0 : 1),
        expectedBefore:
          previous === undefined
            ? 0
            : previous.expectedBefore + (previous.mark === "-" ? 0 : 1),
      },
    ];
  }, []);
}

/**
 * Lists the ranges of `editList` that hunks show, as `[start, end]` with `end` excluded: each changed line with its context, merged when they overlap or touch.
 */
function hunkRangeList(editList: readonly Edit[]): [number, number][] {
  return editList.reduce<[number, number][]>((rangeList, { mark }, index) => {
    if (mark === " ") {
      return rangeList;
    }
    const start = Math.max(0, index - CONTEXT_SIZE);
    const end = Math.min(editList.length, index + CONTEXT_SIZE + 1);
    const last = rangeList.at(-1);
    return last !== undefined && start <= last[1]
      ? [...rangeList.slice(0, -1), [last[0], end]]
      : [...rangeList, [start, end]];
  }, []);
}

function hunkLineList(
  numberedList: readonly NumberedEdit[],
  [start, end]: [number, number],
): string[] {
  const hunk = numberedList.slice(start, end);
  const [first] = hunk;
  const actualCount = hunk.filter(({ mark }) => mark !== "+").length;
  const expectedCount = hunk.filter(({ mark }) => mark !== "-").length;
  // An empty side starts at the line before the hunk, as in `diff -u`
  const actualStart = (first?.actualBefore ?? 0) + (actualCount === 0 ? 0 : 1);
  const expectedStart =
    (first?.expectedBefore ?? 0) + (expectedCount === 0 ? 0 : 1);
  return [
    `@@ -${actualStart},${actualCount} +${expectedStart},${expectedCount} @@`,
    ...hunk.map(({ line, mark }) => `${mark}${line}`),
  ];
}

/**
 * Returns the lines of a unified diff from GitHub's value `actual` to the file's value `expected`, both rendered as indented JSON once `alignActual` gives `actual` the shape of `expected`, with 3 lines of context. GitHub's side is labeled `/dev/null` when `actual` is `undefined`, and the file's side when `path` is missing, as for a ruleset to delete. Returns no lines when both sides render the same.
 */
export function diffLineList({
  actual,
  expected,
  path,
}: {
  actual?: unknown;
  expected?: unknown;
  /**
   * Path of the file, which labels its side, missing when `expected` is `undefined`.
   */
  path?: string;
}): string[] {
  const editList = lineEditList(
    renderLineList(alignActual(actual, expected)),
    renderLineList(expected),
  );
  const rangeList = hunkRangeList(editList);
  if (rangeList.length === 0) {
    return [];
  }
  const numberedList = numberedEditList(editList);
  return [
    `--- ${actual === undefined ? "/dev/null" : "GitHub"}`,
    `+++ ${path ?? "/dev/null"}`,
    ...rangeList.flatMap((range) => hunkLineList(numberedList, range)),
  ];
}
