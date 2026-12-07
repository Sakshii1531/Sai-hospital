import { apiClient } from './api-client';

/** The file name from `Content-Disposition: attachment; filename="…"`, if any. */
function fileNameOf(disposition: unknown) {
  return typeof disposition === 'string' ? /filename="([^"]+)"/.exec(disposition)?.[1] : undefined;
}

/**
 * Downloads a file from the API with the signed-in user's token (a plain link can't send it),
 * then saves it under the server's file name, or `fallbackName`.
 */
export async function downloadFile(url: string, fallbackName: string, params?: Record<string, unknown>) {
  const response = await apiClient.get<Blob>(url, { params, responseType: 'blob', timeout: 120_000 });
  const objectUrl = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fileNameOf(response.headers['content-disposition']) ?? fallbackName;
  document.body.append(link);
  link.click();
  link.remove();
  // Give the browser a moment to start the download before freeing the file.
  setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
}
