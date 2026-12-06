'use client';

// לידים חדשים (שירן 6.12): כל ליד בקבוצת "לידים חדשים" במאנדיי מופיע כאן עם הודעה מוכנה לפי מה שענה בטופס.
// "💬 לפתוח ווטסאפ" פותח את הצ'אט שלו עם ההודעה כבר כתובה - שירן לוחצת "שלח" בעצמה (שום דבר לא מחובר
// לווטסאפ). אחרי השליחה "✓ נשלח" מעדכן במאנדיי את הסטטוס ואת "שלחתי ווטסאפ", והליד נעלם עד ההודעה הבאה.
// שירן 6.12: כל עוד הליד בקבוצת "לידים חדשים" (לא ענה ולא הועבר) - ממשיך לקבל הודעות: המשך אחרי יומיים,
// תזכורת אחרי 3 ימים, ואז פעם בשבוע. הלוח לא מעביר קבוצות במאנדיי. הסר / מנוי / כפול / ניסיון - לא מופיעים.
import { useEffect, useState } from 'react';
import CeoShell from '@/components/admin/ceo/CeoShell';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';

type Lead = {
  id: string; name: string; firstName: string; phone: string; createdAt: string; status: string;
  answer: string; campaign: string; stage: 'first' | 'followup' | 'reminder' | 'weekly'; touches: number; kind: 'has_portfolio' | 'starting' | 'improving' | 'abandoned_payment' | 'generic'; lastTouch: string | null;
};

const LINK = (src: string) => `https://shirandimor.com/subscribe?src=${src}`;

// כל הנוסחים בלי לוכסנים: "השארת", "כתבת", "לך" - זהים לגבר ולאישה
function message(l: Lead): string {
  const hi = l.firstName ? `היי ${l.firstName} 🙂` : 'היי 🙂';
  if (l.stage === 'reminder') {
    return `${hi}
שירן כאן. רק תזכורת קטנה: ההטבה של חודש ראשון ב-₪1 נגמרת ב-31.12.

אם משהו עוצר - שאלה, זמן, או שלא בטוחים שזה מתאים - אשמח לשמוע, בלי שום לחץ.

${LINK('wa_newlead3')}`;
  }
  if (l.stage === 'weekly') {
    return `${hi}
מה שלומך? רציתי לבדוק אם עדיין רלוונטי לך ללמוד לסחור בצורה מסודרת.

השבוע בקהילה: עסקאות בזמן אמת עם כניסה, סטופ ויעד, ולייבים פעמיים בשבוע.
${LINK('wa_newlead4')}

ואם זה לא בשבילך עכשיו - תגידו לי, ואפסיק לכתוב 🙏`;
  }
  if (l.stage === 'followup') {
    return `${hi}
רק מוודאת שההודעה שלי הגיעה - הספקת להציץ?

אם יש שאלה לפני שמצטרפים, אני כאן. ואם עכשיו זה לא הזמן - הכול בסדר, רק תגידו לי.

החודש הראשון ב-₪1 בתוקף עד 31.12, וביטול בהודעה אחת:
${LINK('wa_newlead2')}`;
  }
  const open = `${hi}
כאן שירן דימור, ראיתי שהשארת פרטים.`;
  const close = `החודש הראשון בקהילה ב-₪1 (עד 31.12), בלי התחייבות:
${LINK('wa_newlead')}

יש שאלה? אפשר לכתוב לי כאן`;
  switch (l.kind) {
    case 'has_portfolio':
      return `${open}
כתבת שיש לך תיק, אבל עוד חסר הביטחון לנהל אותו - בדיוק בשביל זה הקהילה קיימת.
את העסקאות שלי רואים בזמן אמת: למה אני נכנסת, איפה שמה סטופ ומתי יוצאת. כולל ההפסדים.

${close}`;
    case 'improving':
      return `${open}
כתבת שכבר יש לך ניסיון ורוצים להשתפר - הכי הרבה לומדים מלראות תהליך אמיתי.
בקהילה רואים כל עסקה שלי בזמן אמת, עם כניסה, סטופ ויעד, ופעמיים בשבוע סוחרים איתי בלייב.

${close}`;
    case 'starting':
      return `${open}
כתבת שעוד אין לך תיק ורוצים להבין איך מתחילים נכון - זו בדיוק הנקודה להתחיל ממנה, לאט ובלי לשרוף כסף.
בקהילה יש מסלול קצר שמתחיל מאפס, לייבים פעמיים בשבוע, ואת העסקאות שלי בזמן אמת.

${close}`;
    case 'abandoned_payment':
      return `${hi}
כאן שירן דימור. ראיתי שהתחלת להירשם וזה לא הסתיים - נתקעת במשהו?

אם זה ה"הוראת קבע" שכתובה בדף התשלום: זה פשוט המנוי החודשי, ואפשר לבטל בהודעה אחת לפני החיוב הבא.

הקישור להשלמה (חודש ראשון ב-₪1, עד 31.12):
${LINK('wa_abandoned')}`;
    default:
      return `${open}
בקהילה רואים את העסקאות שלי בזמן אמת - כניסה, סטופ ויעד, כולל ההפסדים - ופעמיים בשבוע סוחרים איתי בלייב.

${close}`;
  }
}

function ago(iso: string) {
  const h = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 3600e3));
  if (h < 1) return 'לפני פחות משעה';
  if (h < 24) return `לפני ${h} שעות`;
  const d = Math.round(h / 24);
  return d === 1 ? 'אתמול' : `לפני ${d} ימים`;
}

const KIND_LABEL: Record<Lead['kind'], string> = {
  has_portfolio: 'יש תיק, חסר ביטחון', improving: 'כבר סוחר, רוצה להשתפר', starting: 'מתחיל מאפס',
  abandoned_payment: 'התחיל תשלום ולא סיים', generic: 'בלי תשובה בטופס',
};

export default function NewLeadsPage() {
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const [err, setErr] = useState('');
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);

  async function token() {
    const { data: { session } } = await supabase.auth.getSession();
    return session?.access_token || '';
  }

  async function load() {
    setErr('');
    const res = await fetch('/api/admin/new-leads', { headers: { Authorization: `Bearer ${await token()}` }, cache: 'no-store' }).catch(() => null);
    const j = res ? await res.json().catch(() => null) : null;
    if (!res?.ok) { setErr(j?.error || 'לא הצלחנו לטעון את הלידים'); setLeads([]); return; }
    setLeads(j.leads || []);
  }
  useEffect(() => { load(); }, []);

  async function mark(l: Lead, stage: Lead['stage'] | 'remove') {
    setBusy(l.id);
    const res = await fetch('/api/admin/new-leads', {
      method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId: l.id, stage }),
    }).catch(() => null);
    setBusy(null);
    setConfirmRemove(null);
    if (!res?.ok) { setErr('העדכון במאנדיי לא הצליח - כדאי לנסות שוב'); return; }
    setLeads((cur) => (cur || []).filter((x) => x.id !== l.id));
  }

  const first = (leads || []).filter((l) => l.stage === 'first');
  const follow = (leads || []).filter((l) => l.stage === 'followup');
  const remind = (leads || []).filter((l) => l.stage === 'reminder');
  const weekly = (leads || []).filter((l) => l.stage === 'weekly');
  const btn = (bg: string, color: string, border?: string): React.CSSProperties => ({ background: bg, color, border: border ? `1px solid ${border}` : 'none', borderRadius: 10, padding: '10px 14px', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'none', display: 'inline-block' });

  function card(l: Lead) {
    const txt = edits[l.id] ?? message(l);
    const wa = `https://wa.me/${l.phone}?text=${encodeURIComponent(txt)}`;
    return (
      <div key={l.id} style={{ background: ceo.surface, border: `1px solid ${opened[l.id] ? ceo.accent : ceo.border}`, borderRadius: 14, padding: '16px 18px', marginBottom: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'baseline' }}>
          <div style={{ fontSize: 17, fontWeight: 800 }}>{l.name}</div>
          <div style={{ fontSize: 12.5, color: ceo.textTertiary }}>{l.touches > 0 ? `${l.touches === 3 ? '3+ הודעות' : l.touches === 1 ? 'הודעה אחת' : '2 הודעות'} · האחרונה ${l.lastTouch ? ago(l.lastTouch) : ''} · השאיר פרטים ${ago(l.createdAt)}` : `השאיר פרטים ${ago(l.createdAt)}`}</div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '6px 0 10px' }}>
          <span style={{ fontSize: 12, fontWeight: 700, background: ceo.accentSoft, color: ceo.accent, borderRadius: 999, padding: '3px 10px' }}>{KIND_LABEL[l.kind]}</span>
          {l.campaign && <span style={{ fontSize: 12, background: ceo.surfaceRaised, color: ceo.textSecondary, borderRadius: 999, padding: '3px 10px' }}>{l.campaign}</span>}
        </div>
        {l.answer && <div style={{ fontSize: 13, color: ceo.textSecondary, marginBottom: 10, lineHeight: 1.6 }}>ענה בטופס: {l.answer}</div>}
        <textarea value={txt} onChange={(e) => setEdits((m) => ({ ...m, [l.id]: e.target.value }))} rows={Math.min(12, txt.split('\n').length + 1)}
          style={{ width: '100%', resize: 'vertical', fontFamily: 'inherit', fontSize: 14, lineHeight: 1.6, background: ceo.bg, border: `1px solid ${ceo.borderSoft}`, borderRadius: 10, padding: '10px 12px', direction: 'rtl', color: 'inherit', boxSizing: 'border-box' }} />
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
          <a href={wa} target="_blank" rel="noreferrer" onClick={() => setOpened((m) => ({ ...m, [l.id]: true }))} style={btn('#25D366', '#fff')}>💬 לפתוח ווטסאפ עם ההודעה</a>
          <button disabled={busy === l.id} onClick={() => mark(l, l.stage)} style={btn(opened[l.id] ? ceo.accent : 'transparent', opened[l.id] ? '#fff' : ceo.textSecondary, opened[l.id] ? undefined : ceo.border)}>{busy === l.id ? 'מעדכן…' : '✓ נשלח'}</button>
          {confirmRemove === l.id ? (
            <>
              <button onClick={() => mark(l, 'remove')} style={btn(ceo.dangerBg, ceo.danger)}>כן, להעביר להסר</button>
              <button onClick={() => setConfirmRemove(null)} style={btn('transparent', ceo.textTertiary)}>ביטול</button>
            </>
          ) : (
            <button onClick={() => setConfirmRemove(l.id)} style={btn('transparent', ceo.textTertiary)}>🚫 לא לפנות שוב</button>
          )}
        </div>
      </div>
    );
  }

  return (
    <CeoShell title="📲 לידים חדשים" subtitle="מי שהשאיר פרטים ועוד לא שמע ממך - עם הודעה מוכנה לפי מה שענה. רוב מי שמשלם מחליט ב-1-3 הימים הראשונים">
      <div style={{ fontSize: 13.5, color: ceo.textSecondary, lineHeight: 1.7, margin: '0 2px 14px' }}>
        לוחצים &quot;💬 לפתוח ווטסאפ&quot; - הצ&apos;אט נפתח עם ההודעה כבר כתובה, ושולחים. אחר כך &quot;✓ נשלח&quot; - הסטטוס מתעדכן במאנדיי והליד מחכה בצד עד ההודעה הבאה.
        כל עוד הליד בקבוצת &quot;לידים חדשים&quot; הוא חוזר לכאן: המשך אחרי יומיים, תזכורת אחרי 3 ימים, ואז פעם בשבוע. שום ליד לא זז קבוצה במאנדיי - רק את מעבירה. אפשר לשנות כל הודעה לפני השליחה.
      </div>
      {err && <div style={{ background: ceo.dangerBg, color: ceo.danger, borderRadius: 10, padding: '10px 14px', marginBottom: 12, fontSize: 14 }}>{err} <button onClick={load} style={{ background: 'none', border: 'none', color: 'inherit', textDecoration: 'underline', cursor: 'pointer', fontFamily: 'inherit' }}>לנסות שוב</button></div>}
      {leads === null ? (
        <div style={{ color: ceo.textTertiary, fontSize: 14 }}>טוען את הלידים ממאנדיי…</div>
      ) : leads.length === 0 && !err ? (
        <div style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 14, padding: '22px', textAlign: 'center', color: ceo.textSecondary }}>אין כרגע לידים שמחכים להודעה 🎉</div>
      ) : (
        <>
          {first.length > 0 && <h2 style={{ fontSize: 16, margin: '6px 2px 10px' }}>הודעה ראשונה ({first.length})</h2>}
          {first.map(card)}
          {follow.length > 0 && <h2 style={{ fontSize: 16, margin: '18px 2px 10px' }}>הודעת המשך - עברו יומיים מההודעה הראשונה ({follow.length})</h2>}
          {follow.map(card)}
          {remind.length > 0 && <h2 style={{ fontSize: 16, margin: '18px 2px 10px' }}>תזכורת - עברו 3 ימים מההמשך ({remind.length})</h2>}
          {remind.map(card)}
          {weekly.length > 0 && <h2 style={{ fontSize: 16, margin: '18px 2px 10px' }}>הודעה שבועית - עדיין בלידים חדשים ({weekly.length})</h2>}
          {weekly.map(card)}
        </>
      )}
    </CeoShell>
  );
}
