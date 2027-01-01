// "Force users to update": GET app-version/check?platform=ios|android&version=1.0.2 answers
// { updateRequired, platform, minVersion, storeUrl, messageAr, messageEn }. When the server says
// an update is required the app shows a blocking update screen with the server's Arabic message.
// When the server says nothing (offline, error, malformed reply) the app keeps working: it fails
// open. An older shape with latestVersion still gives a dismissible "update available" reminder.

export type Platform = 'ios' | 'android' | 'web';
export type VersionPolicy = {
  minimumVersion: string | null;
  latestVersion: string | null;
  storeUrl: string | null;
  /** The server's own verdict (updateRequired); null when the reply does not say. */
  required?: boolean | null;
  /** The server's Arabic message for the update screen (messageAr). */
  message?: string | null;
};
export type UpdateDecision =
  | { kind: 'none' }
  | {
      kind: 'required' | 'available';
      current: string;
      /** The version to reach; null when the server required an update without naming one. */
      target: string | null;
      storeUrl: string;
      message: string | null;
    };

/** The store pages of this app (App Store id from eas.json, Android package from app.json). */
export const STORE_URLS: Record<Exclude<Platform, 'web'>, string> = {
  ios: 'https://apps.apple.com/app/id6815175324',
  android: 'https://play.google.com/store/apps/details?id=app.waseet.com',
};

const VERSION = /^\d+(\.\d+){0,3}$/;
const clean = (value: unknown) => {
  const text = typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
  const bare = text.replace(/^v/i, '');
  return VERSION.test(bare) ? bare : null;
};

/** -1, 0 or 1, comparing dotted numbers ("1.0.10" is newer than "1.0.9"; "1.2" equals "1.2.0"). */
export function compareVersions(a: string, b: string) {
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff) return diff < 0 ? -1 : 1;
  }
  return 0;
}

const pick = (source: Record<string, unknown>, ...keys: string[]) => {
  for (const key of keys) {
    const found = Object.keys(source).find((k) => k.toLowerCase() === key.toLowerCase());
    if (found !== undefined && source[found] != null) return source[found];
  }
  return undefined;
};
const record = (value: unknown) =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

/**
 * Reads the server's reply: either one entry per platform ({ ios: {...}, android: {...} }) or a
 * single entry for both. Unknown shapes give an empty policy.
 */
export function readVersionPolicy(body: unknown, platform: Platform): VersionPolicy {
  const root = record(body);
  const entry = (root && record(pick(root, platform))) ?? root;
  if (!entry) return { minimumVersion: null, latestVersion: null, storeUrl: null };
  const url = pick(entry, 'storeUrl', 'store_url', 'url');
  const required = pick(entry, 'updateRequired', 'update_required', 'forceUpdate', 'required');
  const message = pick(entry, 'messageAr', 'message_ar', 'message');
  return {
    required: typeof required === 'boolean' ? required : null,
    message: typeof message === 'string' && message.trim() ? message.trim() : null,
    minimumVersion: clean(
      pick(entry, 'minimumVersion', 'minimum_version', 'minVersion', 'minimum'),
    ),
    latestVersion: clean(pick(entry, 'latestVersion', 'latest_version', 'latest')),
    storeUrl: typeof url === 'string' && /^https:\/\//.test(url.trim()) ? url.trim() : null,
  };
}

export function updateDecision(
  installed: string | null | undefined,
  policy: VersionPolicy,
  platform: Platform,
): UpdateDecision {
  const current = clean(installed);
  if (!current || platform === 'web') return { kind: 'none' };
  const storeUrl = policy.storeUrl ?? STORE_URLS[platform];
  const message = policy.message ?? null;
  const belowMinimum =
    !!policy.minimumVersion && compareVersions(current, policy.minimumVersion) < 0;
  // The server's verdict wins, except when the version it names is already installed: then the
  // reply contradicts itself and nobody is locked out (fail open).
  const required =
    policy.required === true
      ? !policy.minimumVersion || belowMinimum
      : policy.required === false
        ? false
        : belowMinimum;
  if (required)
    return {
      kind: 'required',
      current,
      target:
        policy.latestVersion &&
        (!policy.minimumVersion || compareVersions(policy.latestVersion, policy.minimumVersion) > 0)
          ? policy.latestVersion
          : policy.minimumVersion,
      storeUrl,
      message,
    };
  if (policy.latestVersion && compareVersions(current, policy.latestVersion) < 0)
    return { kind: 'available', current, target: policy.latestVersion, storeUrl, message: null };
  return { kind: 'none' };
}
