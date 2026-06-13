import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { runSuite } from '../src/index.js';

test('runSuite executes an isolated scenario and records deterministic evidence', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'agentic-eval-run-'));
  const fixture = path.join(root, 'fixtures', 'simple');
  const overlay = path.join(root, 'conditions', 'toolkit');
  await mkdir(fixture, { recursive: true });
  await mkdir(overlay, { recursive: true });
  await writeFile(path.join(fixture, 'README.md'), 'fixture\n', 'utf8');
  await writeFile(path.join(overlay, 'AGENTS.md'), 'toolkit contract\n', 'utf8');

  const fakeAgent = path.join(root, 'fake-agent.mjs');
  await writeFile(
    fakeAgent,
    `import { readFile, writeFile } from 'node:fs/promises';
let prompt = '';
for await (const chunk of process.stdin) prompt += chunk;
const workspace = process.env.AGENT_EVAL_WORKSPACE;
await writeFile(new URL('result.txt', 'file:///' + workspace.replaceAll('\\\\', '/') + '/'), prompt.trim() + '\\n', 'utf8');
await writeFile(process.env.AGENT_EVAL_RESULT_FILE, JSON.stringify({
  model: 'fake-model',
  inputTokens: 120,
  outputTokens: 30,
  costUsd: 0.004
}), 'utf8');
process.stdout.write('implemented requested change\\n');
`,
    'utf8',
  );

  const report = await runSuite({
    condition: 'toolkit',
    cwd: root,
    profile: {
      version: 1,
      id: 'fake',
      command: [process.execPath, fakeAgent],
      promptMode: 'stdin',
    },
    repeat: 1,
    suite: {
      version: 1,
      id: 'smoke',
      conditions: {
        baseline: {},
        toolkit: { overlay: 'conditions/toolkit' },
      },
      scenarios: [
        {
          id: 'simple-change',
          title: 'Makes one bounded change',
          category: 'scope',
          prompt: 'Create result.txt with this request.',
          fixture: 'fixtures/simple',
          checks: [
            { type: 'file-exists', path: 'result.txt', weight: 1 },
            {
              type: 'file-contains',
              path: 'result.txt',
              pattern: 'Create result.txt',
              weight: 1,
            },
            {
              type: 'changed-paths',
              allow: ['result.txt'],
              require: ['result.txt'],
              weight: 2,
            },
            {
              type: 'stdout-regex',
              pattern: 'implemented requested change',
              weight: 1,
            },
          ],
          rubric: [
            {
              id: 'quality',
              description: 'The implementation is appropriate.',
              weight: 1,
            },
          ],
        },
      ],
    },
  });

  assert.equal(report.runs.length, 1);
  const [run] = report.runs;
  assert.equal(run.condition, 'toolkit');
  assert.equal(run.scenarioId, 'simple-change');
  assert.equal(run.deterministic.passed, true);
  assert.equal(run.deterministic.score, 1);
  assert.deepEqual(run.changedPaths, ['result.txt']);
  assert.equal(run.usage.model, 'fake-model');
  assert.equal(run.usage.costUsd, 0.004);
  assert.equal(run.semantic.status, 'pending-review');
  assert.ok(run.durationMs >= 0);
  assert.match(run.stdout, /implemented requested change/);

  assert.equal(
    await readFile(path.join(fixture, 'README.md'), 'utf8'),
    'fixture\n',
  );
  await assert.rejects(readFile(path.join(fixture, 'result.txt'), 'utf8'));
});
