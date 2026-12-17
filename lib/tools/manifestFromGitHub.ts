import type { GitHubApp } from "../types.ts";
import { comparableManifest } from "./comparableManifest.ts";

/**
 * Returns a GitHub App, as GitHub returns it, in the format of a bot file, with the only fields that GitHub returns, as `comparableManifest` keeps them.
 */
export function manifestFromGitHub(app: GitHubApp): Record<string, unknown> {
  return comparableManifest({
    default_events: app.events,
    default_permissions: app.permissions,
    description: app.description,
    name: app.name,
    url: app.external_url,
  });
}
