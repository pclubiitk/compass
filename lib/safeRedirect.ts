// Decides where to send a user after login, without ever trusting a URL from the query string.
//
// Cross-site targets are chosen by an opaque key (?next=search) that maps to a destination
// we define below, so an attacker can only pick from our own list. The only free-form input
// accepted is a same-site relative path (?callbackUrl=/profile).
//
// Previous version validated arbitrary URLs against an origin allow-list. That relied on
// URL-parser edge cases and trusted every *.pclub.in subdomain; keys avoid both problems.

const DESTINATIONS: Record<string, string> = {
  // Read env vars literally so Next.js inlines them into the client bundle.
  search: process.env.NEXT_PUBLIC_SEARCH_UI_URL || "https://search.pclub.in",
  profile: process.env.NEXT_PUBLIC_PROFILE_URL || "/profile",
};

// Browsers treat "\" like "/" and strip tabs/newlines inside URLs, so "/\evil.com" or
// "/\t/evil.com" can turn into "//evil.com". Reject those characters outright.
function hasUnsafeCharacters(value: string): boolean {
  for (const ch of value) {
    const code = ch.charCodeAt(0);
    if (code <= 0x1f || code === 0x7f || ch === "\\") return true;
  }
  return false;
}

// Single-slash relative path only. "//host" is protocol-relative, i.e. an external site.
function isSafeRelativePath(value: string): boolean {
  return (
    value.startsWith("/") && !value.startsWith("//") && !hasUnsafeCharacters(value)
  );
}

export function resolveLoginCallback(
  next: string | null | undefined,
  callbackUrl: string | null | undefined,
  fallback: string,
): string {
  // Own-property check so keys like "constructor" or "__proto__" never resolve.
  if (next && Object.prototype.hasOwnProperty.call(DESTINATIONS, next)) {
    return DESTINATIONS[next];
  }
  const path = callbackUrl?.trim();
  if (path && isSafeRelativePath(path)) return path;
  return fallback;
}
