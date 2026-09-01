/**
 * Sanitizes a `next` redirect target so it can only point back to our own origin.
 * Anything that is not a plain relative path (protocol-relative `//host`,
 * absolute URLs, backslash tricks) falls back to the panel.
 */
export const sanitizeNext = (
  next: string | null | undefined,
  fallback = "/panel",
) => {
  if (!next) return fallback;
  if (!next.startsWith("/")) return fallback;
  if (next.startsWith("//") || next.includes("\\")) return fallback;

  return next;
};
