import { z } from "zod";

/**
 * Server environment, validated with zod and split by feature so a missing
 * key only breaks the feature that needs it (e.g. no AI key still lets the
 * GitHub analysis run). Each section is parsed lazily on first use and cached.
 * Never import this module from a client component.
 */

const optionalString = z
  .string()
  .optional()
  .transform((value) => (value && value.trim() ? value.trim() : undefined));

const positiveInt = (fallback: number) => z.coerce.number().int().positive().default(fallback);

const authSchema = z.object({
  GOOGLE_CLIENT_ID: z.string().min(1, "GOOGLE_CLIENT_ID is required"),
  GOOGLE_CLIENT_SECRET: z.string().min(1, "GOOGLE_CLIENT_SECRET is required"),
  GOOGLE_REDIRECT_URI: z.string().url("GOOGLE_REDIRECT_URI must be an absolute URL"),
});

const githubSchema = z.object({
  GITHUB_TOKEN: optionalString,
  HOMEPAGE_PROBES: z.enum(["enabled", "disabled"]).default("disabled"),
});

// Free chat models that exist as of 2026-10 and support JSON mode and streaming. Not "openrouter/free": the chat eval
// caught it routing to a content-safety classifier, which answered a question with "User Safety: safe".
export const DEFAULT_OPENROUTER_MODELS = "cohere/north-mini-code:free,dots-studio/dots-3-note-preview:free,nvidia/nemotron-3.5-super-vl:free";

const aiSchema = z.object({
  GEMINI_API_KEY: optionalString,
  GEMINI_MODEL: z.string().min(1).default("gemini-2.5-flash"),
  GEMINI_EMBEDDING_MODEL: z.string().min(1).default("gemini-embedding-001"),
  OPENROUTER_API_KEY: optionalString,
  /** One model or a comma-separated fallback list; OpenRouter tries them in order. Free variants end in ":free". */
  OPENROUTER_MODEL: z.string().min(1).default(DEFAULT_OPENROUTER_MODELS),
});

const rateLimitSchema = z.object({
  RATE_LIMIT_USER_PER_HOUR: positiveInt(10),
  RATE_LIMIT_IP_PER_HOUR: positiveInt(20),
  AI_DAILY_CALL_LIMIT: positiveInt(200),
  // Fresh analyses a signed-out visitor may start per day (cache hits are free).
  ANON_ANALYSES_PER_DAY: positiveInt(1),
  // Secret HMAC key for all IP-derived quota buckets.
  ANON_HASH_SALT: optionalString,
  GOOGLE_CLIENT_SECRET: optionalString,
}).transform(({ GOOGLE_CLIENT_SECRET, ANON_HASH_SALT, ...limits }) => ({
  ...limits,
  ANON_HASH_SALT: ANON_HASH_SALT ?? GOOGLE_CLIENT_SECRET,
}));

const cacheSchema = z.object({
  ANALYSIS_CACHE_TTL_HOURS: positiveInt(24),
});

export type AuthEnv = z.infer<typeof authSchema>;
export type GitHubEnv = z.infer<typeof githubSchema>;
export type AiEnv = z.infer<typeof aiSchema>;
export type RateLimitEnv = z.infer<typeof rateLimitSchema>;

function lazy<T>(name: string, schema: z.ZodType<T, z.ZodTypeDef, unknown>): () => T {
  let cached: T | undefined;
  return () => {
    if (cached) return cached;
    // Empty strings from .env files are treated as "not set".
    const source = Object.fromEntries(
      Object.entries(process.env).map(([key, value]) => [key, value === "" ? undefined : value]),
    );
    const result = schema.safeParse(source);
    if (!result.success) {
      const issues = result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ");
      throw new Error(`Invalid ${name} environment configuration — ${issues}`);
    }
    cached = result.data;
    return cached;
  };
}

export const getAuthEnv = lazy("auth", authSchema);
export const getGitHubEnv = lazy("GitHub", githubSchema);
export const getAiEnv = lazy("AI", aiSchema);
export const getRateLimitEnv = lazy("rate limit", rateLimitSchema);
export const getCacheEnv = lazy("cache", cacheSchema);
