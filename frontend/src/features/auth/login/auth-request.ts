// Allow a development backend to wake up, but never leave auth pending forever.
export const authSlowMs = 8_000;
export const authTimeoutMs = 90_000;

export const authTimeoutMessage =
  "The server took too long to respond. Please try again.";
export const authUnavailableMessage =
  "Unable to connect to the sign-in service. Please try again.";

// Only deliberate, user-facing authentication errors may reach the UI.
export class AuthRequestError extends Error {}

export function authErrorMessage(error: unknown): string {
  return error instanceof AuthRequestError ? error.message : authUnavailableMessage;
}

export async function requestAuth(
  url: string,
  init: RequestInit,
  onSlow: () => void,
): Promise<{ response: Response; data: unknown }> {
  const controller = new AbortController();
  const callerSignal = init.signal;
  if (callerSignal?.aborted) throw new AuthRequestError(authUnavailableMessage);
  let cancelRequest: () => void = () => {};
  const cancellation = new Promise<never>((_, reject) => {
    cancelRequest = () => {
      reject(new AuthRequestError(authUnavailableMessage));
      controller.abort();
    };
  });
  callerSignal?.addEventListener("abort", cancelRequest, { once: true });
  const slowTimer = setTimeout(onSlow, authSlowMs);
  let timeoutTimer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timeoutTimer = setTimeout(() => {
      reject(new AuthRequestError(authTimeoutMessage));
      controller.abort();
    }, authTimeoutMs);
  });

  const request = async () => {
    let response: Response;
    try {
      response = await fetch(url, { ...init, signal: controller.signal });
    } catch {
      throw new AuthRequestError(authUnavailableMessage);
    }
    if (response.status === 504) throw new AuthRequestError(authTimeoutMessage);
    if (response.status >= 500) throw new AuthRequestError(authUnavailableMessage);
    try {
      return { response, data: (await response.json()) as unknown };
    } catch {
      throw new AuthRequestError(authUnavailableMessage);
    }
  };

  try {
    // Bound both response headers and body consumption. No automatic POST retry.
    return await Promise.race([request(), deadline, cancellation]);
  } finally {
    callerSignal?.removeEventListener("abort", cancelRequest);
    clearTimeout(slowTimer);
    clearTimeout(timeoutTimer);
  }
}
