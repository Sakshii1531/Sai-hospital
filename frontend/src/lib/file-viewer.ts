import { useSyncExternalStore } from 'react';

import { apiClient } from './api-client';

/** A file, with the name to save it under. */
export interface LoadedFile {
  blob: Blob;
  fileName?: string;
}

/** What to show in the file viewer: its title, and how to get the file. */
export interface FileToView {
  title: string;
  /** Saved under this name when the server gives none. */
  fileName?: string;
  load: () => Promise<LoadedFile>;
}

type Shown = FileToView & { id: number };

/**
 * The file shown in the viewer (a card over the page, see FileViewerHost), if any. Files are read
 * in the app, never in a new tab or at another address.
 */
let shown: Shown | null = null;
let count = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

export function viewFile(file: FileToView) {
  shown = { ...file, id: ++count };
  emit();
}

export function closeFile() {
  shown = null;
  emit();
}

export function useViewedFile() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => shown,
  );
}

/** The file name from `Content-Disposition: …; filename="…"` (or `filename*=UTF-8''…`), if any. */
export function fileNameOf(disposition: unknown) {
  if (typeof disposition !== 'string') return undefined;
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
  if (encoded) return decodeURIComponent(encoded);
  return /filename="([^"]+)"/i.exec(disposition)?.[1];
}

/** A file the API serves to the signed-in user (sent with their token). */
export const apiFile = (url: string, params?: Record<string, unknown>) => async (): Promise<LoadedFile> => {
  const response = await apiClient.get<Blob>(url, { params, responseType: 'blob', timeout: 120_000 });
  return { blob: response.data, fileName: fileNameOf(response.headers['content-disposition']) };
};

/** A file behind a short-lived signed link, asked for first. */
export const linkedFile = (getUrl: () => Promise<string>) => async (): Promise<LoadedFile> => {
  const response = await fetch(await getUrl());
  if (!response.ok) throw new Error('This file could not be opened. Please try again.');
  return { blob: await response.blob(), fileName: fileNameOf(response.headers.get('content-disposition')) };
};
