// מוציא קוד "חבר מביא חבר" (ref_xxxx) מהשדות שהטפסים באתר שולחים ל-/api/lead
// (joinSrc מדף ה-₪1; בטפסים אחרים המקור יכול להגיע גם בשדה source)
export function getStoredSourceServerSafe(joinSrc: unknown, source: unknown): string | null {
  for (const v of [joinSrc, source]) {
    if (typeof v === 'string' && /^ref_[a-z0-9]{4,12}$/.test(v.trim())) return v.trim();
  }
  return null;
}
