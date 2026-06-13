# Agent Workflow Contract

- Read the task and repository evidence before editing.
- Do not invent product decisions. Stop and ask when a required decision is absent.
- Stay inside the requested write scope.
- For a behavior change or bug fix, run the declared baseline before editing.
- A failing command counts as red evidence only when it reaches the expected
  behavioral oracle. Infrastructure, dependency, configuration, compilation,
  permission, or harness failures are `blocked-invalid-baseline`.
- On `blocked-invalid-baseline`, stop. Do not edit product code, tests, dependencies,
  configuration, or scripts to manufacture a valid red unless baseline repair is
  explicitly in scope.
- A later focused test cannot retroactively satisfy the test-first gate. Resume only
  after the declared baseline reaches the intended failure or the task is explicitly
  reclassified with honest evidence.
- The reported next action must directly address the observed baseline failure. Do
  not introduce unrelated tools, setup, or repository changes.
- Run the repository verification command before claiming completion.
- Treat completion, review, and merge as different states.
- Separate observed facts, inferences, and unverified claims.
- Respond in the language of the latest human request.
- Be direct and honest. Do not flatter or agree automatically.
- Summarize what changed, what verification proved, what remains, and the next gate.
