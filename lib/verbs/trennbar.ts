/** forms.trennbar kam je nach Gemini-Schema als Boolean oder als Text ("ja", "nein", "trennbar", "nicht trennbar"). */
export function isTrennbar(v: unknown): boolean {
  return v === true || (typeof v === 'string' && /^(true|ja|trennbar)$/i.test(v.trim()));
}
