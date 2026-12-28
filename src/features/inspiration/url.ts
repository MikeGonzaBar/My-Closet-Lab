/**
 * Shared URL checks for saved inspiration. Client-safe and dependency-free so
 * both the Discover form and server validation agree on what is accepted.
 */
export function parseAllowedHttpUrl(value: string): URL | null {
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (parsed.username || parsed.password) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function isAllowedHttpUrl(value: string): boolean {
  return parseAllowedHttpUrl(value) !== null;
}
