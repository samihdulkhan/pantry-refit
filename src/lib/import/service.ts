/** An outside service could not be used: it is down, busy, out of credit or refused our key. */
export class ServiceError extends Error {}

/** Calls a service's API. Logs only the kind of failure, never a key, link or any recipe text. */
export async function callService(name: string, url: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Response> {
  const { timeoutMs = 30_000, ...options } = init;
  try {
    const response = await fetch(url, { redirect: "error", ...options, signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) console.error("Outside service:", name, "answered", response.status);
    return response;
  } catch (error) {
    console.error("Outside service:", name, "failed", error instanceof Error ? error.name : "");
    throw new ServiceError();
  }
}
