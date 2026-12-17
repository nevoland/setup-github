import type { CredentialStore } from "../types.ts";

const CLIENT_ID_SUFFIX = "_CLIENT_ID";
const PRIVATE_KEY_SUFFIX = "_PRIVATE_KEY";

export interface StoredCredentials {
  /**
   * Client identifier of the GitHub App, which the variable holds.
   */
  clientId: string;
  names: { clientId: string; privateKey: string };
}

/**
 * Lists the credentials of bots that a store holds, as `storeCredentials` stores them: each `<NAME>_CLIENT_ID` variable that goes with a `<NAME>_PRIVATE_KEY` secret for Actions, with the client identifier that the variable holds.
 */
export function storedCredentialList({
  actionsSecretList,
  variableMap,
}: Pick<
  CredentialStore,
  "actionsSecretList" | "variableMap"
>): StoredCredentials[] {
  return Object.entries(variableMap).flatMap(([variable, clientId]) => {
    const names = {
      clientId: variable,
      privateKey: `${variable.slice(0, -CLIENT_ID_SUFFIX.length)}${PRIVATE_KEY_SUFFIX}`,
    };
    return variable.endsWith(CLIENT_ID_SUFFIX) &&
      actionsSecretList.includes(names.privateKey)
      ? [{ clientId, names }]
      : [];
  });
}
