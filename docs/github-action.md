# GitHub Action

Scores your public GitHub profile from a workflow and writes the result to the run's summary page:

- the score and its six categories;
- what changed since the last run, and why ("+2 because you added tests to DriveEase");
- how this repository counts: its weight, tests, CI and the technologies its code backs up;
- up to three next fixes, with the points each one earns and a link to make the change.

It runs the same scoring engine as the site, inside your own runner. There is no DevPulse account, no secret to add and no AI, and it sends nothing to DevPulse: it only reads GitHub.

## Set it up

Add `.github/workflows/devpulse.yml` to a public repository:

```yaml
name: DevPulse
on:
  push:
    branches: [main]
  schedule:
    - cron: "0 6 * * 1,4" # Mondays and Thursdays
  workflow_dispatch:

permissions:
  contents: read

jobs:
  score:
    runs-on: ubuntu-latest
    steps:
      - uses: sanjay7978/DEV-PULSE@v0.2.1
```

Open the run and look under **Summary**.

## Inputs

| Input | Default | What it does |
| :--- | :--- | :--- |
| `username` | the repository's owner | The profile to score. Set it when the repository belongs to an organization. |
| `min-score` | off | Fails the run when the score is below this number (0 to 100). |
| `token` | the workflow's token | Reads public data from GitHub. You rarely need to change it. |

## Outputs

| Output | Example | Meaning |
| :--- | :--- | :--- |
| `score` | `67` | The score, 0 to 100. |
| `change` | `2` | Points since the last run. Empty on the first run, after a partial read and after a scoring update. |
| `partial` | `false` | `true` when GitHub returned only part of the profile. |

Give the step an `id` to use them:

```yaml
      - id: devpulse
        uses: sanjay7978/DEV-PULSE@v0.2.1
      - run: echo "Score is ${{ steps.devpulse.outputs.score }}"
```

## Good to know

- **The last result lives in your repository's Actions cache.** GitHub deletes entries that go unused for 7 days, which is why the example runs twice a week. After a longer gap the next run counts as a first run.
- **It covers public work only.** A private repository is never scored, even when the workflow runs in it.
- **CI is judged by finished runs.** While the newest commit's tests are still running, the last finished run counts instead, so a CI fix or a new failure shows up one run later. To score the finished result, run DevPulse from a `workflow_run` trigger after your CI.
- **A partial read is never compared or saved.** With `min-score`, it fails the run only when a complete read couldn't reach the minimum either.
- **The site can show a slightly different score** when it analyzed the profile at another time, or checked live demos: the Action doesn't open your demo links.
- **It needs Node.js 20 or newer** on the runner. GitHub's hosted runners have it.
- **Pin a version.** Scoring rules change between releases, and scores from different rules aren't compared.

## How it is built

[`action.yml`](../action.yml) restores the last snapshot, runs [`action/dist/index.mjs`](../action/dist/index.mjs) and saves the new one. The bundle is built from [`action/index.ts`](../action/index.ts) with `npm run action:build` and committed, because Actions runs a repository as it is. CI rebuilds it, fails if it differs, and then runs the Action for real.
