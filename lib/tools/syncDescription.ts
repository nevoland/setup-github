import type { GitHub, Reporter, Target } from "../types.ts";
import { diffLineList } from "./diffLineList.ts";

export interface DescriptionSync {
  /**
   * The description of the repository, empty when it has none.
   */
  current: string;
  /**
   * The description of `package.json`, empty when it has none.
   */
  description: string;
  /**
   * Changes nothing, and reports the diff between GitHub's description and that of `package.json` instead.
   */
  dryRun?: boolean;
  github: GitHub;
  /**
   * Path of `package.json`, which labels its side of the diff.
   */
  path: string;
  reporter: Reporter;
  target: Target;
}

/**
 * Sets the description of the repository to that of `package.json` when they differ, or removes it when `package.json` has none. A dry run changes nothing, and reports the diff between GitHub's description and that of `package.json` instead.
 */
export async function syncDescription({
  current,
  description,
  dryRun = false,
  github,
  path,
  reporter,
  target,
}: DescriptionSync): Promise<void> {
  if (description === current) {
    return;
  }
  if (dryRun) {
    reporter.change(
      `Would update the description of ${target.fullName} from ${path}`,
      diffLineList({
        after: { label: path, value: description },
        before: { label: "GitHub", value: current },
      }),
    );
    return;
  }
  await github.request("PATCH", `repos/${target.fullName}`, { description });
  reporter.change(
    description === ""
      ? `Removed the description, which ${path} doesn't set`
      : `Set the description to ${JSON.stringify(description)} from ${path}`,
  );
}
