import { resolve } from "node:path";

/**
 * Returns the private key file of each bot, keyed by bot file name, from `--private-key` values such as `bot=key.pem`, or `key.pem` when there is only one bot. Relative paths start from `baseDirectory`.
 */
export function parsePrivateKeyList(
  valueList: readonly string[],
  botNameList: readonly string[],
  baseDirectory: string,
): Record<string, string> {
  return Object.fromEntries(
    valueList.map((value) => {
      const separator = value.indexOf("=");
      const botName = value.slice(0, separator);
      if (separator > 0 && botNameList.includes(botName)) {
        return [botName, resolve(baseDirectory, value.slice(separator + 1))];
      }
      const [onlyBotName] = botNameList;
      if (onlyBotName === undefined || botNameList.length > 1) {
        throw new Error(
          botNameList.length === 0
            ? `--private-key ${value}: there is no bot to store it for.`
            : `--private-key ${value}: name its bot, as in --private-key <bot>=<file>, among ${botNameList.join(", ")}.`,
        );
      }
      return [onlyBotName, resolve(baseDirectory, value)];
    }),
  );
}
