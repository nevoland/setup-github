import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

/**
 * Creates a temporary folder holding the given files, keyed by relative path, and returns its path.
 */
export async function createTempDirectory(
  fileMap: Record<string, unknown>,
): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "setup-github-"));
  await Promise.all(
    Object.entries(fileMap).map(async ([path, content]) => {
      const filePath = join(directory, path);
      await mkdir(dirname(filePath), { recursive: true });
      await writeFile(
        filePath,
        typeof content === "string" ? content : JSON.stringify(content),
      );
    }),
  );
  return directory;
}
