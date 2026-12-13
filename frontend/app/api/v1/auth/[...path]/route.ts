const API_ORIGIN = (process.env.NEUROWEAVE_API_ORIGIN?.trim() || "https://neuroweave-api-vive.onrender.com").replace(/\/+$/, "");
const PUBLIC_APP_ORIGIN = (process.env.NEUROWEAVE_PUBLIC_ORIGIN?.trim() || "https://neuroweave-rebuild.vercel.app").replace(/\/+$/, "");
const UPSTREAM_ALLOWED_ORIGIN = "https://samadhanbhuse2004.github.io";

type RouteContext = { params: Promise<{ path: string[] }> };

const AUTH_PATHS = new Set(["login", "register", "me", "csrf", "logout", "account-type"]);

async function proxyAuth(request: Request, context: RouteContext): Promise<Response> {
  if (!API_ORIGIN || !PUBLIC_APP_ORIGIN) {
    return Response.json(
      { detail: "The authentication proxy is not configured. Contact the site administrator." },
      { status: 503 },
    );
  }

  const requestOrigin = request.headers.get("origin");
  if (requestOrigin && requestOrigin !== PUBLIC_APP_ORIGIN) {
    return Response.json({ detail: "Request origin is not allowed." }, { status: 403 });
  }

  const { path } = await context.params;
  if (path.length !== 1 || !AUTH_PATHS.has(path[0])) {
    return Response.json({ detail: "Authentication endpoint not found." }, { status: 404 });
  }

  const incomingUrl = new URL(request.url);
  const targetUrl = `${API_ORIGIN}/api/v1/auth/${encodeURIComponent(path[0])}${incomingUrl.search}`;
  const headers = new Headers(request.headers);

  // Render currently trusts the GitHub Pages origin. The request is already
  // same-origin and checked above; this fixed upstream Origin preserves the
  // backend's existing allowlist without relaxing it to arbitrary websites.
  headers.set("origin", UPSTREAM_ALLOWED_ORIGIN);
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
    });

    const responseHeaders = new Headers(upstream.headers);
    responseHeaders.delete("content-length");
    responseHeaders.delete("content-encoding");
    responseHeaders.delete("transfer-encoding");
    responseHeaders.delete("connection");
    responseHeaders.delete("access-control-allow-origin");
    responseHeaders.delete("access-control-allow-credentials");
    responseHeaders.delete("access-control-allow-methods");
    responseHeaders.delete("access-control-allow-headers");

    // Preserve each Set-Cookie separately; the browser stores it for this
    // Vercel host, making the session cookie first-party and HTTP-only.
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
