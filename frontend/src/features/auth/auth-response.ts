/** Read only an explicitly provided API message; never stringify raw errors. */
export function readAuthMessage(data: unknown): string | undefined {
  if (data && typeof data === "object" && "message" in data && typeof data.message === "string") {
    return data.message;
  }
  return undefined;
}
