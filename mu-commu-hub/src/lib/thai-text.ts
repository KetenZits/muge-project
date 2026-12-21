const THAI_SCRIPT_RE = /[\u0E00-\u0E7F]/;

/**
 * Shared Tailwind utility classes for user-generated text that may mix Thai
 * script and long unbroken URLs: keeps natural word-boundary wrapping for Thai
 * while safely wrapping unbroken strings without horizontal overflow.
 */
export const THAI_SAFE_WRAP = "min-w-0 break-normal [overflow-wrap:anywhere]";

/**
 * Returns `"th"` whenever user-generated text contains Thai characters so the
 * browser's ICU Thai word segmenter activates reliably even while the UI shell
 * is switched to English (`<html lang="en">`).
 */
export function getTextLang(
  text: string | null | undefined,
): "th" | undefined {
  return text && THAI_SCRIPT_RE.test(text) ? "th" : undefined;
}
