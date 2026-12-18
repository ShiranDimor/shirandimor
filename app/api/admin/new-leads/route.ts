import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { listNewLeads, markLeadSent, recentNotRelevant, onPushCount, onPushNames, onPushLeads, GROUP_ONLY_MODE } from '@/lib/newLeads';
import { cachedMondayRead, clearMondayReadCache } from '@/lib/mondayReadCache';

// 19.12: הרשימה נשמרת ל-10 דקות (וכל סימון מנקה אותה) - חוסך את מכסת מאנדיי. ר' lib/mondayReadCache.ts
const CACHE_KEY = 'new-leads';
const CACHE_TTL = 10 * 60_000;

export const dynamic = 'force-dynamic';

// לידים חדשים מקבוצת "לידים חדשים" במאנדיי + סימון "✓ נשלח" / "הסר" (ר' lib/newLeads.ts).
// ווטסאפ: השרת לא שולח כלום - רק קורא ומעדכן סטטוס במאנדיי. שירן שולחת בעצמה מהקישור wa.me.
async function isAdmin(request: Request): Promise<boolean> {
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  if (!token) return false;
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return false;
  const { data } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).single();
  return data?.role === 'admin';
}

export async function GET(request: Request) {
  if (!(await isAdmin(request))) return NextResponse.json({ error: 'אין הרשאה' }, { status: 401 });
  try {
    const r = await cachedMondayRead(CACHE_KEY, CACHE_TTL, async () => {
      const [leads, removed] = await Promise.all([listNewLeads(), recentNotRelevant().catch(() => [])]);
      return { leads, removed, onPush: onPushCount, onPushNames, onPushLeads, groupOnly: GROUP_ONLY_MODE };
    });
    return NextResponse.json({ ...r.value, cachedAt: r.cachedAt, stale: r.stale });
  } catch (e) {
    console.error('new-leads list failed', e);
    // 16.12: מכסת ה-API היומית של מאנדיי - להגיד את זה במפורש, לא "לנסות שוב בעוד רגע"
    const limit = /DAILY_LIMIT|daily limit/i.test(String(e instanceof Error ? e.message : e));
    return NextResponse.json({ error: limit ? 'מאנדיי הגיע למכסת השימוש היומית ולא מאפשר לקרוא את הלידים עד הלילה (בסביבות 02:00). לידים חדשים לא הולכים לאיבוד - הם נשמרים באתר ועולים לבד כשהמכסה מתחדשת' : 'לא הצלחנו לקרוא את הלידים ממאנדיי - כדאי לנסות שוב בעוד רגע' }, { status: 502 });
  }
}

export async function POST(request: Request) {
  if (!(await isAdmin(request))) return NextResponse.json({ error: 'אין הרשאה' }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const itemId = String(body.itemId || '');
  const action = body.action as 'sent' | 'replied' | 'remove' | 'to_updates' | 'to_wa_group' | 'not_relevant' | 'restore';
  const step = Number(body.step) || undefined;
  if (!/^\d+$/.test(itemId) || !['sent', 'replied', 'remove', 'to_updates', 'to_wa_group', 'not_relevant', 'restore'].includes(action)) return NextResponse.json({ error: 'בקשה לא תקינה' }, { status: 400 });
  try {
    await markLeadSent(itemId, action, step);
    await clearMondayReadCache(CACHE_KEY);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error('new-leads mark failed', e);
    return NextResponse.json({ error: 'העדכון במאנדיי לא הצליח - כדאי לנסות שוב' }, { status: 502 });
  }
}
