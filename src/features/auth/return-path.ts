const DEFAULT_RETURN_PATH = "/dashboard";
const LOCAL_ORIGIN = "https://return-path.invalid";

/** Only same-origin absolute paths are accepted, never absolute URLs. */
export function validateReturnPath(value: unknown): string | null {
  if (
    typeof value !== "string" ||
    value.length > 4096 ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    /[\\\u0000-\u0020\u007f]/.test(value)
  )
    return null;
  try {
    const url = new URL(value, LOCAL_ORIGIN);
    if (url.origin !== LOCAL_ORIGIN) return null;
    // Reject encoded authority separators as well, including nested encodings.
    let pathname = url.pathname;
    for (let i = 0; i < 5; i++) {
      const decoded = decodeURIComponent(pathname);
      if (decoded.startsWith("//") || /[\\\u0000-\u0020\u007f]/.test(decoded))
        return null;
      if (decoded === pathname) break;
      pathname = decoded;
      if (i === 4) return null;
    }
    // Auth destinations would create a redirect loop after session activation.
    if (
      /^\/(?:sign-in|sign-up|sso-callback|forgot-password)(?:\/|$)/.test(
        pathname,
      )
    )
      return null;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}

export function getReturnPath(params: {
  get(name: string): string | null;
}): string {
  for (const name of [
    "redirect_url",
    "returnTo",
    "redirect",
    "sign_in_force_redirect_url",
    "sign_up_force_redirect_url",
  ]) {
    const path = validateReturnPath(params.get(name));
    if (path) return path;
  }
  return DEFAULT_RETURN_PATH;
}

export function authPath(path: string, returnPath: string): string {
  return `${path}?${new URLSearchParams({ redirect_url: validateReturnPath(returnPath) ?? DEFAULT_RETURN_PATH })}`;
}
