import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { sendPushToAdmins } from '@/lib/webPush';

// שירן (13.12): כשמגיע הזמן לשלוח הודעה מוכנה לקבוצות ווטסאפ (שהיא שולחת בעצמה) - התראה אחת לטלפון.
// ההודעה עצמה מופיעה ב"מה לעשות היום" בבורד (DailyChecklist) - בלי משימות נפרדות (היא לא רוצה אזור משימות).
// ניקוי: משימות ישנות מהגרסה הראשונה נסגרות כשמסמנים "✓ נשלח".
// לא שולח שום דבר לווטסאפ - רק משימה בבורד וקישור לעמוד עם כפתור ההעתקה.
// רץ כל שעה (pg_cron); נפתחת משימה רק מהשעה שבה כדאי לשלוח (שעון ישראל).

type Msg = { id: string; date: string; hour: number; label: string; when: string };

const GROUPS: { prefix: string; page: string; group: string; msgs: Msg[] }[] = [
  {
    prefix: 'pushkit', page: '/admin/push-campaign', group: 'קבוצת "מדברים עסקאות"',
    // שירן 15.12: הקבוצה נחסמה ונסגרה - אין יותר הודעות לקבוצה הזו
    msgs: [
    ],
  },
  {
    prefix: 'updgroup', page: '/admin/updates-group', group: 'קבוצת העדכונים הישנה',
    msgs: [
      // 16.12: ערוץ, התראות ומפגשים פתוחים (ר' app/admin/updates-group). בלי ₪1 ובלי הזמנה לקבוצה שנסגרה
      { id: 'u5', date: '2026-12-16', hour: 10, label: 'הודעה 1 - מעבר לערוץ + מפגש 22.12', when: 'רביעי 16.12' },
      { id: 'u8', date: '2026-12-17', hour: 10, label: 'הודעה 2 - מה יש באתר בחינם', when: 'חמישי 17.12' },
      { id: 'u6', date: '2026-12-20', hour: 10, label: 'הודעה 3 - הזמנה למפגש 22.12', when: 'ראשון 20.12' },
      { id: 'u7', date: '2026-12-27', hour: 10, label: 'הודעה 4 - הזמנה למפגש 29.12', when: 'ראשון 27.12' },
    ],
  },
];

function israelNow() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  return { date: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) };
}

export async function GET(request: Request) {
  const auth = request.headers.get('authorization');
  if (auth !== `Bearer ${process.env.CRON_SECRET}` && auth !== `Bearer ${process.env.PG_CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const now = israelNow();
  const { data: dis } = await supabaseAdmin.from('admin_dismissals').select('item_id').or('item_id.like.pushkit-%,item_id.like.updgroup-%');
  const sent = new Set((dis || []).map((d: { item_id: string }) => d.item_id));
  const opened: string[] = [];
  const closed: string[] = [];

  for (const g of GROUPS) {
    for (const m of g.msgs) {
      const key = `${g.prefix}-${m.id}`;
      const ref = `group_msg:${key}`;
      const { data: existing } = await supabaseAdmin.from('tasks').select('id, status').eq('source_ref', ref).limit(1).maybeSingle();
      if (sent.has(key)) {
        if (existing && !['done', 'cancelled'].includes(existing.status)) {
          await supabaseAdmin.from('tasks').update({ status: 'done', updated_at: new Date().toISOString() }).eq('id', existing.id);
          closed.push(key);
        }
        continue;
      }
      const due = m.date < now.date || (m.date === now.date && now.hour >= m.hour);
      if (!due) continue;
      // התראה אחת לכל הודעה (בלי משימה - ההודעה מופיעה ב"מה לעשות היום" בבורד)
      const flag = `groupmsg-pushed-${key}`;
      const { data: already } = await supabaseAdmin.from('admin_kv').select('key').eq('key', flag).maybeSingle();
      if (already) continue;
      await supabaseAdmin.from('admin_kv').upsert({ key: flag, value: new Date().toISOString(), updated_at: new Date().toISOString() });
      opened.push(key);
      try {
        await sendPushToAdmins({ title: 'הגיע הזמן לשלוח הודעה בקבוצה', body: `${g.group}: ${m.label} (ההודעה מוכנה להעתקה)`, url: g.page }, 'announcement', ref);
      } catch { /* בלי התראה - עדיין מופיע בבורד */ }
    }
  }
  return NextResponse.json({ ok: true, opened, closed });
}
