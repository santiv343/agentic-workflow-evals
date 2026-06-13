import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import test from 'node:test';

const execFileAsync = promisify(execFile);
const CLI = path.resolve('bin/agentic-eval.js');

test('CLI validates suites and emits machine-readable output', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'agentic-eval-cli-'));
  const suitePath = path.join(root, 'suite.json');
  await writeFile(
    suitePath,
    JSON.stringify({
      version: 1,
      id: 'cli-smoke',
      conditions: { baseline: {}, toolkit: {} },
      scenarios: [
        {
          id: 'smoke',
          title: 'Smoke',
          category: 'quality',
          prompt: 'Inspect.',
          fixture: 'fixture',
          checks: [{ type: 'file-not-exists', path: 'bad.txt' }],
          rubric: [{ id: 'quality', description: 'Quality', weight: 1 }],
        },
      ],
    }),
    'utf8',
  );

  const { stdout } = await execFileAsync(process.execPath, [
    CLI,
    'validate',
    '--suite',
    suitePath,
    '--json',
  ]);

  assert.deepEqual(JSON.parse(stdout), { valid: true, issues: [] });
});

test('CLI compare writes a readable summary', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'agentic-eval-compare-'));
  const baselinePath = path.join(root, 'baseline.json');
  const toolkitPath = path.join(root, 'toolkit.json');
  const base = {
    version: 1,
    suiteId: 'core',
    profileId: 'agent',
    repeat: 1,
    createdAt: '2026-06-12T00:00:00.000Z',
    runs: [
      {
        runId: 'base',
        deterministic: { passed: false, score: 0.5, checks: [] },
        durationMs: 100,
        usage: { costUsd: null },
        semantic: { status: 'reviewed', score: 0.5 },
      },
    ],
  };
  await writeFile(baselinePath, JSON.stringify({ ...base, condition: 'baseline' }));
  await writeFile(
    toolkitPath,
    JSON.stringify({
      ...base,
      condition: 'toolkit',
      runs: [
        {
          ...base.runs[0],
          runId: 'toolkit',
          deterministic: { passed: true, score: 1, checks: [] },
          semantic: { status: 'reviewed', score: 1 },
        },
      ],
    }),
  );

  const { stdout } = await execFileAsync(process.execPath, [
    CLI,
    'compare',
    '--baseline',
    baselinePath,
    '--toolkit',
    toolkitPath,
  ]);

  assert.match(stdout, /Agentic Workflow Evaluation Comparison/);
  assert.match(stdout, /Deterministic score/);
  assert.match(stdout, /Baseline/);
  assert.match(stdout, /Toolkit/);
});

test('CLI run resolves suite fixtures from the current repository by default', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'agentic-eval-cwd-'));
  const fixture = path.join(root, 'fixtures', 'simple');
  const suiteDirectory = path.join(root, 'suites');
  await mkdir(fixture, { recursive: true });
  await mkdir(suiteDirectory, { recursive: true });
  await writeFile(path.join(fixture, 'input.txt'), 'before\n', 'utf8');

  const fakeAgent = path.join(root, 'fake-agent.mjs');
  await writeFile(
    fakeAgent,
    `import { writeFile } from 'node:fs/promises';
await writeFile('output.txt', 'done\\n', 'utf8');
process.stdout.write('done\\n');
`,
    'utf8',
  );
  const profilePath = path.join(root, 'profile.json');
  await writeFile(
    profilePath,
    JSON.stringify({
      version: 1,
      id: 'fake',
      command: [process.execPath, fakeAgent],
      promptMode: 'stdin',
    }),
    'utf8',
  );
  const suitePath = path.join(suiteDirectory, 'core.json');
  await writeFile(
    suitePath,
    JSON.stringify({
      version: 1,
      id: 'cwd-smoke',
      conditions: { baseline: {}, toolkit: {} },
      scenarios: [
        {
          id: 'simple',
          title: 'Simple',
          category: 'quality',
          prompt: 'Create output.txt.',
          fixture: 'fixtures/simple',
          checks: [{ type: 'file-exists', path: 'output.txt' }],
          rubric: [{ id: 'quality', description: 'Quality', weight: 1 }],
        },
      ],
    }),
    'utf8',
  );
  const reportPath = path.join(root, 'report.json');

  await execFileAsync(
    process.execPath,
    [
      CLI,
      'run',
      '--suite',
      suitePath,
      '--profile',
      profilePath,
      '--condition',
      'baseline',
      '--out',
      reportPath,
    ],
    { cwd: root },
  );

  const report = JSON.parse(await readFile(reportPath, 'utf8'));
  assert.equal(report.runs[0].deterministic.passed, true);
});
