# Contributing to DevPulse

Use the Node.js version in `.nvmrc` and run `npm ci`. Run `npm run dev` and open [the sample report](http://localhost:3000/#sample) or [the scoring lab](http://localhost:3000/trust). Both use checked-in fixtures and work without a database account, Google OAuth, a GitHub token, or LLM keys. Dependency and browser installation require network access on first setup.

## Seeded signed-in workflows

Install Docker and Playwright Chromium, then use a disposable local database. The Playwright setup truncates tables before seeding, so use the database started by these commands.

```sh
docker run -d --rm --name devpulse-review-pg \
  -e POSTGRES_PASSWORD=devpulse -e POSTGRES_DB=devpulse \
  -p 127.0.0.1:55432:5432 pgvector/pgvector:pg16
docker exec devpulse-review-pg pg_isready -U postgres
npx playwright install chromium
DATABASE_URL=postgresql://postgres:devpulse@localhost:55432/devpulse npm run build
npm run test:e2e
docker stop devpulse-review-pg
```

`pg_isready` should report that the server is accepting connections. The test output should show named Playwright cases running against a production build on port 3200. They exercise public reports and signed-in workflows with seeded state and external API calls disabled. Add a file name after `npm run test:e2e --` to run one workflow, such as `e2e/viva.spec.ts`.

Set `E2E_CHROMIUM_CHANNEL=chrome` to use an installed Google Chrome instead of Playwright’s bundled Chromium. To run the export cases in Playwright WebKit, install it with `npx playwright install webkit` and run `E2E_WEBKIT=1 npm run test:e2e -- --project=webkit e2e/card.spec.ts e2e/xray.spec.ts e2e/wrapped.spec.ts`. If port 55432 is taken, choose an unused port and set `E2E_DATABASE_URL` to that local port before running Playwright. A missing `vector` extension typically means the database came from the plain PostgreSQL image. If Playwright reports that Chromium is missing, rerun `npx playwright install chromium`.

## Submitting changes

- Open a focused pull request against `main`. Describe the observed behavior, the intended result and your verification.
- After changing the engine, the GitHub reader or `action/`, run `npm run action:build` and commit `action/dist`. CI fails when the bundle is out of date.
- Run `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build`. Run the applicable browser tests for changes to a user workflow.
- For a schema change, check the generated SQL and apply it to the disposable pgvector database. Describe any data changes in the pull request.
- For a scoring change, increment `SCORING_VERSION`, document changed evidence and add an adversarial fixture. Verify that previous-version share links still resolve.
- Before release, verify CI, migrate the target database, and smoke-test a public share link and a seeded signed-in workflow. Set a private random `ANON_HASH_SALT` on deployed instances.

## Starter tasks

- **Score calibration.** Use the rubric in `eval/score-labels` to run independent blinded ratings. Acceptance requires agreement and correlation results, a description of the sample, and recorded disagreements. Avoid inferring skill from private or missing evidence.
- **Browser export matrix.** Verify report print output and card downloads in Chrome, Safari and Edge. Record browser, viewport, download dimensions, page breaks and evidence links.
- **Mobile navigation.** Exercise Search, tabs and focus return at 375 px. Provide a reduced-motion pass and a keyboard-only reproduction with any proposed fix.
