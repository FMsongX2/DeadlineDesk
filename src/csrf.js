// Cross-site request forgery guard. The session cookie is SameSite=Lax and the API only parses JSON, which already
// stops classic CSRF; this makes the rule explicit and testable instead of relying on browser defaults:
//   - a browser that says the request is cross-site (Sec-Fetch-Site) is refused,
//   - an Origin header must name this server (or the host a proxy such as Codespaces forwards for),
//   - a body must be JSON, which a plain HTML form on another site cannot send.
// Requests without Origin (curl, the tests, same-origin GETs) are not browser cross-site requests and pass.
// X-Forwarded-Host is trusted because a cross-site page cannot add it without a CORS preflight, which this API never allows.
const UNSAFE = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function hostOf(origin) {
  try {
    return new URL(origin).host;
  } catch {
    return null;
  }
}

// `headers` is a Node IncomingMessage headers object, so the same check works for Express and the Socket.IO handshake.
function isSameOriginRequest(headers) {
  if (headers["sec-fetch-site"] === "cross-site") return false;
  if (!headers.origin) return true;
  const host = hostOf(headers.origin);
  const own = [headers.host, ...String(headers["x-forwarded-host"] || "").split(",").map((h) => h.trim())].filter(Boolean);
  return host !== null && own.includes(host);
}

function csrfGuard(req, res, next) {
  if (!UNSAFE.has(req.method)) return next();
  if (!isSameOriginRequest(req.headers)) {
    return res.status(403).json({ message: "Cross-site requests are not allowed" });
  }
  const hasBody = Number(req.headers["content-length"] || 0) > 0 || req.headers["transfer-encoding"] !== undefined;
  if (hasBody && !req.is("application/json")) {
    return res.status(415).json({ message: "Send the request body as JSON" });
  }
  next();
}

module.exports = { csrfGuard, isSameOriginRequest };
