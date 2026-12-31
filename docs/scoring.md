# How scoring works

[← README](../README.md)

The rules below describe scoring version `2026.12.9`. The version is stamped on every report; the source of truth is [`src/engine/config.ts`](../src/engine/config.ts).

Six capped categories sum to 100. Each category is a set of signals; each signal has a maximum, a value, and the evidence that produced it. Every target and weight is in `SCORING_CONFIG` (`src/engine/config.ts`). Count signals follow a diminishing curve, 1 − e^(−v/T), which earns ~81% at the target and full points at 1.5× it. No level or seniority is attached to a score: the words human raters use for calibration (0–39 Beginner, 40–59 Developing, 60–74 Intermediate, 75–89 Strong, 90–100 Exceptional) appear nowhere in the product until those ratings exist.

| Category | Max | Signals (points · target) |
|---|---:|---|
| Repository quality | 22 | Substantive READMEs (7 · 8 repos) · structured docs with setup/usage (5 · 6) · demos whose homepage answers when requested (4 · 5) · licenses (3 · 6) · descriptions + topics (3 · 8) |
| Project complexity | 20 | Multi-layer apps combining auth/database/API/realtime/payments/AI/queues/cloud, from dependencies that are imported, or deep codebases in any field: 150 KB of source over 100 of your commits counts in full, 40 KB over 50 counts half (10 · 5) · breadth of those integrations and of fields (6 · full at eight) · substantial codebases (4 · 5) |
| Skill diversity | 13 | Engineering areas with code-backed technologies, and fields (8 · full at six) · distinct code-backed technologies (5 · 15) |
| Activity | 15 | Weeks with contributions in the last year (6 · 40) · longest run of active weeks (3 · 12) · recency (2) · long-lived projects: your commits 90+ days before the last push and after (4 · 3) |
| Engineering practices | 15 | Tests by test-to-source file ratio, with real test cases (4) · CI with a recent passing test step on the inspected revision (3) · static typing (2) · containers (1) · descriptive commit messages (3) · releases/tags and closed issues (2) |
| Collaboration | 15 | Pull requests merged by someone else into repos you don't own (12 · 3 repos; repos under 5 stars count 30%, together at most one) · stars and forks on your own originals (3) |

**Proof, not names.** A test folder, a workflow file, a homepage URL or a dependency in `package.json` is not enough on its own. DevPulse reads each top repo's file tree and a few test and source files: tests need at least two test files with real test cases; on new snapshots, CI counts when GitHub records a passing step for a recognized test command in a sampled workflow on the inspected revision, or, while that run is still going, on the same workflow's last finished run (a failed one earns nothing, a cancelled one is skipped); demo links are requested when `HOMEPAGE_PROBES` is enabled (a dead one earns 0 and says why; with probes off, the default, links count at half); libraries that need runtime use count when an import or a recognizable config, source path, or workflow proves use. Declarations with insufficient observations appear as weak evidence. What was checked and not counted is listed under "Not counted" in the score breakdown.

**Fields.** Dependencies describe web and ML work well and little else, so six more fields are read from structure: systems programming, native apps, data and scientific computing, graphics and games, hardware design (each needs 40 KB of source in its languages in one repo), and released packages (a public package manifest with at least three releases or tags). READMEs and topics never count towards a field ([`fields.ts`](../src/engine/fields.ts)).

**Partial reads.** GitHub sometimes doesn't return everything. The report then says what is missing and shows the range a complete read could give: the same engine scores the profile twice more, with every gap filled at its worst and at its best. If whole repositories went unread there is no upper bound, so it says "or more". Partial reports are kept for 10 minutes, never replace a current complete one, and stay out of the score history ([`partial.ts`](../src/engine/partial.ts)).

**Repo weights.** Each repo's contribution is multiplied by a weight: original work 1.0; code that arrived in 1–2 commits (a bulk upload) ×0.3; one commit holding most of the recent changes (5,000+ lines) ×0.85, flagged as low evidence of process; tutorial names (`todo`, `*-clone`, `weather-app`, `password-generator`…) with a thin history 0.25, or 0.7 when the owner kept building on it for months; unmodified CRA/Vite/Next boilerplate READMEs 0.3; forks and empty repos 0. Authorship scales the weight by your share of the human commits (full from 60%, floor 10%; bot commits are left out of the total). All discounted repos together count as at most one full repo.

**Anti-gaming properties** (each covered by a unit test):

- Keywords in a README earn nothing: complexity comes from imported dependencies, not prose.
- 30 empty repos, or a forks-only profile, score 0.
- Ten polished-looking tutorial clones score well below two real projects.
- Repositories with the same inspected Git root tree count once. Edited copies also count once when at least four files totaling 2 KB match by source path and Git blob ID, covering at least 80% of the observed source files and bytes in each copy. The [renamed-copy regression](../src/engine/__tests__/attacks.test.ts) now scores 29 for 1, 3, 8 or 12 copies. The review's pre-fix fixture scored 28, 45, 67 and 69. Two distinct root trees still earn separate credit.
- An empty tests folder, one sample test, tests that only assert literals (`expect(1 + 1).toBe(2)`, `assert 1 + 1 == 2`), a failing or abandoned workflow, a dead demo link and an unused dependency each earn 0.
- Stars can add at most 3 points; PRs you merged yourself, or into tiny repos, add little.
- Committed secrets (a `.env` file, or an AWS/GitHub/OpenAI/Stripe/Google key or a private key in the files read) take up to 4 points off practices. The report names the file and the kind of key, never the value.
- Six adversarial profiles (20 forks, 15 tutorial clones, empty test folders, keyword-stuffed READMEs, one giant bulk-uploaded repo, CI that always fails) each score under 30 and gain less than one real project would; a genuinely strong profile scores 75+. `/trust` lets you try the same attacks on a single repo.
- Results are deterministic and independent of input order; the scoring version is stamped on every report and keys the cache.

**Role weighting.** The default ("General") weights are shown above. Role presets keep each category's achieved fraction and re-weight it, and add a **stack fit** component (coverage of the role's technology areas):

| Role | Quality | Complexity | Diversity | Activity | Practices | Collaboration | Stack fit (areas) |
|---|---:|---:|---:|---:|---:|---:|---|
| General | 22 | 20 | 13 | 15 | 15 | 15 | none |
| Frontend | 18 | 12 | 8 | 12 | 15 | 15 | 20 (frontend, testing) |
| Backend | 15 | 20 | 8 | 12 | 10 | 15 | 20 (backend, database, DevOps) |
| ML / AI | 15 | 12 | 7 | 11 | 10 | 15 | 30 (AI/ML) |

**Known limitations.**

- The score measures *public evidence of engineering*, not impact. People with one monumental repo (`torvalds` scored 39 in the [October eval](../eval/results/2026-10-15T11-49-02-606Z.md), under an earlier scoring version) score lower than their real impact.
- Private work is invisible.
- Authored-commit counts depend on commit emails being linked to the GitHub account; if no repo has attributed commits, authorship discounts are switched off rather than penalizing the user.
- At most 24 repositories get root-level analysis and at most 12 get deeper file trees and source samples. The score panel shows how many eligible repositories were inspected and sampled. It also flags when the contribution calendar or evidence for declared dependencies is unavailable.
- Duplicate detection uses inspected Git objects. Copies can evade it when access is incomplete or enough source files are changed or moved.
- CI checks recognize bounded GitHub Actions runs and generated step names for common test commands. Custom-named steps, reusable workflows and unrecognized commands may lack credit. Step success does not measure test coverage.
