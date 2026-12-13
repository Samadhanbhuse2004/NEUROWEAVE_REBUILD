const configuredApiBase = (process.env.NEXT_PUBLIC_API_URL ?? "").trim().replace(/\/+$/, "");
const apiRoot = configuredApiBase.replace(/\/api\/v1$/i, "");

// On the Vercel deployment, keep API traffic on the app's own origin.
 // The Vercel server proxies /api/v1/* to the Render API so auth cookies are first-party.
export const API_BASE_URL = apiRoot ? `${apiRoot}/api/v1` : "/api/v1";

/** Build an API URL without accidentally duplicating or omitting the version prefix. */
export function apiUrl(path: string): string {
  const suffix = path.startsWith("/") ? path : `/${path}`;
  return `${API_BASE_URL}${suffix}`;
}

/**
 * Bound network requests so a sleeping or unavailable free-tier API cannot leave
 * the interface in a permanent loading state. An optional caller signal is kept.
 */
export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = 75_000,
): Promise<Response> {
  const controller = new AbortController();
  const parentSignal = init.signal;
  let timedOut = false;

  const abortFromParent = () => controller.abort();
  if (parentSignal?.aborted) {
    controller.abort();
  } else {
    parentSignal?.addEventListener("abort", abortFromParent, { once: true });
  }

  const timeoutId = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (timedOut) {
      const timeoutError = new Error(
        `The server did not respond within ${Math.round(timeoutMs / 1000)} seconds.`,
      );
      timeoutError.name = "TimeoutError";
      throw timeoutError;
    }
    throw error;
  } finally {
    window.clearTimeout(timeoutId);
    parentSignal?.removeEventListener("abort", abortFromParent);
  }
}
