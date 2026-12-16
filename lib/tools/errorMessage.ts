/**
 * Returns the message of an error, or the error itself as a string when it isn't one.
 */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
