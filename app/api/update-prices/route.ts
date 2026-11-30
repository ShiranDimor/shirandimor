import { NextResponse } from 'next/server';
import { checkStopLossBreaches } from '@/lib/stopLossAlert';
import { supabaseAdmin } from '@/lib/instantLogin';

export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization');
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data: openTrades, error } = await supabaseAdmin
    .from('trades')
    .select('id, symbol, direction, stop_loss, target_price, stop_loss_alert_sent, target_hit_sent')
    .eq('status', 'open');

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const results: { symbol: string; price: number | null }[] = [];
  const updatedTrades: { id: string; symbol: string; direction: string; stop_loss: number; target_price: number | null; stop_loss_alert_sent: boolean; target_hit_sent: boolean; current_price: number }[] = [];

  for (const trade of openTrades || []) {
    try {
      const res = await fetch(
        `https://finnhub.io/api/v1/quote?symbol=${trade.symbol}&token=${process.env.FINNHUB_API_KEY}`
      );
      const data = await res.json();
      const currentPrice = data.c;

      if (currentPrice && currentPrice > 0) {
        await supabaseAdmin
          .from('trades')
          .update({ current_price: currentPrice, current_price_updated_at: new Date().toISOString() })
          .eq('id', trade.id);
        results.push({ symbol: trade.symbol, price: currentPrice });
        updatedTrades.push({ ...trade, current_price: currentPrice });
      }
    } catch (e) {
      results.push({ symbol: trade.symbol, price: null });
    }
  }

  await checkStopLossBreaches(supabaseAdmin, updatedTrades);

  return NextResponse.json({ updated: results.length, results });
}
