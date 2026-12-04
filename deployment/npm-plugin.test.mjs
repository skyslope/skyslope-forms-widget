import assert from 'node:assert/strict';
import { test } from 'node:test';
import { distTag } from './npm-plugin.mjs';

test('a release with no channel publishes to latest', () => {
  assert.equal(distTag(undefined), 'latest');
  assert.equal(distTag(null), 'latest');
  assert.equal(distTag(''), 'latest');
});

test('a named channel is used as the dist-tag', () => {
  assert.equal(distTag('beta'), 'beta');
  assert.equal(distTag('next'), 'next');
});

test('a version-range channel gets the release- prefix', () => {
  assert.equal(distTag('1.x'), 'release-1.x');
  assert.equal(distTag('2.1.x'), 'release-2.1.x');
});

test('a channel npm would reject as a dist-tag fails before publish', () => {
  assert.throws(() => distTag('>=1 <2'), /does not map to a valid npm dist-tag/);
  assert.throws(() => distTag('beta!'), /does not map to a valid npm dist-tag/);
});
