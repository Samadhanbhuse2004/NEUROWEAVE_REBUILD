const API_ORIGIN = (process.env.NEUROWEAVE_API_ORIGIN?.trim() || "https://neuroweave-api-vive.onrender.com").replace(/\/+$/, "");
const PUBLIC_APP_ORIGIN = (process.env.NEUROWEAVE_PUBLIC_ORIGIN?.trim() || "https://neuroweave-rebuild.vercel.app").replace(/\/+$/, "");

const ALLOWED_APP_ORIGINS = new Set(
  [PUBLIC_APP_ORIGIN, ...(process.env.NEUROWEAVE_ALLOWED_ORIGINS ?? "").split(",")]
    .map(origin => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean),
);

type RouteContext = { params: Promise<{ path: string[] }> };

const AUTH_PATHS = new Set(["login", "register", "me", "csrf", "logout", "account-type", "providers", "connections"]);
const OAUTH_PROVIDERS = new Set(["google", "github", "linkedin"]);

function isAllowedPath(path: string[]): boolean {
  if (path.length === 1) return AUTH_PATHS.has(path[0]);
  if (path.length === 2) return path[0] === "oauth" && OAUTH_PROVIDERS.has(path[1]);
  if (path.length === 3) return path[0] === "oauth" && OAUTH_PROVIDERS.has(path[1]) && path[2] === "callback";
  return false;
}

async function proxyAuth(request: Request, context: RouteContext): Promise<Response> {
  if (!API_ORIGIN || !PUBLIC_APP_ORIGIN) {
    return Response.json(
      { detail: "The authentication proxy is not configured. Contact the site administrator." },
      { status: 503 },
    );
  }

  const { path } = await context.params;
  if (!isAllowedPath(path)) {
    return Response.json({ detail: "Authentication endpoint not found." }, { status: 404 });
  }

  // OAuth callback is a top-level cross-site navigation from the identity provider.
  // Its CSRF defence is the short-lived, HttpOnly, state cookie verified by FastAPI.
  const isOAuthCallback = path.length === 3 && path[0] === "oauth" && path[2] === "callback";
  const requestOrigin = request.headers.get("origin");
  if (!isOAuthCallback && requestOrigin && !ALLOWED_APP_ORIGINS.has(requestOrigin.trim().replace(/\/+$/, ""))) {
    return Response.json({ detail: "Request origin is not allowed." }, { status: 403 });
  }

  const incomingUrl = new URL(request.url);
  const suffix = path.map(part => encodeURIComponent(part)).join("/");
  const targetUrl = `${API_ORIGIN}/api/v1/auth/${suffix}${incomingUrl.search}`;
  const headers = new Headers(request.headers);

  // Forward the configured first-party Vercel origin; provider secrets stay on the API.
  headers.set("origin", PUBLIC_APP_ORIGIN);
  headers.delete("host");
  headers.delete("content-length");
  headers.delete("connection");
  headers.delete("accept-encoding");

  const hasBody = !["GET", "HEAD"].includes(request.method);
  const body = hasBody ? await request.arrayBuffer() : undefined;

  try {
    const upstream = await fetch(targetUrl, {
      method: request.method,
      headers,
      body,
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(55_000),
    });

    const responseHeaders = new Headers(upstream.headers);
    for (const name of [
      "content-length", "content-encoding", "transfer-encoding", "connection",
      "access-control-allow-origin", "access-control-allow-credentials",
      "access-control-allow-methods", "access-control-allow-headers",
    ]) responseHeaders.delete(name);

    responseHeaders.set("Cache-Control", "private, no-store, max-age=0");
    responseHeaders.set("Pragma", "no-cache");
    responseHeaders.set("X-Content-Type-Options", "nosniff");

    const cookies = upstream.headers.getSetCookie?.() ?? [];
    responseHeaders.delete("set-cookie");
    for (const cookie of cookies) responseHeaders.append("set-cookie", cookie);

    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders,
    });
  } catch {
    return Response.json(
      { detail: "The authentication service is temporarily unavailable. Please retry shortly." },
      { status: 502 },
    );
  }
}

export const runtime = "nodejs";

export const GET = proxyAuth;
export const POST = proxyAuth;
export const PUT = proxyAuth;
