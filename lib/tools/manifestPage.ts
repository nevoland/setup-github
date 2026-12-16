function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Returns a page that posts a GitHub App manifest to GitHub's app creation page as soon as it opens.
 */
export function manifestPage({
  action,
  manifest,
}: {
  /**
   * Address of GitHub's app creation page, with its `state` parameter.
   */
  action: string;
  manifest: Record<string, unknown>;
}): string {
  const title = escapeHtml(`Create ${String(manifest.name)}`);
  return `<!doctype html><title>${title}</title><form action="${escapeHtml(action)}" method="post"><input type="hidden" name="manifest" value="${escapeHtml(JSON.stringify(manifest))}"></form><script>document.forms[0].submit()</script>`;
}
