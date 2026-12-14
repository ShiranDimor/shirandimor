import { supabaseAdmin } from '@/lib/instantLogin';

export const dynamic = 'force-dynamic';

// הסרה בלחיצה אחת מהעדכונים החינמיים במייל
export async function GET(request: Request) {
  const t = new URL(request.url).searchParams.get('t') || '';
  let ok = false;
  if (/^[0-9a-f-]{36}$/i.test(t)) {
    const { data } = await supabaseAdmin.from('free_alert_emails').update({ unsubscribed_at: new Date().toISOString() }).eq('token', t).select('id');
    ok = !!data?.length;
  }
  const msg = ok ? 'הוסרת מהעדכונים במייל. לא יישלחו אלייך יותר מיילים כאלה.' : 'הקישור לא תקין או שכבר הוסרת.';
  return new Response(`<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>הסרה מהעדכונים</title></head><body style="font-family:Arial,sans-serif;background:#F4F5F8;margin:0;padding:40px 16px;text-align:center;color:#151821"><div style="max-width:420px;margin:0 auto;background:#fff;border-radius:14px;padding:28px;border:1px solid #E6E7EC"><h1 style="font-size:20px;margin:0 0 10px">${ok ? '✓ ' : ''}${msg}</h1><a href="https://www.shirandimor.com" style="color:#E0186A">חזרה לאתר</a></div></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
