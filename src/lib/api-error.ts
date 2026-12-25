/** Extracts a readable message from our API JSON error responses. */
export function extractApiError(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const error = (data as { error?: unknown }).error;
  if (typeof error === "string") return error;
  if (error && typeof error === "object") {
    const flattened = error as {
      formErrors?: unknown;
      fieldErrors?: unknown;
    };
    if (Array.isArray(flattened.formErrors) && flattened.formErrors.length > 0) {
      return String(flattened.formErrors[0]);
    }
    if (flattened.fieldErrors && typeof flattened.fieldErrors === "object") {
      for (const messages of Object.values(
        flattened.fieldErrors as Record<string, unknown>
      )) {
        if (Array.isArray(messages) && messages.length > 0) {
          return String(messages[0]);
        }
      }
    }
  }
  return null;
}
