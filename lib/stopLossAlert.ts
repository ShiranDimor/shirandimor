import type { SupabaseClient } from '@supabase/supabase-js';
import { realizeShares, type TradeToRealize } from '@/lib/tradeClose';
import { notifyTradesClosed, type ClosedTradeInfo } from '@/lib/tradeClosedAlert';

// בודק אם עסקאות פתוחות בתיק האמיתי (trades, לא יומן מנויים) הגיעו למחיר הסטופ לוס או ליעד
// הרווח שלהן אחרי עדכון מחיר - ואם כן, סוגר את העסקה אוטומטית בתיק, בדיוק כמו לחיצה על "⚡
// סגירה" בעמוד הניהול (כולל איחוד מכירות חלקיות). סגירה בסטופ נרשמת במחיר הסטופ עצמו, וסגירה
// ביעד נרשמת במחיר היעד עצמו - לא לפי current_price הרגעי, כדי שלא "תתפוס" מחיר שכבר השתנה
// שוב עד שהבדיקה רצה (אותה גישה משני הכיוונים, ר' גם ההערה למטה על פער פתיחה). אם המחיר
// בפועל היה שונה (למשל פער פתיחה) - אפשר לתקן את מחיר היציאה דרך עריכת העסקה הסגורה.
// אין כאן שום מייל - רק ההתראה הרגילה לכולם על סגירת עסקה (ר' lib/tradeClosedAlert.ts),
// בדיוק כמו סגירה ידנית - שירן ביקשה מפורשות להסיר את מייל ה"סטופ לוס הופעל" שהיה כאן (30.11)

type TradeForTrigger = {
  id: string;
  symbol: string;
  direction: string;
  stop_loss: number;
  target_price: number | null;
  current_price: number;
  stop_loss_alert_sent: boolean;
  target_hit_sent: boolean;
};

function stopBreached(t: TradeForTrigger) {
  return t.direction === 'short' ? t.current_price >= t.stop_loss : t.current_price <= t.stop_loss;
}

function targetHit(t: TradeForTrigger) {
  if (t.target_price == null) return false;
  return t.direction === 'short' ? t.current_price <= t.target_price : t.current_price >= t.target_price;
}

export async function checkStopLossBreaches(supabaseAdmin: SupabaseClient, trades: TradeForTrigger[]) {
  const stopBreaches = trades.filter((t) => !t.stop_loss_alert_sent && stopBreached(t));
  // אם עסקה חוצה את שתי הנקודות בבת אחת (קפיצת מחיר חדה) - הסטופ גובר, כי הוא הגנה על הפסד
  const targetHits = trades.filter((t) => !t.target_hit_sent && !stopBreaches.includes(t) && targetHit(t));

  if (stopBreaches.length === 0 && targetHits.length === 0) return;

  if (stopBreaches.length > 0) {
    await supabaseAdmin.from('trades').update({ stop_loss_alert_sent: true }).in('id', stopBreaches.map((t) => t.id));
  }
  if (targetHits.length > 0) {
    await supabaseAdmin.from('trades').update({ target_hit_sent: true }).in('id', targetHits.map((t) => t.id));
  }

  const closed = [
    ...(await closeAt(supabaseAdmin, stopBreaches.map((t) => t.id), 'stop_loss')),
    ...(await closeAt(supabaseAdmin, targetHits.map((t) => t.id), 'target_price')),
  ];
  await notifyTradesClosed(closed);
}

// סוגר כל עסקה שהגיעה לנקודת ההפעלה, במחיר הנקודה עצמה (priceField), בתאריך של עכשיו
async function closeAt(supabaseAdmin: SupabaseClient, ids: string[], priceField: 'stop_loss' | 'target_price'): Promise<ClosedTradeInfo[]> {
  const closed: ClosedTradeInfo[] = [];
  if (ids.length === 0) return closed;

  const { data: rows, error } = await supabaseAdmin
    .from('trades')
    .select(`id, direction, symbol, entry_price, stop_loss, target_price, shares_calculated, opened_at, parent_trade_id, status`)
    .in('id', ids);
  if (error) {
    console.error('שגיאה בטעינת עסקאות לסגירה אוטומטית', error);
    return closed;
  }

  const closedAtIso = new Date().toISOString();
  for (const row of rows || []) {
    if (row.status !== 'open') continue;
    const exitPrice = priceField === 'stop_loss' ? row.stop_loss : row.target_price;
    if (exitPrice == null) continue;
    try {
      await realizeShares(supabaseAdmin, row as TradeToRealize, row.shares_calculated, exitPrice, closedAtIso);
      // מחיר היציאה הסופי (משוקלל אם היו מכירות חלקיות קודם)
      const { data: after } = await supabaseAdmin.from('trades').select('exit_price').eq('id', row.id).single();
      closed.push({
        symbol: row.symbol,
        direction: row.direction,
        entry_price: row.entry_price,
        exit_price: after?.exit_price ?? exitPrice,
        byStop: priceField === 'stop_loss',
      });
    } catch (e) {
      console.error(`שגיאה בסגירה אוטומטית של ${row.symbol}`, e);
    }
  }
  return closed;
}
