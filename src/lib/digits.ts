/** "১২,৫০০" → "12,500". Bangla keyboards type Bangla digits; the server reads 0-9. */
export const toLatinDigits = (s: string): string =>
  s.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6));

/** What a number field may hold: digits, one decimal point, a leading minus. */
export const toNumberText = (s: string): string =>
  toLatinDigits(s)
    .replace(/[^\d.-]/g, "")
    .replace(/(?!^)-/g, "")
    .replace(/\.(?=.*\.)/g, "");
