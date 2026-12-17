/**
 * Fields of a manifest that GitHub returns for its GitHub App, in the order of a bot file.
 */
const FIELD_LIST = [
  "name",
  "description",
  "url",
  "default_permissions",
  "default_events",
];

function isEmpty(value: unknown): boolean {
  return (
    value == null ||
    value === "" ||
    (typeof value === "object" && Object.keys(value).length === 0)
  );
}

/**
 * Returns the permissions without the `metadata` read permission, which GitHub gives every app.
 */
function withoutMetadata(permissions: unknown): unknown {
  return typeof permissions === "object" && permissions != null
    ? Object.fromEntries(
        Object.entries(permissions).filter(
          ([name, access]) => name !== "metadata" || access !== "read",
        ),
      )
    : permissions;
}

/**
 * Returns the fields of a bot's manifest that GitHub returns for its GitHub App: `name`, `description`, `url`, `default_permissions` and `default_events`, in that order. It leaves out empty fields, and the `metadata` read permission that GitHub gives every app, so that a bot file and its app compare as they are.
 */
export function comparableManifest(
  manifest: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    FIELD_LIST.map((field) => [
      field,
      field === "default_permissions"
        ? withoutMetadata(manifest[field])
        : manifest[field],
    ]).filter(([, value]) => !isEmpty(value)),
  );
}
