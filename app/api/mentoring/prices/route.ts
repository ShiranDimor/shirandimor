import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';

// מחיר נוכחי לעסקאות מניות פתוחות ביומני הליווי (Finnhub). נקרא כשנפתח היומן; כל סימבול
// נמשך לכל היותר פעם ב-5 דקות. חוזים עתידיים (MNQ וכו') לא נתמכים במקור הזה ונשארים בלי מחיר
const FUTURES = ['MNQ', 'NQ', 'MES', 'ES', 'MGC', 'STOCK'];
const MIN_MS = 5 * 60 * 1000;

export const dynamic = 'force-dynamic';

export async function GET() {
  const { data, error } = await supabaseAdmin
    .from('mentoring_trades')
    .select('id, instrument, current_price, current_price_updated_at')
    .is('exit_price', null)
    .eq('is_example', false);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const open = (data || []).filter((t) => !FUTURES.includes(t.instrument));
  const now = Date.now();
  const stale = open.filter((t) => !t.current_price_updated_at || now - new Date(t.current_price_updated_at).getTime() > MIN_MS);
  const symbols = Array.from(new Set(stale.map((t) => t.instrument)));
  const prices: Record<string, number> = {};
  for (const s of symbols) {
    try {
      const r = await fetch(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(s)}&token=${process.env.FINNHUB_API_KEY}`, { cache: 'no-store' });
      const q = await r.json();
      if (q.c && q.c > 0) prices[s] = q.c;
    } catch { /* ממשיכים לשאר */ }
  }
  const nowIso = new Date().toISOString();
  await Promise.all(stale.filter((t) => prices[t.instrument]).map((t) =>
    supabaseAdmin.from('mentoring_trades').update({ current_price: prices[t.instrument], current_price_updated_at: nowIso }).eq('id', t.id)));

  const out: Record<string, { price: number; at: string }> = {};
  open.forEach((t) => {
    if (prices[t.instrument]) out[t.id] = { price: prices[t.instrument], at: nowIso };
    else if (t.current_price) out[t.id] = { price: Number(t.current_price), at: t.current_price_updated_at as string };
  });
  return NextResponse.json({ prices: out });
}
