# Architecture and design decisions

[← README](../README.md)

DevPulse is a single Next.js App Router application deployed on Vercel. There is no separate backend: API routes run as serverless functions.

```mermaid
flowchart LR
  user([Browser]) -->|Google OAuth + PKCE| auth[/api/auth/*/]
  user -->|POST username| analyze[/api/analyze/]
  user -->|GET| share[/report/:username + OG image/]

  subgraph vercel [Vercel serverless functions]
    auth
    analyze
    share
    iq[/api/interview-questions/]
    jm[/api/job-match/]
    chat[/api/profile-chat/]
    rag[[services/rag<br/>chunks · hybrid retrieval]]
    badge[/api/badge/:username/]
    pipeline[services/analysis.ts]
    engine[[src/engine<br/>pure + deterministic]]
    ai[services/ai<br/>Gemini → OpenRouter → rules]
  end

  analyze -->|cache miss| pipeline
  pipeline --> gh[(GitHub GraphQL)]
  pipeline --> engine
  pipeline --> ai
  iq --> ai
  user -->|question| chat
  chat --> rag
  rag -->|pgvector + full-text| pg
  rag -->|README text| gh
  rag -->|embeddings| llm
  chat -->|streamed, cited answer| ai
  jm -->|extract requirements from the JD only| ai
  jm --> pg
  badge -->|stored report, edge-cached| pg
  readme([GitHub README]) --> badge
  ai --> llm[(Gemini / OpenRouter)]

  auth --> pg[(Postgres / Neon)]
  analyze -->|sessions · rate limits · cache · history| pg
  share --> pg
  iq --> pg
```

The request path for an analysis:

```
Browser ──► POST /api/analyze          (cache miss → NDJSON stream of stage events + result)
              1. same-origin check, session lookup .................. Postgres
              2. zod-validate { username }
              3. cache lookup (username + scoring version) .......... Postgres ── hit ──► plain JSON response
              4. rate limit: per user + per IP ...................... Postgres
              5. GitHub GraphQL: small pages and batches, split on failure
                   profile + 100 repos ∥ contribution calendar
                   → root files, README, manifests, workflows, authored-commit
                     counts, recent commits + CI results for the top 24 repos
                   → file trees of the top 12 repos → sampled test and source files
                   (homepage links are checked in parallel, outside GitHub)
              6. src/engine  (pure, deterministic, no I/O)
                   facts → classification/weights → technologies → score + evidence
              7. AI insights: Gemini → OpenRouter → rule-based
                   untrusted text isolated · zod-validated · grounded
              8. response validated against the shared zod schema → cache
```

| Path | Responsibility |
|---|---|
| `src/engine/` | **Pure scoring engine**: no Next, Prisma, or network imports. `analyzeProfile(profile, now)`, `scoreForRole(result, role)` |
| `src/services/github/` | GraphQL client and profile fetcher (produces the engine's `ProfileInput`) |
| `src/services/ai/` | LLM providers, prompt construction, output validation, grounding filter, fallback chain |
| `src/services/analysis.ts` | The pipeline (GitHub → engine → AI), free of HTTP/DB so the eval script reuses it |
| `src/app/api/` | Route handlers: `analyze` (streams NDJSON progress), `auth/login`, `auth/callback`, `auth/logout` |
| `src/app/report/[username]/` | Public share page and its dynamic Open Graph image (`next/og`) |
| `src/app/compare/` | Side-by-side comparison |
| `src/app/versus/` | Versus mode: the battle page and its poster image; `/versus` redirects to Compare's battle mode |
| `src/app/api/interview-questions/`, `src/app/api/history/` | Interview questions (grounded LLM + cache) and history removal |
| `src/app/api/job-match/`, `src/lib/job-match.ts`, `src/services/ai/job-requirements.ts` | JD requirement extraction (LLM + keyword fallback, grounded to the JD text, cached by hash) and the deterministic matcher |
| `src/app/api/badge/[username]/`, `src/lib/badge.ts` | Public SVG score badge |
| `src/lib/improvement-plan.ts` | "Next steps" derived from score signals with headroom |
| `src/services/rag/`, `src/services/ai/profile-chat.ts`, `src/app/api/profile-chat/` | "Ask this profile": chunking (trusted facts vs self-reported README text), pgvector + full-text retrieval with RRF, streamed answers with citation checks |
| `src/lib/score-history.ts`, `src/lib/score-diff.ts`, `src/app/api/score-history/` | Score snapshots per analysis and "what changed" |
| `src/app/shortlist/`, `src/lib/shortlist.ts`, `src/app/api/job-requirements/` | Shortlist mode: parsing, deterministic ranking, CSV export; JD requirements extracted once per shortlist |
| `src/components/report/` | The report UI (gauge, evidence breakdown, cited insights, radar), shared by dashboard, share page, and landing demo |
| `src/demo/` | Landing-page sample: a saved GitHub snapshot + AI text (`npm run demo:generate`), re-scored by the current engine in `demo-report.ts` |
| `src/lib/` | Auth/sessions, rate limiter, analysis cache, env validation, shared API schemas, structured logger |
| `scripts/eval-insights.mts` | Eval harness for the AI layer |
| `e2e/` | Playwright tests and the seeded-database global setup |
| `.github/workflows/ci.yml` | CI: typecheck, lint, unit tests, build, e2e |
| `prisma/` | Schema and migrations: 16 models covering users, sessions, rate limits, cached reports and AI results, score snapshots, chat passages, roadmaps and recruiter links |

## Design decisions

**Database sessions, not JWTs.** A session is a random 256-bit token in an `HttpOnly` cookie; Postgres stores only its SHA-256 hash. Sessions can be revoked instantly (logout deletes the row), a database leak doesn't yield usable cookies, and the session lookup is one indexed query the dashboard needs anyway. JWTs would save that query but make revocation hard, which isn't a good trade for an app with a database already in the request path.

**Postgres rate limiter, not Redis or in-memory.** On serverless, every instance has its own memory, so an in-memory limiter allows N × the limit. A fixed-window counter with one atomic `INSERT … ON CONFLICT DO UPDATE … RETURNING count` is correct across instances, costs one round trip, and needs no extra service on the free tier. Redis (e.g. Upstash) would be faster and offer sliding windows; at this traffic, the extra dependency isn't worth it.

**A heuristic score with an LLM narrative, not an LLM score.** The number is computed by a pure, deterministic engine: the same input always gives the same score, every point has inspectable evidence, it can be unit-tested against adversarial profiles, and it can't be talked into a higher number. LLMs are good at the part that's actually language: summarizing, explaining, and writing questions. They're constrained to facts the engine produced and checked afterwards.

**Grounding, not just prompting.** The prompt asks the model not to invent skills, and a post-filter enforces it: strengths must cite repos that exist and count, and sentences naming technologies the engine didn't detect are removed. Untrusted profile text (bios, repo descriptions) is sanitized and sent as delimited data, never as instructions. The eval reports how often the filter had to act.

**GraphQL over REST.** The REST version made ~120 API calls and ~300 raw file fetches per profile and silently scored rate-limited runs as low. One query for a whole profile then got 502s on established accounts, so it now reads small pages and batches, splits what fails, stops when GitHub asks it to back off, and reports what it couldn't read. The profile, calendar and detail queries collect metadata first. Optional proof queries then sample source files and trees within the same deadline. The query uses only fields a token with **no scopes** can read; organization accounts are detected with one unauthenticated REST call instead of a GraphQL field that needs `read:org`.

**Cache keyed by scoring version.** Analyses are cached per `(username, SCORING_VERSION)`, and the version is stamped on every report. Public links continue to show the latest compatible saved snapshot when a profile has yet to be analyzed under the current version. AI results live 24 h; rule-based fallbacks only 1 h, so an LLM outage doesn't pin a worse report. An incomplete GitHub read is kept for 10 minutes and never replaces a current complete report.

**Streaming progress over NDJSON.** An uncached analysis takes many seconds. The route streams real stage events (`fetching → detecting → scoring → insights`) followed by the result, which needs nothing beyond `fetch` and a `ReadableStream`: no WebSockets, and it fits Vercel's 60 s function limit. Errors before the stream starts are ordinary JSON responses with status codes.

**Free-tier AI quotas are a design constraint.** Gemini's free tier allows 20 text requests per day per model, shared by insights, chat, interview questions and job-match extraction. A 429 that reports a *daily* quota (Gemini's `QuotaFailure`/`RetryInfo`, OpenRouter's per-day limit) is treated as non-retryable and puts that provider in a cooldown until it resets, so later requests go straight to OpenRouter's free models instead of spending two failing calls first. OpenRouter gets a list of free models and fails over between them server-side. When everything is exhausted, features fall back to their rule-based versions. `npm run ai:status` shows what's left.

**Graceful degradation everywhere.** No LLM key, an exhausted daily cap, or a provider outage still produces a complete report with rule-based insights (labelled as such). A GitHub timeout on commit history retries without it. A missing env var only disables the feature that needs it.

**Job match: the LLM reads the job, never the candidate.** The model's only task is to turn a job description into a list of requirements, and every requirement it returns must appear in the JD text (whole-term, alias-aware) or it's dropped. Matching those requirements against a candidate is deterministic code over the same evidence as the score. So a candidate can't write anything that inflates their own match, the same JD gives the same result for every candidate, and the fit score can't hallucinate. Requirements are cached by a hash of the normalized JD, so screening ten candidates against one role costs one LLM call. The JD text itself is never stored.

**RAG: hybrid retrieval, no vector index, two kinds of source.** Each profile's index is small (65 chunks for the sample profile), so retrieval is an exact scan filtered by username. An ANN index (HNSW/IVFFlat) would add build cost and approximation for no speed gain at this size. Embeddings alone miss exact names ("Stripe", a repo name), and full-text search alone misses paraphrases, so both run and are merged with reciprocal-rank fusion. Chunks are either **facts** DevPulse wrote from the analysis, or **README text**, which is the developer's own claim: README text goes into the prompt as untrusted data, the model must say "according to the README" when it relies on it, and the UI badges each source. Citations to sources that weren't provided are removed, and an answer that cites nothing is flagged. The index is built on the first question (so analysis stays fast and older reports work) and reused until the report changes. Without a Gemini key, retrieval falls back to full-text search; without any LLM, the relevant passages are shown instead of an answer.

**Score history compares like with like.** Every fresh analysis stores a small snapshot (score, category scores, code-backed technologies). A new scoring version changes what a score means, so "what changed" and "up N since" only compare snapshots of the same version, and the chart marks version changes.

**Print stylesheet instead of a PDF library.** PDF export uses `@media print` and the browser's "Save as PDF": zero dependencies and selectable text, versus several hundred KB for a client-side PDF renderer.

## Observability

Server logs are single-line JSON from a small dependency-free logger ([`src/lib/logger.ts`](../src/lib/logger.ts)), so Vercel's log search can filter on any field. Every API request gets a request id (Vercel's `x-vercel-id` when present), returned as `X-Request-Id` and attached to every line the request writes, plus a closing `request` line with status and latency.

An uncached analysis logs one `analysis` event:

```json
{"level":"info","event":"analysis","requestId":"…","route":"analyze","username":"octocat","cached":false,
 "score":61,"scoringVersion":"2026.10.1","timings":{"githubMs":2140,"engineMs":38,"aiMs":6120},
 "insightsSource":"gemini","provider":"gemini","fallbackUsed":false,"inputTokens":3810,"outputTokens":702,
 "grounding":{"strengthsDropped":0,"sentencesRemoved":1,"invalidCitations":[],"ungroundedTechnologies":["Kubernetes"]},"aiBudgetExhausted":false}
```

Failures are logged with a code (`analysis_failed`, `github_detail_batch_retry`, `github_token_rejected`, `cache_store_failed`…); unexpected errors include a short stack, but users only ever see the safe message. Tokens, cookies, emails, and IPs are never logged.

## Security

- Google OAuth 2.0 with `state` and PKCE (S256), verified in the callback.
- Opaque 256-bit session tokens in `HttpOnly`, `SameSite=Lax`, `Secure` (production) cookies; only their SHA-256 hash is stored.
- Postgres-backed rate limiting that holds across serverless instances: per user and per IP per hour, plus a global daily LLM cap.
- Same-origin checks on state-changing POST routes; logout is POST-only.
- All inputs, LLM outputs, cached rows, and API responses validated with zod; server secrets never reach the client.
- Resumes are read in memory and never stored or logged; contact details are redacted and AI-addressed lines removed before any LLM call, and only extracted claims and checked resume lines are cached (7 days).
