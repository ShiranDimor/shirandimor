import { supabaseAdmin } from '@/lib/instantLogin';

// 19.12: מכסת הקריאות היומית של מאנדיי נגמרה שלושה ימים ברצף (16-18.12). חלק גדול מהקריאות הן קריאות חוזרות
// של אותה רשימה: כל כניסה ללוח הבית ("מה לעשות היום") קוראת את "לידים חדשים" (3 קריאות) ואת "פנייה אישית"
// (קריאה אחת), וכל כניסה לעמוד הלידים עוד פעם. כאן: תוצאת הקריאה נשמרת באתר (admin_kv) לכמה דקות, וכל סימון
// ("✓ נשלח", "הסר" וכו') מוחק אותה כדי שהרשימה תתעדכן מיד. כשמאנדיי חסום - מחזירים את התוצאה האחרונה
// (stale) במקום שגיאה, כדי שהלוח ימשיך לעבוד.

type Entry<T> = { at: string; value: T };

export async function cachedMondayRead<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<{ value: T; cachedAt: string | null; stale: boolean }> {
  const kvKey = `monday-read-cache:${key}`;
  let cached: Entry<T> | null = null;
  try {
    const { data } = await supabaseAdmin.from('admin_kv').select('value').eq('key', kvKey).maybeSingle();
    if (data?.value) cached = JSON.parse(data.value) as Entry<T>;
  } catch { /* בלי מטמון - קוראים ממאנדיי */ }
  if (cached && Date.now() - new Date(cached.at).getTime() < ttlMs) return { value: cached.value, cachedAt: cached.at, stale: false };
  try {
    const value = await fn();
    const at = new Date().toISOString();
    await supabaseAdmin.from('admin_kv').upsert({ key: kvKey, value: JSON.stringify({ at, value }), updated_at: at }).then(() => {}, () => {});
    return { value, cachedAt: null, stale: false };
  } catch (e) {
    if (cached) return { value: cached.value, cachedAt: cached.at, stale: true };
    throw e;
  }
}

export async function clearMondayReadCache(key: string) {
  await supabaseAdmin.from('admin_kv').delete().eq('key', `monday-read-cache:${key}`).then(() => {}, () => {});
}
