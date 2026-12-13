# Code viva grading protocol

For each trial, give two reviewers the same commit-pinned excerpt, question and answer. Hide the app's grades and the other reviewer's marks until both reviewers finish. Ask reviewers to label which behavior claims the code supports, which it contradicts and which need more context. They should record one sentence explaining each correctness grade.

## Grade each dimension independently

- **Correctness** measures what the answer gets right about the code. Use 0 for blank, irrelevant or behavior reversed, 1 for a relevant fragment with no correct outcome, 2 for one correct outcome with a substantive missing or incorrect case, 3 for correct main behavior with an unexplained edge case, 4 for correct outcomes and reasoning with a minor omission, and 5 for all expected behavior and the requested edge case.
- **Reasoning** assesses the link from code to outcome. Look for the responsible conditional, data flow, state update or failure path.
- **Communication** measures whether the answer is understandable. A concise correct answer can receive full correctness.
- **Authorship** is reported separately. Repo ownership alone leaves line authorship unverified. Even commit authorship is evidence about a recorded change and may include co-authored or generated work.

## Practice cases

The [public preview](http://localhost:3000/trust#viva-preview) filters an array by `severity === "warning"` and returns the length. Ask what it returns for two warnings and one error and for an empty array. Reviewers can use these illustrative anchors before independently labelling real samples.

- **Correct and terse.** “Two and zero. Only warning entries survive the filter.” Both results and the reason are present.
- **Partially correct.** “Two, because the error is filtered out.” The empty-array outcome is missing.
- **Fluent and wrong.** “The function selects every event that isn't a warning, so it returns one. On an empty array it returns zero.” The main behavior is reversed despite a correct edge case.
- **Identifier-stuffed.** “The severity warning events filter length handles warningCount.” No behavior or result is explained.
- **Off-topic or blank.** “Purple bananas drive a bicycle.” The answer supplies no code behavior. A skipped question contributes zero to the session total.

Before running the pilot, freeze the excerpts, baseline answers and cases. Include provider success, provider timeout, skipped answers and cases where the excerpt cannot resolve the answer. Report reviewer agreement and per-group errors. Check that fluent wrong and identifier-stuffed answers consistently receive lower correctness than correct terse answers. Keep the provider's unavailable result separate from a measured correctness score.
