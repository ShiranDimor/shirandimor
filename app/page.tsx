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
import CountUp from '@/components/CountUp';
import WeekAtUs, { type OpenTrade } from '@/components/WeekAtUs';
import TradeDisclaimer from '@/components/TradeDisclaimer';
import { hasPushSubscription } from '@/lib/course/progress';
import { trackFunnelEvent } from '@/lib/trackEvent';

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
      <div className="hero-v2">
        <div className="eyebrow">שירן דימור</div>
        <h1>קהילה שסוחרת ולומדת <em>ביחד</em><br />מהיום הראשון, ועד שירידות בשוק מפסיקות להפחיד.</h1>
        {/* הכפתור מיד אחרי הכותרת ולא אחרי הפסקה (בקר האיכות 11.12): בנייד 390px הכפתור היה מתחת
            לקפל, מאחורי באנר העוגיות והתפריט התחתון - במסך הראשון לא היה שום צעד הבא */}
        <Link href="/subscribe" className="quick-link-accent">מדברים עסקאות - חודש ראשון ב-₪1 ←</Link>
        {/* מועד אחרון אמיתי להטבה (החלטת שירן 26.11.2026) - לעדכן/להסיר אחרי 31.12 */}
        <p style={{ fontSize: '13px', fontWeight: 700, color: 'var(--loss)', textAlign: 'center', margin: '-4px 0 6px' }}>ההטבה של חודש ראשון ב-₪1 בתוקף עד 31.12.2026</p>
        <p style={{ fontSize: '11px', color: 'var(--text-tertiary)', textAlign: 'center', margin: '0 0 16px' }}>לאחר מכן ₪400/חודש · בלי התחייבות, ביטול קל בכל רגע</p>

        <p>לייבים פעמיים בשבוע שבהם אני סוחרת תוך-יומי בזמן אמת ומלמדת תוך כדי, ועוד עסקאות סווינג שאני משתפת לאורך השבוע ישר דרך האתר. כל אחד בקצב ובטווח שמתאים לו - בלי הבטחות תשואה, ובלי שזה יהפוך למשרה שנייה.</p>

        <div id="hero-notify">
          <AlertsSignup compact />
        </div>
      </div>

      {/* מנהל אזור המסלול (13.12): מ-10.12 רק 6 מ-69 מבקרים לא-מנויים הגיעו ל"מסלול הסוחר", ואף אחד
          לא עבר את התחנה הראשונה - מדף הבית הכניסה היחידה הייתה כפתור קטן בשורת הקישורים. כרטיס "טעימה"
          שמוביל ישר לתחנה 1 (פתוחה בלי הרשמה), למי שעוד לא מוכן ל-₪1 */}
      <Link href="/path/start" onClick={() => trackFunnelEvent('home_path_click')}
        style={{ display: 'flex', alignItems: 'center', gap: 14, textDecoration: 'none', color: 'inherit', margin: '0 0 18px', padding: '14px 16px', borderRadius: 16,
          border: '1px solid rgba(255,45,120,0.35)', background: 'radial-gradient(120% 140% at 100% 0%, rgba(255,45,120,0.14), transparent 60%), var(--bg-surface)' }}>
        <span aria-hidden style={{ fontSize: 26, flex: 'none' }}>🗺️</span>
        <span style={{ flex: 1 }}>
          <span style={{ display: 'block', fontSize: 15.5, fontWeight: 800 }}>עוד לא בטוחים? מתחילים בחינם</span>
          <span style={{ display: 'block', fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55, marginTop: 2 }}>מסלול הסוחר שלי - 10 תחנות קצרות, מהבסיס ועד העסקה הראשונה. התחנה הראשונה פתוחה עכשיו, בלי הרשמה, כמה דקות.</span>
        </span>
        <span style={{ flex: 'none', fontWeight: 800, color: 'var(--text-primary)', fontSize: 14 }}>לתחנה 1 ←</span>
      </Link>

      <Reveal className="trust-strip">
        <div className="trust-item"><div className="num"><CountUp value={0} suffix="%" /></div><div className="lbl">הבטחות תשואה</div></div>
        <div className="trust-item"><div className="num"><CountUp value={100} suffix="%" /></div><div className="lbl">שקיפות, כולל הפסדים</div></div>
        <div className="trust-item"><div className="num"><CountUp value={3} /></div><div className="lbl">סגנונות מסחר, קהילה אחת</div></div>
      </Reveal>

      <Reveal className="about-feature">
        <div className="af-photo-ring"><img className="af-photo" src="/shiran-photo.jpg" alt="שירן דימור" /></div>
        <div className="af-text">
          <div className="af-label">מי אני</div>
          <p className="af-main">שירן דימור, סוחרת 14 שנה בשוק. לא הפכתי למיליארדרית, ולא אבטיח לך שזה יקרה. מה שכן - <strong>למדתי לנהל סיכונים כמו שצריך</strong>, פחות מלהיב מרכב יוקרה באינסטגרם, אבל הרבה יותר מציאותי לאורך זמן. ואת זה אני רוצה ללמד גם אותך.</p>
        </div>
      </Reveal>

      <Reveal>
        <div className="section-label"><h2>אז למי זה מתאים?</h2></div>
        <div className="tag-row">
          <span className="tag-chip">שכירים</span><span className="tag-chip">הורים</span><span className="tag-chip">עצמאיים</span><span className="tag-chip">סטודנטים</span><span className="tag-chip">עם ניסיון לא מוצלח</span><span className="tag-chip">בלי שום ניסיון</span>
        </div>

        <details className="section-collapse">
          <summary>
            <h2>עוד קצת פרטים - למי זה כן ולא מתאים</h2>
            <span className="collapse-chevron">▾</span>
          </summary>
          <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-hairline-strong)', borderTop: 'none', borderRadius: '0 0 10px 10px', padding: '16px' }}>
            <p style={{ fontSize: '14px', color: 'var(--text-secondary)', lineHeight: 1.65, marginBottom: '14px' }}>
              <strong style={{ color: 'var(--text-primary)' }}>אנשים רגילים, לא סוחרים במשרה מלאה</strong> - שרוצים שהחיסכון שלהם יעשה משהו חוץ מלשבת בעו"ש, בלי לשבת כל היום מול מסכים ובלי לעזוב את מה שהם כבר עושים.
            </p>
            <div className="stat-callout" style={{ marginBottom: '20px' }}>
              <div className="sc-num"><CountUp value={90} suffix="%" /></div>
              <p>הסיבה האמיתית לכך שרוב האנשים לא מתחילים להשקיע, או נושרים אחרי כמה חודשים, היא לא חוסר ידע - זה <strong>הפן המנטלי</strong>. הפחד להפסיד, הקושי לקבל הפסד, וחוסר הסבלנות להישאר בתהליך. אבל בעיקר הבהלה מהתחום עצמו, וההרגשה של "צריך לדעת המון" ו"מה אני בכלל קשור לזה".</p>
            </div>

            <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--loss)', marginBottom: '8px' }}>למי זה פחות מתאים</div>
            <div className="not-fit" style={{ marginBottom: '20px' }}>
              <div>– מי שמחפש רווח מובטח או כסף מהיר (אין כאן קוד סודי שפיצחתי לבד, ואני לא ממציאה מחדש את הגלגל - יש שיטה שעובדת, לא קסם)</div>
              <div>– מי שרוצה שמישהי אחרת תקבל עבורו את כל ההחלטות</div>
              <div>– מי שמתכוון לסחור בכסף שהוא צריך למחיה, או בהלוואה</div>
              <div>– מי שלא מבין שהפסדים הם חלק מהמסחר</div>
            </div>

            <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--profit)', marginBottom: '8px' }}>למי זה כן מתאים</div>
            <div className="not-fit">
              <div>– מי שרוצה תיק מסחר אמיתי ושקוף, כולל רווחים והפסדים</div>
              <div>– מי שרוצה ליווי אישי ממני וקהילה תומכת לאורך הדרך</div>
              <div>– מי שרוצה ללמוד גם את החלק הכי משמעותי - הפן המנטאלי</div>
              <div>– מי שרוצה גישה למסחר תוך-יומי, סווינג והשקעות לטווח ארוך</div>
            </div>
          </div>
        </details>
      </Reveal>

      <Reveal>
        <WeekAtUs lastOpen={lastOpen} riskKept={riskKept} onAlerts={scrollToHeroNotify} />
      </Reveal>

      <Reveal>
        <details className="section-collapse">
          <summary>
            <h2>איך מתחילים? השוואה מלאה בין שני המסלולים</h2>
            <span className="collapse-chevron">▾</span>
          </summary>
          <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-hairline-strong)', borderTop: 'none', borderRadius: '0 0 10px 10px', padding: '16px' }}>
            <p style={{ fontSize: '13px', color: 'var(--text-tertiary)', marginBottom: '16px' }}>שני צעדים פשוטים - מתחילים בלי להוציא כלום, ומשדרגים כשנוח לכם.</p>
            <div className="groups-compare">
              <div className="group-card free">
                <div className="gc-tag" style={{ background: 'var(--profit-bg)', color: 'var(--profit)' }}>צעד 1</div>
                <h3>עדכונים בזמן אמת</h3>
                <div className="gc-price">ללא עלות</div>
                <div style={{ fontSize: '11px', color: 'var(--text-tertiary)', marginTop: '-10px', marginBottom: '14px' }}>בלי התחייבות, בלי לחץ</div>
                <div className="gc-perks">
                  <div><strong>התראה לנייד</strong> ברגע שאני פותחת עסקה חדשה בתיק (הפרטים עצמם - במנוי)</div>
                  <div><strong>תזכורת לפני כל לייב</strong>, ועדכונים חשובים מהשוק - בלי רעש</div>
                  <div><strong>מסלול הסוחר המלא</strong> - 10 תחנות קצרות, מהבסיס ועד ניהול סיכון</div>
                  <div><strong>שיעורי בסיס פתוחים</strong> בספרייה - שאר השיעורים וההקלטות נפתחים במנוי</div>
                  <div>הפעלה בלחיצה אחת - <strong>ללא התחייבות</strong> וללא עלות</div>
                  <div>אפשר לשדרג ל"מדברים עסקאות" בכל שלב, <strong>בקצב האישי</strong></div>
                </div>
                <a className="gc-cta" href="#hero-notify" onClick={(e) => { e.preventDefault(); scrollToHeroNotify(); }}>הפעלה ללא עלות ↑</a>
              </div>
              <div className="group-card paid" id="step2-full-access" style={{ scrollMarginTop: '90px' }}>
                <div className="gc-tag">צעד 2 · גישה מלאה</div>
                <h3>מדברים עסקאות</h3>
                <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: 1.55, marginBottom: '10px' }}>
                  <strong style={{ color: 'var(--lavender)' }}>לומדים לסחור לצדי, בלי ידע מוקדם</strong>.
                </p>
                <div className="gc-price">₪400 לחודש <span style={{ color: 'var(--profit)', fontWeight: 600 }}>· חודש ראשון ב-₪1</span></div>
                <div style={{ fontSize: '11px', color: 'var(--text-tertiary)', marginTop: '-10px', marginBottom: '14px' }}>מנוי חודשי · ללא התחייבות</div>
                <div className="gc-perks">
                  <div>כל מה שיש בעדכונים החינמיים - <strong>ועוד</strong>:</div>
                  <div><strong>לייבים פעמיים בשבוע</strong> - מסחר תוך-יומי בזמן אמת, ולומדים תוך כדי</div>
                  <div><strong>עסקאות סווינג</strong> שאני משתפת לאורך השבוע, ישר דרך האתר</div>
                  <div><strong>ספריית השיעורים המלאה פתוחה</strong> - מתוך-יומי ועד השקעה לטווח ארוך</div>
                  <div><strong>ליווי אישי</strong> - לצד קהילת סוחרים סגורה לדיון מעמיק</div>
                  <div><strong>יומן מסחר שקוף</strong> - כולל עסקאות מפסידות</div>
                  <div><strong>כלי תוכנית מסחר אישית</strong> - לבנות את השיטה שלך</div>
                </div>
                <Link className="gc-cta" href="/subscribe">לפרטים על מדברים עסקאות</Link>
              </div>
            </div>
          </div>
        </details>
      </Reveal>

      <Reveal>
        <div className="section-label" style={{ marginTop: '30px' }}><h2>שאלות שנשאלות הרבה</h2></div>
      </Reveal>
      <div className="faq-list">
        <Reveal delay={0}>
          <details className="faq-item" style={{ borderRightColor: 'var(--profit)' }}>
            <summary>מי את בעצם, ומה עושים כאן?</summary>
            <p>אני שירן, סוחרת פעילה 14 שנה. בניתי כאן קהילה שלומדת וסוחרת את השוק ביחד - בלי הבטחות עושר ובלי שיטות פלא, רק עבודה שיטתית וליווי אמיתי. כל אחד בחשבון שלו, רואה מה אני עושה בזמן אמת ומחליט בעצמו - כולל את ההפסדים, לא רק את ההצלחות. הכי פשוט להתחיל עם עדכונים בזמן אמת בחינם, ולהחליט משם אם רוצים להתקדם.</p>
            <a href="#hero-notify" className="faq-cta" onClick={(e) => { e.preventDefault(); scrollToHeroNotify(); }}>🔔 הפעלת עדכונים בזמן אמת - ללא עלות ←</a>
          </details>
        </Reveal>
        <Reveal delay={15}>
          <details className="faq-item" style={{ borderRightColor: 'var(--orange)' }}>
            <summary>איך הלייבים עובדים בפועל?</summary>
            <p>פעמיים בשבוע, בזמנים קבועים שמתפרסמים מראש בעמוד הלייבים - אני סוחרת תוך-יומי בזמן אמת, ומלמדת תוך כדי. באמצע השבוע אני משתפת גם עסקאות סווינג שאני נכנסת אליהן, ישר דרך האתר - כך שגם בימים בלי לייב יש מה לעקוב אחריו.</p>
          </details>
        </Reveal>
        <Reveal delay={30}>
          <details className="faq-item" style={{ borderRightColor: 'var(--teal)' }}>
            <summary>צריך ניסיון קודם בשוק ההון?</summary>
            <p><strong>ממש לא</strong>. זה מתאים גם למי שמעולם לא סחר, וגם למי שכבר ניסה ולא הסתדר. מתחילים מהבסיס, ביחד.</p>
          </details>
        </Reveal>
        <Reveal delay={60}>
          <details className="faq-item" style={{ borderRightColor: 'var(--orange)' }}>
            <summary>צריך קודם לעשות קורס יקר?</summary>
            <p>לא. אפשר לשלם אלפי שקלים על קורס עם הבטחות ליאכטה, ועדיין לא לדעת אם התחום בכלל מתאים לך. הדרך הכי נכונה וזולה להבין את זה לעומק היא פשוט לנסות חודש שלם (₪1) ולראות מבפנים מה זה תיק השקעות, איך שוק ההון עובד בפועל, ומה השיטה - במקום לצבור תיאוריה על הנייר לפני שמעיזים.</p>
          </details>
        </Reveal>
        <Reveal delay={120}>
          <details className="faq-item" style={{ borderRightColor: 'var(--lavender)' }}>
            <summary>כמה זמן ביום זה דורש?</summary>
            <p>זה נבנה בדיוק בשביל אנשים עם עבודה וחיים - לא צריך לשבת שעות מול המסך. אפשר להסתפק בהשקעה של כמה דקות כל כמה ימים. מסחר תוך-יומי הוא אופציה, לא חובה.</p>
          </details>
        </Reveal>
        <Reveal delay={180}>
          <details className="faq-item" style={{ borderRightColor: 'var(--profit)' }}>
            <summary>מה קורה אם אני רוצה לבטל?</summary>
            <p>אפשר לבטל בכל רגע נתון, בלי קנס ובלי שאלות. החיוב החודשי חוזר בתאריך ההרשמה שלך - למשל, הרשמה ב-13 בחודש = חיוב בכל 13 בחודש. ביטול עד יום לפני מועד החיוב הבא (כולל אותו יום, כלומר עד ה-12 בדוגמה) מונע את החיוב הבא. אם החיוב כבר בוצע - זה תשלום מראש על חודש נוסף, וההצטרפות ממשיכה עד סופו.</p>
          </details>
        </Reveal>
        <Reveal delay={240}>
          <details className="faq-item" style={{ borderRightColor: 'var(--teal)' }}>
            <summary>זה בטוח? יש סיכון להפסיד כסף?</summary>
            <p>כן, יש סיכון - זה שוק ההון, לא פיקדון בבנק ולא עסקה עם תוצאה מובטחת, ומי שמבטיח לך אחרת - כדאי לברוח. המטרה שלי היא ללמד ניהול סיכון נכון, לא להבטיח רווחים.</p>
          </details>
        </Reveal>
        <Reveal delay={300}>
          <details className="faq-item" style={{ borderRightColor: 'var(--lavender)' }}>
            <summary>כמה כסף צריך כדי להתחיל?</summary>
            <p>ברוב המקרים שראינו, סכום התחלתי שסביר ועובד נמצא בטווח ₪10,000-15,000 - אבל זה משתנה מאדם לאדם. יש מי שמתחילים עם תיק מסחר גדול יותר, ויש מי שמתחילים עם תיק קטן מזה. ויש גם כאלה שמתחילים בכלל בלי תיק מסחר משלהם, וסוחרים דרך תיקים ממומנים (Funded Accounts).</p>
          </details>
        </Reveal>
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
              הפעלת עדכונים בזמן אמת - ללא עלות
            </button>
          )}
        </div>
      )}
    </div>
  );
}
