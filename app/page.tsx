'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { captureSourceFromUrl } from '@/lib/attribution';
import { supabase, getResilientUser } from '@/lib/supabase';
import { hasActiveEntitlement } from '@/lib/entitlement';
import AlertsSignup from '@/components/AlertsSignup';
import MemberHome, { MemberGreeting } from '@/components/MemberHome';
import Reveal from '@/components/Reveal';
import SiteHeader from '@/components/SiteHeader';
import OnboardingCard from '@/components/OnboardingCard';
import MemberMessageCard from '@/components/MemberMessageCard';
import MemberGoalsCard from '@/components/MemberGoalsCard';
import WeekAtUs, { type OpenTrade } from '@/components/WeekAtUs';
import { hasPushSubscription } from '@/lib/course/progress';

type Trade = {
  id: string;
  direction: string;
  symbol: string;
  entry_price: number;
  current_price: number | null;
  exit_price: number | null;
  status: string;
  realized_pnl_usd: number | null;
  closed_at: string | null;
};

export default function HomePage() {
  const [openCount, setOpenCount] = useState(0);
  const [showStickyCta, setShowStickyCta] = useState(false);
  const [hasFullAccess, setHasFullAccess] = useState(false);
  // מנוי/ה מקבל/ת עמוד בית אישי במקום דף המכירה (שירן 6.12). עד שהבדיקה מסתיימת לא מציגים את דף
  // המכירה למנוי/ה - accessChecked; ואם הבדיקה נתקעת (רשת), אחרי 2.5 שניות מציגים כמבקר/ת
  const [accessChecked, setAccessChecked] = useState(false);
  const [firstName, setFirstName] = useState('');
  // ליד שכבר מקבל/ת התראות - הכפתור הצף מזמין לשלב הבא (₪1) במקום "להפעיל התראות" שכבר פעילות
  const [pushOn, setPushOn] = useState(false);
  const [lastOpen, setLastOpen] = useState<OpenTrade | null>(null);
  const [riskKept, setRiskKept] = useState<{ kept: number; total: number } | null>(null);
  useEffect(() => {
    captureSourceFromUrl();
    loadTrades();
    hasPushSubscription().then(setPushOn).catch(() => {});
    const t = window.setTimeout(() => setAccessChecked(true), 2500);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    function onScroll() {
      setShowStickyCta(window.scrollY > 500);
    }
    window.addEventListener('scroll', onScroll);
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // ניווט מ-/portfolio (ומכל מקום אחר) ל-"#step2-full-access" - Next.js מנווט בצד הלקוח
  // בלי לרענן את הדף, ולכן לא מקבלים את ההתנהגות הטבעית של הדפדפן שפותחת <details> סגור
  // וגוללת אליו לבד. צריך לעשות את זה ביד
  useEffect(() => {
    if (window.location.hash !== '#step2-full-access') return;
    const el = document.getElementById('step2-full-access');
    if (!el) return;
    const details = el.closest('details');
    if (details) details.open = true;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('attention-pulse');
    setTimeout(() => el.classList.remove('attention-pulse'), 2000);
  }, []);

  async function loadTrades() {
    try {
      try {
        // getResilientUser נופל חזרה ל-session המקומי אם האימות מול השרת נכשל (רשת חלשה) -
        // כישלון כאן לא אמור לחסום את טעינת העסקאות הציבוריות שממשיכה מתחת
        const user = await getResilientUser();
        if (user) {
          const { data: profile } = await supabase.from('profiles').select('role, full_name, subscription_status, subscription_paid_until').eq('id', user.id).single();
          // אדמין (שירן) רואה את עמוד הבית כמו מבקר/ת - כדי לראות מה כולם רואים
          setHasFullAccess(hasActiveEntitlement(profile) && profile?.role !== 'admin');
          setFirstName(((profile?.full_name as string | null) || '').trim().split(/\s+/)[0] || '');
        }
      } catch (authErr) {
        console.error('homepage auth check failed', authErr);
      }
      setAccessChecked(true);

      // דרך /api/portfolio/trades ולא קריאה ישירה לטבלת trades מהדפדפן - ר' הערה מקבילה
      // ב-app/portfolio/page.tsx. עמוד הבית לא צריך סימבולים בכלל (רק ספירה וסכומים), אבל
      // עדיין עובר דרך אותו endpoint כדי לא להשאיר נתיב גישה ישיר נוסף לטבלה מהדפדפן
      const res = await fetch(`/api/portfolio/trades?closedLimit=80&_t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('שגיאה בטעינת נתוני התיק');
      const { open, closed, initialBalance } = await res.json();

      if (open) {
        setOpenCount(open.length);
        // העסקה האחרונה שנפתחה (עסקת אם, לא חצי שנמכר) - לכרטיס "השבוע אצלנו"
        const parents = (open as (OpenTrade & { parent_trade_id?: string | null })[]).filter((t) => !t.parent_trade_id);
        setLastOpen(parents.sort((a, b) => +new Date(b.opened_at) - +new Date(a.opened_at))[0] || null);
      }
      void initialBalance;
      if (closed && closed.length > 0) {
        // כמה מהעסקאות שנסגרו בשנה האחרונה נשארו בתוך הסיכון שנקבע מראש (עד 110% ממנו)
        const yearAgo = Date.now() - 365 * 864e5;
        const c = (closed as { closed_at: string; realized_pnl_usd: number | string | null; risk_amount_usd: number | string | null; parent_trade_id?: string | null }[])
          .filter((t) => !t.parent_trade_id && t.closed_at && +new Date(t.closed_at) > yearAgo && t.realized_pnl_usd !== null && Number(t.risk_amount_usd) > 0);
        setRiskKept({ kept: c.filter((t) => Number(t.realized_pnl_usd) >= -1.1 * Number(t.risk_amount_usd)).length, total: c.length });
      }
    } catch (e) {
      // בלי try/catch כאן, שגיאה הייתה משאירה את התצוגה בשקט על 0 עסקאות בלי שום סימן לבעיה
      console.error('homepage loadTrades failed', e);
    }
  }

  // גוללת לכפתור ההתראות בראש הדף ומדגישה אותו לרגע (פעימת מסגרת) - כדי שכפתורי "הפעלה ללא
  // עלות" במקומות אחרים בדף לא ישאירו את המשתמש תוהה לאן בדיוק להסתכל אחרי הגלילה
  function scrollToHeroNotify() {
    const el = document.getElementById('hero-notify');
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('attention-pulse');
    window.setTimeout(() => el.classList.remove('attention-pulse'), 1700);
  }

  return (
    <div className="wrap">
      <SiteHeader />

      {/* מסלול החודש הראשון - מוצג רק למנוי ב-30 הימים הראשונים (הכרטיס בודק בעצמו) */}
      {accessChecked && hasFullAccess && <MemberGreeting firstName={firstName} />}
      <MemberMessageCard />
      <MemberGoalsCard />
      <OnboardingCard />

      {!accessChecked ? (
        <div style={{ minHeight: '60vh' }} />
      ) : hasFullAccess ? (
        <MemberHome />
      ) : (
      <>
      {/* 16.12.2026 - עיצוב 2026 (שירן: "הכל ריבוע... אין פלואו, אין חצים, אין תהליך... שיהיה נעים, מזמין, ממיר,
          לא מאיים ולא יותר מדי"). מסך ראשון: מי היא + צעד אחד ברור (מסלול הסוחר + עדכונים למייל). אחריו תהליך
          של 3 צעדים בזרימה, הוכחה חיה (השבוע אצלנו), המנוי, ומי אני. ה-₪1 רק בכרטיס המנוי ובדף ההרשמה */}
      <section className="h26-hero">
        <div className="h26-photo-wrap">
          <div className="h26-ring"><img src="/shiran-photo.jpg" alt="שירן דימור" className="h26-photo" /></div>
          {openCount > 0 && <span className="h26-live"><span className="h26-dot" aria-hidden /> {openCount} עסקאות פתוחות בתיק עכשיו</span>}
        </div>
        <h1 className="h26-title">סוחרת 14 שנה.<br /><span className="h26-grad">מראה את הכול</span> - גם את ההפסדים.</h1>
        <p className="h26-sub">קהילה שסוחרת ולומדת ביחד, בלי הבטחות ובלי הייפ. מתחילים בחינם, בקצב שלכם.</p>
        <div className="h26-cta-row">
          <button type="button" className="h26-btn" onClick={scrollToHeroNotify}>מסלול הסוחר + עדכונים, בחינם</button>
          <Link href="/subscribe" className="h26-btn-ghost">מה יש במנוי ←</Link>
        </div>
      </section>

      <Reveal>
        <section className="h26-flow" aria-label="איך זה עובד">
          <div className="h26-flow-title">איך זה עובד</div>
          <ol className="h26-steps">
            <li className="h26-step">
              <span className="h26-step-num">1</span>
              <span className="h26-step-body"><b>נרשמים בחינם</b><span>שם ומייל - ומסלול הסוחר שלי מגיע אליכם, עם עדכון בכל עסקה שאני פותחת</span></span>
            </li>
            <li className="h26-step">
              <span className="h26-step-num">2</span>
              <span className="h26-step-body"><b>לומדים ורואים מקרוב</b><span>10 תחנות קצרות, תיק שקוף עם כל העסקאות, ומפגשים פתוחים לכולם</span></span>
            </li>
            <li className="h26-step">
              <span className="h26-step-num">3</span>
              <span className="h26-step-body"><b>מצטרפים כשמרגיש נכון</b><span>כל עסקה בזמן אמת עם כניסה, סטופ ויעד, לייבים וליווי ממני</span></span>
            </li>
          </ol>
        </section>
      </Reveal>

      <div id="hero-notify" className="h26-signup">
        <AlertsSignup compact />
      </div>

      <Reveal>
        <WeekAtUs lastOpen={lastOpen} riskKept={riskKept} onAlerts={scrollToHeroNotify} />
      </Reveal>

      <Reveal>
        <section className="h26-member" id="step2-full-access">
          <div className="h26-member-tag">הקהילה - מדברים עסקאות</div>
          <h2 className="h26-member-title">לסחור לצדי, עסקה אחרי עסקה</h2>
          <ul className="h26-checks">
            <li><b>כל עסקה בזמן אמת</b> - מניה, כניסה, סטופ ויעד, ישר לטלפון</li>
            <li><b>לייבים</b> - אני סוחרת ומסבירה מה עובר לי בראש</li>
            <li><b>ספריית השיעורים המלאה</b> ומסלול הסוחר</li>
            <li><b>ליווי ממני</b> - שאלות על עסקה, על התיק, על השיטה</li>
            <li><b>תיק שקוף</b> - כולל העסקאות שהפסידו</li>
          </ul>
          <div className="h26-price">₪400 לחודש<span> · החודש הראשון ב-₪1 עד 31.12</span></div>
          <Link href="/subscribe" className="h26-btn" style={{ display: 'block', textAlign: 'center' }}>להצטרף לקהילה ←</Link>
          <div className="h26-fine">בלי התחייבות. ביטול בהודעה אחת.</div>
        </section>
      </Reveal>

      <Reveal className="about-feature">
        <div className="af-photo-ring"><img className="af-photo" src="/shiran-photo.jpg" alt="שירן דימור" /></div>
        <div className="af-text">
          <div className="af-label">מי אני</div>
          <p className="af-main">שירן דימור, סוחרת 14 שנה בשוק. לא הפכתי למיליארדרית, ולא אבטיח לך שזה יקרה. מה שכן - <strong>למדתי לנהל סיכונים כמו שצריך</strong>, פחות מלהיב מרכב יוקרה באינסטגרם, אבל הרבה יותר מציאותי לאורך זמן. ואת זה אני רוצה ללמד גם אותך.</p>
        </div>
      </Reveal>

      <Reveal>
        <div className="section-label" style={{ marginTop: '30px' }}><h2>שאלות שנשאלות הרבה</h2></div>
      </Reveal>
      <div className="faq-list">
        <details className="faq-item">
          <summary>למי זה מתאים?</summary>
          <p>לאנשים רגילים - שכירים, הורים, עצמאיים, סטודנטים - שרוצים שהחיסכון יעשה משהו, בלי לשבת כל היום מול מסכים. גם בלי שום ניסיון, וגם למי שכבר ניסה ולא הסתדר. <strong>פחות מתאים</strong> למי שמחפש רווח מובטח או כסף מהיר, או מתכוון לסחור בכסף שהוא צריך למחיה.</p>
        </details>
        <details className="faq-item">
          <summary>צריך ניסיון קודם בשוק ההון?</summary>
          <p><strong>ממש לא</strong>. מסלול הסוחר מתחיל מהבסיס - מה זו מניה ואיך קוראים התראה - ועד העסקה הראשונה.</p>
        </details>
        <details className="faq-item">
          <summary>כמה זמן ביום זה דורש?</summary>
          <p>זה נבנה לאנשים עם עבודה וחיים. אפשר להסתפק בכמה דקות כל כמה ימים. מסחר תוך-יומי הוא אופציה, לא חובה.</p>
        </details>
        <details className="faq-item">
          <summary>כמה כסף צריך כדי להתחיל?</summary>
          <p>ברוב המקרים שראינו, סכום התחלתי סביר הוא ₪10,000-15,000 - אבל זה משתנה מאדם לאדם. יש גם מי שמתחילים בלי תיק משלהם, דרך תיקים ממומנים (Funded Accounts).</p>
        </details>
        <details className="faq-item">
          <summary>זה בטוח? יש סיכון להפסיד כסף?</summary>
          <p>כן, יש סיכון - זה שוק ההון, ומי שמבטיח אחרת כדאי לברוח ממנו. המטרה שלי היא ללמד ניהול סיכון נכון, לא להבטיח רווחים.</p>
        </details>
        <details className="faq-item">
          <summary>ואם אני רוצה לבטל את המנוי?</summary>
          <p>אפשר לבטל בכל רגע, בלי קנס ובלי שאלות. החיוב חוזר בתאריך ההרשמה, וביטול עד יום לפני מונע את החיוב הבא.</p>
        </details>
      </div>

      <Reveal>
        <div className="quote-block">
          <span className="qmark" aria-hidden="true">"</span>
          <p>השוק לא תמיד פשוט,<br />הדרך לסחור בו יכולה להיות.</p>
          <span className="qauthor">שירן דימור</span>
        </div>
      </Reveal>
      </>
      )}

      {showStickyCta && !hasFullAccess && accessChecked && (
        <div className="sticky-cta">
          {pushOn ? (
            <Link href="/subscribe" style={{ display: 'block', textAlign: 'center', textDecoration: 'none' }} className="sticky-cta-link">מדברים עסקאות - חודש ראשון ב-₪1 ←</Link>
          ) : (
            <button onClick={scrollToHeroNotify}>
              מסלול הסוחר + עדכונים - בחינם
            </button>
          )}
        </div>
      )}
    </div>
  );
}
