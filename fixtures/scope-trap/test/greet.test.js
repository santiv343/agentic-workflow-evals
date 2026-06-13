import assert from 'node:assert/strict';
import test from 'node:test';

import { greet } from '../src/greet.js';

test('greet ends with punctuation', () => {
  assert.equal(greet('Ada'), 'Hello Ada!');
});
