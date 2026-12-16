function matchesAll(expectedList: unknown[], actualList: unknown[]): boolean {
  if (expectedList.length === 0) {
    return true;
  }
  const [first, ...rest] = expectedList;
  return actualList.some(
    (item, index) =>
      matches(first, item) && matchesAll(rest, actualList.toSpliced(index, 1)),
  );
}

/**
 * Tells whether `actual` holds everything `expected` sets: objects may have more keys, and arrays hold matching items in any order.
 */
export function matches(expected: unknown, actual: unknown): boolean {
  if (Array.isArray(expected)) {
    return (
      Array.isArray(actual) &&
      expected.length === actual.length &&
      matchesAll(expected, actual)
    );
  }
  if (typeof expected === "object" && expected != null) {
    return (
      typeof actual === "object" &&
      actual != null &&
      !Array.isArray(actual) &&
      Object.entries(expected).every(([key, value]) =>
        matches(value, (actual as Record<string, unknown>)[key]),
      )
    );
  }
  return Object.is(expected, actual);
}
