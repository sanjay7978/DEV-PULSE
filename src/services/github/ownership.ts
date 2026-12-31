import { z } from "zod";
import { AppError } from "@/lib/errors";
import { githubGraphQL } from "./client";

const QUERY = `
query Ownership($login: String!) {
  user(login: $login) {
    login
    bio
    gists(first: 10, privacy: PUBLIC, orderBy: { field: CREATED_AT, direction: DESC }) {
      nodes { description files(limit: 5) { name text(truncate: 500) } }
    }
  }
}`;

const responseSchema = z.object({
  user: z
    .object({
      login: z.string(),
      bio: z.string().nullable(),
      gists: z.object({
        nodes: z.array(z.object({ description: z.string().nullable(), files: z.array(z.object({ name: z.string().nullable(), text: z.string().nullable() }).nullable()).nullable() }).nullable()).nullable(),
      }),
    })
    .nullable(),
});

/** Text only the account's owner can write: the bio and their newest public gists. */
export async function ownerWrittenTexts(username: string): Promise<string[]> {
  const { data } = await githubGraphQL<unknown>(QUERY, { login: username }, 10_000);
  const { user } = responseSchema.parse(data);
  if (!user || user.login.toLowerCase() !== username.toLowerCase()) throw new AppError("GitHub user not found", 404, "GITHUB_USER_NOT_FOUND");
  const gists = (user.gists.nodes ?? []).flatMap((gist) => (gist ? [gist.description, ...(gist.files ?? []).flatMap((file) => [file?.name, file?.text])] : []));
  return [user.bio, ...gists].filter((text): text is string => Boolean(text));
}
