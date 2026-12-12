import axios, { type AxiosRequestConfig, type InternalAxiosRequestConfig } from 'axios';

import { env } from '@/config/env';
import { useAuthStore } from '@/stores/auth-store';
import type { ApiSuccess, Paginated, Schemas } from '@/types/api';

import { toApiError } from './api-error';
import { activePanel, panelForPath, setActivePanel, type Panel } from './panel';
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
  // Which of the browser's two sessions (patient, staff) a refresh or sign-out is about.
  if (config.url?.startsWith('/auth/')) config.headers['X-Panel'] = activePanel();
  (config as RetriableConfig)._panel ??= activePanel();
  return config;
});

// ---------------------------------------------------------------------------
// Session refresh. Refresh tokens are single-use: two refreshes with the same cookie would
// look like a stolen token and sign the user out everywhere. So:
//  - within a tab, one in-flight refresh is shared by every caller;
//  - across tabs, a Web Lock lets one tab refresh at a time, and it shares the new session
//    (session-sync), so a tab that was waiting just uses that instead of refreshing again.
// Each panel (patient, admin) has its own session, cookie and lock.
// ---------------------------------------------------------------------------
const refreshing = new Map<Panel, Promise<boolean>>();
const REFRESH_LOCK = 'sai-hospital-auth-refresh';

function requestRefresh(panel: Panel): Promise<boolean> {
  return axios
    .post<ApiSuccess<Schemas['AuthResult']>>(`${env.apiUrl}/auth/refresh`, null, {
      withCredentials: true,
      headers: { 'X-Panel': panel },
    })
    .then(({ data }) => {
      shareSession(data.data, panel);
      if (panel !== activePanel()) return false; // this tab has moved to the other panel meanwhile
      useAuthStore.getState().setSession(data.data);
      return true;
    })
    .catch(() => {
      if (panel !== activePanel()) return false;
      // Only a session that ended has private data cached. A visitor who was never signed in
      // (public website) keeps the public data that is loading.
      const wasSignedIn = useAuthStore.getState().status === 'authenticated';
      useAuthStore.getState().clearSession();
      if (wasSignedIn) {
        queryClient.clear();
        shareSignOut(panel);
      }
      return false;
    });
}

export function refreshSession(): Promise<boolean> {
  const panel = activePanel();
  const running = refreshing.get(panel);
  if (running) return running;
  const tokenBefore = useAuthStore.getState().accessToken;
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  const refresh = (
    locks
      ? locks.request(`${REFRESH_LOCK}-${panel}`, () => {
          if (panel !== activePanel()) return false;
          // Another tab refreshed while we waited for the lock and shared its session: use it.
          const now = useAuthStore.getState().accessToken;
          return now && now !== tokenBefore ? true : requestRefresh(panel);
        })
      : requestRefresh(panel)
  ).finally(() => {
    refreshing.delete(panel);
  });
  refreshing.set(panel, refresh);
  return refresh;
}

/**
 * The tab moved to `pathname`. Going from the website to the admin panel (or back) switches to that
 * panel's own session: nothing of the other account stays on screen or in the cache.
 */
export function enterPath(pathname: string) {
  const panel = panelForPath(pathname);
  if (panel === activePanel()) return;
  setActivePanel(panel);
  useAuthStore.getState().startLoading();
  queryClient.clear();
  void refreshSession();
}

type RetriableConfig = InternalAxiosRequestConfig & { _retried?: boolean; _panel?: Panel };

apiClient.interceptors.response.use(undefined, async (error) => {
  const config = error.config as RetriableConfig | undefined;
  const isAuthRoute = config?.url?.startsWith('/auth/');

  if (error.response?.status === 401 && config && !config._retried && !isAuthRoute && config._panel === activePanel()) {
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
