import crypto from 'crypto';

// Meta Conversions API (10.12.2026) - דיווח המרות מהשרת ישירות למטא, בנוסף לפיקסל בדפדפן.
// הפיקסל לבד מפספס חלק גדול מהמרות (אייפון, חוסמי פרסומות, מי שלא אישר עוגיות), ואז מטא
// "לומדת" על חלק מהמצטרפים בלבד ומחפשת לנו קהל גרוע יותר. כאן התשלום מ-Grow נשלח לפי נייד/מייל
// מגובבים (SHA-256, כמו שמטא דורשת - לא נשלח טקסט גלוי). event_id זהה לזה של הפיקסל (purchase-<userId>)
// כדי שמטא תספור פעם אחת. בלי META_CAPI_TOKEN בסביבה - לא עושה כלום
const sha = (v: string) => crypto.createHash('sha256').update(v.trim().toLowerCase()).digest('hex');
const normPhone = (p: string) => { const d = p.replace(/\D/g, ''); return d.startsWith('0') ? `972${d.slice(1)}` : d; };

export async function sendCapiEvent(ev: { name: 'Purchase' | 'Lead' | 'CompleteRegistration'; eventId: string; phone?: string | null; email?: string | null; value?: number | null; sourceUrl?: string }) {
  const token = process.env.META_CAPI_TOKEN, pixel = process.env.NEXT_PUBLIC_META_PIXEL_ID;
  if (!token || !pixel) return { sent: false, reason: 'not_configured' as const };
  const user_data: Record<string, string[]> = {};
  if (ev.phone && ev.phone.replace(/\D/g, '').length >= 9) user_data.ph = [sha(normPhone(ev.phone))];
  if (ev.email && ev.email.includes('@')) user_data.em = [sha(ev.email)];
  if (!Object.keys(user_data).length) return { sent: false, reason: 'no_identity' as const };
  try {
    const res = await fetch(`https://graph.facebook.com/v21.0/${pixel}/events?access_token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: [{
        event_name: ev.name, event_time: Math.floor(Date.now() / 1000), event_id: ev.eventId, action_source: 'website',
        event_source_url: ev.sourceUrl || 'https://www.shirandimor.com/subscribe', user_data,
        ...(ev.value != null ? { custom_data: { value: ev.value, currency: 'ILS' } } : {}),
      }] }),
    });
    if (!res.ok) { console.error('Meta CAPI נכשל', res.status, (await res.text()).slice(0, 300)); return { sent: false, reason: 'error' as const }; }
    return { sent: true as const };
  } catch (e) { console.error('Meta CAPI נכשל', e); return { sent: false, reason: 'error' as const }; }
}
