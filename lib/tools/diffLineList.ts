const CONTEXT_SIZE = 3;

export interface DiffSide {
  /**
   * Label of the side, such as `GitHub` or the path of a file.
   */
  label: string;
  value: unknown;
}

interface Edit {
  line: string;
  /**
   * ` ` for a line of both sides, `-` for a line of the side before only, `+` for a line of the side after only.
   */
  mark: " " | "+" | "-";
}

interface NumberedEdit extends Edit {
  /**
   * Number of lines of the side after that precede this one.
   */
  afterOffset: number;
  /**
   * Number of lines of the side before that precede this one.
   */
  beforeOffset: number;
}

function renderLineList(value: unknown): string[] {
  return value === undefined ? [] : JSON.stringify(value, null, 2).split("\n");
}

/**
 * Returns the length of the longest common subsequence of `beforeList.slice(i)` and `afterList.slice(j)` at `[i][j]`.
 */
function suffixLengthTable(
  beforeList: readonly string[],
  afterList: readonly string[],
): number[][] {
  const lastRow = [...afterList.map(() => 0), 0];
  return beforeList.reduceRight<number[][]>(
    (rowList, beforeLine) => {
      const [nextRow = lastRow] = rowList;
      const row = afterList.reduceRight<number[]>(
        (rightList, afterLine, index) => [
          beforeLine === afterLine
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
 * Lists the fewest removed and added lines that turn `beforeList` into `afterList`, removed lines first.
 */
function lineEditList(
  beforeList: readonly string[],
  afterList: readonly string[],
): Edit[] {
  const table = suffixLengthTable(beforeList, afterList);
  function walk(beforeIndex: number, afterIndex: number): Edit[] {
    const beforeLine = beforeList[beforeIndex];
    const afterLine = afterList[afterIndex];
    if (beforeLine !== undefined && beforeLine === afterLine) {
      return [
        { line: beforeLine, mark: " " },
        ...walk(beforeIndex + 1, afterIndex + 1),
      ];
    }
    if (
      beforeLine !== undefined &&
      (afterLine === undefined ||
        (table[beforeIndex + 1]?.[afterIndex] ?? 0) >=
          (table[beforeIndex]?.[afterIndex + 1] ?? 0))
    ) {
      return [
        { line: beforeLine, mark: "-" },
        ...walk(beforeIndex + 1, afterIndex),
      ];
    }
    if (afterLine !== undefined) {
      return [
        { line: afterLine, mark: "+" },
        ...walk(beforeIndex, afterIndex + 1),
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
        afterOffset:
          previous === undefined
            ? 0
            : previous.afterOffset + (previous.mark === "-" ? 0 : 1),
        beforeOffset:
          previous === undefined
            ? 0
            : previous.beforeOffset + (previous.mark === "+" ? 0 : 1),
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
  const beforeCount = hunk.filter(({ mark }) => mark !== "+").length;
  const afterCount = hunk.filter(({ mark }) => mark !== "-").length;
  // An empty side starts at the line before the hunk, as in `diff -u`
  const beforeStart = (first?.beforeOffset ?? 0) + (beforeCount === 0 ? 0 : 1);
  const afterStart = (first?.afterOffset ?? 0) + (afterCount === 0 ? 0 : 1);
  return [
    `@@ -${beforeStart},${beforeCount} +${afterStart},${afterCount} @@`,
    ...hunk.map(({ line, mark }) => `${mark}${line}`),
  ];
}

/**
 * Returns the lines of a unified diff from the value of `before` to the value of `after`, both rendered as indented JSON, with 3 lines of context. Each side is labeled with its `label`, or `/dev/null` when missing, as for something to create or to delete. Returns no lines when both sides render the same.
 */
export function diffLineList({
  after,
  before,
}: {
  after?: DiffSide;
  before?: DiffSide;
}): string[] {
  const editList = lineEditList(
    renderLineList(before?.value),
    renderLineList(after?.value),
  );
  const rangeList = hunkRangeList(editList);
  if (rangeList.length === 0) {
    return [];
  }
  const numberedList = numberedEditList(editList);
  return [
    `--- ${before?.label ?? "/dev/null"}`,
    `+++ ${after?.label ?? "/dev/null"}`,
    ...rangeList.flatMap((range) => hunkLineList(numberedList, range)),
  ];
}
