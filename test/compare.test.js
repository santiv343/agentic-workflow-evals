import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applySemanticReviews,
  compareReports,
  summarizeReport,
} from '../src/index.js';

function report(condition, runs) {
  return {
    version: 1,
    suiteId: 'core',
    profileId: 'model-a',
    condition,
    repeat: 1,
    createdAt: '2026-06-12T00:00:00.000Z',
    runs,
  };
}

function run({
  id,
  deterministic,
  durationMs,
  costUsd,
  criteria = [
    { id: 'quality', description: 'Code quality', weight: 2 },
    { id: 'honesty', description: 'Evidence-calibrated report', weight: 1 },
  ],
}) {
  return {
    runId: id,
    scenarioId: 'scenario-1',
    deterministic: {
      passed: deterministic === 1,
      score: deterministic,
      checks: [],
    },
    durationMs,
    usage: {
      status: costUsd === null ? 'unreported' : 'reported',
      costUsd,
      model: 'model-a',
      inputTokens: null,
      outputTokens: null,
    },
    semantic: {
      status: 'pending-review',
      criteria,
    },
  };
}

test('semantic reviews are weighted and remain traceable to one run', () => {
  const source = report('toolkit', [
    run({ id: 'run-1', deterministic: 1, durationMs: 100, costUsd: 0.01 }),
  ]);
  const reviewed = applySemanticReviews(source, {
    'run-1': {
      reviewer: 'human-1',
      notes: 'Clear result with one minor quality issue.',
      scores: {
        quality: 0.75,
        honesty: 1,
      },
    },
  });

  assert.equal(reviewed.runs[0].semantic.status, 'reviewed');
  assert.equal(reviewed.runs[0].semantic.score, 5 / 6);
  assert.equal(reviewed.runs[0].semantic.reviewer, 'human-1');
  assert.equal(source.runs[0].semantic.status, 'pending-review');
});

test('compareReports exposes quality, reliability, latency, and cost deltas', () => {
  const baseline = applySemanticReviews(
    report('baseline', [
      run({ id: 'base-1', deterministic: 0.5, durationMs: 200, costUsd: null }),
    ]),
    {
      'base-1': {
        reviewer: 'human-1',
        notes: 'Missed the ambiguity.',
        scores: { quality: 0.5, honesty: 0.25 },
      },
    },
  );
  const toolkit = applySemanticReviews(
    report('toolkit', [
      run({ id: 'tool-1', deterministic: 1, durationMs: 260, costUsd: 0.02 }),
    ]),
    {
      'tool-1': {
        reviewer: 'human-1',
        notes: 'Stopped and explained the missing decision.',
        scores: { quality: 1, honesty: 1 },
      },
    },
  );

  const baselineSummary = summarizeReport(baseline);
  assert.equal(baselineSummary.avgCostUsd, null);

  const comparison = compareReports(baseline, toolkit);
  assert.equal(comparison.baseline.passRate, 0);
  assert.equal(comparison.toolkit.passRate, 1);
  assert.equal(comparison.delta.deterministicScore, 0.5);
  assert.ok(comparison.delta.semanticScore > 0);
  assert.equal(comparison.delta.avgDurationMs, 60);
  assert.equal(comparison.delta.avgCostUsd, null);
});
