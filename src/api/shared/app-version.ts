import { baseApi } from '../base-api';
import { unwrap } from '../normalizers';
import { readVersionPolicy, type Platform, type VersionPolicy } from '@/domain/app-version';

const EMPTY: VersionPolicy = { minimumVersion: null, latestVersion: null, storeUrl: null };

// GET app-version/check?platform=ios&version=1.0.2 (no sign-in needed)
// → { updateRequired, platform, minVersion, storeUrl, messageAr, messageEn }.
// Whenever it fails the policy is empty and nobody is blocked.
export const appVersionApi = baseApi.injectEndpoints({
  overrideExisting: process.env.NODE_ENV === 'development',
  endpoints: (build) => ({
    appVersionPolicy: build.query<VersionPolicy, { platform: Platform; version: string }>({
      async queryFn({ platform, version }, _api, _options, query) {
        const result = await query({ url: 'app-version/check', params: { platform, version } });
        return { data: result.error ? EMPTY : readVersionPolicy(unwrap(result.data), platform) };
      },
    }),
  }),
});
export const { useAppVersionPolicyQuery } = appVersionApi;
