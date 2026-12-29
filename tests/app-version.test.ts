import assert from 'node:assert/strict';
import test from 'node:test';
import {
  STORE_URLS,
  compareVersions,
  readVersionPolicy,
  updateDecision,
} from '../src/domain/app-version';

test('versions compare as numbers, missing parts count as zero', () => {
  assert.equal(compareVersions('1.0.10', '1.0.9'), 1);
  assert.equal(compareVersions('1.2', '1.2.0'), 0);
  assert.equal(compareVersions('1.0.2', '1.1'), -1);
});

test('the server reply is read per platform or as one entry; junk gives an empty policy', () => {
  const body = {
    ios: { minimumVersion: '1.0.3', latestVersion: '1.1.0' },
    Android: { MinimumVersion: 'v1.0.1', storeUrl: 'https://example.com/app' },
  };
  assert.deepEqual(readVersionPolicy(body, 'ios'), {
    minimumVersion: '1.0.3',
    latestVersion: '1.1.0',
    storeUrl: null,
  });
  assert.deepEqual(readVersionPolicy(body, 'android'), {
    minimumVersion: '1.0.1',
    latestVersion: null,
    storeUrl: 'https://example.com/app',
  });
  assert.equal(readVersionPolicy({ minimum_version: '2.0' }, 'ios').minimumVersion, '2.0');
  assert.deepEqual(readVersionPolicy('nope', 'ios'), {
    minimumVersion: null,
    latestVersion: null,
    storeUrl: null,
  });
  assert.equal(
    readVersionPolicy({ minimumVersion: 'soon', storeUrl: 'http://x' }, 'ios').storeUrl,
    null,
  );
});

test('below the minimum: required; below the latest: available; else nothing (fails open)', () => {
  const policy = { minimumVersion: '1.0.3', latestVersion: '1.1.0', storeUrl: null };
  assert.deepEqual(updateDecision('1.0.2', policy, 'ios'), {
    kind: 'required',
    current: '1.0.2',
    target: '1.1.0',
    storeUrl: STORE_URLS.ios,
  });
  assert.equal(updateDecision('1.0.5', policy, 'android').kind, 'available');
  assert.equal(updateDecision('1.1.0', policy, 'ios').kind, 'none');
  // No policy, no installed version, or the web build: never blocked.
  const empty = { minimumVersion: null, latestVersion: null, storeUrl: null };
  assert.equal(updateDecision('1.0.0', empty, 'ios').kind, 'none');
  assert.equal(updateDecision(undefined, policy, 'ios').kind, 'none');
  assert.equal(updateDecision('1.0.0', policy, 'web').kind, 'none');
});
