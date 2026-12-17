'use client';

// הצ'קליסט של היום (שירן 8.12): "רשימה שאני אוכל לבוא בבוקר ולהגיד אוקיי, אני מתחילה עם זה, עשיתי, מסמנת וי,
// עוברת לדבר הבא - ואז אני לא צריכה לזכור כל הזמן מה צריך לעשות ולעבור מטאב לטאב".
// כל שורה נבנית מהנתונים עצמם (כמה מחכים עכשיו) ומובילה בלחיצה למקום שבו עושים את זה.
// שורה מסומנת בוצעה לבד כשאין יותר מה לעשות בה, או ידנית בווי (נשמר ל-admin_kv לפי תאריך).
// מחליף את הפס הירוק של "לידים חדשים" (NewLeadsBanner).
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';

type Item = { key: string; label: string; detail: string; href: string; count: number | null; autoDone: boolean };

const todayIL = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
const PUSH_GOAL = 50;
// שירן 15.12: קבוצת הווטסאפ נסגרה - אין יותר הודעות לקבוצה
const PUSH_CAMPAIGN_END = '2026-12-14';
// הודעות משימת העל לפי תאריך (ר' app/admin/push-campaign) - הודעה נחשבת "צריך לשלוח" מהתאריך שלה
const UPD_MSG_DATE: Record<string, string> = { u5: '2026-12-16', u8: '2026-12-17', u6: '2026-12-20', u7: '2026-12-27' };
const PUSH_MSG_DATE: Record<string, string> = { m1: '2026-12-06', m2: '2026-12-08', m3: '2026-12-09', m4: '2026-12-10', m5: '2026-12-11', m6: '2026-12-13', m7: '2026-12-14', m8: '2026-12-16', m9: '2026-12-18', m10: '2026-12-27' };

export default function DailyChecklist({ onCount, hidden }: { onCount?: (n: number) => void; hidden?: boolean } = {}) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [checked, setChecked] = useState<string[]>([]);
  const kvKey = `checklist-${todayIL()}`;

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      const h = { Authorization: `Bearer ${session?.access_token}` };
      const get = (u: string) => fetch(u, { headers: h, cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      const today = todayIL();
      const [kv, leadsJ, warmJ, membersJ, trialJ, ceoT, reqT, pushKit, metrics, dorJ] = await Promise.all([
        supabase.from('admin_kv').select('value').eq('key', kvKey).maybeSingle(),
        get('/api/admin/new-leads'),
        get('/api/admin/warm-outreach'),
        get('/api/admin/new-members'),
        supabase.from('trial_watch').select('needs_shiran'),
        // 17.12: אותו מקור כמו רשימת "לעשות היום" (api/admin/tasks) - אחרת הספירה כאן הייתה 0 כשברשימה היו משימות
        get('/api/admin/tasks').then((j) => ({ count: Array.isArray(j?.tasks) ? j.tasks.length : 0 })),
        supabase.from('tasks').select('id', { count: 'exact', head: true }).eq('claude_status', 'needs_shiran').not('status', 'in', '(done,cancelled)'),
        supabase.from('admin_dismissals').select('item_id').or('item_id.like.pushkit-%,item_id.like.updgroup-%'),
        get('/api/admin/ceo-metrics'),
        get('/api/admin/dor-followups'),
      ]);
      // התחיל תשלום ולא שילם (שירן 13.12: "קיבלתי התראה ולא מצאתי איפה זה") - 48 השעות האחרונות
      const { data: abandonRows } = await supabase.from('payment_attempts').select('name, phone_normalized, source, outcome, created_at')
        .in('outcome', ['notified', 'unidentified']).gte('created_at', new Date(Date.now() - 2 * 864e5).toISOString()).order('created_at', { ascending: false });
      // רשימת הסווינג של השבוע (סוכן הסווינג, חמישי בלילה → משימה לשישי)
      const { data: swingT } = await supabase.from('ceo_tasks').select('id, note, done_at').eq('source', 'swing').is('deleted_at', null).lte('due_date', today).gte('due_date', new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10)).order('due_date', { ascending: false }).limit(1);
      try { setChecked(JSON.parse(kv.data?.value || '[]')); } catch { setChecked([]); }

      const list: Item[] = [];
      const leads = (leadsJ?.leads || []) as { step: number }[];
      const firstN = leads.filter((l) => l.step === 1 || l.step === 6).length;
      const followN = leads.length - firstN;
      const groupN = (leadsJ?.onPushLeads || []).length;
      const membersN = (membersJ?.members || []).filter((m: { welcomeSentAt: string | null; groupAdded: boolean; groupInvitedAt: string | null; stage: string }) => m.stage === 'nudge' || !m.welcomeSentAt || (!m.groupAdded && !m.groupInvitedAt)).length;
      const trialN = (trialJ.data || []).filter((t: { needs_shiran: boolean }) => t.needs_shiran).length;
      const sentToday = warmJ?.sentToday || 0;
      const warmLeft = warmJ?.people ? Math.min(warmJ.people.length, Math.max(0, 20 - sentToday)) : null;

      // שירן 16.12: הערוץ הוא המקום שבו כולם נמצאים - כל בוקר להעביר אליו את עדכון השוק מלוח המודעות (היא מעתיקה ומפרסמת בעצמה)
      if (new Date().getDay() !== 6) list.push({ key: 'channel', label: 'הערוץ: עדכון הבוקר, פוסט צהריים ו-3-4 סטוריז', detail: 'הכול מוכן בעמוד הערוץ: עדכון הבוקר להעתקה, סטוריז עם תמונה וכיתוב, שורות לעסקה חדשה וללייב, ועדכון מספר העוקבים', href: '/admin/channel', count: null, autoDone: false });
      list.push({ key: 'requests', label: 'בקשות מהצוות שמחכות לך', detail: 'אישור, תיקון או "לא צריך"', href: '#command-inbox', count: reqT.count ?? 0, autoDone: (reqT.count ?? 0) === 0 });
      list.push({ key: 'trial', label: 'מנויי ₪1 שצריכים אותך', detail: 'ווטסאפ אישי לפני החיוב הראשון - בכרטיס "החודש הראשון ב-₪1"', href: '/admin/trials', count: trialN, autoDone: trialN === 0 });
      const dorN = (dorJ?.conversations || []).length;
      if (!leadsJ?.groupOnly) list.push({ key: 'dor', label: 'מי שדיבר עם דור', detail: 'מה קרה בשיחה + פתיח מוכן לווטסאפ - בכרטיס "דיברו עם דור"', href: '#dor-followups', count: dorJ ? dorN : null, autoDone: dorJ ? dorN === 0 : false });
      {
        const ab = (abandonRows || []) as { name: string | null; phone_normalized: string | null; source: string | null; outcome: string; created_at: string }[];
        const known = ab.filter((a) => a.outcome === 'notified' && (a.name || a.phone_normalized));
        const unknown = ab.length - known.length;
        const t = (iso: string) => new Date(iso).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
        const parts = known.map((a) => `${a.name || 'בלי שם'}${a.phone_normalized ? ` 0${a.phone_normalized}` : ''} (${t(a.created_at)})`);
        if (unknown) parts.push(`${unknown} לא מזוהים - הגיעו מסוף טופס הפייסבוק ולא השאירו פרטים באתר, אין למי לפנות`);
        if (ab.length) list.push({ key: 'abandoned', label: 'התחילו תשלום ולא סיימו', detail: parts.join(' · '), href: known.length ? '/admin/new-leads#leads' : '#', count: known.length, autoDone: known.length === 0 });
      }
      list.push({ key: 'members', label: 'מנויים חדשים לקבל בברכה', detail: 'הודעת פתיחה (כניסה לאתר + התראות + הערוץ)', href: '/admin/new-leads#new-members', count: membersJ ? membersN : null, autoDone: membersJ ? membersN === 0 : false });
      if (leadsJ?.groupOnly) {
        // שירן 13.12: קבוצה בלבד - בלי הודעות פרטיות ראשונות. רק לעדכן במאנדיי מי הצטרף לקבוצה / לא רלוונטי
        list.push({ key: 'leads_sort', label: 'לידים חדשים - הודעה ראשונה אחת', detail: 'הודעה אחת בפרטי עם לינק לערוץ ולאתר (מוכנה בכרטיס), ואז "✓ סיימתי איתו". לא רלוונטי - "לא רלוונטי"', href: '/admin/new-leads#leads', count: leads.length, autoDone: leads.length === 0 });
      } else {
        list.push({ key: 'leads_first', label: 'לידים חדשים - הודעה ראשונה', detail: 'הגיעו ועוד לא קיבלו ממך ווטסאפ', href: '/admin/new-leads#leads', count: leadsJ ? firstN : null, autoDone: leadsJ ? firstN === 0 : false });
        list.push({ key: 'leads_follow', label: 'לידים שכבר כתבת להם - הודעה נוספת', detail: 'לא ענו להודעה הקודמת, ועברו כמה ימים - הגיע הזמן להודעה הבאה ברצף (הנוסח מוכן)', href: '/admin/new-leads#leads', count: leadsJ ? followN : null, autoDone: leadsJ ? followN === 0 : false });
        list.push({ key: 'group', label: 'לידים שהפעילו התראות', detail: 'הפעילו התראות באתר - מסמנים "✓ סיימתי איתו"', href: '/admin/new-leads#on-push', count: leadsJ ? groupN : null, autoDone: leadsJ ? groupN === 0 : false });
        if (warmJ && !warmJ.offerOver) list.push({ key: 'warm', label: `פנייה אישית למי שמכיר אותך - ${sentToday}/20 היום`, detail: 'הזמנה אישית לערוץ ולהתראות באתר, בלי מכירה - הרשימה בתחתית עמוד הלידים', href: '/admin/new-leads#warm', count: warmLeft, autoDone: warmLeft === 0 });
      }
      if (today <= PUSH_CAMPAIGN_END) {
        const sent = new Set((pushKit.data || []).filter((d: { item_id: string }) => d.item_id.startsWith('pushkit-')).map((d: { item_id: string }) => d.item_id.replace('pushkit-', '')));
        const due = Object.entries(PUSH_MSG_DATE).filter(([id, d]) => d <= today && !sent.has(id)).map(([id]) => id);
        const g = (metrics?.goals || []).find((x: { key: string }) => x.key === 'lead_push');
        const cur = typeof g?.current === 'number' ? g.current : null;
        list.push({ key: 'push', label: `קבוצת מדברים עסקאות - ₪1 או התראות${cur !== null ? ` (${cur}/${PUSH_GOAL})` : ''}`, detail: due.length ? `הודעה ${due.map((id) => id.slice(1)).join(', ')} לקבוצה עוד לא סומנה כנשלחה` : 'ההודעות לקבוצה עד היום נשלחו', href: '/admin/push-campaign', count: due.length, autoDone: due.length === 0 });
      }
      {
        // קבוצת העדכונים הישנה - הודעה מופיעה כאן מהיום שלה עד שמסמנים "✓ נשלח" (app/admin/updates-group)
        const sentU = new Set((pushKit.data || []).filter((d: { item_id: string }) => d.item_id.startsWith('updgroup-')).map((d: { item_id: string }) => d.item_id.replace('updgroup-', '')));
        const dueU = Object.entries(UPD_MSG_DATE).filter(([id, d]) => d <= today && !sentU.has(id)).map(([id]) => id);
        if (dueU.length || Object.values(UPD_MSG_DATE).some((d) => d >= today)) {
          list.push({ key: 'updgroup', label: 'קבוצת העדכונים - הודעה מוכנה (ערוץ, מסלול הסוחר, מפגש פתוח)', detail: dueU.length ? `הודעה ${dueU.map((id) => Object.keys(UPD_MSG_DATE).indexOf(id) + 1).join(', ')} מחכה לשליחה` : 'ההודעות עד היום נשלחו', href: '/admin/updates-group', count: dueU.length, autoDone: dueU.length === 0 });
        }
      }
      {
        // 16.12: הזמנות לערוץ - 2 מנות (60 איש) ביום, כדי לא להיחסם בווטסאפ. נסגר לבד כשמגיעים ל-60 היום
        const dayStart = new Date(`${today}T00:00:00+02:00`).toISOString();
        const [{ count: invToday }, { count: invLeft }] = await Promise.all([
          supabase.from('channel_invites').select('pos', { count: 'exact', head: true }).gte('sent_at', dayStart),
          supabase.from('channel_invites').select('pos', { count: 'exact', head: true }).is('sent_at', null),
        ]);
        if ((invLeft ?? 0) > 0) {
          const doneToday = invToday ?? 0;
          list.push({ key: 'invites', label: `הזמנות לערוץ - ${doneToday}/60 היום`, detail: `2 מנות של 30 ביום, ואם ווטסאפ מזהיר - עוצרים. נשארו ${invLeft} ברשימה`, href: '/admin/channel-invites', count: Math.max(0, 60 - doneToday), autoDone: doneToday >= 60 });
        }
      }
      if (swingT && swingT.length) {
        const st = swingT[0] as { note: string | null; done_at: string | null };
        const url = st.note?.match(/https:\/\/claude\.ai\/artifact\/\S+/)?.[0] || 'https://claude.ai/artifact/HkiRVtXLWr1qPivpwk51ZC';
        list.push({ key: 'swing', label: 'רשימת הסווינג של השבוע - לעבור לפני הפתיחה', detail: (st.note || '').split('\n')[0].slice(0, 140), href: url, count: st.done_at ? 0 : 1, autoDone: !!st.done_at });
      }
      list.push({ key: 'today_tasks', label: 'משימות "לעשות היום"', detail: 'כל מה שנקבע להיום או באיחור - עם ווטסאפ מוכן', href: '#today-tasks', count: ceoT.count ?? 0, autoDone: (ceoT.count ?? 0) === 0 });
      setItems(list);
    })();
  }, [kvKey]);

  async function toggle(key: string) {
    const next = checked.includes(key) ? checked.filter((k) => k !== key) : [...checked, key];
    setChecked(next);
    await supabase.from('admin_kv').upsert({ key: kvKey, value: JSON.stringify(next), updated_at: new Date().toISOString() });
  }

  // 17.12: מספר המשימות הפתוחות - לריבוע "משימות היום" בלוח הראשי
  // eslint-disable-next-line react-hooks/rules-of-hooks
  useEffect(() => {
    if (!items || !onCount) return;
    onCount(items.filter((i) => !checked.includes(i.key) && !(i.autoDone && !checked.includes(i.key))).length);
  }, [items, checked, onCount]);
  if (!items || hidden) return null;
  // וי = רק מה שהיא סימנה, או מה שהיה בו משהו היום והתרוקן. שורה שאין בה כלום כרגע = "אין כרגע" (לא וי) - שירן 8.12
  const isDone = (it: Item) => checked.includes(it.key);
  const isEmpty = (it: Item) => it.autoDone && !checked.includes(it.key);
  const active = items.filter((i) => !isEmpty(i));
  const doneN = active.filter(isDone).length;
  const ordered = [...items.filter((i) => !isDone(i) && !isEmpty(i)), ...items.filter(isDone), ...items.filter(isEmpty)];

  return (
    <div style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 14, marginBottom: 16, overflow: 'hidden' }}>
      <div style={{ padding: '14px 16px 10px', display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 17, fontWeight: 800 }}>הצ&apos;קליסט של היום</div>
        <div style={{ fontSize: 13.5, fontWeight: 700, color: doneN === items.length ? ceo.success : ceo.textSecondary }}>{doneN === active.length ? 'הכול בוצע - יום מעולה ✓' : `${doneN} מתוך ${active.length} בוצעו`}</div>
      </div>
      <div style={{ height: 4, background: ceo.borderSoft }}><div style={{ width: `${active.length ? Math.round((doneN / active.length) * 100) : 100}%`, height: '100%', background: ceo.success }} /></div>
      {ordered.map((it, i) => {
        const done = isDone(it);
        const empty = isEmpty(it);
        const inner = (
          <>
            <div style={{ fontSize: 14.5, fontWeight: 700, textDecoration: done ? 'line-through' : 'none', color: done || empty ? ceo.textTertiary : 'inherit' }}>
              {it.label}{!done && it.count !== null && it.count > 0 && <span style={{ marginInlineStart: 8, fontSize: 12.5, borderRadius: 999, padding: '1px 9px', background: ceo.accentSoft, color: ceo.accent }}>{it.count}</span>}
            </div>
            {empty ? <div style={{ fontSize: 12.5, color: ceo.textTertiary, marginTop: 1 }}>אין כרגע מה לעשות כאן</div> : !done && <div style={{ fontSize: 12.5, color: ceo.textSecondary, marginTop: 1 }}>{it.detail}</div>}
          </>
        );
        return (
          <div key={it.key} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', borderTop: i ? `1px solid ${ceo.borderSoft}` : 'none' }}>
            <button onClick={() => !empty && toggle(it.key)} aria-label={done ? 'בוצע' : 'לסמן בוצע'} title={empty ? 'אין כרגע מה לעשות כאן' : done ? 'לבטל סימון' : 'לסמן בוצע'}
              style={{ width: 26, height: 26, flexShrink: 0, borderRadius: 8, border: `2px ${empty ? 'dashed' : 'solid'} ${done ? ceo.success : ceo.border}`, background: done ? ceo.success : 'transparent', color: empty ? ceo.textTertiary : '#fff', fontSize: 15, fontWeight: 800, cursor: empty ? 'default' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}>
              {done ? '✓' : empty ? '–' : ''}
            </button>
            {it.href.startsWith('http')
              ? <a href={it.href} target="_blank" rel="noopener noreferrer" style={{ flex: 1, minWidth: 0, textDecoration: 'none', color: 'inherit' }}>{inner}</a>
              : it.href.startsWith('#')
              ? <a href={it.href} style={{ flex: 1, minWidth: 0, textDecoration: 'none', color: 'inherit' }}>{inner}</a>
              : <Link href={it.href} style={{ flex: 1, minWidth: 0, textDecoration: 'none', color: 'inherit' }}>{inner}</Link>}
            {!done && !empty && it.href.startsWith('http') && <a href={it.href} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13, color: ceo.accent, fontWeight: 700, textDecoration: 'none', flexShrink: 0 }}>לפתוח ←</a>}
            {!done && !empty && !it.href.startsWith('http') && <Link href={it.href.startsWith("#") ? `/admin/today${it.href}` : it.href} style={{ fontSize: 13, color: ceo.accent, fontWeight: 700, textDecoration: 'none', flexShrink: 0 }}>לטפל ←</Link>}
          </div>
        );
      })}
    </div>
  );
}
