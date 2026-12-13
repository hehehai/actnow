const SERVER_FUNCTION_PATH = /^\/_server(?:Fn|fn)(?:\/|$)/u;
const LEGACY_LOWERCASE_BASE = "/_serverfn/";
const SERVER_FUNCTION_BASE = "/_serverFn/";

/** Framework RPC paths are not public page URLs; their IDs are case-sensitive. */
export function isServerFunctionPath(pathname: string) {
  return SERVER_FUNCTION_PATH.test(pathname);
}

/**
 * Earlier SEO redirects may have lowercased `/_serverFn/`. Accept those cached
 * URLs without another redirect; only the known prefix changes.
 */
export function normalizeServerFunctionRequest(request: Request): Request {
  const url = new URL(request.url);
  if (!url.pathname.startsWith(LEGACY_LOWERCASE_BASE)) return request;
  url.pathname =
    SERVER_FUNCTION_BASE + url.pathname.slice(LEGACY_LOWERCASE_BASE.length);
  return new Request(url, request);
}

const NAVIGATION_DESTINATIONS = new Set([
  "document",
  "iframe",
  "frame",
  "embed",
  "object",
]);

/**
 * Real TanStack Start server-function calls always send `x-tsr-serverFn: true`,
 * which a browser cannot attach to a top-level navigation or cross-site form post.
 * Refuse untrusted `/_serverFn/` requests before Start sees them (blocks GHSA-qx66-fv34-fjm8).
 */
export function isUntrustedServerFunctionRequest(request: Request) {
  const pathname = new URL(request.url).pathname;
  if (!isServerFunctionPath(pathname)) return false;
  if (request.headers.get("x-tsr-serverfn") !== "true") return true;
  if (request.headers.get("sec-fetch-mode") === "navigate") return true;
  const destination = request.headers.get("sec-fetch-dest");
  return destination !== null && NAVIGATION_DESTINATIONS.has(destination);
}

export function untrustedServerFunctionResponse() {
  return new Response("Forbidden", {
    status: 403,
    headers: {
      "cache-control": "no-store",
      "content-type": "text/plain; charset=utf-8",
    },
  });
}
