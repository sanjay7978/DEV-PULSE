<p align="center">
  <a href="https://dev-pulse-alpha-nine.vercel.app"><img src="docs/readme/hero.svg" width="100%" alt="DevPulse: read a GitHub profile the way an engineer would. A 0–100 score with the evidence behind every point. Beside the headline, the author's repositories are drawn as a constellation; the profile scores 52 out of 100."></a>
</p>

<p align="center">
  <a href="https://dev-pulse-alpha-nine.vercel.app"><b>Live app</b></a> &nbsp;·&nbsp;
  <a href="https://dev-pulse-alpha-nine.vercel.app/#sample"><b>Sample report</b></a> &nbsp;·&nbsp;
  <a href="https://dev-pulse-alpha-nine.vercel.app/trust"><b>Try to fool it</b></a> &nbsp;·&nbsp;
  <a href="#run-it-in-a-minute"><b>Run it locally</b></a>
</p>

<p align="center">
  <a href="https://github.com/sanjay7978/DEV-PULSE/actions/workflows/ci.yml"><img src="https://github.com/sanjay7978/DEV-PULSE/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
</p>

Anyone can write "Kubernetes" in a README. DevPulse opens the repositories and checks: is the dependency imported, do the test files contain tests, did CI pass, who wrote the commits? It turns the answers into a score from 0 to 100, and you can open the evidence behind each point.

No language model touches that score. It comes from a pure function that gives the same answer for the same data every time.

## It marks its own author down

The sample report on the landing page is my own profile. It scored 75 under the October 2026 rules. In December I made them stricter, and now it scores **55**. Here is some of what the engine found:

| What the profile suggests | What the engine found | Verdict |
|---|---|---|
| Kubernetes | A word in this project's own README, with no code behind it | Mentioned, not counted |
| pandas and NumPy in `voice-assistant` | Declared, but not imported in the 8 source files read | Not counted |
| Tests in `DriveEase` | One test file, with no test case in it | Not counted |
| Tests in `DEV-PULSE` | 85 test files for 253 source files, and all 3 sampled contain test cases | Counted |
| Work in other people's projects | No merged pull requests outside my own repositories | 0 of 12 points |

The [GitHub snapshot](src/demo/demo-profile.json) behind that report is checked in, and the tests score it again with the current engine on every change. The sample can't keep a number the rules no longer give.

## Try to cheat it

A score like this is only useful if it is hard to game, so the test suite tries. Each trick below is added to the same thin profile and scored by the real engine.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/attacks-dark.svg">
  <img src="docs/readme/attacks-light.svg" width="100%" alt="Points added to a thin profile that scores 9. Twenty forks: 0. CI that always fails: 2. Test folders with no tests: 3. READMEs stuffed with buzzwords: 5. Fifteen polished tutorial clones: 10. One real, tested, released project: 24.">
</picture>

Fifteen tutorial clones are worth less than half of one real project. Uploading the same project twelve times under different names scores exactly what one copy scores. A README full of buzzwords earns a few documentation points and no technologies.

<img src="docs/screenshots/trust.png" width="100%" alt="The scoring lab, loaded with a README full of buzzwords. The engine's verdict: 14 technologies named, 0 counted, and 1 point for writing a README at all.">

These cases live in [`attacks.test.ts`](src/engine/__tests__/attacks.test.ts), and `npm run readme:art` redraws the chart from them. The screenshot is the [scoring lab](https://dev-pulse-alpha-nine.vercel.app/trust), where you can build a fake repository in the browser and watch the engine respond. If you find a trick that works, [open an issue](https://github.com/sanjay7978/DEV-PULSE/issues/new?template=scoring.yml).

## How a profile becomes a score

```mermaid
flowchart TB
  U([GitHub username]) --> fetch
  subgraph fetch ["Read from GitHub"]
    direction LR
    P["Profile, 100 repos<br/>and calendar"] --> D["Details for the<br/>top 24 repos"] --> T["File trees for<br/>the top 12"] --> S["Sampled test and<br/>source files"]
  end
  fetch --> engine
  subgraph engine ["Pure engine: no network, no database, no AI"]
    direction LR
    F["Extract<br/>facts"] --> W["Weigh<br/>each repo"] --> V["Detect<br/>technologies"] --> N["Score six<br/>categories"]
  end
  engine --> R([Report with evidence])
```

A typical profile takes **about 15 small GraphQL requests**. An earlier REST version needed about 120 calls plus 300 file downloads.

Before anything is scored, each repository gets a weight. Original work counts in full. A one-commit upload counts at 30%, a tutorial clone at 25%, and a fork at zero. If other people wrote most of the commits, the weight falls with your share.

| Category | Points | What earns them |
|---|---:|---|
| Repository quality | 22 | READMEs with real content, setup docs, live demos, licenses |
| Project complexity | 20 | Projects that combine auth, data, APIs, payments, AI or queues, proven by imports |
| Activity | 15 | Active weeks and long-lived projects. Commit counts earn nothing |
| Engineering practices | 15 | Tests with test cases, CI that passes, typing, useful commit messages |
| Collaboration | 15 | Pull requests that someone else merged into a project you don't own |
| Skill diversity | 13 | Distinct technologies and areas found in code |

Signals that count repositories have diminishing returns, so a tenth README adds much less than the first. The full rules, repository weights and known limits are in [How scoring works](docs/scoring.md).

## Show me the code

Each skill has a button that opens the lines that prove it, read from GitHub at a pinned commit. The drawer uses the same detection rules as the score, so it shows the evidence that earned the points.

<p align="center">
  <a href="https://dev-pulse-alpha-nine.vercel.app/demo/devpulse-demo.mp4"><img src="docs/demo.gif" width="840" alt="Screen recording: a scored report, the evidence behind the score, the constellation of repositories, then a drawer with the lines of code behind one skill"></a>
  <br>
  <sub>Recorded offline from the landing page's sample report. <a href="https://dev-pulse-alpha-nine.vercel.app/demo/devpulse-demo.mp4">Watch the full minute</a>.</sub>
</p>

## Where AI is allowed

Language models do the language work: summaries, questions, and reading a job description or a resume. Code decides what is true, before and after each call.

```mermaid
flowchart LR
  E[Facts from the engine] --> M
  X[Text written by users<br/>sanitized and fenced] --> M
  M[Gemini, then OpenRouter] --> C{Checked in code}
  C -->|supported| O([Shown with its sources])
  C -->|unsupported| D[Removed or replaced<br/>by a rule-based version]
  M -.->|no key, quota or response| D
  D --> O
```

- **Insights** must cite repositories that exist. A sentence naming a technology the engine didn't detect is removed.
- **Job matching** lets the model read the job description, never the candidate. The match itself is deterministic, so a profile can't talk its way into a better fit.
- **Reports can be removed.** The owner of a GitHub account can [delete its report](https://dev-pulse-alpha-nine.vercel.app/remove-report) and block new ones, without a DevPulse account. Signed-in users can delete theirs. [Code](src/lib/opt-out.ts)
- **Resumes** are never stored or logged. Contact details are redacted before a model sees the text, and only the extracted claims are cached, for seven days.
- **Without an API key**, reports still work, with insights written from rules.

The evals run on real model output, and the failures are published too. These are the October 2026 runs:

| Eval | Result | What it exposed |
|---|---|---|
| [Insights](eval/results/2026-10-15T11-49-02-606Z.md), 8 public profiles | 0 invalid citations, 0 unsupported technologies | Nothing slipped through, on a small sample. Unit tests feed the filter bad output |
| [Resume claims](eval/results/resume-2026-10-24T19-12-22-355Z.md), 10 synthetic resumes | 97.8% precision and recall on skills | A planted prompt injection added 4 fake skills in the first run. Such lines are now stripped in code |
| [Resume lines](eval/results/lines-2026-10-26T10-27-26-993Z.md), 4 cases | 23 of 23 lines passed the evidence check | The first run rejected good lines containing the word "assistant" |
| [Profile chat](eval/results/chat-2026-10-18T19-07-34-456Z.md), 24 questions | 20 of 22 answers cited a source | Only 4 of 10 README-based answers said the claim was the developer's own |

Methods and full results are in [AI guardrails, evals and tests](docs/evaluation.md).

## What you can do with a report

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/screenshots/three-way.png" alt="Venn diagram of a job description, a resume and GitHub evidence, with each requirement as a dot"><br>
<b>Hire.</b> Compare a job, a resume and the code in one diagram. Rank up to ten candidates, or send a private one-page brief with links to the evidence.
</td>
<td width="50%" valign="top">
<img src="docs/screenshots/xray.png" alt="Architecture diagram of a repository, drawn from its files"><br>
<b>Learn.</b> See a repository's architecture drawn from its files. Practise an interview on your own code, or find the smallest changes that would raise your score.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/screenshots/constellation.png" alt="A developer's repositories drawn as a night sky, colored by language and linked by shared technology"><br>
<b>Explore.</b> Every repository is a star: size is commits, color is language, and a ring means it has tests. The same report always draws the same sky.
</td>
<td width="50%" valign="top">
<img src="docs/screenshots/dev-card.png" alt="Developer card: a holographic trading card with the score, languages and signature project"><br>
<b>Share.</b> Turn a report into a trading card, a year in review or live README cards.
</td>
</tr>
</table>

Screenshots show the app running on seeded test data. The [feature guide](docs/features.md) covers every tool. The landing page and shared reports are public, and visitors get one new analysis a day without signing in.

## Check it on every push

The scoring engine also runs as a GitHub Action, in your own workflow. Each run's summary shows your score, what changed since the last run and the next fixes worth making. It needs no account, secret or AI.

```yaml
- uses: sanjay7978/DEV-PULSE@v0.2.1
```

[Set up the Action](docs/github-action.md) has the full workflow, its inputs and its limits.

## Built to run on free tiers

DevPulse is one Next.js app on Vercel with PostgreSQL. There is no separate backend, queue or Redis. That constraint shaped most of the design:

- **Rate limits live in Postgres.** Serverless instances don't share memory, so an in-memory limit multiplies with every instance. One atomic upsert stays correct across all of them. [Code](src/lib/rate-limit.ts)
- **The cache key includes the scoring version.** A new version never serves a cached score from the old rules, and score history doesn't compare across versions. [Code](src/lib/analysis-cache.ts)
- **Progress is streamed as it happens.** The analysis route sends each real stage over plain NDJSON, so the progress display isn't a timer. [Code](src/app/api/analyze/route.ts)
- **Chat search has no vector index.** One profile is a small set of passages, so an exact pgvector scan combined with full-text search is enough. [Code](src/services/rag/index.ts)
- **Sessions can be revoked.** The cookie holds a random token and the database stores only its hash. [Code](src/lib/auth.ts)

[Architecture and design decisions](docs/architecture.md) explains the trade-offs behind each one.

**Stack:** Next.js 15, React 19, TypeScript, Tailwind CSS 4, Prisma 6, PostgreSQL with pgvector, zod, Vitest and Playwright.

## Run it in a minute

The sample report and the scoring lab need no keys, account or database. Use the Node version in [`.nvmrc`](.nvmrc).

```sh
git clone https://github.com/sanjay7978/DEV-PULSE.git
cd DEV-PULSE
npm ci
npm run dev
```

Open [localhost:3000/#sample](http://localhost:3000/#sample) for the report (Job fit and Resume check work on it too, right in the browser), or [localhost:3000/trust](http://localhost:3000/trust) to attack the engine.

To analyze live profiles you need PostgreSQL with pgvector and a GitHub token. Sign-in needs a Google OAuth client. [Setup](docs/setup.md) covers configuration, scripts and deployment.

## What is not proven yet

- **The score has not been checked against human judgement.** The [blinded rating protocol](eval/score-labels/README.md) is ready, but it needs independent reviewers. Until then, treat the score as a consistent reading of public evidence, not a measure of ability.
- **It sees only public work.** Private repositories are invisible, and someone known for one large project can score below their real impact.
- **It reads a sample.** Up to 24 repositories are inspected and up to 12 have source files read. Each report says how many were covered.

<!-- score-calibration:start -->
_No calibration run yet._ Add hand labels to `eval/score-labels/labels.csv` (one row per profile: `username,human_level,labeler,notes`; levels Beginner, Developing, Intermediate, Strong, Exceptional), then run `npm run eval:score`. This block is rewritten from the latest result.
<!-- score-calibration:end -->

## Contribute

The engine is the best place to start. It is plain TypeScript with no framework, network or database, and its tests run in seconds:

```sh
npx vitest run src/engine
```

Good first contributions:

- **Beat the engine.** Add a failing case to [`attacks.test.ts`](src/engine/__tests__/attacks.test.ts).
- **Teach it a technology.** Detection rules are a table in [`rules.ts`](src/engine/rules.ts).
- **Rate profiles** for the calibration study, using the [rubric](eval/score-labels/README.md).

[Contributing](CONTRIBUTING.md) has the full workflow, including signed-in features on a seeded local database. Please report vulnerabilities [privately](SECURITY.md).

---

Built by [R Sanjay](https://github.com/sanjay7978). Released under the [MIT License](LICENSE).
