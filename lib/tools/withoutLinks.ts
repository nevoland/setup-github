/**
 * Returns `value` without the `url` keys, and those ending with `_url`, that GitHub adds at every depth to link to its endpoints: `{ "enabled": true }` for `{ "enabled": true, "url": "https://api.github.com/…" }`.
 */
export function withoutLinks(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(withoutLinks);
  }
  if (typeof value !== "object" || value == null) {
    return value;
  }
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== "url" && !key.endsWith("_url"))
      .map(([key, item]) => [key, withoutLinks(item)]),
  );
}
