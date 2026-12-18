'use client';

// לידים חדשים (שירן 6.12): כל ליד בקבוצת "לידים חדשים" במאנדיי מופיע כאן עם ההודעה הבאה שלו, כתובה מראש.
// "💬 לפתוח ווטסאפ" פותח את הצ'אט עם ההודעה - שירן לוחצת "שלח" בעצמה (שום דבר לא מחובר לווטסאפ).
// הסדרה (ר' lib/newLeads.ts) - צפופה, כי ליד שמתקרר קשה להזיז, וכל הודעה מבקשת דבר אחד בלבד:
//   1 מיד: שיענו + הקבוצה החינמית · 2 אחרי יום: התראות בחינם · 3 אחרי יומיים: ₪1 עד 31.12
//   4 אחרי 3 ימים: התיק השקוף · 5 כל 5 ימים: "עדיין רלוונטי?" עם אפשרות לבקש שאפסיק
// "✓ נשלח" מסמן את ההודעה (סטטוס + "שלחתי ווטסאפ" במאנדיי), "💬 ענה לי" מוציא מהסדרה (הלוח לא קורא
// ווטסאפ - רק שירן יודעת מי ענה), "🚫 לא לפנות שוב" = הסר. הלוח לא מעביר קבוצות במאנדיי.
import { useEffect, useState } from 'react';
import CeoShell from '@/components/admin/ceo/CeoShell';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';
import WarmOutreach from '@/components/admin/WarmOutreach';
import NewMembers from '@/components/admin/NewMembers';
import { WA_INTRO } from '@/lib/waIntro';

type Kind = 'has_portfolio' | 'starting' | 'improving' | 'abandoned_payment' | 'generic';
type Lead = {
  id: string; name: string; firstName: string; phone: string; createdAt: string; status: string;
  answer: string; campaign: string; step: 1 | 2 | 3 | 4 | 5 | 6 | 9; touches: number; kind: Kind; lastTouch: string | null;
  onPush?: boolean; startedPay?: boolean;
};

// הכתובת בלי https:// - ווטסאפ הופך אותה לקישור לבד, וזה נראה נקי יותר. כל קישור מוביל ישר לעמוד הפעולה
// (ההתראות / ההצטרפות / התיק) ולא לדף הבית - צעד אחד פחות; ה-src מראה איזו הודעה הביאה את מי שנרשם.
const SITE = 'shirandimor.com';
// ההטבה נגמרת ב-31.12 - אחרי התאריך המשפט על ₪1 יורד לבד מההודעות
const OFFER_ON = Date.now() < new Date('2027-01-01T00:00:00+02:00').getTime();

// *טקסט* = הדגשה בווטסאפ
const QUESTION: Record<Kind, string> = {
  has_portfolio: 'כתבת שיש לך תיק, אבל עוד חסר הביטחון לנהל אותו.\n\nשאלה קטנה כדי שאדע איך לעזור:\n*מה הכי מבלבל היום - מתי להיכנס, מתי לצאת, או כמה לקנות?*',
  improving: 'כתבת שכבר יש לך ניסיון ורוצים להשתפר.\n\nשאלה קטנה כדי שאדע איך לעזור:\n*איך סוחרים היום - סווינג, תוך-יומי או טווח ארוך? ומה הכי מתסכל בזה?*',
  starting: 'כתבת שרוצים להתחיל נכון.\n\nשאלה קטנה כדי שאדע איך לעזור:\n*מה הכי עוצר היום - שלא ברור מאיפה מתחילים, או הפחד להפסיד?*',
  generic: 'שאלה קטנה כדי שאדע איך לעזור:\n*יש לך כבר תיק השקעות, או שמתחילים מאפס?*',
  abandoned_payment: '',
};

// הודעה 2 = ה-₪1, מחוברת למה שכתבו בטופס (שירן 9.12: מי שקונה מחליט תוך יום-יומיים - ההצעה מגיעה כבר למחרת)
const PAIN: Record<Kind, string> = {
  has_portfolio: 'כתבת שיש לך תיק, אבל חסר הביטחון לנהל אותו.\n\nזה בדיוק מה שרואים אצלי בקהילה: כל עסקה שלי בזמן אמת, *עם כניסה, סטופ ויעד - והסבר למה.* ככה לומדים לנהל תיק מתוך עסקאות אמיתיות, לא מתאוריה.',
  improving: 'כתבת שכבר יש לך ניסיון ורוצים להשתפר.\n\nבקהילה רואים איך אני מנהלת כל עסקה בזמן אמת - *כניסה, סטופ ויעד, וגם מתי אני יוצאת בהפסד ולמה.* בלייבים אפשר להביא עסקאות שלך ולפרק אותן יחד.',
  starting: 'כתבת שרוצים להתחיל נכון.\n\nבקהילה יש *מסלול מסודר מאפס* - 10 תחנות קצרות, מהבסיס ועד העסקה הראשונה - וכל עסקה שלי בזמן אמת, עם כניסה, סטופ ויעד.',
  generic: 'בקהילה רואים כל עסקה שלי *בזמן אמת* - כניסה, סטופ ויעד - יש לייבים, ומסלול מסודר למי שמתחיל.',
  abandoned_payment: '',
};

// הודעה 3 (שירן 8.12): מי שלא ענה פעמיים - המטרה היא שיענה, לא שיקנה. שאלה אחת של כן/לא, מחוברת למה
// שכתב בטופס, בלי לינק (לינק = "פרסומת" ומוריד תשובות), עם סיבה לענות. מי שעונה "כן" מקבל ממנה את הפרטים.
const ASK3: Record<Kind, [string, string]> = {
  has_portfolio: ['עדיין מעניין אותך ללמוד לנהל את התיק שלך בביטחון?', 'למי שיש תיק ולא בטוח מתי לצאת, מתי להוסיף ומה עושים כשמניה יורדת'],
  improving: ['עדיין מעניין אותך לשפר את המסחר שלך?', 'למי שכבר סוחר ורוצה יותר עקביות'],
  starting: ['עדיין מעניין אותך להתחיל לסחור בצורה מסודרת?', 'למי שמתחיל מאפס ורוצה להתחיל נכון'],
  generic: ['עדיין מעניין אותך ללמוד לסחור בצורה מסודרת?', 'למצב שלך'],
  abandoned_payment: ['', ''],
};

// שירן 7-8.12: בלי "כאן שירן" - לא אישי. פותחים כמו הודעה לחבר.
// כל הנוסחים בלי לוכסנים ("השארת", "כתבת", "לך" - זהים לגבר ולאישה), לינק אחד בכל הודעה, בשורה משלו,
// רווח בין פסקאות והדגשה רק על מה שחשוב. בלי אימוג'י: בחלק מהטלפונים הם מגיעים דרך wa.me כסימן שאלה (שירן 6.12)
function message(l: Lead): string {
  const body = messageBody(l);
  // שורת ההיכרות רק בהודעה הראשונה (שירן 8.12) - מי שכבר קיבל הודעה ממני יודע מי אני
  if (!body || l.touches > 0) return body;
  const nl = body.indexOf('\n');
  return nl < 0 ? body : `${body.slice(0, nl)}\n${WA_INTRO}${body.slice(nl)}`;
}

// שירן 15.12: הקבוצה נסגרה. לליד חדש הודעה אחת בפרטי - שידע מי היא ומה זה - עם לינק לערוץ הווטסאפ שלה
// (לינק בלבד, היא שולחת בעצמה) ולינק לאתר. משם הכול דרך האתר והערוץ, בלי הודעות המשך בפרטי.
function groupFirstMessage(l: Lead): string {
  const hi = l.firstName ? `היי ${l.firstName}, מה שלומך?` : 'היי, מה שלומך?';
  return `${hi}
${WA_INTRO}
ראיתי שהשארת אצלי פרטים, אז רציתי לכתוב לך אישית.

כל מה שאני עושה קורה באתר שלי - העסקאות, הלייבים והשיעורים. ויש לי גם ערוץ ווטסאפ שבו אני משתפת מה קורה בשוק, מוזמנים להצטרף (ובערוץ ללחוץ על הפעמון 🔔, אחרת העדכונים מגיעים בשקט):

https://whatsapp.com/channel/0029Vb9nCc7FSAt9uD2RZN21

ובינתיים מתנה קטנה: *מסלול הסוחר שלי* - 10 תחנות קצרות, מהבסיס ועד העסקה הראשונה.
ואם רוצים - גם הודעה ממני ברגע שאני נכנסת לעסקה (איזו מניה - רואים במנוי). הכול בחינם, כאן:

${SITE}/alerts?src=wa1`;
}

function messageBody(l: Lead): string {
  const hi0 = l.firstName ? `היי ${l.firstName},` : 'היי,';
  switch (l.step) {
    case 6:
      return `${hi0}${l.touches === 0 ? ' מה שלומך?' : ''}
ראיתי שהתחלת להירשם וזה לא הסתיים - *נתקעת במשהו?*

אם זה ה"הוראת קבע" שכתובה בדף התשלום: זה פשוט המנוי החודשי, *ואפשר לבטל בהודעה אחת* לפני החיוב הבא.

הקישור להשלמה${OFFER_ON ? ' (*חודש ראשון ב-₪1*, עד 31.12)' : ''}:

${SITE}/subscribe?src=wa6`;
    case 9:
      return '';
    // שירן 9.12: הסדר החדש - המטרה היא האתר (התראות חינם ← ₪1), לא קבוצת הווטסאפ (לקבוצה שירן מצרפת לבד).
    // 1 באותו יום: שאלה אישית + לינק אחד לאתר. 2 למחרת: ה-₪1. 3: שאלת כן/לא בלי לינק. 4: התיק השקוף. 5: שבועי.
    case 1:
      return `${hi0} מה שלומך?
ראיתי שהשארת אצלי פרטים, אז רציתי לכתוב לך אישית.

${QUESTION[l.kind]}

ובינתיים מתנה קטנה: *מסלול הסוחר שלי* - 10 תחנות קצרות, מהבסיס ועד העסקה הראשונה. בחינם, נפתח כאן:

${SITE}/alerts?src=wa1`;
    case 2:
      return `${hi0}
${PAIN[l.kind]}

${OFFER_ON ? '*עד 31.12 החודש הראשון עולה ₪1* - מספיק כדי לראות מבפנים אם זה מתאים, ואפשר לבטל בהודעה אחת:' : 'הכול מחכה שם, ואפשר לבטל בהודעה אחת:'}

${SITE}/subscribe?src=wa2`;
    case 3:
      return `${hi0}
שאלה קצרה, אפשר לענות במילה אחת:
*${ASK3[l.kind][0]}*

אם כן - אשלח לך משהו קצר שמתאים בדיוק ${ASK3[l.kind][1]}.`;
    case 4:
      return `${hi0}
אצלי הכול שקוף, *כולל ההפסדים.*

כאן התיק האמיתי שלי, עסקה אחרי עסקה:

${SITE}/portfolio?src=wa4

${OFFER_ON ? 'ואם בא לך להצטרף - משם זה *חודש ראשון ב-₪1*, עד 31.12.' : 'ואם בא לך להצטרף - הכול מחכה שם.'}`;
    default:
      return `${hi0}
מה שלומך?
רציתי לבדוק אם *עדיין רלוונטי לך ללמוד לסחור בצורה מסודרת.*

אם כן - אני כאן לכל שאלה${OFFER_ON ? ', וההטבה של ₪1 עדיין בתוקף עד 31.12' : ''}:

${SITE}/subscribe?src=wa5

ואם זה לא בשבילך עכשיו - תגידו לי, ואפסיק לכתוב.`;
  }
}

const STEP_TITLE: Record<number, string> = {
  1: 'הודעה ראשונה - באותו יום: שאלה אישית + התראות בחינם באתר',
  2: 'הודעה 2, למחרת - חודש ב-₪1',
  3: 'הודעה 3 - שאלת כן/לא שגורמת לענות',
  4: 'הודעה 4, 3 ימים אחרי - התיק השקוף',
  5: 'בדיקה שבועית - עדיין רלוונטי?',
  6: '🔥 התחילו לשלם ולא סיימו - הכי חמים, לשלוח עכשיו',
  9: 'חודש בלי תשובה - להחליט: להעביר לקבוצת עדכונים או להסיר',
};
// הסדר בעמוד: קודם מי שנתקע בתשלום, אחר כך הודעה ראשונה, וכן הלאה; "להחליט" בסוף
const STEP_ORDER = [6, 1, 2, 3, 4, 5, 9];

function ago(iso: string) {
  const h = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 3600e3));
  if (h < 1) return 'לפני פחות משעה';
  if (h < 24) return `לפני ${h} שעות`;
  const d = Math.round(h / 24);
  return d === 1 ? 'אתמול' : `לפני ${d} ימים`;
}

const KIND_LABEL: Record<Kind, string> = {
  has_portfolio: 'יש תיק, חסר ביטחון', improving: 'כבר סוחר, רוצה להשתפר', starting: 'מתחיל מאפס',
  abandoned_payment: 'התחיל תשלום ולא סיים', generic: 'בלי תשובה בטופס',
};

export default function NewLeadsPage() {
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const [onPush, setOnPush] = useState(0);
  const [pushLeads, setPushLeads] = useState<{ id: string; name: string; phone: string }[]>([]);
  const [err, setErr] = useState('');
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [groupOnly, setGroupOnly] = useState(false);
  const [removed, setRemoved] = useState<{ id: string; name: string; at: string }[]>([]);
  const [undo, setUndo] = useState<{ id: string; name: string } | null>(null);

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
    setOnPush(j.onPush || 0);
    setPushLeads(j.onPushLeads || []);
    setGroupOnly(!!j.groupOnly);
    setRemoved(j.removed || []);
  }

  async function restore(id: string, name: string) {
    setBusy(id);
    const res = await fetch('/api/admin/new-leads', {
      method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId: id, action: 'restore' }),
    }).catch(() => null);
    setBusy(null);
    if (!res?.ok) { setErr(`לא הצלחנו להחזיר את ${name} - כדאי לנסות שוב`); return; }
    setUndo(null);
    setLeads(null); load();
  }
  useEffect(() => { load(); }, []);
  useEffect(() => { if (!undo) return; const t = setTimeout(() => setUndo(null), 15000); return () => clearTimeout(t); }, [undo]);

  async function addedToGroup(id: string) {
    setBusy(id);
    const res = await fetch('/api/admin/new-leads', {
      method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId: id, action: 'to_wa_group' }),
    }).catch(() => null);
    setBusy(null);
    if (!res?.ok) { setErr('ההעברה במאנדיי לא הצליחה - כדאי לנסות שוב'); return; }
    setPushLeads((cur) => cur.filter((x) => x.id !== id));
    setOnPush((n) => Math.max(0, n - 1));
  }

  async function act(l: Lead, action: 'sent' | 'replied' | 'remove' | 'to_updates' | 'not_relevant') {
    setBusy(l.id);
    const res = await fetch('/api/admin/new-leads', {
      method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId: l.id, action, step: l.step }),
    }).catch(() => null);
    setBusy(null);
    setConfirmRemove(null);
    if (!res?.ok) { setErr('העדכון במאנדיי לא הצליח - כדאי לנסות שוב'); return; }
    // במצב קבוצה, אחרי ההודעה הראשונה הליד נשאר ברשימה עד שמצרפים אותו לקבוצה
    if (groupOnly && action === 'sent') { setLeads((cur) => (cur || []).map((x) => (x.id === l.id ? { ...x, touches: x.touches + 1, lastTouch: new Date().toISOString() } : x))); return; }
    setLeads((cur) => (cur || []).filter((x) => x.id !== l.id));
    if (action === 'not_relevant') {
      setUndo({ id: l.id, name: l.name });
      setRemoved((cur) => [{ id: l.id, name: l.name, at: new Date().toISOString() }, ...cur.filter((x) => x.id !== l.id)]);
    }
  }

  const btn = (bg: string, color: string, border?: string): React.CSSProperties => ({ background: bg, color, border: border ? `1px solid ${border}` : 'none', borderRadius: 10, padding: '10px 14px', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'none', display: 'inline-block' });

  // מצב קבוצה (שירן 13.12): הודעה ראשונה אחת בפרטי, ואז היא מצרפת לקבוצה - משם הכול דרך הקבוצה והאתר
  function groupCard(l: Lead) {
    return (
      <div key={l.id} style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 14, padding: '14px 18px', marginBottom: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'baseline' }}>
          <div style={{ fontSize: 16, fontWeight: 800 }}>{l.name}</div>
          <div style={{ fontSize: 12.5, color: ceo.textTertiary }}>השאיר פרטים {ago(l.createdAt)}{l.touches > 0 ? ` · קיבל בעבר ${l.touches === 1 ? 'הודעה אחת' : `${l.touches} הודעות`}` : ''}</div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '6px 0 8px' }}>
          <span style={{ fontSize: 12, fontWeight: 700, background: ceo.accentSoft, color: ceo.accent, borderRadius: 999, padding: '3px 10px' }}>{KIND_LABEL[l.kind]}</span>
          {l.onPush && <span style={{ fontSize: 12, fontWeight: 700, background: ceo.successBg, color: ceo.success, borderRadius: 999, padding: '3px 10px' }}>🔔 הפעיל התראות</span>}
          {l.startedPay && <span style={{ fontSize: 12, fontWeight: 700, background: ceo.warningBg, color: ceo.warning, borderRadius: 999, padding: '3px 10px' }}>💳 התחיל תשלום ולא סיים</span>}
        </div>
        {l.answer && <div style={{ fontSize: 13, color: ceo.textSecondary, marginBottom: 10, lineHeight: 1.6 }}>ענה בטופס: {l.answer}</div>}
        {l.touches === 0 && (() => {
          const txt = edits[l.id] ?? groupFirstMessage(l);
          const wa = `https://wa.me/${l.phone}?text=${encodeURIComponent(txt)}`;
          return (
            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>הודעה ראשונה בפרטי (שיידע מי את, עם לינק לערוץ ולאתר):</div>
              <textarea value={txt} onChange={(e) => setEdits((m) => ({ ...m, [l.id]: e.target.value }))} rows={Math.min(12, txt.split('\n').length + 1)}
                style={{ width: '100%', resize: 'vertical', fontFamily: 'inherit', fontSize: 14, lineHeight: 1.6, background: ceo.bg, border: `1px solid ${ceo.borderSoft}`, borderRadius: 10, padding: '10px 12px', direction: 'rtl', color: 'inherit', boxSizing: 'border-box' }} />
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                <a href={wa} target="_blank" rel="noreferrer" onClick={() => setOpened((m) => ({ ...m, [l.id]: true }))} style={btn('#25D366', '#fff')}>💬 לפתוח ווטסאפ עם ההודעה</a>
                <button disabled={busy === l.id} onClick={() => act(l, 'sent')} style={btn(opened[l.id] ? ceo.accent : 'transparent', opened[l.id] ? '#fff' : ceo.textPrimary, opened[l.id] ? undefined : ceo.borderStrong)}>{busy === l.id ? 'מעדכן…' : '✓ שלחתי הודעה ראשונה'}</button>
              </div>
              <div style={{ fontSize: 12, color: ceo.textTertiary, marginTop: 6 }}>שלחת בלי הכפתור, ישר מהווטסאפ? פשוט ללחוץ &quot;✓ שלחתי הודעה ראשונה&quot; - זה מתעדכן גם במאנדיי.</div>
            </div>
          );
        })()}
        {l.touches > 0 && (
          <div style={{ fontSize: 13, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ background: ceo.successBg, color: ceo.success, fontWeight: 700, borderRadius: 999, padding: '3px 10px', fontSize: 12 }}>✓ הודעה ראשונה נשלחה{l.lastTouch ? ` ${ago(l.lastTouch)}` : ''}</span>
            <b>זהו, אפשר לסמן:</b>
          </div>
        )}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button disabled={busy === l.id} onClick={async () => { await addedToGroup(l.id); setLeads((cur) => (cur || []).filter((x) => x.id !== l.id)); }} style={btn(ceo.success, '#fff')}>{busy === l.id ? 'מעדכן…' : '✓ סיימתי איתו'}</button>
          <button disabled={busy === l.id} onClick={() => act(l, 'replied')} style={btn('transparent', ceo.success, ceo.success)}>💬 כתב לי</button>
          <button disabled={busy === l.id} onClick={() => act(l, 'not_relevant')} style={btn('transparent', ceo.textTertiary, ceo.border)}>לא רלוונטי</button>
        </div>
      </div>
    );
  }

  function card(l: Lead) {
    if (l.step === 9) {
      return (
        <div key={l.id} style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 14, padding: '14px 18px', marginBottom: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'baseline' }}>
            <div style={{ fontSize: 16, fontWeight: 800 }}>{l.name}</div>
            <div style={{ fontSize: 12.5, color: ceo.textTertiary }}>{l.touches} הודעות בלי תשובה · השאיר פרטים {ago(l.createdAt)}</div>
          </div>
          <div style={{ fontSize: 13, color: ceo.textSecondary, margin: '6px 0 10px' }}>כאן מפסיקים לכתוב בפרטי. בקבוצת עדכונים הליד ממשיך לקבל את המיילים ואת מה שבקבוצה, בלי הודעות אישיות.</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button disabled={busy === l.id} onClick={() => act(l, 'to_updates')} style={btn(ceo.accent, '#fff')}>{busy === l.id ? 'מעביר…' : 'להעביר לקבוצת עדכונים'}</button>
            <button disabled={busy === l.id} onClick={() => act(l, 'replied')} style={btn('transparent', ceo.success, ceo.success)}>💬 ענה לי</button>
            {confirmRemove === l.id ? (
              <>
                <button onClick={() => act(l, 'remove')} style={btn(ceo.dangerBg, ceo.danger)}>כן, להעביר להסר</button>
                <button onClick={() => setConfirmRemove(null)} style={btn('transparent', ceo.textTertiary)}>ביטול</button>
              </>
            ) : (
              <button onClick={() => setConfirmRemove(l.id)} style={btn('transparent', ceo.textTertiary)}>🚫 לא לפנות שוב</button>
            )}
          </div>
        </div>
      );
    }
    const txt = edits[l.id] ?? message(l);
    const wa = `https://wa.me/${l.phone}?text=${encodeURIComponent(txt)}`;
    const meta = l.touches > 0
      ? `נשלחו ${l.touches === 1 ? 'הודעה אחת' : `${l.touches} הודעות`} · האחרונה ${l.lastTouch ? ago(l.lastTouch) : ''} · השאיר פרטים ${ago(l.createdAt)}`
      : `השאיר פרטים ${ago(l.createdAt)}`;
    return (
      <div key={l.id} style={{ background: ceo.surface, border: `1px solid ${opened[l.id] ? ceo.accent : ceo.border}`, borderRadius: 14, padding: '16px 18px', marginBottom: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'baseline' }}>
          <div style={{ fontSize: 17, fontWeight: 800 }}>{l.name}</div>
          <div style={{ fontSize: 12.5, color: ceo.textTertiary }}>{meta}</div>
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
          <button disabled={busy === l.id} onClick={() => act(l, 'sent')} style={btn(opened[l.id] ? ceo.accent : 'transparent', opened[l.id] ? '#fff' : ceo.textSecondary, opened[l.id] ? undefined : ceo.border)}>{busy === l.id ? 'מעדכן…' : '✓ נשלח'}</button>
          {l.touches > 0 && <button disabled={busy === l.id} onClick={() => act(l, 'replied')} style={btn('transparent', ceo.success, ceo.success)}>💬 ענה לי</button>}
          {confirmRemove === l.id ? (
            <>
              <button onClick={() => act(l, 'remove')} style={btn(ceo.dangerBg, ceo.danger)}>כן, להעביר להסר</button>
              <button onClick={() => setConfirmRemove(null)} style={btn('transparent', ceo.textTertiary)}>ביטול</button>
            </>
          ) : (
            <button onClick={() => setConfirmRemove(l.id)} style={btn('transparent', ceo.textTertiary)}>🚫 לא לפנות שוב</button>
          )}
        </div>
      </div>
    );
  }

  const steps = STEP_ORDER.map((s) => ({ s, list: (leads || []).filter((l) => l.step === s) })).filter((x) => x.list.length);

  // הגעה מהצ'קליסט בלוח (#warm, #leads...) - גוללים לחלק אחרי שהנתונים נטענו
  useEffect(() => {
    if (leads === null || typeof window === 'undefined' || !window.location.hash) return;
    const id = window.location.hash.slice(1);
    const t = setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), id === 'warm' ? 1500 : 300);
    return () => clearTimeout(t);
  }, [leads]);

  return (
    <CeoShell title="📲 לידים חדשים" subtitle="ליד שמתקרר קשה להזיז - רוב מי שמשלם מחליט ב-1-3 הימים הראשונים">
      <div id="new-members" style={{ scrollMarginTop: 80 }}><NewMembers /></div>
      <details style={{ fontSize: 13, color: ceo.textSecondary, lineHeight: 1.7, margin: '0 2px 12px' }}>
        <summary style={{ cursor: 'pointer' }}>איך זה עובד?</summary>
        &quot;💬 לפתוח ווטסאפ&quot; - הצ&apos;אט נפתח עם ההודעה כבר כתובה, ושולחים. אחר כך &quot;✓ נשלח&quot;, והליד חוזר לכאן כשמגיע זמן ההודעה הבאה:
        יום אחרי, יומיים אחרי, 3 ימים אחרי, ואז כל 5 ימים - כל עוד הוא בקבוצת &quot;לידים חדשים&quot;.
        ענה לך? &quot;💬 ענה לי&quot; מוציא אותו מהסדרה, וממשיכים איתו בשיחה רגילה. הלוח לא מעביר קבוצות במאנדיי - רק את.
        <br />מי שהפעיל התראות באתר יוצא מסדרת ההודעות - הוא כבר מקבל את ההתראות לבד.  מי שנרשם ל-₪1 יוצא לבד ועובר לרצף של המנויים.
        <br />העברת ליד לקבוצת &quot;בווטאפ אבל לא מנוי&quot;? בפרטי הוא מקבל רק את הודעת ה-₪1 (יומיים אחרי ההודעה האחרונה) - ומשם האתר והערוץ ממשיכים.
        <br />מי שהתחיל לשלם ולא סיים קופץ לראש הרשימה מיד, בכל שלב. אחרי 8 הודעות בלי תשובה (בערך חודש) מפסיקים לכתוב, ואת מחליטה מה הלאה.
      </details>
      {groupOnly && (
        <div style={{ background: ceo.surface, border: `1px solid ${ceo.accent}`, borderRadius: 14, padding: '14px 18px', marginBottom: 14, fontSize: 13.5, color: ceo.textSecondary, lineHeight: 1.75 }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: ceo.textPrimary, marginBottom: 4 }}>ליד חדש: הודעה אחת בפרטי, עם לינק לערוץ ולאתר</div>
          קבוצת הווטסאפ נסגרה (15.12). לכל ליד חדש הודעה ראשונה אחת בפרטי (מוכנה בכרטיס, עם לינק לערוץ ולאתר) - ומשם הכול ממשיך דרך האתר והערוץ. בלי הודעות המשך בפרטי. המטרה: הרשמה לחודש ב-₪1, ואם לא - הפעלת התראות באתר.
          <br />הרשימה נקראת ממאנדיי - רק מי שבקבוצת &quot;לידים חדשים&quot;. שלחת את ההודעה - &quot;✓ סיימתי איתו&quot; (עובר ל&quot;בווטאפ אבל לא מנוי&quot;). לא רלוונטי - עובר ל&quot;לידים לא רלוונטים&quot;. העברת כרטיסים במאנדיי בעצמך? הכפתור למטה מרענן את הרשימה.
          <div style={{ marginTop: 10 }}><button onClick={() => { setLeads(null); load(); }} style={btn(ceo.accent, '#fff')}>🔄 סנכרון עם מאנדיי</button></div>
        </div>
      )}
      {!groupOnly && pushLeads.length > 0 && (
        <div id="on-push" style={{ scrollMarginTop: 80, background: ceo.successBg, border: `1px solid ${ceo.success}`, borderRadius: 14, padding: '14px 18px', marginBottom: 14 }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: ceo.success, marginBottom: 4 }}>🔔 הפעילו התראות</div>
          <div style={{ fontSize: 13, color: ceo.textSecondary, marginBottom: 10, lineHeight: 1.6 }}>בפרטי כבר לא כותבים להם - ההתראות מגיעות לבד. אפשר ללחוץ &quot;✓ סיימתי איתו&quot; - הכרטיס עובר במאנדיי ל&quot;בווטאפ אבל לא מנוי&quot;.</div>
          {pushLeads.map((p) => (
            <div key={p.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', background: ceo.surface, borderRadius: 10, padding: '10px 12px', marginTop: 6 }}>
              <div style={{ fontWeight: 700 }}>{p.name} <span style={{ fontWeight: 400, color: ceo.textSecondary, direction: 'ltr', display: 'inline-block', marginInlineStart: 8 }}>{p.phone}</span></div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => navigator.clipboard?.writeText(p.phone).catch(() => {})} style={btn('transparent', ceo.textSecondary, ceo.border)}>להעתיק מספר</button>
                <button disabled={busy === p.id} onClick={() => addedToGroup(p.id)} style={btn(ceo.success, '#fff')}>{busy === p.id ? 'מעביר…' : '✓ סיימתי איתו'}</button>
              </div>
            </div>
          ))}
        </div>
      )}
      {err && <div style={{ background: ceo.dangerBg, color: ceo.danger, borderRadius: 10, padding: '10px 14px', marginBottom: 12, fontSize: 14 }}>{err} <button onClick={load} style={{ background: 'none', border: 'none', color: 'inherit', textDecoration: 'underline', cursor: 'pointer', fontFamily: 'inherit' }}>לנסות שוב</button></div>}
      <div id="leads" style={{ scrollMarginTop: 80 }} />
      {leads === null ? (
        <div style={{ color: ceo.textTertiary, fontSize: 14 }}>טוען את הלידים ממאנדיי…</div>
      ) : groupOnly ? (
        <>
          {/* 18.12 (שירן: "הודעה שכבר שלחת - שלא תהייה למעלה כי זה מבלבל"): למעלה רק מי שמחכה להודעה הראשונה.
              מי שכבר קיבל אותה - אין מה לעשות איתו כאן (בלי הודעות המשך), אז הוא מקופל למטה */}
          {(() => {
            const todo = leads.filter((l) => !(l.touches > 0));
            const done = leads.filter((l) => l.touches > 0);
            return (
              <>
                <h2 style={{ fontSize: 16, margin: '14px 2px 10px' }}>לשלוח הודעה ראשונה ({todo.length})</h2>
                {todo.length === 0 && !err ? <div style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 14, padding: '18px', textAlign: 'center', color: ceo.textSecondary, fontSize: 14 }}>אין כרגע למי לשלוח 🎉</div> : todo.map(groupCard)}
                {done.length > 0 && (
                  <details style={{ marginTop: 18, background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 14, padding: '12px 18px' }}>
                    <summary style={{ cursor: 'pointer', fontSize: 14, fontWeight: 700 }}>כבר קיבלו הודעה ראשונה ({done.length}) - ממשיכים לבד באתר ובמייל</summary>
                    <div style={{ marginTop: 10 }}>{done.map(groupCard)}</div>
                  </details>
                )}
              </>
            );
          })()}
          {removed.length > 0 && (
            <details style={{ marginTop: 18, background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 14, padding: '12px 18px' }}>
              <summary style={{ cursor: 'pointer', fontSize: 14, fontWeight: 700 }}>הוצאו כ&quot;לא רלוונטי&quot; בשבוע האחרון ({removed.length}) - אפשר להחזיר</summary>
              {removed.map((r) => (
                <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: `1px solid ${ceo.borderSoft}`, fontSize: 14 }}>
                  <span>{r.name} <span style={{ color: ceo.textTertiary, fontSize: 12 }}>· {ago(r.at)}</span></span>
                  <button disabled={busy === r.id} onClick={() => restore(r.id, r.name)} style={btn('transparent', ceo.accent, ceo.accent)}>{busy === r.id ? 'מחזיר…' : '↩ להחזיר ללידים'}</button>
                </div>
              ))}
            </details>
          )}
        </>
      ) : leads.length === 0 && !err ? (
        <div style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 14, padding: '22px', textAlign: 'center', color: ceo.textSecondary }}>אין כרגע לידים שמחכים להודעה 🎉</div>
      ) : (
        steps.map(({ s, list }) => (
          <div key={s}>
            <h2 style={{ fontSize: 16, margin: '14px 2px 10px' }}>{STEP_TITLE[s]} ({list.length})</h2>
            {list.map(card)}
          </div>
        ))
      )}
      {!groupOnly && <div id="warm" style={{ scrollMarginTop: 80 }}><WarmOutreach /></div>}
      {undo && (
        <div role="status" style={{ position: 'fixed', bottom: 20, left: '50%', transform: 'translateX(-50%)', zIndex: 70, background: '#151821', color: '#fff', borderRadius: 12, padding: '12px 16px', display: 'flex', gap: 14, alignItems: 'center', boxShadow: '0 12px 30px -10px rgba(0,0,0,.4)', fontSize: 14, maxWidth: 'calc(100vw - 32px)' }}>
          <span>{undo.name} הועבר ל&quot;לא רלוונטי&quot;</span>
          <button onClick={() => restore(undo.id, undo.name)} style={{ background: 'none', border: 'none', color: '#FF7AB0', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', fontSize: 14 }}>↩ ביטול</button>
          <button onClick={() => setUndo(null)} aria-label="סגירה" style={{ background: 'none', border: 'none', color: '#aaa', cursor: 'pointer', fontSize: 16 }}>✕</button>
        </div>
      )}
    </CeoShell>
  );
}
