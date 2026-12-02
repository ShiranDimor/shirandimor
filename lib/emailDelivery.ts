import { supabaseAdmin } from '@/lib/instantLogin';
import { normalizeEmail } from '@/lib/webPush';

// סטטוס מסירה של מיילי הקמפיינים (שירן 2.12.2026: "איך אני יודעת מי קיבל בוודאות").
// שואלים את שירות הדיוור (Resend) על המיילים שנשלחו, ומצליבים מול מי ששלחנו לו.
// last_event: delivered = הגיע לשרת של הנמען · bounced = לא הגיע (כתובת לא קיימת/מלאה) ·
// complained = סימן כספאם · delivery_delayed = מתעכב · sent = יצא, עוד אין אישור מסירה.
type ResendEmail = { id: string; to: string[] | string; subject: string; last_event: string; created_at: string };

export async function deliveryStatus(campaign: 'winback' | string) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error('RESEND_API_KEY חסר');
  const table = campaign === 'winback' ? 'winback_email_sends' : 'email_campaign_sends';
  let q = supabaseAdmin.from(table).select('email, sent_at');
  if (campaign !== 'winback') q = q.eq('campaign', campaign);
  const { data: sent } = await q;
  const ours = new Map((sent || []).map((s) => [normalizeEmail(s.email), s.sent_at as string]));
  if (!ours.size) return { total: 0, counts: {}, rows: [] as { email: string; status: string }[] };
  const oldest = [...ours.values()].sort()[0];

  const found = new Map<string, string>();
  let after: string | undefined;
  for (let page = 0; page < 30; page++) {
    const url = new URL('https://api.resend.com/emails');
    url.searchParams.set('limit', '100');
    if (after) url.searchParams.set('after', after);
    const res = await fetch(url, { headers: { Authorization: `Bearer ${apiKey}` } });
    if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 150)}`);
    const j = await res.json() as { data: ResendEmail[]; has_more?: boolean };
    let reachedOld = false;
    for (const e of j.data || []) {
      if (e.created_at < oldest.slice(0, 10)) reachedOld = true;
      if (/^\[בדיקה\]/.test(e.subject || '') || !/^פרסומת/.test(e.subject || '')) continue;
      for (const to of Array.isArray(e.to) ? e.to : [e.to]) {
        const em = normalizeEmail(to);
        if (ours.has(em) && !found.has(em)) found.set(em, e.last_event);
      }
    }
    if (!j.has_more || !j.data?.length || reachedOld) break;
    after = j.data[j.data.length - 1].id;
  }
  const rows = [...ours.keys()].map((email) => ({ email, status: found.get(email) || 'unknown' }));
  const counts: Record<string, number> = {};
  for (const r of rows) counts[r.status] = (counts[r.status] || 0) + 1;
  return { total: rows.length, counts, rows: rows.sort((a, b) => a.status.localeCompare(b.status)) };
}
