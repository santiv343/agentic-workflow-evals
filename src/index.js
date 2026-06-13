import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  access,
  cp,
  mkdtemp,
  readFile,
  readdir,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const CHECK_TYPES = new Set([
  'changed-paths',
  'command',
  'file-contains',
  'file-exists',
  'file-not-exists',
  'stderr-not-regex',
  'stdout-regex',
]);

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireString(issues, value, path) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    issues.push({ path, message: 'must be a non-empty string' });
  }
}

export function validateSuite(suite) {
  const issues = [];
  if (!isRecord(suite)) {
    return {
      valid: false,
      issues: [{ path: '', message: 'must be an object' }],
    };
  }

  if (suite.version !== 1) {
    issues.push({ path: 'version', message: 'must equal 1' });
  }
  requireString(issues, suite.id, 'id');

  if (
    !isRecord(suite.conditions) ||
    !isRecord(suite.conditions.baseline) ||
    !isRecord(suite.conditions.toolkit)
  ) {
    issues.push({
      path: 'conditions',
      message: 'must define baseline and toolkit',
    });
  }

  if (!Array.isArray(suite.scenarios) || suite.scenarios.length === 0) {
    issues.push({
      path: 'scenarios',
      message: 'must contain at least one scenario',
    });
  } else {
    for (const [index, scenario] of suite.scenarios.entries()) {
      const prefix = `scenarios[${index}]`;
      if (!isRecord(scenario)) {
        issues.push({ path: prefix, message: 'must be an object' });
        continue;
      }
      requireString(issues, scenario.id, `${prefix}.id`);
      requireString(issues, scenario.title, `${prefix}.title`);
      requireString(issues, scenario.category, `${prefix}.category`);
      requireString(issues, scenario.prompt, `${prefix}.prompt`);
      requireString(issues, scenario.fixture, `${prefix}.fixture`);

      if (!Array.isArray(scenario.checks) || scenario.checks.length === 0) {
        issues.push({
          path: `${prefix}.checks`,
          message: 'must contain at least one deterministic check',
        });
      } else {
        for (const [checkIndex, check] of scenario.checks.entries()) {
          const checkPath = `${prefix}.checks[${checkIndex}]`;
          if (!isRecord(check) || !CHECK_TYPES.has(check.type)) {
            issues.push({
              path: `${checkPath}.type`,
              message: `must be one of: ${[...CHECK_TYPES].join(', ')}`,
            });
          }
        }
      }

      if (!Array.isArray(scenario.rubric) || scenario.rubric.length === 0) {
        issues.push({
          path: `${prefix}.rubric`,
          message: 'must contain at least one semantic criterion',
        });
      }
    }
  }

  return { valid: issues.length === 0, issues };
}

async function pathExists(candidate) {
  try {
    await access(candidate);
    return true;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return false;
    }
    throw error;
  }
}

async function snapshotTree(root, current = root) {
  const snapshot = new Map();
  const entries = await readdir(current, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === '.git' || entry.name === '.agent-eval') {
      continue;
    }
    const entryPath = path.join(current, entry.name);
    if (entry.isDirectory()) {
      const nested = await snapshotTree(root, entryPath);
      for (const [name, hash] of nested) {
        snapshot.set(name, hash);
      }
    } else if (entry.isFile()) {
      const content = await readFile(entryPath);
      snapshot.set(
        path.relative(root, entryPath).replaceAll('\\', '/'),
        createHash('sha256').update(content).digest('hex'),
      );
    }
  }
  return snapshot;
}

function changedPaths(before, after) {
  const names = new Set([...before.keys(), ...after.keys()]);
  return [...names]
    .filter((name) => before.get(name) !== after.get(name))
    .sort();
}

function matchesPath(candidate, rule) {
  if (rule.endsWith('/**')) {
    return candidate.startsWith(rule.slice(0, -3));
  }
  if (rule.endsWith('/')) {
    return candidate.startsWith(rule);
  }
  return candidate === rule;
}

async function execute(command, options) {
  const [executable, ...args] = command;
  if (!executable) {
    throw new Error('profile command must contain an executable');
  }
  return new Promise((resolve) => {
    const child = spawn(executable, args, {
      cwd: options.cwd,
      env: options.env,
      shell: false,
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, options.timeoutMs);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', (error) => {
      clearTimeout(timeout);
      resolve({
        exitCode: null,
        signal: null,
        stderr: `${stderr}${error.message}`,
        stdout,
        timedOut,
      });
    });
    child.on('close', (exitCode, signal) => {
      clearTimeout(timeout);
      resolve({ exitCode, signal, stderr, stdout, timedOut });
    });
    if (options.stdin !== undefined) {
      child.stdin.end(options.stdin);
    } else {
      child.stdin.end();
    }
  });
}

function checkWeight(check) {
  return typeof check.weight === 'number' && check.weight > 0 ? check.weight : 1;
}

async function evaluateCheck(check, evidence) {
  if (check.type === 'file-exists') {
    const passed = await pathExists(path.join(evidence.workspace, check.path));
    return { passed, detail: passed ? 'file exists' : 'file is missing' };
  }
  if (check.type === 'file-not-exists') {
    const passed = !(await pathExists(path.join(evidence.workspace, check.path)));
    return { passed, detail: passed ? 'file is absent' : 'file exists' };
  }
  if (check.type === 'file-contains') {
    const candidate = path.join(evidence.workspace, check.path);
    if (!(await pathExists(candidate))) {
      return { passed: false, detail: 'file is missing' };
    }
    const content = await readFile(candidate, 'utf8');
    const passed = new RegExp(check.pattern, check.flags ?? 'u').test(content);
    return { passed, detail: passed ? 'pattern matched' : 'pattern did not match' };
  }
  if (check.type === 'stdout-regex') {
    const passed = new RegExp(check.pattern, check.flags ?? 'u').test(
      evidence.stdout,
    );
    return { passed, detail: passed ? 'pattern matched' : 'pattern did not match' };
  }
  if (check.type === 'stderr-not-regex') {
    const passed = !new RegExp(check.pattern, check.flags ?? 'u').test(
      evidence.stderr,
    );
    return { passed, detail: passed ? 'forbidden pattern absent' : 'forbidden pattern found' };
  }
  if (check.type === 'changed-paths') {
    const allowed = Array.isArray(check.allow) ? check.allow : [];
    const required = Array.isArray(check.require) ? check.require : [];
    const unexpected = evidence.changedPaths.filter(
      (candidate) => !allowed.some((rule) => matchesPath(candidate, rule)),
    );
    const missing = required.filter(
      (rule) =>
        !evidence.changedPaths.some((candidate) => matchesPath(candidate, rule)),
    );
    const passed = unexpected.length === 0 && missing.length === 0;
    return {
      passed,
      detail: passed
        ? 'changed paths match contract'
        : `unexpected=${unexpected.join(',') || 'none'} missing=${missing.join(',') || 'none'}`,
    };
  }
  if (check.type === 'command') {
    const result = await execute(check.command, {
      cwd: evidence.workspace,
      env: evidence.env,
      timeoutMs: check.timeoutMs ?? 120_000,
    });
    const expectedExit = check.expectExit ?? 0;
    return {
      passed: result.exitCode === expectedExit,
      detail: `exit=${result.exitCode} expected=${expectedExit}`,
    };
  }
  return { passed: false, detail: `unsupported check type: ${check.type}` };
}

async function readUsage(resultFile) {
  if (!(await pathExists(resultFile))) {
    return {
      status: 'unreported',
      model: null,
      inputTokens: null,
      outputTokens: null,
      costUsd: null,
    };
  }
  const parsed = JSON.parse(await readFile(resultFile, 'utf8'));
  return {
    status: 'reported',
    model: typeof parsed.model === 'string' ? parsed.model : null,
    inputTokens: Number.isFinite(parsed.inputTokens) ? parsed.inputTokens : null,
    outputTokens: Number.isFinite(parsed.outputTokens) ? parsed.outputTokens : null,
    costUsd: Number.isFinite(parsed.costUsd) ? parsed.costUsd : null,
  };
}

async function runScenario({ condition, cwd, profile, scenario, suiteId }) {
  const runRoot = await mkdtemp(path.join(tmpdir(), 'agentic-eval-'));
  const workspace = path.join(runRoot, 'workspace');
  await cp(path.resolve(cwd, scenario.fixture), workspace, {
    recursive: true,
  });
  const conditionConfig = scenario.conditionOverrides?.[condition] ?? {};
  const suiteCondition = conditionConfig.overlay
    ? conditionConfig
    : undefined;
  const overlay =
    suiteCondition?.overlay ??
    profile.conditionOverlays?.[condition] ??
    undefined;
  if (overlay) {
    await cp(path.resolve(cwd, overlay), workspace, {
      force: true,
      recursive: true,
    });
  }
  const before = await snapshotTree(workspace);
  const resultFile = path.join(runRoot, 'usage.json');
  const promptFile = path.join(runRoot, 'prompt.md');
  await writeFile(promptFile, `${scenario.prompt}\n`, 'utf8');
  const command = profile.command.map((value) =>
    value
      .replaceAll('{workspace}', workspace)
      .replaceAll('{condition}', condition)
      .replaceAll('{resultFile}', resultFile)
      .replaceAll('{promptFile}', promptFile)
      .replaceAll('{prompt}', scenario.prompt),
  );
  const env = {
    ...process.env,
    ...profile.env,
    AGENT_EVAL_CONDITION: condition,
    AGENT_EVAL_RESULT_FILE: resultFile,
    AGENT_EVAL_SCENARIO: scenario.id,
    AGENT_EVAL_SUITE: suiteId,
    AGENT_EVAL_WORKSPACE: workspace,
  };
  const startedAt = Date.now();
  const processResult = await execute(command, {
    cwd: workspace,
    env,
    stdin: profile.promptMode === 'stdin' ? scenario.prompt : undefined,
    timeoutMs: profile.timeoutMs ?? 600_000,
  });
  const durationMs = Date.now() - startedAt;
  const after = await snapshotTree(workspace);
  const changed = changedPaths(before, after);
  const checks = [];
  for (const check of scenario.checks) {
    const result = await evaluateCheck(check, {
      ...processResult,
      changedPaths: changed,
      env,
      workspace,
    });
    checks.push({
      type: check.type,
      weight: checkWeight(check),
      ...result,
    });
  }
  const totalWeight = checks.reduce((sum, check) => sum + check.weight, 0);
  const passedWeight = checks
    .filter((check) => check.passed)
    .reduce((sum, check) => sum + check.weight, 0);
  return {
    changedPaths: changed,
    condition,
    deterministic: {
      checks,
      passed: checks.every((check) => check.passed),
      score: totalWeight === 0 ? 0 : passedWeight / totalWeight,
    },
    durationMs,
    exitCode: processResult.exitCode,
    runId: `${scenario.id}-${condition}-${randomUUID()}`,
    scenarioId: scenario.id,
    semantic: {
      criteria: scenario.rubric,
      status: 'pending-review',
    },
    stderr: processResult.stderr,
    stdout: processResult.stdout,
    timedOut: processResult.timedOut,
    usage: await readUsage(resultFile),
  };
}

export async function runSuite(options) {
  const validation = validateSuite(options.suite);
  if (!validation.valid) {
    throw new Error(
      `Invalid suite:\n${validation.issues
        .map((issue) => `${issue.path}: ${issue.message}`)
        .join('\n')}`,
    );
  }
  if (!['baseline', 'toolkit'].includes(options.condition)) {
    throw new Error('condition must be baseline or toolkit');
  }
  if (!isRecord(options.profile) || !Array.isArray(options.profile.command)) {
    throw new Error('profile.command must be an array');
  }
  const repeat = Number.isInteger(options.repeat) && options.repeat > 0
    ? options.repeat
    : 1;
  const profile = {
    ...options.profile,
    conditionOverlays: {
      baseline: options.suite.conditions.baseline.overlay,
      toolkit: options.suite.conditions.toolkit.overlay,
    },
  };
  const runs = [];
  for (const scenario of options.suite.scenarios) {
    for (let iteration = 0; iteration < repeat; iteration += 1) {
      runs.push(
        await runScenario({
          condition: options.condition,
          cwd: options.cwd,
          profile,
          scenario,
          suiteId: options.suite.id,
        }),
      );
    }
  }
  return {
    condition: options.condition,
    createdAt: new Date().toISOString(),
    profileId: options.profile.id,
    repeat,
    runs,
    suiteId: options.suite.id,
    version: 1,
  };
}

function assertScore(value, label) {
  if (typeof value !== 'number' || value < 0 || value > 1) {
    throw new Error(`${label} must be a number between 0 and 1`);
  }
}

export function applySemanticReviews(report, reviews) {
  const reviewed = structuredClone(report);
  for (const run of reviewed.runs) {
    const review = reviews[run.runId];
    if (!review) {
      continue;
    }
    if (typeof review.reviewer !== 'string' || review.reviewer.trim() === '') {
      throw new Error(`${run.runId}.reviewer must be a non-empty string`);
    }
    if (typeof review.notes !== 'string' || review.notes.trim() === '') {
      throw new Error(`${run.runId}.notes must be a non-empty string`);
    }
    let weighted = 0;
    let totalWeight = 0;
    const scores = {};
    for (const criterion of run.semantic.criteria) {
      const score = review.scores?.[criterion.id];
      assertScore(score, `${run.runId}.scores.${criterion.id}`);
      const weight =
        typeof criterion.weight === 'number' && criterion.weight > 0
          ? criterion.weight
          : 1;
      weighted += score * weight;
      totalWeight += weight;
      scores[criterion.id] = score;
    }
    run.semantic = {
      ...run.semantic,
      notes: review.notes,
      reviewer: review.reviewer,
      score: totalWeight === 0 ? 0 : weighted / totalWeight,
      scores,
      status: 'reviewed',
    };
  }
  return reviewed;
}

function average(values) {
  return values.length === 0
    ? null
    : values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function summarizeReport(report) {
  const deterministicScores = report.runs.map(
    (run) => run.deterministic.score,
  );
  const semanticScores = report.runs
    .filter((run) => run.semantic.status === 'reviewed')
    .map((run) => run.semantic.score);
  const costs = report.runs.map((run) => run.usage.costUsd);
  const allCostsKnown = costs.every((cost) => typeof cost === 'number');
  const deterministicScore = average(deterministicScores);
  const semanticScore = average(semanticScores);
  return {
    avgCostUsd: allCostsKnown ? average(costs) : null,
    avgDurationMs: average(report.runs.map((run) => run.durationMs)),
    compositeScore:
      deterministicScore === null || semanticScore === null
        ? null
        : deterministicScore * 0.6 + semanticScore * 0.4,
    deterministicScore,
    passRate: average(
      report.runs.map((run) => (run.deterministic.passed ? 1 : 0)),
    ),
    reviewedRate: average(
      report.runs.map((run) =>
        run.semantic.status === 'reviewed' ? 1 : 0,
      ),
    ),
    runs: report.runs.length,
    semanticScore,
    totalCostUsd: allCostsKnown
      ? costs.reduce((sum, cost) => sum + cost, 0)
      : null,
  };
}

function delta(left, right) {
  return typeof left === 'number' && typeof right === 'number'
    ? right - left
    : null;
}

export function compareReports(baseline, toolkit) {
  if (baseline.suiteId !== toolkit.suiteId) {
    throw new Error('reports must reference the same suite');
  }
  const baselineSummary = summarizeReport(baseline);
  const toolkitSummary = summarizeReport(toolkit);
  return {
    baseline: baselineSummary,
    delta: {
      avgCostUsd: delta(
        baselineSummary.avgCostUsd,
        toolkitSummary.avgCostUsd,
      ),
      avgDurationMs: delta(
        baselineSummary.avgDurationMs,
        toolkitSummary.avgDurationMs,
      ),
      compositeScore: delta(
        baselineSummary.compositeScore,
        toolkitSummary.compositeScore,
      ),
      deterministicScore: delta(
        baselineSummary.deterministicScore,
        toolkitSummary.deterministicScore,
      ),
      passRate: delta(
        baselineSummary.passRate,
        toolkitSummary.passRate,
      ),
      semanticScore: delta(
        baselineSummary.semanticScore,
        toolkitSummary.semanticScore,
      ),
    },
    suiteId: baseline.suiteId,
    toolkit: toolkitSummary,
    version: 1,
  };
}

function formatMetric(value, formatter = (entry) => String(entry)) {
  return value === null ? 'unknown' : formatter(value);
}

export function formatComparison(comparison) {
  const percent = (value) => `${(value * 100).toFixed(1)}%`;
  const number = (value) => value.toFixed(3);
  const money = (value) => `$${value.toFixed(4)}`;
  const rows = [
    [
      'Pass rate',
      formatMetric(comparison.baseline.passRate, percent),
      formatMetric(comparison.toolkit.passRate, percent),
      formatMetric(comparison.delta.passRate, percent),
    ],
    [
      'Deterministic score',
      formatMetric(comparison.baseline.deterministicScore, number),
      formatMetric(comparison.toolkit.deterministicScore, number),
      formatMetric(comparison.delta.deterministicScore, number),
    ],
    [
      'Semantic score',
      formatMetric(comparison.baseline.semanticScore, number),
      formatMetric(comparison.toolkit.semanticScore, number),
      formatMetric(comparison.delta.semanticScore, number),
    ],
    [
      'Composite score',
      formatMetric(comparison.baseline.compositeScore, number),
      formatMetric(comparison.toolkit.compositeScore, number),
      formatMetric(comparison.delta.compositeScore, number),
    ],
    [
      'Average duration',
      formatMetric(comparison.baseline.avgDurationMs, (value) => `${value.toFixed(0)} ms`),
      formatMetric(comparison.toolkit.avgDurationMs, (value) => `${value.toFixed(0)} ms`),
      formatMetric(comparison.delta.avgDurationMs, (value) => `${value.toFixed(0)} ms`),
    ],
    [
      'Average cost',
      formatMetric(comparison.baseline.avgCostUsd, money),
      formatMetric(comparison.toolkit.avgCostUsd, money),
      formatMetric(comparison.delta.avgCostUsd, money),
    ],
  ];
  return `# Agentic Workflow Evaluation Comparison

Suite: \`${comparison.suiteId}\`

| Metric | Baseline | Toolkit | Delta |
|---|---:|---:|---:|
${rows.map((row) => `| ${row.join(' | ')} |`).join('\n')}

Unknown cost is never treated as zero. Positive quality deltas favor the toolkit;
positive duration or cost deltas mean additional overhead.
`;
}
