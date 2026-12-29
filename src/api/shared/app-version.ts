import { baseApi } from '../base-api';
import { unwrap } from '../normalizers';
import { readVersionPolicy, type Platform, type VersionPolicy } from '@/domain/app-version';

const EMPTY: VersionPolicy = { minimumVersion: null, latestVersion: null, storeUrl: null };

// GET app-version → { ios: { minimumVersion, latestVersion, storeUrl? }, android: { ... } }.
// Until the server offers it (or whenever it fails) the policy is empty and nobody is blocked.
export const appVersionApi = baseApi.injectEndpoints({
  overrideExisting: process.env.NODE_ENV === 'development',
  endpoints: (build) => ({
    appVersionPolicy: build.query<VersionPolicy, Platform>({
      async queryFn(platform, _api, _options, query) {
        const result = await query({ url: 'app-version', params: { platform } });
        return { data: result.error ? EMPTY : readVersionPolicy(unwrap(result.data), platform) };
      },
    }),
  }),
});
export const { useAppVersionPolicyQuery } = appVersionApi;
