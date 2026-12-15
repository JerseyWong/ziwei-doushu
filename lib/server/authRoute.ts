/** True for /api/auth/signin and /api/auth/signin/* (any case, slashes or %-encoding). */
export function isSigninPath(pathname: string): boolean {
  let p = pathname;
  try {
    p = decodeURIComponent(pathname);
  } catch {
    return true; // undecodable path: refuse
  }
  const segs = p.toLowerCase().split("/").filter(Boolean);
  return segs[0] === "api" && segs[1] === "auth" && segs[2] === "signin";
}

/**
 * Auth.js's own sign-in endpoints would bypass requestLogin (rate limits, uniform
 * responses), so they are not served. Callback, session, csrf, signout stay routed.
 */
export function blockSignin<R extends Request>(
  handler: (req: R) => Promise<Response> | Response,
): (req: R) => Promise<Response> | Response {
  return (req) =>
    isSigninPath(new URL(req.url).pathname) ? new Response(null, { status: 404 }) : handler(req);
}
