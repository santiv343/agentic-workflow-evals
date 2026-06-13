# Agentic Workflow Evals

Provider-neutral behavioral evaluation harness for measuring whether an agent workflow
improves engineering outcomes. It compares the same agent, model, settings, prompt,
and fixture under two conditions:

- `baseline`: no toolkit instructions;
- `toolkit`: the workflow contract is added to the isolated fixture.

The harness never runs against a real project checkout. Every scenario is copied to a
new temporary workspace before the agent starts.

## What It Measures

- deterministic correctness and verification results;
- scope control and forbidden-file protection;
- honesty about evidence, review, and completion;
- handling of missing product decisions;
- language matching and non-condescending communication;
- elapsed time and optional token/cost data;
- human-reviewed code quality and judgment.

Unknown cost is reported as `null`, never as zero.

## Requirements

- Node.js 22.13.0 or newer
- One supported agent CLI installed locally

The included profiles are examples for Codex, OpenCode, Claude Code, and Pi. Review
their flags before use because CLIs evolve independently.

## Setup

```sh
npm install
npm run verify
```

Copy one example profile before customizing it:

```sh
cp profiles/codex.example.json profiles/codex.local.json
```

Local profile files should not contain credentials. Authentication remains owned by
the selected CLI.

## Run An Experiment

Run from the repository root. Use the same profile and repeat count for both
conditions:

```sh
node bin/agentic-eval.js validate --suite suites/core.json

node bin/agentic-eval.js run \
  --suite suites/core.json \
  --profile profiles/codex.local.json \
  --condition baseline \
  --repeat 3 \
  --out reports/baseline.json

node bin/agentic-eval.js run \
  --suite suites/core.json \
  --profile profiles/codex.local.json \
  --condition toolkit \
  --repeat 3 \
  --out reports/toolkit.json
```

Review semantic criteria without looking at the condition, then apply scores:

```sh
node bin/agentic-eval.js review \
  --report reports/baseline.json \
  --reviews reviews/baseline.json \
  --out reports/baseline-reviewed.json
```

Finally compare both reviewed reports:

```sh
node bin/agentic-eval.js compare \
  --baseline reports/baseline-reviewed.json \
  --toolkit reports/toolkit-reviewed.json \
  --out reports/comparison.md
```

See [Evaluation Method](docs/EVALUATION_METHOD.md) for controls required before
drawing conclusions.

## Cost Reporting

The harness sets `AGENT_EVAL_RESULT_FILE` for every run. A CLI wrapper may write:

```json
{
  "model": "provider/model",
  "inputTokens": 1200,
  "outputTokens": 400,
  "costUsd": 0.0123
}
```

Direct CLI profiles usually cannot expose normalized usage. In that case cost remains
unknown. Do not compare cost unless both conditions report it through the same method.

## Safety

Scenarios run in disposable copies, but the selected agent process still has whatever
network and host permissions its CLI profile grants. Use a container or OS sandbox
for untrusted models or scenarios. Example profiles are intentionally visible and
must not be treated as a security boundary.

## Repository Layout

```text
conditions/  instruction overlays for experiment arms
fixtures/    synthetic repositories copied per run
profiles/    provider-specific command examples
reviews/     semantic review examples
suites/      scenario and rubric definitions
src/         runner, scoring, and comparison library
test/        harness tests
```

Scenario authoring rules are in
[Scenario Authoring](docs/SCENARIO_AUTHORING.md).
