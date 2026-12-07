import axios, { type AxiosRequestConfig, type InternalAxiosRequestConfig } from 'axios';

import { env } from '@/config/env';
import { useAuthStore } from '@/stores/auth-store';
import type { ApiSuccess, Paginated, Schemas } from '@/types/api';

import { toApiError } from './api-error';
import { queryClient } from './query-client';
import { shareSession, shareSignOut } from './session-sync';

export const apiClient = axios.create({
  baseURL: env.apiUrl,
  withCredentials: true, // send the refresh-token cookie to /auth/*
  timeout: 20_000,
});

apiClient.interceptors.request.use((config) => {
  const { accessToken } = useAuthStore.getState();
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

// ---------------------------------------------------------------------------
// Session refresh. Refresh tokens are single-use: two refreshes with the same cookie would
// look like a stolen token and sign the user out everywhere. So:
//  - within a tab, one in-flight refresh is shared by every caller;
//  - across tabs, a Web Lock lets one tab refresh at a time, and it shares the new session
//    (session-sync), so a tab that was waiting just uses that instead of refreshing again.
// ---------------------------------------------------------------------------
let refreshPromise: Promise<boolean> | null = null;
const REFRESH_LOCK = 'sai-hospital-auth-refresh';

function requestRefresh(): Promise<boolean> {
  return axios
    .post<ApiSuccess<Schemas['AuthResult']>>(`${env.apiUrl}/auth/refresh`, null, { withCredentials: true })
    .then(({ data }) => {
      useAuthStore.getState().setSession(data.data);
      shareSession(data.data);
      return true;
    })
    .catch(() => {
      // Only a session that ended has private data cached. A visitor who was never signed in
      // (public website) keeps the public data that is loading.
      const wasSignedIn = useAuthStore.getState().status === 'authenticated';
      useAuthStore.getState().clearSession();
      if (wasSignedIn) {
        queryClient.clear();
        shareSignOut();
      }
      return false;
    });
}

export function refreshSession(): Promise<boolean> {
  const tokenBefore = useAuthStore.getState().accessToken;
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  refreshPromise ??= (
    locks
      ? locks.request(REFRESH_LOCK, () => {
          // Another tab refreshed while we waited for the lock and shared its session: use it.
          const now = useAuthStore.getState().accessToken;
          return now && now !== tokenBefore ? true : requestRefresh();
        })
      : requestRefresh()
  ).finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
}

type RetriableConfig = InternalAxiosRequestConfig & { _retried?: boolean };

apiClient.interceptors.response.use(undefined, async (error) => {
  const config = error.config as RetriableConfig | undefined;
  const isAuthRoute = config?.url?.startsWith('/auth/');

  if (error.response?.status === 401 && config && !config._retried && !isAuthRoute) {
    config._retried = true;
    if (await refreshSession()) return apiClient(config);
  }
  // File downloads (responseType 'blob') get their JSON error body as a Blob: read it back.
  const data: unknown = error.response?.data;
  if (data instanceof Blob && data.type.includes('json')) {
    try {
      error.response.data = JSON.parse(await data.text());
    } catch {
      // not JSON after all: reported as an unknown error
    }
  }
  throw toApiError(error);
});

// ---------------------------------------------------------------------------
// Typed helpers that unwrap the `{ success, data, meta }` envelope.
// ---------------------------------------------------------------------------
export const http = {
  async get<T>(url: string, config?: AxiosRequestConfig) {
    return (await apiClient.get<ApiSuccess<T>>(url, config)).data.data;
  },
  async getPage<T>(url: string, config?: AxiosRequestConfig): Promise<Paginated<T>> {
    const { data, meta } = (await apiClient.get<ApiSuccess<T[]>>(url, config)).data;
    return { items: data, meta: meta! };
  },
  async post<T>(url: string, body?: unknown, config?: AxiosRequestConfig) {
    return (await apiClient.post<ApiSuccess<T>>(url, body, config)).data?.data;
  },
  async patch<T>(url: string, body?: unknown, config?: AxiosRequestConfig) {
    return (await apiClient.patch<ApiSuccess<T>>(url, body, config)).data.data;
  },
  async put<T>(url: string, body?: unknown, config?: AxiosRequestConfig) {
    return (await apiClient.put<ApiSuccess<T>>(url, body, config)).data.data;
  },
  async delete<T = void>(url: string, config?: AxiosRequestConfig) {
    return (await apiClient.delete<ApiSuccess<T>>(url, config)).data?.data as T;
  },
};
