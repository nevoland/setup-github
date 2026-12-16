/**
 * Returns a copy of `value` whose strings have their placeholders, such as `{owner}`, replaced by the values of `valueMap`. Unknown placeholders stay as they are.
 */
export function replacePlaceholders<Value>(
  value: Value,
  valueMap: Record<string, string>,
): Value {
  if (typeof value === "string") {
    return value.replace(
      /\{(\w+)\}/g,
      (text, name: string) => valueMap[name] ?? text,
    ) as Value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => replacePlaceholders(item, valueMap)) as Value;
  }
  if (typeof value === "object" && value != null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        replacePlaceholders(item, valueMap),
      ]),
    ) as Value;
  }
  return value;
}
