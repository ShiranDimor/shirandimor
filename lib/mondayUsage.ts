import { supabaseAdmin } from '@/lib/instantLogin';

// 19.12: כדי לדעת מי שורף את מכסת מאנדיי (ולא לנחש) - פעם ביום, אחרי שהמכסה מתחדשת, שומרים את נתוני השימוש
// של מאנדיי עצמו (לפי יום, לפי אפליקציה/טוקן ולפי משתמש) ב-admin_kv 'monday-usage-<תאריך>'. קריאה אחת-שלוש ביום.
// אם חלק מהשאילתה לא נתמך - נשמרת השגיאה במקום, בלי להפיל את הסנכרון.

async function q(token: string, query: string) {
  const res = await fetch('https://api.monday.com/v2', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: token, 'API-Version': '2025-04' },
    body: JSON.stringify({ query }),
    cache: 'no-store',
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json || json.errors) return { error: JSON.stringify(json?.errors || json || res.status).slice(0, 300) };
  return json.data;
}

export async function snapshotMondayUsage() {
  const token = process.env.MONDAY_API_TOKEN;
  if (!token) return { error: 'MONDAY_API_TOKEN חסר' };
  const day = await q(token, `query { platform_api { daily_limit { base } daily_analytics { last_updated by_day { day usage } } } }`);
  const byApp = await q(token, `query { platform_api { daily_analytics { by_app { api_app { api_app_id } usage } } } }`);
  const byUser = await q(token, `query { platform_api { daily_analytics { by_user { user { id name } usage } } } }`);
  const out = { at: new Date().toISOString(), day, byApp, byUser };
  const key = `monday-usage-${new Date().toISOString().slice(0, 10)}`;
  await supabaseAdmin.from('admin_kv').upsert({ key, value: JSON.stringify(out), updated_at: out.at }).then(() => {}, () => {});
  return out;
}
