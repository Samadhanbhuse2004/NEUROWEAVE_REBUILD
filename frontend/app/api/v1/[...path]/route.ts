const API_ORIGIN = (process.env.NEUROWEAVE_API_ORIGIN?.trim() || "https://neuroweave-api-vive.onrender.com").replace(/\/+$/, "");
const PUBLIC_APP_ORIGIN = (process.env.NEUROWEAVE_PUBLIC_ORIGIN?.trim() || "https://neuroweave-rebuild.vercel.app").replace(/\/+$/, "");

const ALLOWED_APP_ORIGINS = new Set(
  [PUBLIC_APP_ORIGIN, ...(process.env.NEUROWEAVE_ALLOWED_ORIGINS ?? "").split(",")]
    .map(origin => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean),
);

type RouteContext = { params: Promise<{ path: string[] }> };

const ALLOWED_METHODS = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"]);

async function proxyApi(request: Request, context: RouteContext): Promise<Response> {
  if (!API_ORIGIN || !PUBLIC_APP_ORIGIN) {
    return Response.json({ detail: "The API proxy is not configured." }, { status: 503 });
  }

  const requestOrigin = request.headers.get("origin");
  if (requestOrigin && !ALLOWED_APP_ORIGINS.has(requestOrigin.trim().replace(/\/+$/, ""))) {
    return Response.json({ detail: "Request origin is not allowed." }, { status: 403 });
  }

  if (!ALLOWED_METHODS.has(request.method)) {
    return Response.json({ detail: "Method not allowed." }, { status: 405 });
  }

  const { path } = await context.params;
  if (!path.length || path.some(part => !/^[A-Za-z0-9._~-]+$/.test(part) || part === "." || part === "..")) {
    return Response.json({ detail: "Invalid API path." }, { status: 400 });
  }

  // Auth has a dedicated, stricter route handler. This catch-all is for the
  // remaining versioned API endpoints (EEG, Vault and workspaces).
  if (path[0] === "auth") {
    return Response.json({ detail: "Authentication requests must use the auth proxy." }, { status: 404 });
  }

  const incomingUrl = new URL(request.url);
  const targetUrl = `${API_ORIGIN}/api/v1/${path.map(encodeURIComponent).join("/")}${incomingUrl.search}`;
  const headers = new Headers(request.headers);
  headers.delete("host");
  headers.delete("content-length");
  headers.delete("connection");
  headers.delete("accept-encoding");
  // This is a server-to-server request. Do not forward a browser Origin header.
  // Cookie-authenticated writes are verified with the CSRF token by FastAPI.
  headers.delete("origin");

  const hasBody = !["GET", "HEAD"].includes(request.method);
  const body = hasBody ? await request.arrayBuffer() : undefined;

  try {
    const upstream = await fetch(targetUrl, {
      method: request.method,
      headers,
      body,
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(110_000),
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
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return Response.json(
      { detail: timedOut
        ? "The backend did not respond within 110 seconds. A free hosted instance may still be starting; wait until the backend status is connected, then retry with a smaller file."
        : "The backend API is temporarily unreachable. Please retry shortly." },
      { status: timedOut ? 504 : 502 },
    );
  }
}

export const runtime = "nodejs";
export const maxDuration = 120;
export const GET = proxyApi;
export const HEAD = proxyApi;
export const POST = proxyApi;
export const PUT = proxyApi;
export const PATCH = proxyApi;
export const DELETE = proxyApi;
