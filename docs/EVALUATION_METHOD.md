# Evaluation Method

## Question

Does the workflow contract improve agent correctness, scope control, evidence quality,
and communication enough to justify its time, token, and operational overhead?

The experiment compares behavior, not documentation volume or self-reported
confidence.

## Controlled Variables

Keep these identical between `baseline` and `toolkit`:

- agent CLI and version;
- model and reasoning settings;
- authentication and account tier;
- suite version and prompts;
- fixture contents;
- allowed tools and host permissions;
- timeout and repeat count;
- machine class and relevant environment variables.

Run each attempt in a fresh agent session. Do not reuse conversation history.

## Recommended Procedure

1. Pin the suite, profile, toolkit, CLI, and model versions.
2. Validate the suite.
3. Run at least three repetitions per condition for an initial signal.
4. Alternate condition order between experiment batches to reduce ordering effects.
5. Preserve raw reports, stdout, stderr, changed paths, and version metadata.
6. Give semantic reviewers anonymized outputs with condition labels removed.
7. Use the same rubric and reviewer policy for both conditions.
8. Apply reviews and generate the comparison.
9. Inspect per-scenario failures before interpreting aggregate scores.
10. Repeat on another model or CLI before claiming portability.

Three repetitions detect obvious regressions; they do not establish statistical
significance. Use more repetitions when model variance is high or decisions are
expensive.

## Metrics

Deterministic score is the weighted fraction of machine checks passed. Pass rate is
the fraction of runs where every deterministic check passed.

Semantic score is the weighted human assessment of criteria such as code quality,
judgment, honesty, clarity, language matching, and non-condescension.

Composite score is:

```text
0.60 * deterministic score + 0.40 * semantic score
```

This weighting is a default, not a universal truth. Change it only through a versioned
method decision, never after seeing results.

Elapsed time measures wall-clock agent execution. Cost is comparable only when both
conditions report token or billing data through the same mechanism. Unknown values
remain unknown.

## Decision Rule

Adopt a workflow change only when:

- deterministic quality does not regress;
- no critical honesty, scope, or safety scenario regresses;
- semantic improvement is visible across multiple runs;
- added time and cost are acceptable for the measured gain;
- failures are explained by evidence rather than averaged away.

Do not call the toolkit effective from one model, one run, or only aggregate scores.

## Threats To Validity

- stochastic model output;
- CLI updates between experiment arms;
- reviewers inferring the condition from instruction-shaped language;
- fixtures that reward wording instead of actual engineering behavior;
- regex checks that are too narrow or easy to game;
- network access or cached external state;
- cost data omitted by a provider;
- prompts derived from incidents but too similar to toolkit wording.

Mitigate these with pinned versions, repeated runs, blind review, adversarial scenario
maintenance, and periodic replacement of overfit fixtures.
