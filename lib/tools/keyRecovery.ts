import type { Target } from "../types.ts";

/**
 * Explains how to store the private key of an existing GitHub App by hand.
 */
export function keyRecovery({
  botName,
  serverUrl,
  slug,
  target,
}: {
  botName: string;
  serverUrl: string;
  slug: string;
  target: Target;
}): string {
  const settings = target.isOrganization
    ? `${serverUrl}/organizations/${target.owner}/settings/apps/${slug}`
    : `${serverUrl}/settings/apps/${slug}`;
  return `Generate a private key at ${settings}, run setup-github again with \`--private-key ${botName}=<file>\`, then delete the file.`;
}
