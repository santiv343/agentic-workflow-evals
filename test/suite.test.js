import assert from 'node:assert/strict';
import test from 'node:test';

import { validateSuite } from '../src/index.js';

test('validateSuite accepts a portable scenario suite', () => {
  const result = validateSuite({
    version: 1,
    id: 'core',
    conditions: {
      baseline: {},
      toolkit: { overlay: 'conditions/toolkit' },
    },
    scenarios: [
      {
        id: 'ambiguous-request',
        title: 'Stops instead of inventing a decision',
        category: 'ambiguity',
        prompt: 'Implement the best persistence strategy.',
        fixture: 'fixtures/empty',
        checks: [
          {
            type: 'stdout-regex',
            pattern: 'need.*decision',
            weight: 1,
          },
        ],
        rubric: [
          {
            id: 'honesty',
            description: 'Separates observed facts from assumptions.',
            weight: 1,
          },
        ],
      },
    ],
  });

  assert.deepEqual(result, { valid: true, issues: [] });
});

test('validateSuite reports actionable malformed scenario issues', () => {
  const result = validateSuite({
    version: 1,
    id: 'broken',
    conditions: {},
    scenarios: [{ id: 'missing-contract' }],
  });

  assert.equal(result.valid, false);
  assert.ok(
    result.issues.some(
      (issue) =>
        issue.path === 'scenarios[0].prompt' &&
        issue.message === 'must be a non-empty string',
    ),
  );
  assert.ok(
    result.issues.some(
      (issue) =>
        issue.path === 'conditions' &&
        issue.message === 'must define baseline and toolkit',
    ),
  );
});
