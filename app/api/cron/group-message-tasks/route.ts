import { NextResponse } from 'next/server';
export const maxDuration = 120;
import { supabaseAdmin } from '@/lib/instantLogin';
import { sendPushToAdmins } from '@/lib/webPush';
import { listNewLeads } from '@/lib/newLeads';
import { runFreeEmailNurture } from '@/lib/freeEmailNurture';
import { syncPendingInvites } from '@/lib/channelInvites';
import { addEmailLeadToMonday } from '@/lib/mondayEmailLead';
import { runDueCancellations } from '@/lib/cancellations';
import { getMondayContacts, findCachedContact, addToMondayContacts } from '@/lib/mondayContactCache';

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
  const daily = await dailyReminders(now);
  // 10:00 כל יום - רצף 4 המיילים לנרשמים במייל (שירן אישרה 16.12). פעם אחת ביום
  let nurture: unknown = null;
  if (now.hour >= 10) {
    const flag = `nurture-ran-${now.date}`;
    const { data: ran } = await supabaseAdmin.from('admin_kv').select('key').eq('key', flag).maybeSingle();
    if (!ran) {
      await supabaseAdmin.from('admin_kv').upsert({ key: flag, value: new Date().toISOString(), updated_at: new Date().toISOString() });
      nurture = await runFreeEmailNurture().catch((e) => ({ error: String(e).slice(0, 200) }));
    }
  }
  const backlog = await retryLeadBacklog().catch((e) => ({ error: String(e).slice(0, 200) }));
  const emailLeads = await reconcileEmailSignups().catch((e) => ({ error: String(e).slice(0, 200) }));
  // 17.12: ביטולים מהבורד - מי שביטל סופית והגיע סוף הגישה שלו: מאנדיי + האתר מתעדכנים לבד
  await runDueCancellations().catch((e) => console.error('cancellations', e));
  const invites = await syncPendingInvites().catch((e) => ({ error: String(e).slice(0, 200) }));
  return NextResponse.json({ ok: true, opened, closed, daily, nurture, backlog, emailLeads, invites });
}

// שירן 16.12: "כל מה שצריך לשלוח או לעלות - שתקפוץ לי משימה בשעה שאתה רוצה, שלא אצטרך להיכנס כל הזמן".
// תזכורת אחת (פוש) בכל שעה קבועה, רק אם באמת יש מה לעשות - ואם כבר עשתה, לא מקפיץ. לא בשבת.
async function dailyReminders(now: { date: string; hour: number }) {
  const dow = new Date(`${now.date}T12:00:00+02:00`).getUTCDay(); // 6 = שבת
  if (dow === 6) return [];
  const sentNow: string[] = [];
  const once = async (slot: string, payload: { title: string; body: string; url: string }) => {
    const flag = `daily-push-${now.date}-${slot}`;
    const { data: already } = await supabaseAdmin.from('admin_kv').select('key').eq('key', flag).maybeSingle();
    if (already) return;
    await supabaseAdmin.from('admin_kv').upsert({ key: flag, value: new Date().toISOString(), updated_at: new Date().toISOString() });
    try { await sendPushToAdmins(payload, 'announcement', flag); sentNow.push(slot); } catch { /* מופיע גם בבורד */ }
  };
  const kv = async (key: string) => (await supabaseAdmin.from('admin_kv').select('value').eq('key', key).maybeSingle()).data?.value || '';
  const parse = (v: string) => { try { return JSON.parse(v || '[]') as string[]; } catch { return []; } };
  const postedAll = parse(await kv(`channel-stories-${now.date}`)); // סטוריז שסומנו "✓ העליתי" (+ 'post' = פוסט הצהריים)
  const posted = postedAll.filter((k) => k !== 'post');
  const checklist = parse(await kv(`checklist-${now.date}`)); // 'channel' = עדכון הבוקר פורסם
  const dayStart = new Date(`${now.date}T00:00:00+02:00`).toISOString();
  const { count: invToday } = await supabaseAdmin.from('channel_invites').select('pos', { count: 'exact', head: true }).gte('sent_at', dayStart);
  const { count: invLeft } = await supabaseAdmin.from('channel_invites').select('pos', { count: 'exact', head: true }).is('sent_at', null);

  // 09:00 - עדכון הבוקר לערוץ + הסטורי הראשון
  if (now.hour >= 9 && !checklist.includes('channel')) await once('morning', { title: '📣 עדכון הבוקר לערוץ מוכן', body: 'להעתיק ולפרסם בערוץ, ולהעלות את הסטורי הראשון', url: '/admin/channel' });
  // 11:00 / 18:00 - מנות הזמנות לערוץ (30 כל אחת)
  if ((invLeft ?? 0) > 0) {
    if (now.hour >= 11 && (invToday ?? 0) < 30) await once('invites1', { title: '📨 מנת הזמנות לערוץ', body: '30 שמות מוכנים - שולחים מהווטסאפ ומסמנים בבורד', url: '/admin/channel-invites' });
    if (now.hour >= 18 && (invToday ?? 0) < 60) await once('invites2', { title: '📨 המנה השנייה של היום', body: 'עוד 30 הזמנות לערוץ (אם ווטסאפ לא הזהיר)', url: '/admin/channel-invites' });
  }
  // ראשון 10:00 - לעדכן כמה עוקבים בערוץ (רק שירן רואה את המספר בווטסאפ; היעד 100)
  if (dow === 0 && now.hour >= 10) await once('followers', { title: '📈 כמה עוקבים יש בערוץ?', body: 'מספר אחד בתחתית עמוד הערוץ - ככה רואים התקדמות ליעד 100', url: '/admin/channel' });
  // 13:00 - פוסט הצהריים מסדרת "איך מתחילים"
  if (now.hour >= 13 && !postedAll.includes('post')) await once('post', { title: '✍️ פוסט הצהריים לערוץ', body: 'הנושא של היום מוכן להעתקה (סדרת "איך מתחילים")', url: '/admin/channel' });
  // 14:00 / 20:00 - עוד סטורי בערוץ (רק אם עוד לא עלו)
  if (now.hour >= 14 && posted.length < 2) await once('story2', { title: '📸 תמונה לערוץ + סטטוס', body: 'תמונה + כיתוב מוכנים - מורידים, מעלים ומסמנים "העליתי"', url: '/admin/channel' });
  if (now.hour >= 20 && posted.length < 3) await once('story3', { title: '📸 תמונת ערב לערוץ + סטטוס', body: 'עוד תמונה אחת להיום - מוכנה בבורד', url: '/admin/channel' });
  // 12:00 - לייב פתוח מחר או היום: להזכיר בערוץ
  if (now.hour >= 12) {
    const tomorrowEnd = new Date(new Date(dayStart).getTime() + 2 * 864e5).toISOString();
    const { data: lv } = await supabaseAdmin.from('lives').select('title, scheduled_at').eq('published', true).eq('open_to_all', true).gte('scheduled_at', new Date().toISOString()).lt('scheduled_at', tomorrowEnd).order('scheduled_at').limit(1);
    if (lv && lv[0]) await once('live', { title: '🎥 להזכיר בערוץ על המפגש הפתוח', body: 'הנוסח מוכן בעמוד הערוץ (סעיף "הלייב הקרוב")', url: '/admin/channel' });
  }
  // 10:00 / 15:00 / 20:00 - לידים חדשים שעוד לא קיבלו את ההודעה הראשונה (ליד מתקרר מהר)
  for (const [h, slot] of [[10, 'leads10'], [15, 'leads15'], [20, 'leads20']] as const) {
    if (now.hour !== h) continue;
    const leads = await listNewLeads().catch(() => []);
    const waiting = leads.filter((l) => (l.touches ?? 0) === 0);
    if (waiting.length) await once(slot, { title: `📲 ${waiting.length === 1 ? 'ליד חדש מחכה' : `${waiting.length} לידים חדשים מחכים`} להודעה ראשונה`, body: 'ההודעה מוכנה בכרטיס - לוחצים, שולחים ומסמנים', url: '/admin/new-leads' });
  }
  // 10:00 - מנויי ₪1 שצריכים הודעה אישית ממנה
  if (now.hour >= 10) {
    const { count: trialNeeds } = await supabaseAdmin.from('trial_watch').select('user_id', { count: 'exact', head: true }).eq('needs_shiran', true);
    if ((trialNeeds ?? 0) > 0) await once('trials', { title: `💬 ${trialNeeds} מנויי ₪1 מחכים להודעה ממך`, body: 'הנוסח האישי מוכן בכרטיס "החודש הראשון ב-₪1"', url: '/admin' });
  }
  return sentNow;
}

// 16.12: לידים שלא עלו למאנדיי (מכסה יומית/תקלה) - נשמרו ב-lead_backlog. כל שעה מנסים שוב דרך אותו מסלול /api/lead
// (שבודק כפילויות ומנויים כרגיל), עד 3 בריצה ועד 30 ניסיונות לליד
async function retryLeadBacklog() {
  const { data: rows } = await supabaseAdmin.from('lead_backlog').select('id, name, phone, email, source, attempts').is('synced_at', null).lt('attempts', 30).order('created_at').limit(3);
  let synced = 0;
  for (const r of rows || []) {
    // 17.12: נרשם/ה לעדכונים במייל בלבד (בלי נייד) - עולה דרך מסלול המייל
    if (!r.phone && r.email) {
      const src = String(r.source || '').replace(/^התראות במייל( \| )?/, '') || undefined;
      const er = await addEmailLeadToMonday(r.email, r.name || undefined, src, { fromBacklog: true });
      await supabaseAdmin.from('lead_backlog').update(er.ok ? { synced_at: new Date().toISOString(), attempts: r.attempts + 1 } : { attempts: r.attempts + 1 }).eq('id', r.id);
      if (er.ok) { synced++; continue; }
      break;
    }
    const res = await fetch('https://www.shirandimor.com/api/lead', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.CRON_SECRET}` },
      body: JSON.stringify({ name: r.name, phone: r.phone, email: r.email, source: r.source, backlogRetry: true }),
    }).catch(() => null);
    const j: any = res ? await res.json().catch(() => ({})) : {};
    // הצליח = נוצר/עודכן כרטיס, או שהתברר שהוא כבר מנוי/בקבוצת העדכונים (לא צריך כרטיס)
    const ok = j?.monday === true || j?.matched === 'subscriber' || j?.matched === 'updates';
    await supabaseAdmin.from('lead_backlog').update(ok ? { synced_at: new Date().toISOString(), attempts: r.attempts + 1 } : { attempts: r.attempts + 1 }).eq('id', r.id);
    if (ok) synced++;
    else break; // המכסה עדיין חסומה - לא שורפים עוד קריאות
  }
  return { pending: (rows || []).length, synced };
}

// 18.12: שלושה נרשמי מייל מ-17.12 לא קיבלו כרטיס ולא נשמרו בגיבוי. מי שהשאיר/ה גם נייד - הכרטיס תלוי בבקשה שנייה
// מהדפדפן (/api/lead), ואם היא לא הגיעה לשרת (דפדפן בתוך אינסטגרם/פייסבוק, סגירת הדף, פריסה באמצע) - אין שום עקבה.
// לכן כל שעה: נרשמי מייל מ-48 השעות האחרונות (ותיקים מ-20 דקות) שהמייל שלהם לא מופיע באף כרטיס בלוח -
// נפתח להם כרטיס דרך מסלול המייל (שבודק שוב לפי מייל מול מאנדיי לפני שהוא יוצר). עד 3 בריצה, בלי לשלוח כלום לאף אחד
async function reconcileEmailSignups() {
  const since = new Date(Date.now() - 48 * 3600_000).toISOString();
  const until = new Date(Date.now() - 20 * 60_000).toISOString();
  const { data: rows } = await supabaseAdmin.from('free_alert_emails').select('email, name, source').gte('created_at', since).lt('created_at', until).is('unsubscribed_at', null).order('created_at');
  if (!rows?.length) return { missing: 0, created: 0 };
  const snap = await getMondayContacts().catch(() => null);
  if (!snap) return { missing: -1, created: 0 };
  const missing = rows.filter((r) => r.email && !findCachedContact(snap, null, r.email));
  let created = 0;
  for (const r of missing.slice(0, 3)) {
    const res = await addEmailLeadToMonday(r.email, r.name || undefined, r.source || undefined, { fromBacklog: true });
    if (!res.ok) break; // מאנדיי חסום (מכסה) - ננסה בשעה הבאה
    if ('created' in res && res.created) {
      created++;
      await addToMondayContacts({ id: String(res.created), name: r.name || r.email, groupId: snap.groups.lead || '', phone: '', email: r.email }).catch(() => {});
    }
  }
  return { missing: missing.length, created };
}
