/**
 * Returns the GitHub topic that a keyword of `package.json` stands for: the keyword in lower case, as GitHub saves topics, with a dash for each run of spaces, such as `state-machine` for `State machine`. GitHub refuses the result when the keyword holds other characters than letters, digits, dashes and spaces.
 */
export function topicFromKeyword(keyword: string): string {
  return keyword.trim().toLowerCase().replace(/\s+/g, "-");
}
