/**
 * 页头「登录」链接：带当前站内路径作 callbackUrl，登录后回到原页。
 * 只接受站内相对路径（以单个 / 开头、无控制字符）；登录页自身、空路径或其他情况一律回 /login。
 * 登录页服务器端另有 safeCallbackUrl 复核。
 */
export function loginHref(path: string | null | undefined): string {
  if (
    typeof path !== "string" ||
    !path.startsWith("/") ||
    path.startsWith("//") ||
    path.startsWith("/\\") ||
    /[\t\r\n]/.test(path) ||
    path === "/" ||
    path === "/login" ||
    path.startsWith("/login/") ||
    path.startsWith("/login?")
  ) {
    return "/login";
  }
  return `/login?callbackUrl=${encodeURIComponent(path)}`;
}
