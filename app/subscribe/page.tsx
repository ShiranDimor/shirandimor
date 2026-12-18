'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { trackFunnelEvent } from '@/lib/trackEvent';
import { captureSourceFromUrl, getJoinSource } from '@/lib/attribution';
import { supabase } from '@/lib/supabase';
import { hasActiveEntitlement } from '@/lib/entitlement';
import TradeDisclaimer from '@/components/TradeDisclaimer';

const GROW_LINK = 'https://pay.grow.link/ODUwNDc~e1145301cbce2cc9d1e0395611428e83-NDIxNTkxMw';
// תשלום ישיר של ₪400/חודש (לא הטבת חודש ראשון) - לשימוש מי שכבר ניצל/ה בעבר את ה-₪1 ורוצה/ה
// לחזור. לינק אמיתי בלוח המחירים של Grow עצמה, לא בנוי על ה-₪1 (מניעת ניצול חוזר, ר' lib/subscriberStatus.ts)
const GROW_LINK_FULL_PRICE = 'https://pay.grow.link/fa06d1567670f11fc90c7c3a25a3f1e6-MjAyNjkwMA';

// 'checking' - עוד בודקים; 'eligible' - מי שעוד לא ניצל את מחיר החודש הראשון (ברירת המחדל,
// כולל כל מי שלא מחובר בכלל); 'already-active' - מנוי/ת פעיל/ה כרגע; 'used-trial' - ניצל/ה
// בעבר את ה-₪1 אבל כרגע לא מנוי/ת פעיל/ה (למשל ביטל/ה) - לא מציעים את ה-₪1 שוב, רק חזרה ב-₪400
// ישירות מולי, כדי למנוע ניצול חוזר של מחיר האימות הסמלי. הבדיקה הזו עובדת רק למי שמחובר/ת -
// מי שלא מחובר/ת ומנסה לנצל שוב מחיר מוזל לא ניתן לזיהוי בצד שלנו לפני התשלום בפועל ב-Grow
type EligibilityStatus = 'checking' | 'eligible' | 'already-active' | 'used-trial';

// עסקה סגורה לרצועת ההוכחה (עסקאות סגורות גלויות לכולם ב-/api/portfolio/trades, כמו בתיק הציבורי)
type ClosedTrade = { id: string; symbol: string; direction: string; entry_price: number; exit_price: number | null; closed_at: string | null };
function closedPct(t: ClosedTrade) {
  if (!t.exit_price || !t.entry_price) return null;
  return ((t.exit_price - t.entry_price) / t.entry_price) * 100 * (t.direction === 'short' ? -1 : 1);
}

export default function SubscribePage() {
  const [status, setStatus] = useState<EligibilityStatus>('checking');
  // שלב 1 לפני התשלום: שם+נייד (חובה), ורק אחריו המעבר ל-Grow והאשראי, שהוא השלב המרתיע.
  // 3 מכל 4 שלחצו על ₪1 לא השלימו תשלום (נוב׳ 2026), ובלי פרטים לא היה לשירן למי לחזור.
  // הפרטים נשלחים כליד למאנדיי דרך /api/lead (מדלג על מי שכבר מנוי, ומוסיף הערה לכרטיס קיים
  // במקום לשכפל) עם מקור "בדרך לתשלום" - ליד כזה שלא הפך למנוי = מישהו שנתקע בתשלום
  const [leadName, setLeadName] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [sending, setSending] = useState(false);
  // נייד ישראלי מלא: 05X + 7 ספרות (או עם 972 בהתחלה). קודם הספיק "9 ספרות" - ב-3.12 ליד
  // הקליד 050781867 (חסרה ספרה) ושילם חצי דרך, ולא היה איך לחזור אליו
  const phoneDigits = (() => { const d = leadPhone.replace(/\D/g, ''); return d.startsWith('972') ? '0' + d.slice(3).replace(/^0/, '') : d; })();
  const phoneOk = /^05\d{8}$/.test(phoneDigits) || /^0[2-489]\d{7}$/.test(phoneDigits);
  const phoneLooksWrong = leadPhone.replace(/\D/g, '').length >= 9 && !phoneOk;
  // מי שהגיע/ה מטופס הלידים בפייסבוק (src=fb_form) כבר נתן/ה שם ונייד שם, והם כבר במאנדיי -
  // לא מבקשים שוב (שלוש פעמים פרטים: פייסבוק, כאן, Grow = נקודת נטישה, 29.11). עובר/ת ישר ל-Grow,
  // והתשלום מזוהה לפי הנייד שמגיע מ-Grow. התראת נטישה מזהה אותו/ה לפי הליד האחרון (lib/paymentAbandon.ts)
  const [fromForm, setFromForm] = useState(false);
  const canContinue = (fromForm || (leadName.trim().length >= 2 && phoneOk)) && !sending;
  // מי שלא מחובר/ת (אי אפשר לבדוק לפי session, ר' checkEligibility) אבל הנייד שהקליד/ה כאן
  // כבר ניצל/ה בעבר את הטבת ה-1 ש"ח - לא שולחים אותו/ה ל-Grow בשקט (יכול להיראות כמו תקלה/
  // הונאה כשמצפים ל-1 ש"ח ופתאום רואים 400), מציגים הודעה קצרה וכפתור ברור לתשלום הרגיל
  const [showRepeatNotice, setShowRepeatNotice] = useState(false);
  // מדידה (11.12): 13 מבקרים לא-מנויים הגיעו לדף ב-10-11.12 ורק 1 לחץ על תשלום - צריך לדעת אם נופלים
  // לפני הטופס או בתוכו. נספר פעם אחת לביקור בדף, ברגע ההקלדה הראשונה בשם או בנייד
  const [formStarted, setFormStarted] = useState(false);
  function markFormStart() {
    if (formStarted) return;
    setFormStarted(true);
    trackFunnelEvent('subscribe_form_start');
  }

  async function continueToPayment() {
    if (!canContinue) return;
    setSending(true);
    trackFunnelEvent('payment_link_click');

    if (fromForm) {
      try {
        await Promise.race([
          fetch('/api/payment-attempt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ source: 'fb_form' }), keepalive: true }),
          new Promise((r) => setTimeout(r, 1500)),
        ]);
      } catch { /* לא חוסמים את המעבר לתשלום */ }
      window.location.href = GROW_LINK;
      return;
    }

    let usedBefore = false;
    try {
      const res = await Promise.race([
        fetch('/api/subscribe/check-trial-used', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone: leadPhone.trim() }),
        }),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 2500)),
      ]);
      const data = await res.json();
      usedBefore = Boolean(data.usedTrialBefore);
    } catch { /* ספק רשת/תקלה - לא חוסמים תשלום בגללה, ממשיכים כרגיל ל-1 ש"ח */ }

    try {
      await Promise.race([
        fetch('/api/lead', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: leadName.trim(),
            phone: leadPhone.trim(),
            source: usedBefore ? 'דף ₪1 - כבר ניצל את ההטבה בעבר' : 'דף ₪1 - בדרך לתשלום',
            // "מקור הצטרפות" - נכתב למאנדיי כשהתשלום מגיע (ר' lib/joinSource.ts)
            joinSrc: getJoinSource() || 'direct',
          }),
          keepalive: true,
        }),
        new Promise((r) => setTimeout(r, 2500)), // לא מעכבים את המעבר לתשלום אם מאנדיי איטי
      ]);
    } catch { /* לא חוסמים את המעבר לתשלום */ }

    if (usedBefore) {
      setSending(false);
      setShowRepeatNotice(true);
      return;
    }

    window.location.href = GROW_LINK;
  }

  // רצועת "העסקאות האחרונות שנסגרו - גם ההפסדים" (18.12): ב-7 ימים 127 מבקרים לא-מנויים הגיעו לדף,
  // 87 מהם ראו רק אותו ועזבו (70 מפייסבוק, כמעט כולם בעמוד אחד), ו-3 התשלומים הגיעו כולם מקהל חם.
  // לא-מנויים שראו את התיק הגיעו להרשמה ב-47% מול 28% (14.12). הדף טוען "אני מראה גם את העסקאות
  // שהפסידו" בלי להראות אף אחת - כאן מראים. שגיאה/אין עסקאות = לא מציגים כלום (בלי מספרים מומצאים)
  const [recentClosed, setRecentClosed] = useState<ClosedTrade[]>([]);
  useEffect(() => {
    fetch('/api/portfolio/trades?closedLimit=5')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d && Array.isArray(d.closed)) setRecentClosed((d.closed as ClosedTrade[]).filter((t) => closedPct(t) !== null).slice(0, 5)); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    try { setFromForm(new URLSearchParams(window.location.search).get('src') === 'fb_form'); } catch {}
    captureSourceFromUrl();
    checkEligibility();
  }, []);

  async function checkEligibility() {
    // ?preview=1 - שירן (מחוברת כמנהלת) רואה את העמוד כמו ליד חדש
    try { if (new URLSearchParams(window.location.search).get('preview') === '1') { setStatus('eligible'); return; } } catch {}
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setStatus('eligible'); return; }

      const { data: profile } = await supabase
        .from('profiles')
        .select('role, subscription_status, subscription_paid_until, trial_price_used, winback_trial_used_at, full_name, phone, email')
        .eq('id', user.id)
        .maybeSingle();

      if (hasActiveEntitlement(profile)) {
        setStatus('already-active');
      } else if (profile?.trial_price_used && profile?.winback_trial_used_at) {
        // ניצל/ה כבר גם את ה-₪1 הראשון וגם את החזרה ב-₪1 (מותרת פעם אחת בלבד, שירן 2.12.2026)
        setStatus('used-trial');
        // ליד אוטומטי במאנדיי - שירן ביקשה מפורשות לדעת כשמישהו שכבר ניצל/ה את ה-1 ש"ח חוזר/ת
        // לאתר, כדי שתוכל לחזור אליו/ה. /api/lead מוסיף הערה לכרטיס הקיים שלו/ה (לא כפול) -
        // לא שולח שם/נייד חדשים (כבר ידועים מהפרופיל), רק מתעד את החזרה הזו במקור ברור
        fetch('/api/lead', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: profile.full_name || user.email,
            phone: profile.phone || '',
            email: profile.email || user.email || '',
            source: 'חזרה ל-/subscribe אחרי שכבר נוצלה בעבר הטבת 1 ש״ח',
          }),
        }).catch(() => {});
      } else {
        setStatus('eligible');
      }
    } catch (e) {
      console.error('subscribe eligibility check failed', e);
      setStatus('eligible');
    }
  }

  if (status === 'checking') {
    return <div className="wrap"><p style={{ padding: '40px', textAlign: 'center' }}>רגע...</p></div>;
  }

  if (status === 'already-active') {
    return (
      <div className="wrap">
        <header>
          <Link href="/" className="brand">מסחר <span>אחראי</span> במניות</Link>
          <Link href="/" className="nav-link">בית</Link>
        </header>
        <div className="form-title">כבר יש לך גישה מלאה 🎉</div>
        <p style={{ fontSize: '13px', color: 'var(--text-secondary)', textAlign: 'center', lineHeight: 1.6, marginBottom: '20px' }}>
          יש לך כבר מנוי פעיל ב&quot;מדברים עסקאות&quot; - אין צורך להירשם שוב.
        </p>
        <Link href="/portfolio" className="btn-primary" style={{ display: 'block', textAlign: 'center', textDecoration: 'none' }}>לתיק המסחר שלי ←</Link>
      </div>
    );
  }

  if (status === 'used-trial') {
    return (
      <div className="wrap">
        <header>
          <Link href="/" className="brand">מסחר <span>אחראי</span> במניות</Link>
          <Link href="/" className="nav-link">בית</Link>
        </header>
        <div className="form-title">ברוכים השבים! 🙌</div>
        <p style={{ fontSize: '13px', color: 'var(--text-secondary)', textAlign: 'center', lineHeight: 1.6, marginBottom: '20px' }}>
          כבר הכרתם אותנו - מוזמנים לחזור ישירות, בדיוק באותם תנאים כמו כל המנויים: ₪400 לחודש, ללא התחייבות, ביטול בהודעה אחת בכל רגע.
        </p>
        <a
          href={GROW_LINK_FULL_PRICE}
          style={{ display: 'block', textAlign: 'center', textDecoration: 'none', fontWeight: 700, padding: '13px', borderRadius: '10px' }}
          className="btn-primary"
        >
          חידוש המנוי - ₪400 לחודש ←
        </a>
        <a
          href="https://wa.me/972529115377?text=%D7%94%D7%99%D7%99%2C%20%D7%90%D7%A0%D7%99%20%D7%A8%D7%95%D7%A6%D7%94%20%D7%9C%D7%97%D7%96%D7%95%D7%A8%20%D7%9C%D7%94%D7%99%D7%95%D7%AA%20%D7%9E%D7%A0%D7%95%D7%99%20%D7%91%D7%9E%D7%93%D7%91%D7%A8%D7%99%D7%9D%20%D7%A2%D7%A1%D7%A7%D7%90%D7%95%D7%AA"
          target="_blank"
          rel="noopener noreferrer"
          style={{ display: 'block', textAlign: 'center', color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '12.5px', marginTop: '14px' }}
        >
          או שיש שאלה קודם? דברו איתי בוואטסאפ 💬
        </a>
      </div>
    );
  }

  return (
    <div className="wrap">
      <header>
        <Link href="/" className="brand">מסחר <span>אחראי</span> במניות</Link>
        <Link href="/" className="nav-link">בית</Link>
      </header>

      {/* 13.12 (שירן: "מה הכי טוב שיכול להמיר"): לפי ההיגיון של הורמוזי - הבטחה ברורה, ₪1 מול ₪400,
          והכפתור כבר במסך הראשון. ההסבר על מה מקבלים, למה אני, ביטול ושאלות - מתחת לכרטיס, לא לפניו */}
      <h1 style={{ fontSize: '29px', lineHeight: 1.2, fontWeight: 900, margin: '8px 0 10px', textAlign: 'right' }}>חודש שלם בתוך התיק שלי, ב-₪1</h1>
      <p style={{ fontSize: '16px', color: 'var(--text-secondary)', lineHeight: 1.6, margin: '0 0 18px', textAlign: 'right' }}>
        כל עסקה שאני פותחת מגיעה אליך לטלפון ברגע שהיא נפתחת: הסימבול, הכניסה, הסטופ והיעד. בלי לנחש, ובלי לשבת מול המסך כל היום.
      </p>

      <div className="price-card" id="join">
        {/* מועד אחרון אמיתי להטבה (החלטת שירן 26.11.2026) - לעדכן/להסיר אחרי 31.12 */}
        <div style={{ display: 'inline-block', background: 'rgba(255,179,71,0.15)', color: '#ffb347', fontSize: '13px', fontWeight: 700, padding: '4px 12px', borderRadius: '20px', marginBottom: '12px' }}>
          ⏳ ההטבה בתוקף עד 31.12
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: '10px', marginBottom: '6px' }}>
          <span style={{ fontSize: '52px', fontWeight: 900, lineHeight: 1 }}>₪1</span>
          <span style={{ fontSize: '20px', color: 'var(--text-tertiary)', textDecoration: 'line-through' }}>₪400</span>
          <span style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>לחודש הראשון</span>
        </div>
        <div style={{ fontSize: '13.5px', color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: '14px' }}>גישה מלאה, בדיוק כמו כל מנוי. אחר כך ₪400 לחודש, ואפשר לעצור בכל רגע.</div>

        {!fromForm && <div style={{ marginBottom: '12px' }}>
          <div style={{ fontSize: '13px', lineHeight: 1.6, color: 'var(--text-secondary)', marginBottom: '8px', textAlign: 'center' }}>
            שם ונייד לפרטי המנוי:
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <input style={{ flex: 1, minWidth: 0, background: 'var(--bg-surface)', border: '1px solid var(--border-hairline-strong)', borderRadius: '8px', padding: '11px 12px', color: 'var(--text-primary)', fontFamily: 'var(--font-body)', fontSize: '16px' }} placeholder="שם" value={leadName} onChange={(e) => { markFormStart(); setLeadName(e.target.value); }} autoComplete="name" />
            <input style={{ flex: 1, minWidth: 0, background: 'var(--bg-surface)', border: '1px solid var(--border-hairline-strong)', borderRadius: '8px', padding: '11px 12px', color: 'var(--text-primary)', fontFamily: 'var(--font-body)', fontSize: '16px' }} placeholder="נייד" inputMode="tel" dir="ltr" value={leadPhone} onChange={(e) => { markFormStart(); setLeadPhone(e.target.value); }} autoComplete="tel" />
          </div>
          {phoneLooksWrong && <p role="alert" style={{ fontSize: '12.5px', color: 'var(--text-danger, #d9534f)', marginTop: '6px' }}>נראה שחסרה ספרה בנייד - צריך 10 ספרות, למשל 0501234567</p>}
        </div>}

        {showRepeatNotice ? (
          <div style={{ background: 'var(--bg-elevated, rgba(255,255,255,0.04))', borderRadius: '12px', padding: '14px', textAlign: 'center' }}>
            <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: '12px' }}>
              רגע - נראה שכבר הייתם איתנו בעבר וניצלתם את הטבת החודש הראשון. זו לא טעות - פשוט ממשיכים ישר לתשלום הרגיל.
            </p>
            <a
              href={GROW_LINK_FULL_PRICE}
              className="btn-primary"
              style={{ display: 'block', textAlign: 'center', textDecoration: 'none' }}
            >
              להמשך לתשלום - ₪400 לחודש ←
            </a>
          </div>
        ) : (
          <button type="button" className="btn-primary" style={{ display: 'block', width: '100%', textAlign: 'center', opacity: canContinue ? 1 : 0.5, cursor: canContinue ? 'pointer' : 'default' }} onClick={continueToPayment} disabled={!canContinue}>
            {sending ? 'רגע...' : 'להתחיל עכשיו ב-₪1 ←'}
          </button>
        )}
        {/* שורת ביטחון צמודה לכפתור - ברגע ההחלטה, לא רק בפסקה למעלה. לשמור מדויק מול מדיניות הביטול */}
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '6px 14px', marginTop: '12px', fontSize: '13px', fontWeight: 700, color: 'var(--profit)' }}>
          <span>✓ ללא התחייבות</span>
          <span>✓ ביטול בהודעה אחת</span>
          <span>✓ גישה מלאה מיד</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px', marginTop: '8px' }}>
          <span style={{ fontSize: '10px' }}>🔒</span>
          <span style={{ fontSize: '11px', color: 'var(--text-tertiary)' }}>תשלום מאובטח ע"י Grow</span>
        </div>
        {/* מה קורה בדף הבא - 3 מכל 4 שלחצו על ₪1 לא השלימו תשלום (נוב׳ 2026), בעיקר בגלל "הוראת קבע".
            קצר וצמוד לכפתור. לשמור מדויק מול מדיניות הביטול ב-lib/supportBot.ts */}
        <div style={{ background: 'var(--bg-elevated, rgba(255,255,255,0.04))', borderRadius: '12px', padding: '10px 12px', marginTop: '12px', fontSize: '12.5px', lineHeight: 1.7, color: 'var(--text-secondary)', textAlign: 'right' }}>
          <strong style={{ color: 'var(--text-primary)' }}>מה קורה בדף הבא:</strong> בוחרים אשראי או PayBox ומשלמים ₪1, ומיד מגיע למייל קישור כניסה. כתוב שם &quot;הוראת קבע ללא הגבלה&quot; - זה פשוט המנוי החודשי, שרץ עד שמבטלים.
        </div>
      </div>

      {recentClosed.length > 0 && (
        <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-hairline-strong)', borderRadius: '14px', padding: '12px 14px', marginTop: '16px', textAlign: 'right' }}>
          <div style={{ fontWeight: 800, fontSize: '15.5px', marginBottom: '4px' }}>העסקאות האחרונות שנסגרו בתיק</div>
          <div style={{ fontSize: '12.5px', color: 'var(--text-secondary)', marginBottom: '8px' }}>כמו שהן, גם אלה שהפסידו.</div>
          {recentClosed.map((t) => {
            const p = closedPct(t) as number;
            return (
              <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderTop: '1px solid var(--border-hairline-strong)', fontSize: '14px' }}>
                <span><span dir="ltr" style={{ fontWeight: 700 }}>{t.symbol}</span>{t.direction === 'short' && <span style={{ fontSize: '12px', color: 'var(--text-tertiary)' }}> (שורט)</span>}{t.closed_at && <span style={{ fontSize: '12px', color: 'var(--text-tertiary)' }}> · {new Date(t.closed_at).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' })}</span>}</span>
                <span dir="ltr" style={{ fontWeight: 700, color: p >= 0 ? 'var(--profit)' : 'var(--text-danger, #d9534f)' }}>{p >= 0 ? '+' : ''}{p.toFixed(1)}%</span>
              </div>
            );
          })}
          <Link
            href="/portfolio?source=subscribe_proof"
            onClick={() => trackFunnelEvent('subscribe_proof_click')}
            style={{ display: 'block', textAlign: 'center', fontSize: '13px', fontWeight: 700, color: 'var(--lavender)', textDecoration: 'none', marginTop: '8px' }}
          >
            לכל העסקאות בתיק ←
          </Link>
        </div>
      )}

      <h2 style={{ fontSize: '20px', fontWeight: 800, margin: '26px 0 12px', textAlign: 'right' }}>מה מקבלים מהרגע הראשון</h2>
      {[
        { ic: '🔔', t: 'כל עסקה בזמן אמת', d: 'הודעה לטלפון עם הסימבול, הכניסה, הסטופ והיעד, וגם כשמזיזים סטופ או סוגרים.' },
        { ic: '📂', t: 'התיק המלא שלי, פתוח', d: 'כל עסקה פתוחה, למה נכנסתי ואיפה אני יוצאת. מעקב עד שהעסקה נסגרת.' },
        { ic: '🎥', t: 'מסחר תוך-יומי בלייב', d: 'סוחרים יחד בזמן אמת - רואים איך אני נכנסת ויוצאת, ולמה.' },
        { ic: '🤝', t: 'ליווי אישי ממני', d: 'שאלות על עסקה, על התיק שלך או על השיטה - אני עונה אישית.' },
        { ic: '🎓', t: 'ספריית השיעורים המלאה', d: 'עשרות שיעורים מוקלטים, מהבסיס ועד ניהול סיכונים.' },
        { ic: '🧭', t: 'מסלול הסוחר שלי', d: '10 תחנות קצרות, מהצעד הראשון ועד העסקה הראשונה שלך.' },
      ].map((it) => (
        <div key={it.t} style={{ display: 'flex', gap: '12px', background: 'var(--bg-surface)', border: '1px solid var(--border-hairline-strong)', borderRadius: '14px', padding: '12px 14px', marginBottom: '9px', textAlign: 'right' }}>
          <div style={{ fontSize: '24px', flex: '0 0 30px', textAlign: 'center' }} aria-hidden>{it.ic}</div>
          <div><div style={{ fontWeight: 700, fontSize: '15.5px' }}>{it.t}</div><div style={{ fontSize: '13.5px', color: 'var(--text-secondary)', lineHeight: 1.55 }}>{it.d}</div></div>
        </div>
      ))}

      <h2 style={{ fontSize: '20px', fontWeight: 800, margin: '24px 0 12px', textAlign: 'right' }}>למה אני ולא עוד קורס</h2>
      <div style={{ background: 'var(--bg-surface)', borderRight: '3px solid var(--accent, #ff2d78)', borderRadius: '12px', padding: '14px 16px', fontSize: '15.5px', lineHeight: 1.6, textAlign: 'right' }}>
        &quot;אני לא מבטיחה עולמות. אני סוחרת 14 שנה, ואני מראה לכם גם את העסקאות שהפסידו. ככה נראה מסחר אמיתי.&quot;
        <div style={{ fontSize: '13px', color: 'var(--text-tertiary)', marginTop: '6px' }}>שירן דימור</div>
      </div>

      <h2 style={{ fontSize: '20px', fontWeight: 800, margin: '24px 0 12px', textAlign: 'right' }}>אין פה סיכון</h2>
      {[
        <><strong style={{ color: 'var(--profit)' }}>₪1</strong> - לא הנחה, רק כדי לוודא שיש אדם אמיתי מהצד השני. בתמורה - גישה מלאה לחודש שלם.</>,
        <><strong style={{ color: 'var(--profit)' }}>לא מתאים?</strong> הודעה אחת אליי בוואטסאפ או במייל לפני החיוב הבא, ולא תחויבו ב-₪400. בלי שאלות.</>,
        <><strong style={{ color: 'var(--profit)' }}>גישה מיד</strong> - קישור כניסה מגיע למייל ברגע שהתשלום עובר.</>,
      ].map((t, i) => (
        <div key={i} style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-hairline-strong)', borderRadius: '12px', padding: '11px 14px', marginBottom: '8px', fontSize: '14.5px', lineHeight: 1.6, textAlign: 'right' }}>{t}</div>
      ))}

      <h2 style={{ fontSize: '20px', fontWeight: 800, margin: '24px 0 12px', textAlign: 'right' }}>שאלות שחוזרות</h2>
      {[
        { q: 'אין לי ניסיון בכלל. זה מתאים לי?', a: 'כן. מסלול הסוחר מתחיל מאפס, ואת העסקאות אפשר קודם רק לעקוב ולהבין, בלי להשקיע שקל.' },
        { q: 'כמה כסף צריך כדי להתחיל?', a: 'לא הרבה. קובעים סכום שמוכנים לסכן בכל עסקה, ולפיו מחשבים כמה מניות לקנות.' },
        { q: 'צריך לשבת מול המסך כל היום?', a: 'לא. העסקאות הן סווינג, וכשיש עדכון הוא מגיע לטלפון.' },
      ].map((f, i) => (
        <details key={f.q} open={i === 0} style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-hairline-strong)', borderRadius: '12px', padding: '12px 14px', marginBottom: '8px', fontSize: '14.5px', textAlign: 'right' }}>
          <summary style={{ fontWeight: 700, cursor: 'pointer' }}>{f.q}</summary>
          <p style={{ color: 'var(--text-secondary)', margin: '8px 0 0', lineHeight: 1.6 }}>{f.a}</p>
        </details>
      ))}

      {!showRepeatNotice && (
        <a href="#join" onClick={() => trackFunnelEvent('subscribe_bottom_cta')} className="btn-primary" style={{ display: 'block', textAlign: 'center', textDecoration: 'none', margin: '18px 0 10px' }}>
          להתחיל עכשיו ב-₪1 ←
        </a>
      )}

      {/* יציאה רכה למי שעוד לא מוכנים לשלם (11.12): עד עכשיו מי שלא לחץ על ₪1 פשוט עזב ולא נשאר שום
          קשר. במסלול התחנה הראשונה פתוחה, ומתחנה 2 משאירים שם ונייד (path_lead) - ליד במקום אובדן.
          בכוונה קטן ומתחת לכרטיס התשלום, כדי לא להתחרות בכפתור הראשי */}
      {/* יציאה רכה (שירן 13.12: "המטרה - ₪1, ואם לא אז שיפעילו לפחות התראות"): מי שלא משלם עכשיו מפעיל
          התראות בחינם - מקבל הודעה על כל עסקה חדשה, ונפתח לו מסלול הסוחר. גם למי שהגיע מטופס הלידים */}
      {!showRepeatNotice && (
        <Link
          href="/alerts?source=subscribe_exit"
          onClick={() => trackFunnelEvent('subscribe_alerts_click')}
          style={{ display: 'block', textAlign: 'center', fontSize: '13px', color: 'var(--text-secondary)', textDecoration: 'none', margin: '4px 0 16px' }}
        >
          לא עכשיו? <strong style={{ color: 'var(--lavender)' }}>מסלול הסוחר + עדכונים, בחינם</strong> - שם ומייל, והמסלול נשלח אליך למייל ←
        </Link>
      )}

      <p style={{ fontSize: '11px', color: 'var(--text-tertiary)', textAlign: 'center' }}>
        אפשר לבטל בכל רגע נתון, בלי קנס ובלי שאלות - החיוב החודשי חוזר בתאריך ההרשמה שלך, וביטול לפני מועד החיוב הבא מונע את החיוב. הגישה המלאה נפתחת מיד אחרי אימות הכרטיס.
      </p>

      <div style={{ textAlign: 'center', marginTop: '10px' }}><TradeDisclaimer /></div>

    </div>
  );
}
