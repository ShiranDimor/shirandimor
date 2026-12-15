'use client';

// משימת העל של שבוע 6.12 (שירן): "איך גורמים ל-50 לפחות להפעיל התראות בלי מנוי". בקבוצת הווטסאפ ~120 שאינם מנויים, 17 הפעילו.
// התוכנית: 5 הודעות לקבוצה לאורך השבוע (טקסט + תמונה/סרטון), כולן מובילות לעמוד ההפעלה /alerts.
// ווטסאפ: שירן שולחת בעצמה. הכפתור רק מעתיק את הטקסט (או משתף תמונה+טקסט מהטלפון) ופותח את הקבוצה.
// "✓ נשלח" נשמר ב-admin_dismissals (pushkit-<מזהה>) כדי שתראה מה כבר יצא.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import CeoShell from '@/components/admin/ceo/CeoShell';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';

const GROUP_URL = 'https://whatsapp.com/channel/0029Vb9nCc7FSAt9uD2RZN21';
const LINK = (src: string) => `https://www.shirandimor.com/alerts?source=${src}`;
const SUB = (src: string) => `https://www.shirandimor.com/subscribe?src=${src}`;
const GOAL = 50;

type Msg = { id: string; day: string; when: string; why: string; media?: { url: string; type: 'image' | 'video'; name: string }; text: (n: number | null) => string };

const MSGS: Msg[] = [
  {
    id: 'm1', day: 'היום / מחר בבוקר', when: 'ראשון-שני, 09:00-10:00',
    why: 'תזכורת עדינה לכל מי שבקבוצה ועוד לא הפעיל (מנויים וגם מי שעוד לא) - עם תמונה של התראה בטלפון.',
    media: { url: '/push-kit/alerts-offer.png', type: 'image', name: 'התראות-ממני.png' },
    text: () => `תזכורת קטנה לכל מי שעוד לא הפעיל התראות מהאתר 🔔
ככה לא מפספסים: כשנפתחת עסקה חדשה בתיק, לפני כל לייב, וכשיש משהו חשוב בשוק - זה מגיע ישר לטלפון.

חצי דקה, פעם אחת וזהו:

${LINK('wa_group')}

במנוי ההתראה מגיעה עם כל הפרטים - כניסה, סטופ ויעד. מי שעוד לא במנוי מקבל עדכון שנפתחה עסקה, ואת כל "מסלול הסוחר" פתוח.`,
  },
  {
    id: 'm2', day: 'יום אחרי', when: 'שלישי, 12:00-13:00',
    why: 'סרטון ההסבר "כל הקהילה שלי בכיס שלך" - בגרסה בלי סוף ה-₪1 (כי בקבוצה יש גם מנויים שמשלמים).',
    media: { url: '/push-kit/community-explainer.mp4', type: 'video', name: 'כל-הקהילה-בכיס.mp4' },
    text: () => `ככה זה נראה מבפנים 👆
העסקאות בזמן אמת, הלייבים, ספריית השיעורים ומסלול הסוחר - הכול באתר, ומגיע גם כהתראה לטלפון.

כדי לא לפספס כלום - מפעילים התראות מהאתר, חצי דקה:

${LINK('wa_group2')}`,
  },
  {
    id: 'm3', day: 'יומיים אחרי', when: 'רביעי, 12:00-13:00',
    why: 'למי שניסה ולא הצליח: סרטון של 20 שניות שמראה את 3 הלחיצות.',
    media: { url: '/push-kit/alerts-howto.mp4', type: 'video', name: 'איך-מפעילים-התראות.mp4' },
    text: () => `למי שניסה להפעיל התראות ולא הצליח - הנה בדיוק איך 👆 (20 שניות)

באנדרואיד: פותחים את הקישור בכרום ולוחצים "להפעיל התראות"
באייפון: פותחים בספארי ← שיתוף ← "הוספה למסך הבית" ← ומשם מפעילים

${LINK('wa_group3')}`,
  },
  {
    id: 'm4', day: 'חמישי', when: 'חמישי, 12:00-13:00',
    why: 'רוב מי שנתקע - באייפון. תמונה עם 3 צעדים בדיוק לשם.',
    media: { url: '/push-kit/alerts-iphone.png', type: 'image', name: 'אייפון-3-צעדים.png' },
    text: () => `למי שיש אייפון ונתקע בהפעלת ההתראות - הנה בתמונה 👆

אפל מאפשרת התראות רק מהמסך הבית. עושים את זה פעם אחת וזהו:
1. פותחים את הקישור בספארי (לא בתוך ווטסאפ)
2. שיתוף ← "הוספה למסך הבית"
3. פותחים מהאייקון ← "להפעיל התראות"

${LINK('wa_group4')}`,
  },
  {
    id: 'm5', day: 'שישי בבוקר', when: 'שישי, 09:00-10:00',
    why: 'עזרה אישית למי שנתקע. סוגר את השבוע.',
    text: () => `מי שניסה להפעיל התראות ומשהו לא עבד - תכתבו לי כאן מה ראיתם, ואני עוזרת 🙏

ומי שעוד לא הספיק, חצי דקה:

${LINK('wa_group5')}`,
  },
  {
    id: 'm6', day: 'שבוע 2 · ראשון', when: 'ראשון, 10:00-12:00',
    why: 'מה יצא כהתראה בשבוע האמיתי (עדכונים ועסקאות חדשות) + הלייב של השבוע.',
    text: () => `ככה נראה השבוע שעבר אצלנו, בזמן אמת 👇

יצאו 5 עדכוני עסקאות, ביניהם 2 עסקאות חדשות שנפתחו בתיק.
מי שהפעיל התראות קיבל כל אחד מהם לטלפון באותה דקה, בלי לשבת מול המסך.

להפעלת התראות, חצי דקה:

${LINK('wa_group6')}`,
  },
  // שבוע 2-3 (שירן 13.12: "המקום הכי טוב להמיר" - ~130 בקבוצה שאינם מנויים). המטרה: ₪1 עד 31.12, ואם לא - התראות.
  // אבי אגם (13.12) הצטרף ב-₪1 מתוך הקבוצה. כל הודעה מבקשת דבר אחד, בלי הפסדים ובלי הבטחות.
  {
    id: 'm7', day: 'שבוע 2 · שני', when: 'שני 14.12, 12:00-13:00',
    why: 'מה בדיוק מקבלים במנוי - בשפה פשוטה, וההצעה של ₪1 עד 31.12.',
    text: () => `הרבה שואלים אותי מה בעצם יש במנוי, אז בקצרה 👇

📲 כל עסקה שלי ישר לטלפון - המניה, מחיר הכניסה, הסטופ והיעד
📂 תיק המסחר המלא באתר, עם מעקב אחרי כל עסקה עד שהיא נסגרת
🎥 לייבים שבועיים - עוברים יחד על השוק
🧭 מסלול הסוחר והספרייה המלאה

*עד 31.12 החודש הראשון עולה ₪1*, ואפשר לבטל בהודעה אחת:

${SUB('wa_group7')}`,
  },
  {
    id: 'm8', day: 'שבוע 2 · רביעי', when: 'רביעי 16.12, 12:00-13:00',
    why: 'עונה על 3 ההתלבטויות הנפוצות - ומשם ל-₪1.',
    text: () => `שלוש שאלות ששואלים אותי לפני שמצטרפים:

*"צריך הרבה כסף כדי להתחיל?"*
לא. קובעים סכום שמוכנים לסכן בכל עסקה, ולפיו מחשבים כמה מניות.

*"צריך לשבת מול המסך כל היום?"*
לא. העסקאות הן סווינג, וכשיש עדכון - הוא מגיע לטלפון.

*"ואם זה לא בשבילי?"*
מבטלים בהודעה אחת. בשביל זה החודש הראשון עולה ₪1 (עד 31.12):

${SUB('wa_group8')}`,
  },
  {
    id: 'm9', day: 'שבוע 2 · שישי', when: 'שישי 18.12, 09:00-10:00',
    why: 'למי שעוד לא מוכן לשלם: לפחות התראות בחינם.',
    text: () => `למי שעוד מתלבט - אפשר להתחיל בלי לשלם כלום 🙂

מפעילים התראות באתר (חצי דקה), ומקבלים הודעה לטלפון בכל פעם שנפתחת אצלי עסקה חדשה. בנוסף נפתח *מסלול הסוחר* - תחנות קצרות מהבסיס ועד העסקה הראשונה.

${LINK('wa_group9')}

שני דברים שחשוב לדעת, כי פה רוב האנשים נתקעים:
1. הקישור נפתח בתוך ווטסאפ - שם הטלפון לא מאפשר התראות. בעמוד יש כפתור *"לפתוח בכרום"* / *"לפתוח בספארי"* - לוחצים עליו וממשיכים משם.
2. באייפון צריך קודם *"הוספה למסך הבית"* (כפתור השיתוף ← הוספה למסך הבית), ואז לפתוח מהאייקון החדש וללחוץ "להפעיל התראות". העמוד מראה בדיוק איפה ללחוץ.

נתקעתם? כתבו לי כאן ואעזור 🙏`,
  },
  // שבוע 3 (תוכנית הצמיחה 14.12): סוגרים את החור בין m9 ל-m10. כל הודעה - סיבה אחת להיכנס לאתר
  {
    id: 'm9b', day: 'שבוע 3 · ראשון', when: 'ראשון 20.12, 10:00-12:00',
    why: 'עסקה שנסגרה השבוע - ברווח או בהפסד, בכנות. לפני השליחה להחליף את הסוגריים בעסקה אמיתית מהתיק.',
    text: () => `השבוע נסגרה בתיק עסקה ב[מניה], [ברווח או בהפסד].

כמו כל עסקה אצלי, היא כתובה באתר מההתחלה ועד הסוף: איפה נכנסתי, איפה היה הסטופ, איפה יצאתי, ולמה.
גם כשזה נגמר בהפסד. ככה רואים איך זה נראה באמת, לא רק את הרגעים היפים.

${SUB('wa_group9b')}`,
  },
  {
    id: 'm9c', day: 'שבוע 3 · שלישי', when: 'שלישי 22.12, 12:00-13:00',
    why: 'שיעור חינמי מהספרייה למי שרוצה להתחיל - "אז איך תכלס מתחילים לסחור?".',
    text: () => `הרבה כותבים לי "אני רוצה להתחיל, אבל מאיפה?"

בשביל זה יש בספרייה באתר שיעור שנקרא *"אז איך תכלס מתחילים לסחור?"*
איך פותחים חשבון מסחר, מה ההבדל בין סווינג לתוך יומי, ואיך מחשבים כמה מניות לקנות לפי הסיכון.

פתוח לכולם, משאירים שם ונייד וצופים:

https://www.shirandimor.com/lessons?src=wa_group9c`,
  },
  {
    id: 'm9d', day: 'שבוע 3 · חמישי', when: 'חמישי 24.12, 12:00-13:00',
    why: 'מסלול הסוחר - התחנה הראשונה פתוחה מיד, בלי הרשמה.',
    text: () => `מי שרוצה ללמוד מאפס, בלי קורס של אלפי שקלים 👇

*מסלול הסוחר שלי* באתר: 10 תחנות קצרות, מה זו מניה ועד העסקה הראשונה. כמה דקות כל תחנה, ואחריה כמה שאלות.

התחנה הראשונה פתוחה מיד, בלי הרשמה:

https://www.shirandimor.com/path?src=wa_group9d`,
  },
  {
    id: 'm9e', day: 'שבוע 3 · מוצאי שבת', when: 'מוצאי שבת 26.12, אחרי צאת השבת',
    why: 'עוד 5 ימים ל-₪1 - תזכורת עניינית לפני ההודעה האחרונה.',
    text: () => `עוד 5 ימים, ב-31.12, נגמרת ההטבה של *חודש ראשון ב-₪1*.

בחודש הזה רואים מבפנים כל עסקה שלי בזמן אמת, עם כניסה, סטופ והסבר, את התיק המלא, הלייבים ומסלול הסוחר.
ואם זה לא בשבילכם - מבטלים בהודעה אחת.

${SUB('wa_group9e')}`,
  },
  {
    id: 'm10', day: 'הימים האחרונים', when: 'ראשון 27.12',
    why: 'סוף ההטבה - תזכורת אחת, עניינית.',
    text: () => `תזכורת אחת ואחרונה: ההטבה של *חודש ראשון ב-₪1* נגמרת ב-31.12.

מי שרצה לראות מבפנים איך אני עובדת - כל עסקה בזמן אמת, התיק, הלייבים והמסלול - זה הזמן:

${SUB('wa_group10')}`,
  },
];

export default function PushCampaignPage() {
  const [count, setCount] = useState<number | null>(null);
  const [sent, setSent] = useState<Record<string, string>>({});
  const [flash, setFlash] = useState('');
  // נוסחים ששירן ערכה (נשמרים ב-admin_kv, pushkit-text-<id>) - גוברים על הנוסח המקורי
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [savedAt, setSavedAt] = useState<Record<string, boolean>>({});
  const txt = (m: Msg) => edits[m.id] ?? m.text(count);

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch('/api/admin/ceo-metrics', { headers: { Authorization: `Bearer ${session?.access_token}` } }).catch(() => null);
      const j = res && res.ok ? await res.json().catch(() => null) : null;
      const g = (j?.goals || []).find((x: any) => x.key === 'lead_push');
      if (g && typeof g.current === 'number') setCount(g.current);
      const { data } = await supabase.from('admin_dismissals').select('item_id, dismissed_at').like('item_id', 'pushkit-%');
      setSent(Object.fromEntries((data || []).map((d: any) => [d.item_id.replace('pushkit-', ''), d.dismissed_at])));
      const { data: kv } = await supabase.from('admin_kv').select('key, value').like('key', 'pushkit-text-%');
      setEdits(Object.fromEntries((kv || []).map((r: any) => [r.key.replace('pushkit-text-', ''), r.value])));
    })();
  }, []);

  function say(t: string) { setFlash(t); setTimeout(() => setFlash(''), 5000); }

  // הקבצים נטענים מראש - בספארי השיתוף חייב לקרות מיד בלחיצה, בלי לחכות להורדה
  // הודעה שכבר נשלחה מתקפלת לשורה אחת - נפתחת רק בלחיצה
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [files, setFiles] = useState<Record<string, File>>({});
  useEffect(() => {
    MSGS.forEach((m) => {
      if (!m.media) return;
      fetch(m.media.url).then((r) => r.blob()).then((b) => setFiles((f) => ({ ...f, [m.id]: new File([b], m.media!.name, { type: b.type }) }))).catch(() => {});
    });
  }, []);

  // ההעתקה מתחילה והקבוצה נפתחת באותה לחיצה (בלי await לפני window.open - אחרת חוסם החלונות של הדפדפן עוצר)
  function copyAndOpen(m: Msg) {
    navigator.clipboard?.writeText(txt(m)).catch(() => {});
    window.open(GROUP_URL, '_blank');
    say('הטקסט הועתק. ווטסאפ לא מאפשר למלא טקסט בקבוצה מקישור - בתיבת ההודעה בקבוצה לוחצים Ctrl+V (בטלפון: לחיצה ארוכה ← הדבקה) ושולחים');
  }

  // בטלפון: משתף תמונה/סרטון + טקסט יחד ישר לווטסאפ (בוחרים את הקבוצה ברשימה)
  function shareWithMedia(m: Msg) {
    if (!m.media) return;
    const file = files[m.id];
    const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
    if (!file) { say('הקובץ עוד נטען - לנסות שוב בעוד כמה שניות'); return; }
    if (!nav.share || !nav.canShare?.({ files: [file] })) { say('השיתוף הישיר עובד מהטלפון. מהמחשב: "להוריד", ואז "להעתיק ולפתוח את הקבוצה" ולצרף את הקובץ'); return; }
    navigator.clipboard?.writeText(txt(m)).catch(() => {});
    nav.share({ files: [file], text: txt(m) }).catch((e: unknown) => {
      if ((e as { name?: string })?.name !== 'AbortError') say('השיתוף לא עבד בטלפון הזה - "להוריד", ואז "להעתיק ולפתוח את הקבוצה"');
    });
  }

  async function saveEdit(m: Msg, value: string) {
    if (value === m.text(count)) { await resetEdit(m); return; }
    await supabase.from('admin_kv').upsert({ key: `pushkit-text-${m.id}`, value, updated_at: new Date().toISOString() });
    setSavedAt((x) => ({ ...x, [m.id]: true })); setTimeout(() => setSavedAt((x) => ({ ...x, [m.id]: false })), 2500);
  }
  async function resetEdit(m: Msg) {
    setEdits((e) => { const n = { ...e }; delete n[m.id]; return n; });
    await supabase.from('admin_kv').delete().eq('key', `pushkit-text-${m.id}`);
  }

  async function markSent(id: string) {
    const at = new Date().toISOString();
    setSent((s) => ({ ...s, [id]: at }));
    await supabase.from('admin_dismissals').upsert({ item_id: `pushkit-${id}`, dismissed_at: at });
  }

  const pct = count === null ? 0 : Math.min(100, Math.round((count / GOAL) * 100));

  return (
    <CeoShell title="🎯 קבוצת מדברים עסקאות - עד 31.12" subtitle="כ-130 בקבוצה שאינם מנויים: המטרה - חודש ב-₪1, ואם לא - לפחות התראות באתר">
      <div style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 14, padding: '18px 22px', marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ fontSize: 34, fontWeight: 800 }}>{count ?? '…'}<span style={{ fontSize: 18, color: ceo.textTertiary, fontWeight: 600 }}> / {GOAL}</span></div>
          <div style={{ fontSize: 14, color: ceo.textSecondary }}>מקבלים התראות בלי מנוי (מתעדכן לבד)</div>
          {count !== null && <div style={{ fontSize: 14, fontWeight: 700, color: count >= GOAL ? ceo.success : ceo.accent }}>{count >= GOAL ? 'הגענו ליעד 🎉' : `חסרים עוד ${GOAL - count} עד 31.12`}</div>}
        </div>
        <div style={{ height: 8, background: ceo.borderSoft, borderRadius: 8, marginTop: 10, overflow: 'hidden' }}><div style={{ width: `${pct}%`, height: '100%', background: ceo.accent }} /></div>
        <div style={{ fontSize: 13, color: ceo.textSecondary, marginTop: 12, lineHeight: 1.7 }}>
          <b>למה זה המטרה:</b> מי שמפעיל התראות ולא מנוי מקבל התראה על כל עסקה חדשה עם הסימבול מטושטש - וזה מה שמחמם אותו לחודש ב-₪1. לכן כל ההודעות מובילות לדבר אחד בלבד: להפעיל התראות.<br /><b>מה כבר מוכן באתר:</b> עמוד הפעלה אחד פשוט (<a href="/alerts" target="_blank" rel="noreferrer" style={{ color: ceo.accent }}>shirandimor.com/alerts</a>) - שם, נייד וכפתור.
          הוא מזהה לבד מי שפתח את הקישור בתוך ווטסאפ (שם התראות לא עובדות) ומי שבאייפון בלי &quot;הוספה למסך הבית&quot;, ומסביר בדיוק מה ללחוץ.
          האפליקציה שמוסיפים למסך הבית נפתחת ישר בכפתור ההפעלה. כל שלב נמדד, אז נראה איפה אנשים נתקעים ונתקן תוך כדי.
        </div>
      </div>

      <details style={{ fontSize: 14, color: ceo.textSecondary, margin: '0 2px 10px', lineHeight: 1.7 }}><summary style={{ cursor: 'pointer', fontWeight: 700 }}>איך שולחים? ({MSGS.filter((m) => !sent[m.id]).length} מתוך {MSGS.length} הודעות עוד לא נשלחו)</summary>הודעות לקבוצה עד 31.12, כל אחת ביום שלה. בכל אחת: מעתיקים ופותחים את הקבוצה, מדביקים ושולחים, ואז מסמנים &quot;✓ נשלח&quot;.<br />ווטסאפ לא מאפשר לפתוח קבוצה עם טקסט מוכן, לכן הכפתור מעתיק את הטקסט ופותח את הקבוצה - שם מדביקים (Ctrl+V במחשב, לחיצה ארוכה ← הדבקה בטלפון).<br />תמונה או סרטון: במחשב - &quot;⬇️ להוריד&quot; ומצרפים בקבוצה עם הסיכה 📎; בטלפון - &quot;לשתף&quot; ובוחרים את הקבוצה (הטקסט נכנס יחד).<br />לבדיקה קודם: &quot;📤 לשלוח לעצמי&quot; פותח את ווטסאפ עם הטקסט כבר כתוב - בוחרים בשיחה &quot;אני (את עצמך)&quot;.</details>

      {MSGS.map((m, i) => sent[m.id] && !expanded[m.id] ? (
        <div key={m.id} onClick={() => setExpanded((x) => ({ ...x, [m.id]: true }))} style={{ background: ceo.surface, border: `1px solid ${ceo.borderSoft}`, borderRadius: 12, padding: '10px 16px', marginBottom: 8, display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', cursor: 'pointer', color: ceo.textSecondary, fontSize: 14 }}>
          <span><b style={{ color: ceo.success }}>✓</b> הודעה {i + 1} · {m.day} · נשלחה {new Date(sent[m.id]).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' })}</span>
          <span style={{ fontSize: 12.5, color: ceo.accent }}>להציג ▾</span>
        </div>
      ) : (
        <div key={m.id} style={{ background: ceo.surface, border: `1px solid ${sent[m.id] ? ceo.border : ceo.accent}`, borderRadius: 14, padding: '16px 20px', marginBottom: 14, opacity: sent[m.id] ? 0.7 : 1 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'baseline' }}>
            <div style={{ fontSize: 16, fontWeight: 800 }}>הודעה {i + 1} · {m.day}{sent[m.id] && <button onClick={() => setExpanded((x) => ({ ...x, [m.id]: false }))} style={{ background: 'none', border: 'none', color: ceo.accent, cursor: 'pointer', fontSize: 12.5, fontFamily: 'inherit', marginInlineStart: 8 }}>לקפל ▴</button>}</div>
            <div style={{ fontSize: 12.5, color: ceo.textTertiary }}>מתי כדאי: {m.when}</div>
          </div>
          <div style={{ fontSize: 13, color: ceo.textSecondary, margin: '4px 0 12px' }}>{m.why}</div>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            {m.media && (
              <div style={{ flex: '0 0 auto' }}>
                {m.media.type === 'image'
                  ? <img src={m.media.url} alt="" style={{ width: 180, borderRadius: 10, border: `1px solid ${ceo.border}`, display: 'block' }} />
                  : <video src={m.media.url} controls muted playsInline style={{ width: 150, borderRadius: 10, border: `1px solid ${ceo.border}`, display: 'block' }} />}
                <a href={m.media.url} download={m.media.name} style={{ display: 'block', fontSize: 12.5, color: ceo.accent, marginTop: 6, textAlign: 'center' }}>⬇️ להוריד</a>
              </div>
            )}
            <div style={{ flex: '1 1 260px', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <textarea
                value={txt(m)}
                onChange={(e) => setEdits((x) => ({ ...x, [m.id]: e.target.value }))}
                onBlur={(e) => saveEdit(m, e.target.value)}
                rows={Math.min(16, txt(m).split('\n').length + 2)}
                style={{ width: '100%', resize: 'vertical', fontFamily: 'inherit', fontSize: 14, lineHeight: 1.65, background: ceo.bg || '#fafafa', border: `1px solid ${ceo.borderSoft}`, borderRadius: 10, padding: '12px 14px', direction: 'rtl', color: 'inherit' }}
              />
              <div style={{ fontSize: 12, color: ceo.textTertiary, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <span>✏️ אפשר לערוך ישר כאן - נשמר לבד{savedAt[m.id] ? ' ✓ נשמר' : ''}</span>
                {edits[m.id] !== undefined && edits[m.id] !== m.text(count) && <button onClick={() => resetEdit(m)} style={{ background: 'none', border: 'none', color: ceo.accent, cursor: 'pointer', padding: 0, fontSize: 12, fontFamily: 'inherit' }}>↺ לחזור לנוסח המקורי</button>}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
            {m.media && <button onClick={() => shareWithMedia(m)} style={btn('#25D366', '#fff')}>📲 לשתף עם ה{m.media.type === 'image' ? 'תמונה' : 'סרטון'} (בטלפון)</button>}
            <button onClick={() => copyAndOpen(m)} style={btn('#25D366', '#fff')}>📋 להעתיק ולפתוח את הקבוצה ← שם להדביק (Ctrl+V)</button>
            <a href={`https://wa.me/?text=${encodeURIComponent(txt(m))}`} target="_blank" rel="noreferrer" style={{ ...btn('transparent', ceo.textSecondary, ceo.border), textDecoration: 'none' }}>📤 לשלוח לעצמי לבדיקה</a>
            <button onClick={() => { markSent(m.id); setExpanded((x) => ({ ...x, [m.id]: false })); }} style={btn('transparent', ceo.textSecondary, ceo.border)}>{sent[m.id] ? `✓ נשלח ${new Date(sent[m.id]).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' })}` : '✓ נשלח'}</button>
          </div>
        </div>
      ))}

      <div style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 14, padding: '16px 20px', marginBottom: 18, fontSize: 13.5, color: ceo.textSecondary, lineHeight: 1.8 }}>
        <b style={{ color: 'inherit' }}>עוד שני דברים קטנים שעוזרים (לבחירתך):</b><br />
        • לנעוץ את הודעה 1 בקבוצה, כדי שכל מי שנכנס יראה אותה.<br />
        • להוסיף לתיאור הקבוצה שורה: &quot;🔔 התראות ממני ישר לטלפון, בחינם: shirandimor.com/alerts&quot;.<br />
        בינתיים מהצד שלנו: דור (העוזרת באתר) שולחת לעמוד הזה כל מי ששואל על התראות, וכל מי שנכנס דרך הקישורים נמדד - אם רואים שאנשים נתקעים בשלב מסוים, מתקנים אותו באמצע השבוע.
        {' '}<Link href="/admin/push-subscriptions" style={{ color: ceo.accent }}>לרשימת מי שהפעיל</Link>
      </div>

      {flash && <div style={{ position: 'fixed', bottom: 70, left: '50%', transform: 'translateX(-50%)', background: '#1f1f1f', color: '#fff', padding: '10px 16px', borderRadius: 10, fontSize: 14, zIndex: 70 }}>{flash}</div>}
    </CeoShell>
  );
}

function btn(bg: string, color: string, border?: string): React.CSSProperties {
  return { background: bg, color, border: border ? `1px solid ${border}` : 'none', borderRadius: 10, padding: '9px 14px', fontSize: 13.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' };
}
