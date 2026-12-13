/**
 * Decodes a dynamic route segment once more without throwing. Next.js usually
 * hands params over decoded already, so a literal "%" (e.g. "/report/50%")
 * would make `decodeURIComponent` throw a URIError; the raw value is then
 * returned unchanged and the zod schema rejects it as a normal bad input.
 */
export function decodeParam(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
