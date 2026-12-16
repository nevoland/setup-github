/**
 * Returns the slug GitHub gives to a GitHub App from its name: `My Bot` gives `my-bot`.
 */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
