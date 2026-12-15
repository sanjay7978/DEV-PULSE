# DevPulse review verification

The browser checks run the Next.js production build against pgvector on loopback with a seeded session and frozen reports. The [contributor guide](../CONTRIBUTING.md) has the setup commands. The credential-free quickstart was also exercised in a separate source copy with a fresh dependency install and no environment files.

Typecheck, ESLint, the production build and 734 unit tests passed. All 185 enabled Chrome cases passed across the full run and the corrected roadmap rerun. Playwright skipped 29 optional or environment-gated cases. All 18 selected WebKit card, Wrapped and X-ray cases passed. Both migrations applied successfully to a fresh disposable pgvector database.

## Reproduce the review findings

- **Security and reliability.** The homepage guard tests cover non-global addresses. Probes default to disabled. IP quotas use namespaced HMACs. The migration removes hourly buckets in the old raw-address format. GitHub tests cover rate limits, timeouts and shared request deadlines. The chat index lock has a concurrent-start regression. [Homepage tests](../src/services/__tests__/homepage-check.test.ts) · [GitHub tests](../src/services/github/__tests__) · [Chat index test](../src/services/rag/__tests__/index.test.ts)
- **Scoring and shared reports.** Before the change, one, three, eight and twelve renamed copies scored 28, 45, 67 and 69. All four now score 29. The regression also checks that substantive distinct projects retain their credit. The browser suite loads an expired previous-version snapshot and checks its refresh link. [Scoring cases](../src/engine/__tests__/attacks.test.ts) · [Public report tests](../e2e/public.spec.ts)
- **Interview completion.** The browser suite grades a published Viva set after another set becomes current. It completes typed and partial sessions and advances with missing speech support or a callback that never returns. The public preview provides example answers, and the protocol defines independent correctness, reasoning and communication marks. [Viva tests](../e2e/viva.spec.ts) · [Mock interview tests](../e2e/mock-interview.spec.ts) · [Viva protocol](../eval/viva-rubric.md)
- **Report and exports.** Chrome checks the landing, Trust Lab, stored report and sample story at 375, 768 and 1440 px. Browser tests read exported card, X-ray and Wrapped PNGs, check Shortlist CSV contents, and open the same recruiter URL in isolated signed-out sessions before and after revocation. The A4 PDF was rendered and checked for links and content. The full seeded report spans 16 A4 pages. The print layout keeps inspected project cards together and lets the longer evidence sections flow across pages. Some short sections still leave white space. [Render and print tests](../e2e/report-rendering.spec.ts) · [Recruiter link tests](../e2e/recruiter-link.spec.ts)
- **Signed-in flows.** The seeded suite covers analysis and error handling, Compare and Versus, resume upload, three-way match, checklist generation, chat follow-ups and a no-evidence query, roadmap rename, deletion and recheck after controlled evidence changes, proof, score history, achievements and the report variants. [Browser cases](../e2e)

## Local mobile performance

Chrome ran at 375 × 900 CSS pixels with reduced motion, 4× CPU throttling, 150 ms simulated latency, 1.6 Mbit/s down and 750 Kbit/s up. Each route had one cold visit and one repeat visit. These are local fixture measurements.

- **Landing.** LCP was 1.15 s cold and 0.49 s on repeat. The Analyze control was first observed visible at 3.22 s and 1.22 s, respectively.
- **Stored report.** LCP was 1.14 s cold and 0.38 s on repeat. The score was first observed visible at 2.01 s and 1.01 s, respectively.
- JavaScript chunks dominated the cold transfer. The largest was about 76 KiB on both routes. The landing requested the poster, and no demo video was fetched during the observation window. The visibility measurement starts after DOMContentLoaded and includes browser automation overhead.

## Public checks

The deployed landing, Trust Lab and stored report returned HTTP 200. The stored report showed scoring version `2026.12.4`. A local run of the `2026.12.6` pipeline fetched 24 repository details from public GitHub. Its proof sampler skipped source downloads after the sampling deadline. A separate live GitHub blame check returned attribution for all three sampled files at the pinned DevPulse revision.

The latest public CI run seen during this check was on commit `d4efa1a`. The Playwright job passed and the checks job failed at `npm test`. [GitHub Actions run](https://github.com/sanjay7978/DEV-PULSE/actions/runs/48850453185)

## Remaining release evidence

The [score calibration protocol](../eval/score-labels/README.md) defines the blinded sample and agreement gates. The label file still needs independent human ratings. Viva now offers commit-backed excerpts using GitHub blame at the displayed revision. The independent grading pilot is still pending. Viva grading stays bound to the published set when separate instances race, and the first instance now holds a short Postgres claim so the others wait for its set instead of generating their own.

Scoring version `2026.12.6` (now `2026.12.7`, which also makes 100 reachable and rejects literal-only tests) deduplicates identical inspected trees and repositories with substantial overlap in sampled source blobs. Uninspected trees and copies outside the matching threshold remain limitations. CI credit requires a recognized test command and a matching successful GitHub Actions step on the inspected commit. Custom-named steps and reusable workflows can lack CI credit.

The browser results cover a seeded local production build. A deployed CI result, a signed-in production pass with real providers, an independent contributor walkthrough and native Safari/Edge print and download checks remain release gates.

## Status by finding

Every numbered finding in the review, where it was fixed and what checks it. "Release gate" rows need people, accounts or browsers this repository can't supply.

| # | Finding | Status | Fix and check |
|---|---|---|---|
| B1 | Viva sets could differ across cold starts; grading reloaded by position | Fixed | Immutable set IDs, grading by `getPublishedVivaSet`; a cross-instance generation claim (`VIVA_CLAIM_MS`). [Viva service tests](../src/services/__tests__/viva.test.ts) |
| B2 | A scoring-version bump hid shared reports | Fixed | Previous-version reports render as a labelled snapshot with a refresh link. [Public report tests](../e2e/public.spec.ts) |
| B3 | The 100-point scale topped out at 99 | Fixed | `bounded()` for counts with a hard maximum (weeks, months, capabilities); `maximalProfile` scores 100. [Engine tests](../src/engine/__tests__/engine.test.ts) |
| B4 | REST failures made an organization look nonexistent | Fixed | [Account type tests](../src/services/github/__tests__/account-type.test.ts) |
| B5 | Failed code reads looked like "no readable code" | Fixed | Failures and incomplete blame are reported apart from empty data. [Viva service tests](../src/services/__tests__/viva.test.ts) |
| B6 | Shared AI capacity charged for ineligible feedback | Fixed | Charged only after eligibility (an answer and a provider available). [Viva feedback route](../src/app/api/viva/feedback/route.ts) |
| B7 | Unknown disk size counted as empty | Fixed | `diskUsageKb` is nullable; the explicit empty flag decides. [Classify tests](../src/engine/__tests__/classify.test.ts) |
| B8 | Double URI decode of usernames | Fixed | Commit `1f91517`, route tests |
| B9 | Too few source samples granted full dependency credit | Fixed | Unverified dependencies earn nothing and are counted in the coverage note. [Evidence tests](../src/engine/__tests__/evidence.test.ts) |
| B10 | Hydration error #418 on the report | Fixed | The render suite fails on hydration errors at 375, 768 and 1440 px. [Render tests](../e2e/report-rendering.spec.ts) |
| B11 | Roast page had no H1 | Fixed | [Roast page](../src/app/report/%5Busername%5D/roast/page.tsx) |
| B12, B16 | Viva and mock interview stalled on prompt playback | Fixed | Manual advance no longer waits for speech callbacks. [Mock tests](../e2e/mock-interview.spec.ts) · [Viva tests](../e2e/viva.spec.ts) |
| B13 | No separate correctness grade in Viva | Fixed | Correctness is graded and shown per answer, apart from clarity. [Scorecard](../src/components/interview/scorecard.tsx) |
| B14 | X-ray PNG export failed on a broken image | Fixed | The image is decoded before drawing, with a retry state. [Render tests](../e2e/report-rendering.spec.ts) |
| B15 | "Download PDF" opened the print dialog | Fixed | Labelled "Print / save as PDF" |
| S1 | Homepage probe address validation | Fixed | Non-global addresses rejected at parse and connect time; probes off by default. [Homepage tests](../src/services/__tests__/homepage-check.test.ts) |
| S2 | Raw IPs in hourly rate-limit keys | Fixed | Namespaced HMACs; a migration clears the old buckets. [Anonymous tests](../src/lib/__tests__/anonymous.test.ts) |
| S3 | Repository strings in trusted Viva metadata | Fixed | Trusted metadata is indexes and line numbers only. [Viva prompt tests](../src/services/ai/__tests__/viva-questions.test.ts) |
| §8 | Shared deadlines, RAG and Viva cold-start coordination, provider telemetry | Fixed | Shared GitHub deadline, advisory lock for the chat index, generation claim for Viva, per-attempt tokens and latency |
| §12 | Padding: duplicate projects, trivial tests, unrelated CI, bursts | Fixed | Renamed copies count once; literal-only assertions don't count; CI needs a matching test step; a one-day burst counts as one. [Attack tests](../src/engine/__tests__/attacks.test.ts) |
| §9 | Contributor docs and templates | Fixed | [Contributing](../CONTRIBUTING.md), [Security](../SECURITY.md), issue and PR templates |
| §12 | Score calibration with independent raters | Release gate | Protocol in [score labels](../eval/score-labels/README.md); needs human ratings |
| §12 | Viva grading against human marks | Release gate | Rubric in [viva rubric](../eval/viva-rubric.md); needs a graded pilot |
| §12–16 | Deployed CI on the final commit, signed-in production pass, Safari/Edge print and downloads, an outside contributor walkthrough | Release gate | Needs accounts, devices or people outside this repository |

