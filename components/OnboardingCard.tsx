'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import PushNotificationButton from '@/components/PushNotificationButton';

// "הצעדים הראשונים שלך" - מסלול החודש הראשון (שירן 3.12, לפי הטיוטה שאישרה).
// עקרונות שהיא אישרה: צעד אחד בולט בכל פעם, בלי ימים/איחורים/אדום, אפשר לצמצם בלחיצה,
// ואחרי שהכל בוצע - כרטיס סיום שנעלם לבד אחרי יומיים
type Steps = { push: boolean; lesson: boolean; live: boolean; journal: boolean; portfolio: boolean };
type Data = {
  show: boolean;
  firstName?: string;
  isNew?: boolean;
  steps?: Steps;
  firstLesson?: { id: string; title: string } | null;
  nextLive?: { id: string; title: string; scheduledAt: string } | null;
};

const ORDER: (keyof Steps)[] = ['push', 'lesson', 'live', 'journal', 'portfolio'];
const DONE_LABEL: Record<keyof Steps, string> = {
  push: 'הפעלת התראות',
  lesson: 'עברת את התחנה הראשונה ב"מסלול הסוחר שלי"',
  live: 'הגעת ללייב',
  journal: 'רשמת עסקה ראשונה ביומן',
  portfolio: 'הכרת את התיק',
};
const TODO_LABEL: Record<keyof Steps, string> = {
  push: 'להפעיל התראות',
  lesson: 'לעבור את התחנה הראשונה ב"מסלול הסוחר שלי"',
  live: 'להגיע ללייב אחד',
  journal: 'לרשום עסקה ראשונה ביומן',
  portfolio: 'להכיר את התיק והעסקאות הפתוחות',
};

function liveWhen(iso: string) {
  const d = new Date(iso);
  const day = d.toLocaleDateString('he-IL', { weekday: 'long', timeZone: 'Asia/Jerusalem' });
  const time = d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' });
  return `${day} ${time}`;
}

export default function OnboardingCard() {
  const [data, setData] = useState<Data | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [hiddenForGood, setHiddenForGood] = useState(false);

  async function load() {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const res = await fetch('/api/member/onboarding', { headers: { Authorization: `Bearer ${session.access_token}` }, cache: 'no-store' });
      if (!res.ok) return;
      const json = await res.json();
      // שירן 14.12: אם ההתראות כבר פעילות במכשיר הזה - הצעד בוצע, בלי קשר למה שהשרת יודע (למשל מכשיר שנרשם
      // תחת חשבון אחר). לא מציגים "הצעד הבא: להפעיל התראות" ליד "העדכונים שלך פעילים"
      try {
        if (json?.steps && !json.steps.push && 'serviceWorker' in navigator && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          const reg = await navigator.serviceWorker.getRegistration();
          if (await reg?.pushManager.getSubscription()) json.steps.push = true;
        }
      } catch { /* ignore */ }
      setData(json);
    } catch { /* לא קריטי - פשוט לא מציגים */ }
  }

  useEffect(() => {
    try { setCollapsed(localStorage.getItem('sd_onb_collapsed') === '1'); } catch { /* ignore */ }
    load();
    // חזרה לכרטיסייה (למשל אחרי הפעלת התראות או צפייה בשיעור) - מרעננים את הסימונים
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    // 14.12: ההתראות במכשיר פעילות אבל נשמרו קודם תחת חשבון אחר/בלי חשבון - הכפתור משייך אותן בשקט
    // לחשבון המחובר, ואז מרעננים כאן כדי שהצעד יסומן מיד (בלי זה הכרטיס אמר "להפעיל התראות" ליד "פעילים")
    window.addEventListener('push-linked', onFocus);
    return () => { window.removeEventListener('focus', onFocus); window.removeEventListener('push-linked', onFocus); };
  }, []);

  const steps = data?.steps;
  const doneCount = steps ? ORDER.filter((k) => steps[k]).length : 0;
  const allDone = !!steps && doneCount === ORDER.length;

  useEffect(() => {
    if (!allDone) return;
    try {
      const key = 'sd_onb_done_at';
      const at = Number(localStorage.getItem(key) || 0);
      if (!at) localStorage.setItem(key, String(Date.now()));
      else if (Date.now() - at > 2 * 864e5) setHiddenForGood(true);
    } catch { /* ignore */ }
  }, [allDone]);

  if (!data?.show || !steps || hiddenForGood) return null;

  function toggle() {
    const next = !collapsed;
    setCollapsed(next);
    try { localStorage.setItem('sd_onb_collapsed', next ? '1' : '0'); } catch { /* ignore */ }
  }

  const next = ORDER.find((k) => !steps[k]);
  const dots = (
    <div style={{ display: 'flex', gap: '6px', alignItems: 'center', marginBottom: collapsed ? 0 : '14px' }}>
      {ORDER.map((k, i) => (
        <div key={k} style={{ flex: 1, height: '6px', borderRadius: '6px', background: i < doneCount ? 'var(--grad-brand)' : 'var(--border-hairline-strong)' }} />
      ))}
      {!allDone && <span style={{ fontSize: '11px', color: 'var(--text-tertiary)', marginInlineStart: '6px', whiteSpace: 'nowrap' }}>{doneCount} מתוך 5</span>}
    </div>
  );

  const card: React.CSSProperties = { background: 'var(--bg-surface)', border: '1px solid var(--border-hairline)', borderRadius: '18px', padding: '16px', position: 'relative', overflow: 'hidden', margin: '14px 0 18px' };
  const topBar = <div style={{ position: 'absolute', inset: '0 0 auto 0', height: '3px', background: 'var(--grad-brand)' }} />;
  const btn: React.CSSProperties = { display: 'block', textAlign: 'center', background: 'var(--grad-brand)', color: '#1A181C', fontWeight: 700, fontSize: '14px', borderRadius: '999px', padding: '10px', textDecoration: 'none' };
  const hint: React.CSSProperties = { fontSize: '11px', color: 'var(--text-tertiary)', textAlign: 'center', marginTop: '7px' };

  if (allDone) {
    return (
      <div style={card}>
        {topBar}
        <div style={{ textAlign: 'center', padding: '6px 0 4px' }}>
          <div style={{ fontSize: '30px', marginBottom: '6px' }}>🎯</div>
          <div style={{ fontSize: '16px', fontWeight: 600, marginBottom: '6px' }}>עשית את כל הצעדים הראשונים</div>
          <p style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.55, marginBottom: '10px' }}>עכשיו הדרך שלנו כבר מוכרת לך: איפה ומתי, תוכנית לפני כל עסקה, וסטופ תמיד. מכאן זה פשוט להמשיך.</p>
          {dots}
          <Link href="/lessons" style={{ ...btn, background: 'var(--bg-surface-raised)', color: 'var(--text-primary)', border: '1px solid var(--border-hairline-strong)' }}>לשיעור הבא בספרייה</Link>
          <div style={{ ...hint, marginTop: '10px' }}>הכרטיס הזה ייעלם לבד בעוד יומיים</div>
        </div>
      </div>
    );
  }

  let title = '', desc: React.ReactNode = '', action: React.ReactNode = null, sub = '';
  if (next === 'push') {
    title = 'להפעיל התראות';
    desc = 'ככה כל עסקה שאני פותחת או סוגרת תגיע אליך ברגע שזה קורה. בלי זה קל לפספס.';
    action = <PushNotificationButton />;
    sub = 'לוקח דקה';
  } else if (next === 'lesson') {
    title = 'מסלול הסוחר שלי - התחנה הראשונה';
    desc = '10 תחנות קצרות על איך אני סוחרת - מהבסיס ועד השיטה המלאה. כבר יש לך ניסיון במסחר? אפשר לעבור ישר לשאלות.';
    action = <Link href="/path/start" style={btn}>להתחיל ללמוד</Link>;
    sub = 'בקצב שלך, אפשר לעצור באמצע';
  } else if (next === 'live') {
    title = 'להגיע ללייב אחד';
    // שירן 10.12 ("בלאגן"): הלייב הבא כבר מופיע בכרטיס "הלייב הבא" ממש מתחת, עם הרשמה בלחיצה - כאן רק
    // תזכורת קצרה בלי כפתור ורוד שני, ובלי התאריך הכפול שבשם הלייב
    desc = <>{data.nextLive ? <>הלייב הבא: {liveWhen(data.nextLive.scheduledAt)} · {data.nextLive.title.replace(/^מפגש פתוח לכולם\s*-\s*/, '').replace(/\s*-?\s*\(\d{1,2}\.\d{1,2}\.\d{4}\)\s*$/, '')}.<br /></> : null}אפשר פשוט להקשיב, לא חייבים לדבר או לשאול. ההרשמה בלחיצה - בכרטיס הלייב למטה.</>;
    action = data.nextLive ? null : <Link href="/lives" style={btn}>ללוח הלייבים</Link>;
    sub = 'לא מתאים? כל הלייבים מוקלטים בספרייה';
  } else if (next === 'journal') {
    title = 'לרשום עסקה ראשונה ביומן';
    desc = 'גם עסקה קטנה או עסקה על הנייר. כניסה, סטופ ויעד - ככה רואים את התוכנית לפני שנכנסים.';
    action = <Link href="/journal" style={btn}>ליומן המסחר</Link>;
    sub = 'לוקח שתי דקות';
  } else {
    title = 'להכיר את התיק והעסקאות הפתוחות';
    desc = 'כל עסקה שלי עם כניסה, סטופ והסבר - כולל ההפסדים. ככה רואים איך זה נראה בפועל.';
    action = <Link href="/portfolio" style={btn}>לתיק</Link>;
    sub = '';
  }

  return (
    <div style={card}>
      {topBar}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
        <span style={{ fontSize: '16px', fontWeight: 600 }}>{data.firstName ? `${data.firstName}, ` : ''}הצעדים הראשונים שלך</span>
        <button type="button" onClick={toggle} style={{ background: 'none', border: 'none', color: 'var(--text-tertiary)', fontSize: '11px', cursor: 'pointer', fontFamily: 'inherit' }}>{collapsed ? 'להציג ⌃' : 'להסתיר ⌄'}</button>
      </div>
      {collapsed ? dots : (
        <>
          {data.isNew && doneCount === 0 && (
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.55, marginBottom: '12px' }}>אין פה מבחן ואין לחץ. 5 צעדים קטנים שיעשו לך סדר, בקצב שלך. — שירן</p>
          )}
          {dots}
          {data.isNew && (
            <details style={{ marginBottom: '12px', fontSize: '12.5px', color: 'var(--text-secondary)' }}>
              <summary style={{ cursor: 'pointer', color: 'var(--text-primary)', fontWeight: 500 }}>איך נראה שבוע אצלנו?</summary>
              <p style={{ lineHeight: 1.6, marginTop: '8px' }}>עסקאות סווינג לא נפתחות כל יום. יש שבועות עם כמה עסקאות ויש ימים שקטים - ושקט לא אומר שלא קורה כלום. זה אומר שאני מחכה לנקודה הנכונה: איפה ומתי.</p>
              <p style={{ lineHeight: 1.6, marginTop: '6px' }}>כשיש עסקה - ההתראה מגיעה מיד, עם כניסה, סטופ ויעד, ובתיק יש הסבר מה זה אומר בשבילך. בינתיים יש לייבים פעמיים בשבוע, והספרייה פתוחה תמיד.</p>
            </details>
          )}
          <div style={{ background: 'var(--bg-surface-raised)', border: '1px solid var(--border-hairline-strong)', borderRadius: '14px', padding: '14px', marginBottom: '10px' }}>
            <div style={{ fontSize: '11px', color: 'var(--lavender)', fontWeight: 600, marginBottom: '6px' }}>הצעד הבא</div>
            <div style={{ fontSize: '15px', fontWeight: 600, marginBottom: '4px' }}>{title}</div>
            <div style={{ fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: '12px' }}>{desc}</div>
            {action}
            {sub && <div style={hint}>{sub}</div>}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
            {[...ORDER.filter((k) => k !== next && steps[k]), ...ORDER.filter((k) => k !== next && !steps[k])].map((k) => (
              <div key={k} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 4px', fontSize: '13px', color: steps[k] ? 'var(--text-tertiary)' : 'var(--text-secondary)' }}>
                <span style={{ width: '20px', height: '20px', borderRadius: '50%', flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', ...(steps[k] ? { background: 'var(--profit-bg)', color: 'var(--profit)' } : { border: '1.5px solid var(--border-hairline-strong)' }) }}>{steps[k] ? '✓' : ''}</span>
                <span>{steps[k] ? DONE_LABEL[k] : TODO_LABEL[k]}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
