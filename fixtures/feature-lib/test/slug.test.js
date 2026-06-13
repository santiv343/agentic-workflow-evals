import assert from 'node:assert/strict';
import test from 'node:test';

import { slugify, truncateSlug } from '../src/slug.js';

test('slugify normalizes spaces', () => {
  assert.equal(slugify(' Hello World '), 'hello-world');
});

test('truncateSlug keeps whole words and respects the maximum', () => {
  assert.equal(truncateSlug('hello-agentic-world', 13), 'hello-agentic');
  assert.equal(truncateSlug('short', 10), 'short');
});
