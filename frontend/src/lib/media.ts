import { env } from '@/config/env';

/**
 * Turns an image URL from the API into one the browser can load. Cloud-hosted images come
 * as absolute URLs; locally stored ones as a path under the API ("/media/doctors/x.jpg").
 */
export const mediaUrl = (url: string | undefined) =>
  !url ? undefined : /^https?:\/\//.test(url) ? url : `${env.apiUrl.replace(/\/$/, '')}${url}`;
