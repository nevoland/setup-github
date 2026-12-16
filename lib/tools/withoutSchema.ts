/**
 * Returns the object without its `$schema` key, which only serves editors.
 */
export function withoutSchema<Value extends object>(value: Value): Value {
  return Object.fromEntries(
    Object.entries(value).filter(([key]) => key !== "$schema"),
  ) as Value;
}
