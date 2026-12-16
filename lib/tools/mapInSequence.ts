/**
 * Maps each item with an asynchronous callback, one item after the other, and returns the results in order.
 */
export function mapInSequence<Item, Result>(
  list: readonly Item[],
  callback: (item: Item) => Promise<Result>,
): Promise<Result[]> {
  return list.reduce<Promise<Result[]>>(
    async (previous, item) => [...(await previous), await callback(item)],
    Promise.resolve([]),
  );
}
