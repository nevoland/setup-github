import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

/**
 * Writes `value` to a JSON file, indented with 2 spaces and ending with a line break, and creates its folder when missing. The file starts with the `$schema` key of the file it replaces, if any, or else with `schema`, if given, when it is new.
 */
export async function writeJsonFile({
  path,
  schema,
  value,
}: {
  path: string;
  /**
   * Address of the JSON Schema of a new file, if any.
   */
  schema?: string;
  value: Record<string, unknown>;
}): Promise<void> {
  const previous = await readFile(path, "utf8")
    .then((text) => JSON.parse(text) as Record<string, unknown>)
    .catch(() => undefined);
  const schemaValue = previous === undefined ? schema : previous.$schema;
  await mkdir(dirname(path), { recursive: true });
  await writeFile(
    path,
    `${JSON.stringify(
      schemaValue === undefined ? value : { $schema: schemaValue, ...value },
      null,
      2,
    )}\n`,
  );
}
