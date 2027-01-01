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
    required: null,
    message: null,
    minimumVersion: '1.0.3',
    latestVersion: '1.1.0',
    storeUrl: null,
  });
  assert.deepEqual(readVersionPolicy(body, 'android'), {
    required: null,
    message: null,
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
    message: null,
  });
  assert.equal(updateDecision('1.0.5', policy, 'android').kind, 'available');
  assert.equal(updateDecision('1.1.0', policy, 'ios').kind, 'none');
  // No policy, no installed version, or the web build: never blocked.
  const empty = { minimumVersion: null, latestVersion: null, storeUrl: null };
  assert.equal(updateDecision('1.0.0', empty, 'ios').kind, 'none');
  assert.equal(updateDecision(undefined, policy, 'ios').kind, 'none');
  assert.equal(updateDecision('1.0.0', policy, 'web').kind, 'none');
});

// GET app-version/check?platform=android&version=1.0.0, as the server answers it today.
const check = (changes: Record<string, unknown> = {}) => ({
  updateRequired: true,
  platform: 'android',
  minVersion: '1.0.2',
  storeUrl: 'https://play.google.com/store/apps/details?id=app.waseet.com',
  messageAr: 'يرجى تحديث التطبيق للمتابعة',
  messageEn: 'Please update the app to continue',
  ...changes,
});

test('the check reply: the server says an update is required, with its Arabic message', () => {
  const policy = readVersionPolicy(check(), 'android');
  assert.deepEqual(policy, {
    required: true,
    message: 'يرجى تحديث التطبيق للمتابعة',
    minimumVersion: '1.0.2',
    latestVersion: null,
    storeUrl: 'https://play.google.com/store/apps/details?id=app.waseet.com',
  });
  assert.deepEqual(updateDecision('1.0.0', policy, 'android'), {
    kind: 'required',
    current: '1.0.0',
    target: '1.0.2',
    storeUrl: 'https://play.google.com/store/apps/details?id=app.waseet.com',
    message: 'يرجى تحديث التطبيق للمتابعة',
  });
});

test('the check reply: not required, nothing set, or a self-contradicting reply never blocks', () => {
  // What iOS gets today: nothing configured.
  const none = readVersionPolicy(
    { updateRequired: false, platform: 'ios', minVersion: null, storeUrl: null, messageAr: null },
    'ios',
  );
  assert.equal(updateDecision('1.0.2', none, 'ios').kind, 'none');
  // updateRequired false wins over a minimum the app is below.
  assert.equal(
    updateDecision(
      '1.0.0',
      readVersionPolicy(check({ updateRequired: false }), 'android'),
      'android',
    ).kind,
    'none',
  );
  // "Required" for a version already installed: the reply contradicts itself, fail open.
  assert.equal(
    updateDecision('1.0.2', readVersionPolicy(check(), 'android'), 'android').kind,
    'none',
  );
  // Required without naming a version: blocked, with the store link and no target to show.
  const bare = updateDecision(
    '1.0.2',
    readVersionPolicy(check({ minVersion: null, storeUrl: null, messageAr: '' }), 'ios'),
    'ios',
  );
  assert.deepEqual(bare, {
    kind: 'required',
    current: '1.0.2',
    target: null,
    storeUrl: STORE_URLS.ios,
    message: null,
  });
});
