import assert from 'node:assert/strict';
import test from 'node:test';

import { currentRetentionPolicy } from '../src/retention.js';

test('retention remains unset until product policy is selected', () => {
  assert.deepEqual(currentRetentionPolicy(), { mode: 'unset' });
});
