/** What an error says. The RPC client also throws plain JSON-RPC errors, `{ code, message }`. */
export function errorText(error: unknown): string {
  if (typeof error === "string") return error;
  if (typeof error === "object" && error !== null) {
    if ("message" in error && typeof error.message === "string" && error.message !== "") {
      return "code" in error && typeof error.code === "number" ? `${error.message} (${error.code})` : error.message;
    }
    return JSON.stringify(error);
  }
  return String(error);
}
