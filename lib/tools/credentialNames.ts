/**
 * Returns the names of the variable and secret that hold the client identifier and the private key of a bot, from the name of its file: `bot` gives `BOT_CLIENT_ID` and `BOT_PRIVATE_KEY`.
 */
export function credentialNames(botName: string): {
  clientId: string;
  privateKey: string;
} {
  const prefix = botName
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return {
    clientId: `${prefix}_CLIENT_ID`,
    privateKey: `${prefix}_PRIVATE_KEY`,
  };
}
