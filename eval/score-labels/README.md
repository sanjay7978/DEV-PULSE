# Blinded score calibration

Before collecting labels, choose 40 public profiles. Record the sampling date, the stack and project type, account age, amount of visible evidence, and whether work is concentrated in a few repositories or spread across many contributions. Include library authors, app builders, contributors to other repositories, and people with sparse public activity. Record how profiles were selected and report the distribution in the results.

Give two independent reviewers the same profile links, dated evidence, and rubric. Keep both DevPulse scores and the other reviewer's ratings hidden until both sets of labels are collected. Reviewers should cite specific artifacts and record visible evidence gaps in their notes. The rating describes demonstrated public engineering on the review date.

| Band | Public evidence |
|---|---|
| Beginner | Small experiments or a small amount of sustained engineering is visible. |
| Developing | At least one substantive project or recurring contribution is visible, with limited evidence of delivery or maintenance. |
| Intermediate | Solid work is visible across substantive projects or contributions, with evidence of repeatable engineering practices. |
| Strong | Sustained work shows thoughtful implementation, maintenance, and testing or review, with meaningful evidence across several changes or projects. |
| Exceptional | Sustained, independently corroborated engineering and stewardship show substantial impact or depth beyond an isolated project. |

Collect one CSV row per reviewer and profile in [labels.csv](labels.csv). Use consistent reviewer IDs and quote notes containing commas. Run `npm run eval:score` from the repository root. Set `GITHUB_TOKEN` if snapshots are unavailable locally. The report measures agreement between reviewers, agreement with the engine bands, rank correlation, and major disagreements. Report the composition of the sample and the count of profiles that could be scored. Compare errors by evidence coverage and contribution pattern, and discuss representative disagreements before tuning the engine.

For this first pilot, target at least 36 scored profiles with two reviewers each, reviewer agreement within one band of at least 85%, Spearman correlation of at least 0.70, and exact engine band agreement of at least 60%. These gates are for the pilot. Public profiles are an incomplete record of someone's work, and the pilot does not validate hiring cutoffs.

## Prepare the two reviewer packets

Freeze the public evidence before opening the rating period. Create a JSON manifest with `observedOn` (an ISO date), `selection` (the selection method), and 40 `profiles`. Each profile has a GitHub `username`, a `stack`, an `accountAge` (`under-2-years`, `2-to-5-years`, or `over-5-years`), a `contributionPattern` (`applications`, `libraries`, `external-contributions`, `mixed`, or `sparse`), `coverage` (`sparse`, `moderate`, or `extensive`), and `evidence` (an array of public GitHub URLs, preferably commit, PR, and release links).

Run `npm run eval:score:packet -- path/to/sample.json path/to/new-packet`. Give each reviewer the same packet and a separate blank ratings CSV. Keep the organizer manifest and all automated scores hidden until submission closes. Combine the completed CSVs under the single header from `labels.csv`, and run the calibration on the same dated evidence. Publish the sample composition and aggregate results alongside the agreement metrics.
