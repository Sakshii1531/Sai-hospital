import { API } from './support';

/** The API answers /health before it has seeded its doctor: wait for that too. */
export default async function globalSetup() {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${API}/doctors`);
      const body = (await res.json()) as { data?: unknown[] };
      if (res.ok && body.data?.length) return;
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`The e2e API at ${API} did not seed its data in time`);
}
