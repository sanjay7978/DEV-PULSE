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

The [score calibration protocol](../eval/score-labels/README.md) defines the blinded sample and agreement gates. The label file still needs independent human ratings. Viva now offers commit-backed excerpts using GitHub blame at the displayed revision. The independent grading pilot is still pending. Viva grading stays bound to the published set when separate instances race, although those instances may still duplicate generation work.

Scoring version `2026.12.6` deduplicates identical inspected trees and repositories with substantial overlap in sampled source blobs. Uninspected trees and copies outside the matching threshold remain limitations. CI credit requires a recognized test command and a matching successful GitHub Actions step on the inspected commit. Custom-named steps and reusable workflows can lack CI credit.

The browser results cover a seeded local production build. A deployed CI result, a signed-in production pass with real providers, an independent contributor walkthrough and native Safari/Edge print and download checks remain release gates.
