import type { RepositoryAbout } from "../types.ts";

/**
 * Returns the description and topics of a repository as GitHub returns it, an empty description when it has none, as GitHub returns `null` then, and no topics when it holds no `topics` list.
 */
export function aboutFromRepository(
  repository: Record<string, unknown>,
): RepositoryAbout {
  return {
    description:
      typeof repository.description === "string" ? repository.description : "",
    topicList: Array.isArray(repository.topics)
      ? (repository.topics as string[])
      : [],
  };
}
