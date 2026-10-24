<div align="center">

# DevPulse AI

### Turn a public GitHub profile into a structured, evidence-based developer report.

[![Next.js](https://img.shields.io/badge/Next.js-15-black?logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Prisma](https://img.shields.io/badge/Prisma-6-2D3748?logo=prisma&logoColor=white)](https://www.prisma.io/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Neon-4169E1?logo=postgresql&logoColor=white)](https://neon.tech/)
[![CI](https://github.com/sanjay7978/DEV-PULSE/actions/workflows/ci.yml/badge.svg)](https://github.com/sanjay7978/DEV-PULSE/actions/workflows/ci.yml)
[![Vitest](https://img.shields.io/badge/tested_with-Vitest-6E9F18?logo=vitest&logoColor=white)](https://vitest.dev/)
[![Playwright](https://img.shields.io/badge/e2e-Playwright-2EAD33?logo=playwright&logoColor=white)](https://playwright.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-22C55E)](./LICENSE)

[Live demo](https://dev-pulse-alpha-nine.vercel.app) · [Report a bug](https://github.com/sanjay7978/DEV-PULSE/issues)

</div>

---

## What it does

Enter a GitHub username and DevPulse produces a recruiter-ready report:

- **Developer Intelligence Score (0–100).** Deterministic and rule-based, with **evidence for every point**: expand any category to see which signals and which repositories produced it. No LLM is involved in the number.
- **Technology detection from code, not prose.** Dependencies (`package.json`, `requirements.txt`, `pyproject.toml`), config files, CI workflows, and GitHub language stats. Technologies only *mentioned* in READMEs or topics are shown separately and never scored.
- **Honest repo accounting.** Forks and empty repos count for nothing; tutorial clones, unmodified boilerplate, bulk uploads, and repos mostly written by others are discounted, with the reason shown.
- **Grounded AI insights.** A summary, strengths, areas with limited evidence, a project briefing, and suggested roles. Every strength cites the repositories that support it; claims citing non-existent repos or undetected technologies are filtered out before you see them.

Anyone can open the landing page and read a full sample report without signing in. Running new analyses requires Google sign-in. Every report gets a **shareable public URL** (`/report/<username>`) with a generated Open Graph preview image; report pages are `noindex`, because they are automated assessments of real people.

**Hiring** (signed in, `/w`). DevPulse is growing into a hiring platform for recruiting students, where GitHub analysis is one source of evidence among several (LeetCode, Codeforces and resumes are next; see the roadmap).
- **Workspaces** for your company (or one per client). Invite teammates with **single-use links** that expire after 7 days; like session tokens, only the link's SHA-256 hash is stored. Roles: **owner** (roles, deleting the workspace), **admin** (invites, removing members, deleting jobs and candidates) and **member**. A workspace always keeps at least one owner, and the same pure rules (`src/lib/workspace-rules.ts`) drive both the UI and the API.
- **Jobs and campus drives** with a type (internship, full-time, campus drive), status, location and score weighting. Paste the description and its requirements are extracted **once**, when the job is saved (at most one AI request, none if that text was seen before).
- **A pipeline board for every job**: Applied → Screened → Online test → Interview → Offer → Hired / Rejected. Move cards by **drag and drop** or with each card's **"Move to" menu** (keyboard-accessible), with an optional reason when rejecting. Every card shows the candidate's **score, job fit ("Fit 70 · 9/11") and top code-backed technologies**, computed from their stored GitHub report with the same pure functions as the shortlist; no analysis runs until you click **Analyze**, and bulk analysis spends no AI quota.
- **Candidates**: add them by hand (name, GitHub username or profile link, email, college, graduation year), or send a whole **shortlist into a job** in one click. The same GitHub username, in any spelling, reuses the existing candidate instead of duplicating them. Each candidate page has their details, every job they're in, **notes** for the team, an activity timeline and the **full GitHub report** (with job match, chat and interview questions).
- **Problem solving from LeetCode and Codeforces.** Add a student's LeetCode username or Codeforces handle (links work too) and DevPulse collects their public data: problems solved by difficulty, topics practiced, contest rating, and consistency over the past year. Each platform gets a 0–100 score where every point shows the numbers behind it, and the card shows "DSA 87". Hard problems count more than easy ones, a contest rating needs 3+ contests to count, and padding is flagged ("99% of solved problems are easy", "most of the year's submissions happened in one week"). The dimension takes the **stronger** platform, so preferring one is never a penalty, and a student with neither is **"not assessed", never zero**. Codeforces uses its official API; LeetCode has no official API, so DevPulse reads the same public data its profile pages show and labels it as unofficial. Data is cached for 12 hours and shared across workspaces, and `CODING_SOURCES_ENABLED=false` switches fetching off.
- **Activity feed** per workspace, job and candidate: who added whom, who moved whom where and why.
- **Isolation**: every query is scoped by workspace and non-members get a 404, so neither a workspace nor any id inside it (job, candidate, application, note) is reachable from another team. Writes check the origin and are rate-limited. Deleting a candidate deletes their applications, notes and history too: candidate data is personal data.

![Hiring pipeline board](docs/screenshots/hiring-board.png)

![Problem solving from LeetCode and Codeforces](docs/screenshots/problem-solving.png)

**For hiring workflows** (signed in):
- **Shortlist mode.** Paste up to ten GitHub usernames, optionally with a job description, and get a ranked table: score (or role-weighted score), job fit with required skills and gaps, and top technologies, with a **CSV export**. The JD is read once for the whole shortlist and each candidate is matched in the browser. Shortlist analyses skip AI insights, so ranking ten people costs no AI quota. CSV cells that look like spreadsheet formulas are neutralized, because names and repos are user-written.
- **Ask this profile (RAG).** Ask "What has this person built with AI?" or "Any production deployments?" and get a streamed answer where every claim links to its source. Sources are of two kinds, labelled for the recruiter:
  - **Code evidence:** facts DevPulse derived from dependencies, config, CI and commits.
  - **README · self-reported:** the developer's own words.

  Retrieval is hybrid (pgvector embeddings plus Postgres full-text search, fused with reciprocal-rank fusion), and citations are checked after generation. When nothing supports an answer, it says so instead of guessing.
- **Job-description match.** Paste a job description and see which requirements this person's code actually demonstrates: a job-fit score, "9 of 11 required skills demonstrated", every requirement with the repositories behind it, gaps to ask about in the interview, and what GitHub simply can't show (years of experience, soft skills). The LLM only *extracts* requirements from the JD, and anything it names that isn't in the text is dropped. The match itself is deterministic and uses the same evidence as the score. The JD text is never stored.
- **Role-specific scoring.** Re-weight any report for Frontend, Backend, or ML/AI in one click. It runs in the browser from the stored evidence, with no refetch, and the choice is kept in share links (`?role=backend`).
- **Side-by-side comparison** of two developers (`/compare?a=&b=`) under the same role weighting: component table, shared vs unique code-backed technologies, cited strengths.
- **Interview questions** generated per report: strength questions about specific repositories the person wrote, plus neutral questions about areas with limited public evidence, each with what a strong answer shows. Grounded like the insights; cached per report.
- **Analysis history** on the dashboard; reopening a report is instant and free (served from the cache).
- **PDF export** via the browser's "Save as PDF", with a dedicated print stylesheet (light, evidence expanded, no navigation) and no PDF library.

**For developers:**
- **Score history.** "Up 8 since Aug 18": a trend line across analyses and what changed since the last one (category deltas, technologies newly backed by code, new original repos). Scores from different scoring versions are never compared.
- **Next steps.** Every report lists the score signals with the most headroom, the potential gain, and which of your repos to start with ("Add a CI workflow, +3: start with Fin-Track, StudySync"). Only real engineering work is suggested, because the engine scores structure, not keywords.
- **README badge.** Embed your score in your GitHub profile. It comes as a flat pill or a card with category bars, in light or dark, optionally role-weighted:

  ```markdown
  [![DevPulse score](https://dev-pulse-alpha-nine.vercel.app/api/badge/<username>?style=card)](https://dev-pulse-alpha-nine.vercel.app/report/<username>)
  ```

  The badge reads the stored report only, never starts an analysis, and is edge-cached for an hour.

**UX details:** analysis progress is streamed from the server as real stages (fetching → detecting → scoring → insights), not a fake timer. Light and dark themes with no flash on load. Responsive down to 320 px. Specific states for user not found, organization accounts, rate limits, expired sessions, and profiles with no original repos. Axe (WCAG 2 A/AA + best practices) reports zero violations on the landing, dashboard, and report pages in both themes.

## Screenshots

<!-- Regenerate with `npm run build && npm run screenshots` (Playwright, seeded local DB, no network). -->

| Report on the dashboard | Shared report, dark theme |
|---|---|
| ![Dashboard report with score, evidence-backed insights, and the score breakdown](docs/screenshots/dashboard-report.png) | ![Public share page in dark mode](docs/screenshots/report-dark.png) |

| Side-by-side comparison | Role weighting (ML / AI) | Open Graph image |
|---|---|---|
| ![Comparison of two developers by category](docs/screenshots/compare.png) | ![Score re-weighted for an ML role with stack fit](docs/screenshots/role-weighting.png) | ![Generated social preview card](docs/screenshots/og-image.png) |

| Ask this profile (real Gemini answer) | Job-description match |
|---|---|
| ![Streamed answer with S1–S3 citation chips and source cards labelled code evidence or README self-reported](docs/screenshots/profile-chat.png) | ![Job fit gauge with each requirement's status and evidence repositories](docs/screenshots/job-match.png) |

**Shortlist: candidates ranked against a job**

![Two candidates ranked by job fit with required skills, gaps, and a CSV export button](docs/screenshots/shortlist.png)

| Score history and next steps | README badges |
|---|---|
| ![Up 8 since a date, a sparkline, what changed, and the next steps](docs/screenshots/progress.png) | ![Card and flat SVG badges in light and dark](docs/screenshots/badges.png) |

The comparison is against a synthetic fixture profile used by the e2e tests. The job match uses [this sample job description](src/lib/__tests__/fixtures/ai-engineer-jd.txt) with keyword extraction (the e2e server has no LLM key). A demo GIF of a live analysis (streamed stages → report) is still to be recorded: <!-- TODO: docs/demo.gif -->

## Architecture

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
              3. cache lookup (username + scoring version) .......... Postgres ── hit ──► response (~20 ms)
              4. rate limit: per user + per IP ...................... Postgres
              5. GitHub GraphQL: 5 requests in 2 rounds
                   profile + 100 repos ∥ contribution calendar
                   → root files, README, manifests, workflows,
                     authored-commit counts for the top 24 repos
              6. src/engine  (pure, deterministic, ~40 ms)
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
| `src/app/api/interview-questions/`, `src/app/api/history/` | Interview questions (grounded LLM + cache) and history removal |
| `src/app/api/job-match/`, `src/lib/job-match.ts`, `src/services/ai/job-requirements.ts` | JD requirement extraction (LLM + keyword fallback, grounded to the JD text, cached by hash) and the deterministic matcher |
| `src/app/api/badge/[username]/`, `src/lib/badge.ts` | Public SVG score badge |
| `src/lib/improvement-plan.ts` | "Next steps" derived from score signals with headroom |
| `src/services/rag/`, `src/services/ai/profile-chat.ts`, `src/app/api/profile-chat/` | "Ask this profile": chunking (trusted facts vs self-reported README text), pgvector + full-text retrieval with RRF, streamed answers with citation checks |
| `src/lib/score-history.ts`, `src/lib/score-diff.ts`, `src/app/api/score-history/` | Score snapshots per analysis and "what changed" |
| `src/app/shortlist/`, `src/lib/shortlist.ts`, `src/app/api/job-requirements/` | Shortlist mode: parsing, deterministic ranking, CSV export; JD requirements extracted once per shortlist |
| `src/components/report/` | The report UI (gauge, evidence breakdown, cited insights, radar), shared by dashboard, share page, and landing demo |
| `src/demo/demo-report.json` | Static sample report for the landing page (`npm run demo:generate`) |
| `src/lib/` | Auth/sessions, rate limiter, analysis cache, env validation, shared API schemas, structured logger |
| `scripts/eval-insights.mts` | Eval harness for the AI layer |
| `e2e/` | Playwright tests and the seeded-database global setup |
| `.github/workflows/ci.yml` | CI: typecheck, lint, unit tests, build, e2e |
| `prisma/` | Schema and migrations (`User`, `Session`, `RateLimitBucket`, `Analysis`, `AnalysisHistory`, `InterviewQuestionSet`, `JobRequirementSet`, `ScoreSnapshot`, `ProfileChunk`) |

## How scoring works

Five capped categories sum to 100. Each category is a set of signals; each signal has a maximum, a value, and the evidence that produced it.

| Category | Max | Signals |
|---|---:|---|
| Repository quality | 30 | Substantive READMEs (10) · structured docs with setup/usage (6) · deployed demos via the repo homepage field (5) · licenses (4) · descriptions + topics (5) |
| Project complexity | 25 | Multi-layer apps combining auth/database/API/realtime/payments/AI/queues/cloud, from dependencies (12) · breadth of those integrations (8) · substantial codebases (5) |
| Skill diversity | 20 | Engineering areas with code-backed technologies (12) · distinct code-backed technologies (8) |
| Activity | 15 | Weeks with contributions in the last year (8) · recency (4) · projects with ≥10 authored commits pushed this year (3) |
| Engineering practices | 10 | Automated tests (4) · CI workflows that run something (3) · static typing (2) · containerization (1) |

**Repo weights.** Each repo's contribution is multiplied by a weight: original work 1.0, single-commit bulk uploads ×0.6, repos where the user authored <25% of commits 0.5, tutorial names (`todo`, `*-clone`, `weather-app`…) or unmodified CRA/Vite/Next boilerplate READMEs 0.3, forks and empty repos 0. All discounted repos together count as at most one full repo.

**Anti-gaming properties** (each covered by a unit test):

- Keywords in a README earn nothing: complexity comes from dependencies, not prose.
- 30 empty repos, or a forks-only profile, score 0.
- Ten polished-looking tutorial clones score ~30 vs ~75 for two real projects.
- Count-based signals saturate: 50 copies of a good repo score within 3 points of 4 copies.
- Stars are not scored, so they can't be farmed.
- Results are deterministic and independent of input order; the scoring version is stamped on every report and keys the cache.

**Role weighting.** The default ("General") weights are shown above. Role presets keep each category's achieved fraction and re-weight it, and add a **stack fit** component (coverage of the role's technology areas):

| Role | Quality | Complexity | Diversity | Activity | Practices | Stack fit (areas) |
|---|---:|---:|---:|---:|---:|---|
| General | 30 | 25 | 20 | 15 | 10 | — |
| Frontend | 25 | 15 | 10 | 15 | 15 | 20 (frontend, testing) |
| Backend | 20 | 25 | 10 | 15 | 10 | 20 (backend, database, DevOps) |
| ML / AI | 20 | 15 | 10 | 15 | 10 | 30 (AI/ML) |

**Known limitations.**

- The score measures *breadth of public application engineering*. Library authors and people with one monumental repo (e.g. `torvalds`, 39) score lower than their real impact.
- Private work is invisible.
- Authored-commit counts depend on commit emails being linked to the GitHub account; if no repo has attributed commits, authorship discounts are switched off rather than penalizing the user.
- Only the 24 most relevant repos get file-level analysis.

## AI layer

- **Separation of instructions and data.** Instructions live only in the system prompt. Text a GitHub user controls (bio, repo names, descriptions, topics) is sanitized, length-capped, and passed in a delimited `<untrusted_profile_data>` block. Facts DevPulse computed are passed separately as trusted.
- **Structured, cited output.** Strengths are `{ claim, repos[] }`. Gemini uses a `responseSchema`; OpenRouter uses JSON mode; both are zod-validated.
- **Grounding filter.** After generation, strengths citing repos that don't exist (or are forks/empty) are dropped, and any strength or sentence naming a technology that wasn't detected is removed. If too few strengths survive, rule-based strengths (which cite repos by construction) fill in.
- **Resilience and cost.** Gemini → OpenRouter → rule-based, one retry per provider for 429/5xx/timeouts, a 25 s budget, "thinking" disabled on Flash models, and a global daily LLM cap.

### Eval

`npm run eval` runs the real pipeline against 8 accounts with different shapes (sparse, systems, frontend, prolific OSS, ML, framework author, ML educator, app developer) and reports schema validity, citation validity, hallucinated technologies caught by the filter, and anything ungrounded that leaked into the final output. Latest run (Gemini 2.5 Flash), see [`eval/results`](./eval/results):

| Metric | Result |
|---|---|
| Profiles completed | 8/8 |
| LLM output passing schema validation | 100% |
| Invalid repo citations | 0 |
| Undetected technologies named by the model | 0 |
| Ungrounded technologies in final output | 0 |
| Median end-to-end latency | 14.1 s |

Eight well-known profiles is a small sample; the filter's behavior on bad output is verified by unit tests with deliberately hallucinated input.

**Profile chat eval.** `npm run eval:chat` asks the same 8 profiles three fixed questions through the real RAG pipeline ("What has this person built with AI or machine learning?", "Is there evidence of production deployments?", "Do they have Kubernetes experience?") and reports:
- answers that cite at least one source, and invalid citations caught
- unsupported answers (claims with no citation)
- README-based answers that attribute the claim to the developer
- honest "no evidence" replies when the profile has no code evidence for the technology asked about
- latency

It needs a local Postgres with pgvector (it refuses to write to a remote database) and a Gemini key for embeddings; answers use Gemini and then OpenRouter, like the app. Latest run (see [`eval/results/chat-2026-10-18T19-07-34-456Z.md`](./eval/results/chat-2026-10-18T19-07-34-456Z.md)): a **worst case**. Gemini's free daily quota was used up, so every answer came from the free OpenRouter fallback (`nemotron-3-super`), and Gemini embeddings were rate-limited, so retrieval ran on full-text search only.

| Metric | Result |
|---|---|
| Questions answered | 22/24 (2 timed out on the free model) |
| Invalid citations (sources that weren't provided) | 0 |
| Answers that cite at least one source | 20/22 |
| Uncited answers flagged as unsupported | 1/22¹ |
| Honest "no evidence" when the profile lacks the technology | 7/8² |
| README-based statements attributed to the developer | 4/10³ |
| Median answer latency (retrieval + answer) | 7.4 s |

¹ The model cited correctly but in full-width brackets (【S5】). The app now accepts those, so this answer would pass.
² The eighth answer was also honest ("no code‑level evidence"). The checker missed the wording and now counts it.
³ The real weakness: after "I couldn't find evidence…", the free model tends to add "The sources show they built X" without saying it comes from a README. The prompt asks for attribution, and the UI still badges every README source as self-reported.

**What the eval has caught so far:**
- an answer presenting README text as verified (the prompt now requires same-sentence attribution)
- OpenRouter's free router sending a question to a content-safety classifier, which answered "User Safety: safe" (the default models are now explicit chat models)
- citations in full-width brackets being ignored
- three mistakes in its own checker

## Testing and CI

| Layer | What it covers | Command |
|---|---|---|
| Unit (Vitest, 295 tests) | Engine signals and weights, including adversarial profiles (keyword stuffing, empty repos, tutorial clones, forks only); technology detection; role weighting; LLM output validation and the grounding filter with deliberately hallucinated input; JD requirement canonicalization, matching math, and grounding (invented requirements dropped; "Java" isn't grounded by "JavaScript"; prompt injection in a JD changes nothing); next-steps plan; badge rendering and escaping; README chunking, reciprocal-rank fusion, chat prompt isolation and citation checks (an injected README instruction can't produce an unflagged claim); Gemini and OpenRouter SSE parsing and mid-stream fallback; daily-quota detection and provider cooldowns; OpenRouter model-list routing; chat-eval scoring definitions; shortlist parsing, ranking, and CSV (including formula injection); workspace roles and permissions, slugs, and the post-login redirect (open-redirect attempts refused); pipeline card moves and ordering, and the hiring input schemas (GitHub links normalized, workspace fields can't be smuggled in); LeetCode and Codeforces scoring (easy-problem farming, one-week bursts, lucky single-contest ratings, "not assessed" vs zero), calendar and submission reduction, and both fetchers against mocked responses (not found → 404, blocked or malformed → 503, handles sent as GraphQL variables); score diffs across scoring versions; logger | `npm test` |
| End-to-end (Playwright, 51 tests) | Production build in Chromium: landing and sample report, theme persistence, auth redirects, public share page (`noindex`), 404, API guards (401, cross-origin 403, POST-only logout, validation, malformed JSON), README badge (content type, edge-cache and CSP headers, placeholder, embed dialog), score history on the share page, and the signed-in flows: analyze, role switch, job-description match, profile chat (offline index and passages fallback), shortlist (ranking, failures, role switch, job fit, CSV download, URL re-open), interview questions, history add/remove, deep links, GitHub-outage error state, compare, workspaces (create, single-use invite joined by a second user, role change, removal, delete, sole-owner guard, invite sign-in redirect, and 404 for another team's workspace pages and APIs), the hiring pipeline (job with requirements, adding students, score and fit on cards, moving by menu and by real drag and drop, rejection reasons, persistence, candidate profile with GitHub report, notes and edits, duplicate-GitHub reuse, deletion, shortlist import, and ids from another workspace refused on every route), coding profiles (handles from pasted links, DSA chip on cards, problem-solving breakdown, uncollected profiles offered for collection, fetch switched off gracefully, API validation and cache) | `npm run build && npm run test:e2e` |
| AI eval | Real profiles through the real pipeline (see above) | `npm run eval`, `npm run eval:chat` |

The e2e suite needs no Google, GitHub, or LLM access, and production code has **no test-only branches**. Its global setup migrates a throwaway Postgres, seeds a user, a session (cookie token + stored hash, exactly what the OAuth callback creates), and two cached reports. A signed-in browser then exercises the real routes; analyses are served from the cache, and every external key is blanked, so a cache miss produces the real "service unavailable" path instead of a network call. The setup refuses to reset a database that isn't local.

Locally: `docker run -d --rm --name devpulse-pg -e POSTGRES_PASSWORD=devpulse -e POSTGRES_DB=devpulse -p 55432:5432 pgvector/pgvector:pg16` (or set `E2E_DATABASE_URL`), then `npx playwright install chromium` once.

**CI** ([`.github/workflows/ci.yml`](./.github/workflows/ci.yml)) runs on every push to `main` and every pull request, on Node 22: one job for typecheck → lint → unit tests → build, and a parallel e2e job against a Postgres service container that uploads the Playwright report and traces on failure. It needs no secrets.

## Observability

Server logs are single-line JSON from a small dependency-free logger ([`src/lib/logger.ts`](./src/lib/logger.ts)), so Vercel's log search can filter on any field. Every API request gets a request id (Vercel's `x-vercel-id` when present), returned as `X-Request-Id` and attached to every line the request writes, plus a closing `request` line with status and latency.

An uncached analysis logs one `analysis` event:

```json
{"level":"info","event":"analysis","requestId":"…","route":"analyze","username":"octocat","cached":false,
 "score":61,"scoringVersion":"2026.10.1","timings":{"githubMs":2140,"engineMs":38,"aiMs":6120},
 "insightsSource":"gemini","provider":"gemini","fallbackUsed":false,"inputTokens":3810,"outputTokens":702,
 "grounding":{"strengthsDropped":0,"sentencesRemoved":1,"invalidCitations":[],"ungroundedTechnologies":["Kubernetes"]},"aiBudgetExhausted":false}
```

Failures are logged with a code (`analysis_failed`, `github_detail_batch_retry`, `github_token_rejected`, `cache_store_failed`…); unexpected errors include a short stack, but users only ever see the safe message. Tokens, cookies, emails, and IPs are never logged.

## Design decisions

**Database sessions, not JWTs.** A session is a random 256-bit token in an `HttpOnly` cookie; Postgres stores only its SHA-256 hash. Sessions can be revoked instantly (logout deletes the row), a database leak doesn't yield usable cookies, and the session lookup is one indexed query the dashboard needs anyway. JWTs would save that query but make revocation hard, which isn't a good trade for an app with a database already in the request path.

**Postgres rate limiter, not Redis or in-memory.** On serverless, every instance has its own memory, so an in-memory limiter allows N × the limit. A fixed-window counter with one atomic `INSERT … ON CONFLICT DO UPDATE … RETURNING count` is correct across instances, costs one round trip, and needs no extra service on the free tier. Redis (e.g. Upstash) would be faster and offer sliding windows; at this traffic, the extra dependency isn't worth it.

**A heuristic score with an LLM narrative, not an LLM score.** The number is computed by a pure, deterministic engine: the same input always gives the same score, every point has inspectable evidence, it can be unit-tested against adversarial profiles, and it can't be talked into a higher number. LLMs are good at the part that's actually language: summarizing, explaining, and writing questions. They're constrained to facts the engine produced and checked afterwards.

**Grounding, not just prompting.** The prompt asks the model not to invent skills, and a post-filter enforces it: strengths must cite repos that exist and count, and sentences naming technologies the engine didn't detect are removed. Untrusted profile text (bios, repo descriptions) is sanitized and sent as delimited data, never as instructions. The eval reports how often the filter had to act.

**GraphQL over REST.** The REST version made ~120 API calls and ~300 raw file fetches per profile and silently scored rate-limited runs as low. Five GraphQL requests fetch the same facts (root trees, manifests, READMEs, workflows, authored-commit counts). The query uses only fields a token with **no scopes** can read; organization accounts are detected with one unauthenticated REST call instead of a GraphQL field that needs `read:org`.

**Cache keyed by scoring version.** Analyses are cached per `(username, SCORING_VERSION)`, and the version is stamped on every report. Changing the engine bumps the version, so old results are never served as if they came from new rules, and share links show which version produced them. AI results live 24 h; rule-based fallbacks only 1 h, so an LLM outage doesn't pin a worse report.

**Streaming progress over NDJSON.** An analysis takes 5–20 s. The route streams real stage events (`fetching → detecting → scoring → insights`) followed by the result, which needs nothing beyond `fetch` and a `ReadableStream`: no WebSockets, and it fits Vercel's 60 s function limit. Errors before the stream starts are ordinary JSON responses with status codes.

**Free-tier AI quotas are a design constraint.** Gemini's free tier allows 20 text requests per day per model, shared by insights, chat, interview questions and job-match extraction. A 429 that reports a *daily* quota (Gemini's `QuotaFailure`/`RetryInfo`, OpenRouter's per-day limit) is treated as non-retryable and puts that provider in a cooldown until it resets, so later requests go straight to OpenRouter's free models instead of spending two failing calls first. OpenRouter gets a list of free models and fails over between them server-side. When everything is exhausted, features fall back to their rule-based versions. `npm run ai:status` shows what's left.

**Graceful degradation everywhere.** No LLM key, an exhausted daily cap, or a provider outage still produces a complete report with rule-based insights (labelled as such). A GitHub timeout on commit history retries without it. A missing env var only disables the feature that needs it.

**Job match: the LLM reads the job, never the candidate.** The model's only task is to turn a job description into a list of requirements, and every requirement it returns must appear in the JD text (whole-term, alias-aware) or it's dropped. Matching those requirements against a candidate is deterministic code over the same evidence as the score. So a candidate can't write anything that inflates their own match, the same JD gives the same result for every candidate, and the fit score can't hallucinate. Requirements are cached by a hash of the normalized JD, so screening ten candidates against one role costs one LLM call. The JD text itself is never stored.

**RAG: hybrid retrieval, no vector index, two kinds of source.** Each profile's index is small (65 chunks for the sample profile), so retrieval is an exact scan filtered by username. An ANN index (HNSW/IVFFlat) would add build cost and approximation for no speed gain at this size. Embeddings alone miss exact names ("Stripe", a repo name), and full-text search alone misses paraphrases, so both run and are merged with reciprocal-rank fusion. Chunks are either **facts** DevPulse wrote from the analysis, or **README text**, which is the developer's own claim: README text goes into the prompt as untrusted data, the model must say "according to the README" when it relies on it, and the UI badges each source. Citations to sources that weren't provided are removed, and an answer that cites nothing is flagged. The index is built on the first question (so analysis stays fast and older reports work) and reused until the report changes. Without a Gemini key, retrieval falls back to full-text search; without any LLM, the relevant passages are shown instead of an answer.

**Score history compares like with like.** Every fresh analysis stores a small snapshot (score, category scores, code-backed technologies). A new scoring version changes what a score means, so "what changed" and "up N since" only compare snapshots of the same version, and the chart marks version changes.

**Print stylesheet instead of a PDF library.** PDF export uses `@media print` and the browser's "Save as PDF": zero dependencies and selectable text, versus several hundred KB for a client-side PDF renderer.

## Security

- Google OAuth 2.0 with `state` and PKCE (S256), verified in the callback.
- Opaque 256-bit session tokens in `HttpOnly`, `SameSite=Lax`, `Secure` (production) cookies; only their SHA-256 hash is stored.
- Postgres-backed rate limiting that holds across serverless instances: per user and per IP per hour, plus a global daily LLM cap.
- Same-origin checks on state-changing POST routes; logout is POST-only.
- All inputs, LLM outputs, cached rows, and API responses validated with zod; server secrets never reach the client.

## Getting started

**Prerequisites:** Node.js 20.19+ (22 LTS recommended, see `.nvmrc`), a PostgreSQL database with the `pgvector` extension available (a free [Neon](https://neon.tech/) project works; the migration enables it), a Google OAuth client, and a GitHub token.

```bash
git clone https://github.com/sanjay7978/DEV-PULSE.git
cd DEV-PULSE
npm install                 # also runs `prisma generate`
cp .env.example .env.local  # Next.js reads .env.local
cp .env.example .env        # the Prisma CLI reads .env
# fill in the values (see below)
npm run db:migrate          # apply migrations to your database
npm run dev                 # http://localhost:3000
```

### Environment variables

Every variable is documented in [`.env.example`](./.env.example).

| Variable | Required | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | recommended | Public base URL for absolute Open Graph image links |
| `DATABASE_URL` | yes | Postgres connection string (pooled is fine) |
| `DIRECT_URL` | no | Direct connection for migrations (Neon: host without `-pooler`) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | yes | Google OAuth client ("Web application") |
| `GOOGLE_REDIRECT_URI` | yes | e.g. `http://localhost:3000/api/auth/callback`; must match the OAuth client |
| `GITHUB_TOKEN` | yes | The GraphQL API requires a token. A fine-grained PAT with public read-only access is enough |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | no | Primary LLM (free tier works) |
| `GEMINI_EMBEDDING_MODEL` | no | Embeddings for "Ask this profile" (default `gemini-embedding-001`, 768-d); without a Gemini key, retrieval is full-text only |
| `OPENROUTER_API_KEY` | recommended | Fallback LLM, free with a free account. Takes over when Gemini's free quota (20 requests/day per model) is used up |
| `OPENROUTER_MODEL` | no | One model or a comma-separated fallback list; default `google/gemma-4-31b-it:free,nvidia/nemotron-3-super-120b-a12b:free,google/gemma-4-26b-a4b-it:free` |
| `RATE_LIMIT_USER_PER_HOUR`, `RATE_LIMIT_IP_PER_HOUR`, `AI_DAILY_CALL_LIMIT` | no | Limits (defaults 10 / 20 / 200) |
| `ANALYSIS_CACHE_TTL_HOURS` | no | Cache lifetime (default 24) |

With no LLM key configured, the app still works and produces rule-based insights.

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm test` | Vitest unit tests (engine, grounding, schemas, logger) |
| `npm run test:e2e` | Playwright e2e tests against the production build (run `npm run build` first; needs local Postgres) |
| `npm run screenshots` | Regenerate the README screenshots (after `npm run build`) |
| `npm run eval` | AI insights eval against real profiles (needs GitHub + LLM keys) |
| `npm run ai:status` | Which AI providers are configured and how much free quota is left (`-- --gemini` also checks Gemini, using one request) |
| `npm run eval:chat` | Profile chat (RAG) eval against real profiles (needs GitHub + Gemini keys (Gemini for embeddings; answers fall back to OpenRouter) and a local pgvector Postgres) |
| `npm run demo:generate` | Regenerate the landing-page sample report (`-- <username>` to pick another) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint, zero warnings allowed |
| `npm run db:migrate` | Create/apply migrations in development |
| `npm run db:deploy` | Apply migrations in production |

### Deploying to Vercel

1. Import the repository and add the environment variables above.
2. Set `GOOGLE_REDIRECT_URI` to `https://<your-domain>/api/auth/callback` and add the same URI to the Google OAuth client.
3. Run `npm run db:deploy` against the production database whenever a migration is added.

## Tech stack

| Layer | Technology |
|---|---|
| App | Next.js 15 (App Router, route handlers), React 19, TypeScript 5 |
| UI | Tailwind CSS 4 (CSS-variable design tokens, light/dark), Geist + Instrument Serif via `next/font`, Recharts, lucide-react, `next/og` |
| Data | PostgreSQL (Neon), Prisma 6 |
| GitHub | GraphQL API v4 |
| Auth | Google OAuth 2.0 via `google-auth-library`, database sessions |
| AI | Google Gemini, OpenRouter (fallback) |
| Validation & tests | zod, Vitest, Playwright |
| CI & observability | GitHub Actions, structured JSON logs with request ids |
| Hosting | Vercel |

## Roadmap

- [x] Pure, unit-tested scoring engine with per-category evidence
- [x] GitHub GraphQL (5 requests instead of ~120 REST calls + ~300 raw fetches)
- [x] Cached analyses in Postgres
- [x] Citation-checked AI insights and an eval harness
- [x] Landing page with a public sample report, streamed progress, shareable report URLs with OG images, light/dark mode, accessibility pass
- [x] Analysis history, side-by-side comparison, interview questions, PDF export, role-specific weights
- [x] Playwright e2e tests, GitHub Actions CI, structured logging
- [x] Job-description match, README badge, "next steps" plan
- [x] "Ask this profile" RAG chat, score history
- [x] Shortlist mode with CSV export
- [x] Hiring workspaces: teams, roles, single-use invite links
- [x] Hiring pipeline: jobs and campus drives, candidates, a drag-and-drop board with score and job fit on every card, notes, activity, shortlist import
- [x] Problem solving from LeetCode and Codeforces, scored with evidence ("not assessed", never zero)

**Next: a hiring platform for recruiting students.**
1. Resumes (Supabase Storage): parsing, automatic handle detection, and checking resume claims against GitHub and LeetCode.
2. Bulk intake: placement-cell CSV import and a public apply link.
3. Interview kits built from all sources, scorecards, and a cited AI debrief.
4. Analytics, blind screening, an audit log, and a recruiter assistant.

## Author

**R Sanjay** · [GitHub](https://github.com/sanjay7978)

## License

[MIT](./LICENSE)
