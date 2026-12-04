import axios, { type AxiosRequestConfig, type InternalAxiosRequestConfig } from 'axios';

import { env } from '@/config/env';
import { useAuthStore } from '@/stores/auth-store';
import type { ApiSuccess, Paginated, Schemas } from '@/types/api';

import { toApiError } from './api-error';
import { queryClient } from './query-client';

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
// Session refresh. One in-flight refresh is shared by every caller, because
// refresh tokens are single-use: two parallel refreshes would log the user out.
// ---------------------------------------------------------------------------
let refreshPromise: Promise<boolean> | null = null;

export function refreshSession(): Promise<boolean> {
  refreshPromise ??= axios
    .post<ApiSuccess<Schemas['AuthResult']>>(`${env.apiUrl}/auth/refresh`, null, { withCredentials: true })
    .then(({ data }) => {
      useAuthStore.getState().setSession(data.data);
      return true;
    })
    .catch(() => {
      // Only a session that ended has private data cached. A visitor who was never signed in
      // (public website) keeps the public data that is loading.
      const wasSignedIn = useAuthStore.getState().status === 'authenticated';
      useAuthStore.getState().clearSession();
      if (wasSignedIn) queryClient.clear();
      return false;
    })
    .finally(() => {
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
