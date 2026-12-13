const configuredApiBase = (process.env.NEXT_PUBLIC_API_URL ?? "").trim().replace(/\/+$/, "");
const apiRoot = configuredApiBase.replace(/\/api\/v1$/i, "");

function isVercelProductionHost(): boolean {
  if (typeof window === "undefined") return false;
  const host = window.location.hostname.toLowerCase();
  return host === "neuroweave-rebuild.vercel.app" ||
    (host.startsWith("neuroweave-rebuild-") && host.endsWith(".vercel.app"));
}

export const API_BASE_URL = isVercelProductionHost()
  ? "/api/v1"
  : apiRoot
    ? \`\${apiRoot}/api/v1\`
    : "/api/v1";

export function apiUrl(path: string): string {
  const suffix = path.startsWith("/") ? path : \`/\${path}\`;
  return \`\${API_BASE_URL}\${suffix}\`;
}

export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = 75_000,
): Promise<Response> {
  const controller = new AbortController();
  const parentSignal = init.signal;
  let timedOut = false;
  const abortFromParent = () => controller.abort();

  if (parentSignal?.aborted) controller.abort();
  else parentSignal?.addEventListener("abort", abortFromParent, { once: true });

  const timeoutId = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (timedOut) {
      const timeoutError = new Error(
        \`The server did not respond within \${Math.round(timeoutMs / 1000)} seconds.\`,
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
