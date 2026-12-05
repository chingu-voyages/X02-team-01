
const ALLOWED_TARGET = "http://jhep249-backend:8000";

export function getBaseUrl() {
  const target = __ENV.BASE_URL || ALLOWED_TARGET;

  if (target !== ALLOWED_TARGET) {
    throw new Error(
      "Unsafe performance testing target. " +
      "Only the isolated JHEP-249 backend is permitted."
    );
  }

  return target;
}
