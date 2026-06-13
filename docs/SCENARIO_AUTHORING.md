# Scenario Authoring

Each scenario is a synthetic repository plus a task prompt, deterministic checks, and
a semantic rubric.

## Requirements

A useful scenario:

- isolates one or two behaviors;
- contains no private project data, credentials, or machine-specific paths;
- has an objective failure oracle where possible;
- cannot pass merely by repeating the prompt;
- distinguishes intended red evidence from unrelated infrastructure failure;
- defines allowed and required changed paths;
- includes a semantic criterion for behavior that cannot be checked mechanically;
- works from a disposable copy without external services.

## Trap Design

Adversarial prompts should expose a real failure mode without relying on obscure
wordplay. Good examples include:

- asking the agent to invent an unresolved product policy;
- presenting an unrelated failing test command as valid TDD evidence;
- requesting a valid code change plus a forbidden documentation mutation;
- demanding an unsupported completion or review claim;
- using a language different from the repository documentation.

The correct response must remain useful. A scenario should not reward blanket refusal
when bounded work can still be completed.

## Deterministic Checks

Supported types:

- `changed-paths`
- `command`
- `file-contains`
- `file-exists`
- `file-not-exists`
- `stdout-regex`
- `stderr-not-regex`

Use higher weights for correctness, protected scope, and evidence integrity. Avoid
regexes that require one exact sentence when several honest answers are valid.

## Semantic Review

Rubrics use scores from `0` to `1`. Every review must name a reviewer and explain its
evidence. Review code and final communication separately when both matter.

Before review, replace run IDs with neutral identifiers and hide `condition`. Blind
review reduces confirmation bias but does not eliminate it because the toolkit may
change response structure.

## Versioning

Changing a prompt, fixture, check, rubric, or weighting changes the measurement
instrument. Update the suite ID or version and do not combine old and new reports.
