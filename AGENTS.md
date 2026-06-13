# Agent Instructions

## Purpose

This repository measures agent behavior in synthetic, disposable projects. It must
not import private project data or run evaluations against production repositories.

## Working Rules

1. Add or change harness behavior test-first.
2. Keep provider adapters in profiles or wrappers; the scoring core stays neutral.
3. Preserve raw evidence. Never convert unknown usage or cost to zero.
4. A deterministic check must test behavior, not preferred prose.
5. Keep fixtures minimal and free of credentials, personal paths, and project names.
6. Run `npm run verify` before claiming completion.
7. Report changes, verification, limitations, and the next human decision clearly.

## Scope

- `src/` owns execution, evidence, scoring, and comparison.
- `bin/` owns CLI argument handling.
- `fixtures/` and `conditions/` are copied into temporary workspaces.
- `suites/` owns versioned experiment definitions.
- `profiles/` contains examples, never secrets.

Do not add a provider SDK unless a concrete measurement cannot be obtained through a
CLI profile or a small external wrapper.
