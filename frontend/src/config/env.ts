// Validated once at startup so a misconfigured build fails loudly, not halfway
// through a user session. (Plain checks: keeps Zod out of the initial bundle.)
const APP_ENVS = ['development', 'staging', 'production', 'test'] as const;
type AppEnv = (typeof APP_ENVS)[number];

const { VITE_APP_ENV, VITE_API_URL } = import.meta.env;

if (!APP_ENVS.includes(VITE_APP_ENV as AppEnv)) {
  throw new Error(`Invalid VITE_APP_ENV "${VITE_APP_ENV}". Expected one of: ${APP_ENVS.join(', ')}`);
}
if (!VITE_API_URL) {
  throw new Error('VITE_API_URL is not set. See .env.example');
}

export const env = {
  appEnv: VITE_APP_ENV as AppEnv,
  apiUrl: VITE_API_URL as string,
  isDev: import.meta.env.DEV,
} as const;
