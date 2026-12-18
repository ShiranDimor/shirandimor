'use client';

// עמוד ההתראות /alerts - משימת העל של שבוע 6.12 (שירן): "איך גורמים ל-50 לפחות להפעיל התראות בלי מנוי".
// בקבוצת הווטסאפ יש ~120 שאינם מנויים ורק 17 הפעילו התראות. העמוד הזה הוא הקישור שהיא שולחת לקבוצה:
// מסך אחד, שם + נייד + כפתור, ומטפל בשלושת המקומות שבהם אנשים נתקעים:
//  1. נפתח בתוך אפליקציה (ווטסאפ/אינסטגרם/פייסבוק) - שם התראות לא עובדות → "לפתוח בכרום/ספארי" + העתקת קישור
//  2. אייפון בלי "הוספה למסך הבית" - שם אפל לא מאפשרת התראות → 3 צעדים ברורים (והאפליקציה שנוספת נפתחת ישר לכאן)
//  3. התראות חסומות בדפדפן → איך פותחים
// כל שלב נמדד (alerts_*) כדי לדעת איפה נופלים.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { trackFunnelEvent } from '@/lib/trackEvent';
import { CHANNEL_URL } from '@/components/ChannelBar';
import { captureSourceFromUrl, getJoinSource } from '@/lib/attribution';
import { setPathLead, getPathLead } from '@/lib/course/progress';
import { supabase } from '@/lib/supabase';
import { hasActiveEntitlement } from '@/lib/entitlement';
// 6.12: אותו רכיב גם בעמוד הבית (compact) - במקום הכפתור הישן שנעלם בתוך אינסטגרם/פייסבוק ובאייפון הציג
// רק הוראה. באייפון/בתוך אפליקציה שם ונייד נשמרים קודם (ליד), ורק אחר כך ההוראות - מי שנתקע לא הולך לאיבוד.
// מנוי/ה מחובר/ת: בלי שם ונייד, המינוי נשמר על החשבון (טוקן) ובלי שום הצעת ₪1.

type Env = 'checking' | 'ok' | 'inapp' | 'ios-install' | 'unsupported' | 'denied' | 'done';

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

const card: React.CSSProperties = { background: 'radial-gradient(120% 140% at 100% 0%, rgba(255,45,120,0.16), transparent 60%), var(--bg-surface)', border: '1px solid rgba(255,45,120,0.35)', borderRadius: 28, padding: 22, margin: '0 0 18px', boxShadow: '0 30px 60px -40px rgba(255,45,120,0.55)' };
const input: React.CSSProperties = { width: '100%', padding: '13px 16px', borderRadius: 14, border: '1px solid var(--border-hairline-strong)', background: 'var(--bg-surface)', color: 'var(--text-primary)', fontSize: 16, fontFamily: 'var(--font-body)', marginBottom: 8 };
const box: React.CSSProperties = { fontSize: 14.5, lineHeight: 1.75, background: 'var(--bg-surface)', border: '1px solid var(--border-hairline-strong)', borderRadius: 12, padding: '12px 14px' };

const LS_KEY = 'sd_alerts_lead';

// סמלים כמו שהם נראים באייפון - שיזהו מה לחפש על המסך
function ShareIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#0A84FF" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 3v12" /><path d="M8 7l4-4 4 4" /><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
    </svg>
  );
}
function AddIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
      <rect x="4" y="4" width="16" height="16" rx="4" /><path d="M12 8v8M8 12h8" />
    </svg>
  );
}

// טפסים אחרים באתר (שער הספרייה, הרשמה ללייב, מסלול הסוחר) שומרים כאן שם ונייד, כדי שכרטיס ההתראות
// לא יבקש אותם שוב - לחיצה אחת ומפעילים
export function rememberAlertsLead(name: string, phone: string) {
  try {
    const prev = JSON.parse(localStorage.getItem(LS_KEY) || 'null') || {};
    const digits = (phone || '').replace(/\D/g, '');
    localStorage.setItem(LS_KEY, JSON.stringify({ name: (name || '').trim() || prev.name || '', phone: digits || prev.phone || '' }));
  } catch { /* לא קריטי */ }
}

export default function AlertsSignup({ compact = false }: { compact?: boolean }) {
  const [env, setEnv] = useState<Env>('checking');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [android, setAndroid] = useState(false);
  const [iosChrome, setIosChrome] = useState(false);
  const [member, setMember] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  // באייפון/בתוך אפליקציה: האם כבר השאירו שם ונייד (אז מציגים ישר את ההוראות)
  const [detailsSaved, setDetailsSaved] = useState(false);
  // הופעל בלי שם ונייד - אחרי ההפעלה מבקשים אותם (לא חובה)
  const [askAfter, setAskAfter] = useState(false);
  const [afterSaved, setAfterSaved] = useState(false);
  // 14.12 (שירן: "ההתראות מסובכות"): עדכונים חינמיים במייל - שדה אחד, עובד בכל טלפון
  const [email, setEmail] = useState('');
  const [emailDone, setEmailDone] = useState(false);
  const [emailErr, setEmailErr] = useState('');

  useEffect(() => {
    const ua = navigator.userAgent || '';
    const isIos = /iPad|iPhone|iPod/.test(ua);
    setAndroid(/Android/i.test(ua));
    setIosChrome(isIos && /CriOS/i.test(ua));
    const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone;
    const inApp = /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Line\/|; wv\)/i.test(ua);
    try {
      const saved = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
      if (saved?.name) setName(saved.name);
      if (saved?.phone) setPhone(saved.phone);
      if (saved?.name && saved?.phone) setDetailsSaved(true);
    } catch { /* אין גישה לאחסון - ממלאים שוב */ }
    try { if (getPathLead()?.email) setEmailDone(true); } catch { /* */ }
    captureSourceFromUrl(); // ?src=wa2 וכו' - לדעת איזו הודעה הביאה את מי שהפעיל
    trackFunnelEvent(compact ? 'alerts_view_home' : 'alerts_view');

    (async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          setToken(session.access_token);
          const { data: profile } = await supabase.from('profiles').select('role, subscription_status, subscription_paid_until').eq('id', session.user.id).maybeSingle();
          setMember(hasActiveEntitlement(profile));
        }
      } catch { /* לא מחובר/ת - ממשיכים כליד */ }
      // כבר מקבלים התראות במכשיר הזה (למשל פתחו את האפליקציה מהמסך הבית אחרי שהפעילו) - אין מה לעשות כאן
      if ('serviceWorker' in navigator && 'PushManager' in window && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        const reg = await navigator.serviceWorker.getRegistration().catch(() => undefined);
        const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
        // האפליקציה מהמסך הבית נפתחת ב-/alerts (manifest start_url) - מי שכבר מקבל התראות ממשיך ישר לדף הבית.
        // לא בעמוד הבית עצמו (compact) - שם זה היה מרענן בלולאה
        if (sub) { if (standalone && !compact) { window.location.replace('/'); return; } setEnv('done'); return; }
      }
      if (inApp) { setEnv('inapp'); trackFunnelEvent('alerts_inapp_browser'); return; }
      if (isIos && !standalone) { setEnv('ios-install'); trackFunnelEvent('alerts_ios_guide'); return; }
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || typeof Notification === 'undefined') { setEnv('unsupported'); return; }
      if (Notification.permission === 'denied') { setEnv('denied'); return; }
      setEnv('ok');
    })();
  }, [compact]);

  function saveLocal(n: string, p: string) {
    try { localStorage.setItem(LS_KEY, JSON.stringify({ name: n, phone: p })); } catch { /* לא קריטי */ }
  }

  function validDetails(): string | null {
    const digits = phone.replace(/\D/g, '');
    if (!name.trim() || !/^05\d{8}$/.test(digits)) { setErr('צריך שם ומספר נייד תקין (10 ספרות, לדוגמה 0501234567)'); return null; }
    setErr('');
    return digits;
  }

  // באייפון/בתוך אפליקציה עוד אי אפשר להפעיל כאן - אבל שם ונייד נשמרים כבר עכשיו כליד,
  // כדי שמי שלא מסיים את "הוספה למסך הבית" לא ילך לאיבוד
  function saveDetailsFirst() {
    const digits = validDetails();
    if (!digits) return;
    saveLocal(name.trim(), digits);
    setDetailsSaved(true);
    trackFunnelEvent('alerts_details_before_install', { phone: digits });
    fetch('/api/lead', {
      method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: name.trim(), phone: digits, source: env === 'inapp' ? 'התראות - נפתח בתוך אפליקציה' : 'התראות - לפני הוספה למסך הבית (אייפון)', refSrc: getJoinSource() }),
    }).catch(() => {});
  }

  // ההרשאה חייבת להתבקש ישר מהלחיצה (בלי await לפני) - אחרת ספארי דוחה בשקט
  // 13.12 (שירן: "להקל כמה שיותר"): מפעילים בלחיצה אחת, בלי למלא כלום קודם. אם יש שם ונייד שמורים
  // מטופס אחר באתר - הם נשלחים; אחרת מבקשים אותם רק אחרי שההתראות פועלות, ולא חובה
  function enable() {
    let digits = '';
    if (!member) {
      const d = phone.replace(/\D/g, '');
      if (name.trim() && /^05\d{8}$/.test(d)) digits = d;
    }
    setErr('');
    setBusy(true);
    const meta = member ? {} : { phone: digits };
    trackFunnelEvent('alerts_click', meta);
    Notification.requestPermission().then(async (permission) => {
      if (permission !== 'granted') { trackFunnelEvent('alerts_denied', meta); setEnv('denied'); setBusy(false); return; }
      try {
        const reg = await navigator.serviceWorker.register('/sw.js');
        await navigator.serviceWorker.ready;
        const vapid = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
        if (!vapid) throw new Error('no vapid');
        const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapid) });
        const j = sub.toJSON();
        const payload = member || !digits ? { endpoint: j.endpoint, keys: j.keys } : { endpoint: j.endpoint, keys: j.keys, name: name.trim(), phone: digits };
        const res = await fetch('/api/push/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error('save failed');
        if (!member && !digits && !getPathLead()?.email) {
          setAskAfter(true);
          setPathLead({ name: '', phone: '', at: new Date().toISOString() });
        }
        if (!member && digits) {
          // הליד גם נכנס למאנדיי כמו כל טופס באתר, ומסלול הסוחר נפתח לגמרי (התראות = כל התחנות)
          fetch('/api/lead', {
            method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: name.trim(), phone: digits, source: compact ? 'הפעלת התראות - עמוד הבית' : 'הפעלת התראות - /alerts', refSrc: getJoinSource() }),
          }).catch(() => {});
          setPathLead({ name: name.trim(), phone: digits, at: new Date().toISOString() });
        }
        trackFunnelEvent('alerts_enabled', meta);
        setEnv('done');
      } catch {
        trackFunnelEvent('alerts_error', meta);
        setErr('משהו השתבש בהפעלה - כדאי לנסות שוב בעוד רגע');
      }
      setBusy(false);
    }).catch(() => { setErr('הדפדפן לא אפשר לבקש הרשאה - כדאי לנסות שוב'); setBusy(false); });
  }

  // אחרי הפעלה אנונימית: שם ונייד (לא חובה) - מעדכנים את אותו מינוי, ונכנסים למאנדיי כליד
  async function saveAfter() {
    const digits = validDetails();
    if (!digits) return;
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (sub) {
        const j = sub.toJSON();
        await fetch('/api/push/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: j.endpoint, keys: j.keys, name: name.trim(), phone: digits }) });
      }
      fetch('/api/lead', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), phone: digits, source: compact ? 'הפעלת התראות - עמוד הבית' : 'הפעלת התראות - /alerts', refSrc: getJoinSource() }),
      }).catch(() => {});
      saveLocal(name.trim(), digits);
      setPathLead({ name: name.trim(), phone: digits, at: new Date().toISOString() });
      trackFunnelEvent('alerts_details_before_install', { phone: digits });
      setAfterSaved(true);
    } catch { setErr('לא נשמר - אפשר לנסות שוב'); }
    setBusy(false);
  }

  // 16.12 (שירן: "שהלידים יהיו חייבים להשאיר מייל, ומסלול הסוחר יישלח למייל"): שם + מייל חובה, נייד רשות. 17.12: נייד חובה (שירן).
  // המייל נכנס לעדכונים החינמיים (מייל פתיחה עם קישור אישי למסלול) ולמאנדיי; אם יש נייד - גם ליד רגיל במאנדיי
  async function signupEmail() {
    const e = email.trim();
    const n = name.trim();
    const digits = phone.replace(/\D/g, '');
    if (!member && n.length < 2) { setEmailErr('איך קוראים לך?'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) { setEmailErr('צריך כתובת מייל תקינה'); return; }
    // 17.12 (שירן: "תחייב נייד") - לכל מי שאינו מנוי הנייד חובה
    if (!member && !/^05\d{8}$/.test(digits)) { setEmailErr('צריך גם מספר נייד תקין (10 ספרות, לדוגמה 0501234567)'); return; }
    setEmailErr(''); setBusy(true);
    trackFunnelEvent('alerts_email_click');
    try {
      const src = getJoinSource();
      const res = await fetch('/api/alerts/email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, name: n || undefined, phone: digits || undefined, source: src || (compact ? 'home' : 'alerts'), withPhone: !!digits }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setEmailErr(j.error || 'לא נשמר - כדאי לנסות שוב'); setBusy(false); return; }
      if (digits) {
        fetch('/api/lead', {
          method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: n, phone: digits, email: e, source: compact ? 'מסלול הסוחר במייל - עמוד הבית' : 'מסלול הסוחר במייל - /alerts', refSrc: src }),
        }).catch(() => {});
        // אם ההתראות כבר פועלות במכשיר - לשייך את השם והנייד גם למינוי הפוש
        navigator.serviceWorker?.getRegistration().then((reg) => reg?.pushManager.getSubscription()).then((sub) => {
          if (!sub) return;
          const k = sub.toJSON();
          fetch('/api/push/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: k.endpoint, keys: k.keys, name: n, phone: digits }) }).catch(() => {});
        }).catch(() => {});
      }
      saveLocal(n, digits);
      trackFunnelEvent('alerts_email_signup', digits ? { phone: digits } : undefined);
      setPathLead({ name: n, phone: digits, at: new Date().toISOString(), email: true });
      setEmailDone(true);
      setAfterSaved(true);
    } catch { setEmailErr('לא נשמר - כדאי לנסות שוב'); }
    setBusy(false);
  }

  // 13.12: כפתור אחד שפותח ישר בדפדפן הרגיל, במקום הוראות. אנדרואיד: intent לכרום. אייפון: x-safari-https
  // (נתמך מ-iOS 17). אם לא נפתח - נשארים עם העתקת הקישור
  function openInBrowser() {
    trackFunnelEvent('alerts_open_browser_click');
    const path = window.location.host + '/alerts' + (window.location.search || '');
    window.location.href = android
      ? `intent://${path}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent('https://' + path)};end`
      : `x-safari-https://${path}`;
  }

  async function copyLink() {
    const url = 'https://www.shirandimor.com/alerts';
    try { await navigator.clipboard.writeText(url); setCopied(true); } catch { setCopied(false); }
  }

  const listStyle: React.CSSProperties = { margin: '0 0 14px', paddingInlineStart: 18, fontSize: 15, lineHeight: 1.8, color: 'var(--text-secondary)' };
  const value = member ? (
    <ul style={listStyle}>
      <li><b style={{ color: 'var(--text-primary)' }}>כל עסקה חדשה</b> - עם סימבול, כניסה וסטופ, ישר לטלפון</li>
      <li>סטופ שהופעל, עסקה שנסגרה, ותזכורת לפני כל לייב</li>
    </ul>
  ) : (
    <ul style={listStyle}>
      <li><b style={{ color: 'var(--text-primary)' }}>כל עסקה שנסגרת</b> - הסימבול והתוצאה. ברווח וגם בהפסד, בלי לייפות</li>
      <li><b style={{ color: 'var(--text-primary)' }}>ברגע שאני פותחת עסקה חדשה</b> - הודעה מיד שנפתחה עסקה. איזו מניה, כניסה וסטופ - במנוי (החודש הראשון ב-₪1)</li>
      <li>כל <b style={{ color: 'var(--text-primary)' }}>מסלול הסוחר</b> פתוח - 10 תחנות קצרות</li>
    </ul>
  );

  const detailsForm = (label: string, onClick: () => void) => (
    <>
      <input style={input} placeholder="שם" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
      <input style={input} placeholder="נייד (10 ספרות)" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" dir="ltr" />
      <button type="button" className="btn-primary" disabled={busy} onClick={onClick} style={{ width: '100%', fontSize: 17, padding: '14px' }}>{busy ? 'רגע…' : label}</button>
    </>
  );

  const emailBox = (primary: boolean) => emailDone ? (
    <div style={{ ...box, borderColor: 'var(--profit)', borderRadius: 18 }}>
      <b style={{ fontSize: 16.5 }}>✓ המסלול בדרך למייל שלך</b>
      <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginTop: 4, lineHeight: 1.6 }}>ומעכשיו - מייל ממני כשאני נכנסת לעסקה, וכשהיא נסגרת. לא הגיע תוך דקה? כדאי להציץ בקידומי מכירות או בספאם.</div>
      <Link href="/path/start" className="btn-primary" style={{ display: 'block', textAlign: 'center', marginTop: 12 }}>להתחיל את המסלול עכשיו ←</Link>
      <a href={CHANNEL_URL} target="_blank" rel="noopener noreferrer" style={{ display: 'block', textAlign: 'center', marginTop: 10, padding: '11px', borderRadius: 999, border: '1px solid rgba(37,211,102,0.55)', color: '#25D366', fontWeight: 700, textDecoration: 'none' }}>להצטרף לערוץ הווטסאפ שלי</a>
      {/* 17.12 (מנהל אזור ההתראות): הצעת ה-₪1 הופיעה רק אחרי הפעלת התראה לנייד - ורוב הנרשמים (למשל מהמודעות) נרשמים רק במייל */}
      {!member && new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }) <= '2026-12-31' && (
        <p style={{ margin: '14px 0 0', fontSize: 14, color: 'var(--text-secondary)', lineHeight: 1.6, textAlign: 'center' }}>רוצים לראות גם את המניה, הכניסה והסטופ של כל עסקה? עד 31.12 החודש הראשון ב-₪1 - <Link href="/subscribe?src=alerts_email_done" style={{ color: 'var(--teal)', fontWeight: 700 }}>לפרטים</Link></p>
      )}
    </div>
  ) : (
    <div style={member ? { ...box, borderRadius: 18 } : {}}>
      <b style={{ fontSize: primary ? 17 : 15 }}>{member ? 'גם במייל, בלי להתקין כלום' : 'מסלול הסוחר שלי - ישר למייל ✉️'}</b>
      {!member && <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', margin: '4px 0 10px', lineHeight: 1.6 }}>10 תחנות קצרות, מהבסיס ועד העסקה הראשונה. ומייל ממני כשאני נכנסת לעסקה. בלי עלות.</div>}
      {!member && <input style={input} placeholder="איך קוראים לך?" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />}
      <input style={input} type="email" placeholder="המייל שלך" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" dir="ltr" onKeyDown={(e) => { if (e.key === 'Enter') signupEmail(); }} />
      {!member && <input style={input} placeholder="נייד (10 ספרות)" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" dir="ltr" />}
      <button type="button" className="btn-primary" disabled={busy} onClick={signupEmail} style={{ width: '100%', fontSize: 17, padding: '14px', marginTop: 2 }}>
        {busy ? 'רגע…' : member ? 'לקבל עדכונים במייל' : 'לשלוח לי את המסלול ←'}
      </button>
      {emailErr && <div style={{ color: 'var(--loss)', fontSize: 13.5, marginTop: 6 }}>{emailErr}</div>}
      <div style={{ fontSize: 12, color: 'var(--text-tertiary)', marginTop: 8, textAlign: 'center' }}>בלי ספאם. הסרה בלחיצה אחת בכל מייל.</div>
    </div>
  );
  // טלפון שבו ההתראות דורשות כמה צעדים (אייפון / בתוך אפליקציה / דפדפן לא נתמך / חסום) - המייל ראשון
  // 16.12: לכל מי שאינו מנוי - קודם המייל (חובה), ורק אחריו התראה לנייד כתוספת
  const emailFirst = !member;

  // באייפון/בתוך אפליקציה, ליד שעוד לא השאיר פרטים: קודם שם ונייד, אחר כך ההוראות
  // 13.12: בוטל - כל שלב לפני ההוראות מאבד אנשים. שם ונייד מבקשים רק אחרי שההתראות פועלות
  const needDetailsFirst = false && !detailsSaved;

  // בעמוד הבית של מנוי/ה, בטלפון שעוד לא מוכן (אייפון בלי מסך הבית / בתוך אפליקציה) - שורה אחת לעמוד
  // ההתראות במקום בלוק הוראות באמצע העמוד האישי
  if (compact && member && (env === 'ios-install' || env === 'inapp' || env === 'unsupported')) {
    return (
      <Link href="/alerts" style={{ display: 'block', fontSize: 13.5, color: 'var(--lavender)', textAlign: 'center', margin: '0 0 14px', textDecoration: 'none' }}>
        🔔 להפעיל התראות על עסקאות בטלפון הזה ←
      </Link>
    );
  }

  return (
    <>
      {!compact && (
        <div style={{ margin: '18px 0 20px' }}>
          <h1 style={{ fontSize: 30, fontWeight: 800, margin: '0 0 8px', letterSpacing: '-0.5px', lineHeight: 1.25 }}>{member ? 'התראות ממני, ישר לטלפון 🔔' : 'לדעת כשאני נכנסת לעסקה 🔔'}</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: 15.5, lineHeight: 1.6, margin: 0 }}>{member ? 'בלי אפליקציה להוריד. חצי דקה, פעם אחת, וזה מוכן.' : 'משאירים שם, מייל ונייד, ומקבלים מיד את מסלול הסוחר שלי - ועדכון בכל עסקה שאני פותחת וסוגרת. רוצים גם התראה לנייד? מפעילים בשלב הבא. בלי עלות.'}</p>
        </div>
      )}

      {env === 'done' ? (
        askAfter && !afterSaved ? (
          <div style={card}>
            <div style={{ fontSize: 19, fontWeight: 800, marginBottom: 6 }}>מעולה, ההתראות פועלות 🎉</div>
            <p style={{ margin: '0 0 12px', fontSize: 15, color: 'var(--text-secondary)', lineHeight: 1.6 }}>עוד צעד אחד, ומסלול הסוחר נשלח למייל שלך:</p>
            {emailBox(true)}
          </div>
        ) : compact ? (
          <p style={{ fontSize: 14, color: 'var(--profit)', fontWeight: 700, textAlign: 'center', margin: '4px 0 12px' }}>✓ ההתראות שלך פעילות במכשיר הזה</p>
        ) : (
          <div style={card}>
            <div style={{ fontSize: 19, fontWeight: 800, marginBottom: 6 }}>מעולה, ההתראות פועלות 🎉</div>
            {member ? (
              <>
                <p style={{ margin: '0 0 14px', fontSize: 15, color: 'var(--text-secondary)', lineHeight: 1.6 }}>מעכשיו כל עסקה חדשה, סטופ ולייב מגיעים ישר לטלפון.</p>
                <Link href="/portfolio" className="btn-primary" style={{ display: 'block', textAlign: 'center' }}>לתיק המסחר</Link>
              </>
            ) : (
              <>
                <p style={{ margin: '0 0 14px', fontSize: 15, color: 'var(--text-secondary)', lineHeight: 1.6 }}>מעכשיו כשאני פותחת עסקה חדשה, או שיש לייב - זה מגיע ישר לטלפון. בינתיים כל מסלול הסוחר פתוח בשבילך:</p>
                <Link href="/path" className="btn-primary" style={{ display: 'block', textAlign: 'center' }}>למסלול הסוחר</Link>
                {/* שירן 16.12: אחרי ההרשמה - גם לערוץ (לינק בלבד) וגם ל-₪1. האתר שלה, אז לינק לערוץ מותר */}
                <a href={CHANNEL_URL} target="_blank" rel="noopener noreferrer" style={{ display: 'block', textAlign: 'center', marginTop: 10, padding: '12px', borderRadius: 10, background: '#25D366', color: '#0B2E17', fontWeight: 700, textDecoration: 'none' }}>להצטרפות לערוץ הווטסאפ שלי 📣</a>
                <p style={{ margin: '14px 0 0', fontSize: 14, color: 'var(--text-secondary)', lineHeight: 1.6, textAlign: 'center' }}>רוצים לראות גם את המניה, הכניסה והסטופ של כל עסקה? עד 31.12 החודש הראשון ב-₪1 - <Link href="/subscribe?src=alerts_done" style={{ color: 'var(--teal)', fontWeight: 700 }}>לפרטים</Link></p>
              </>
            )}
          </div>
        )
      ) : (
        <div style={card}>
          {compact && member && <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 8 }}>התראות על כל עסקה, ישר לטלפון 🔔</div>}
          {/* באייפון/בתוך אפליקציה ההוראות הן הדבר הראשון שרואים (13.12) - מה מקבלים עובר למטה */}
          {member && env !== 'ios-install' && env !== 'inapp' ? value : null}
          {emailFirst && emailBox(true)}
          {emailFirst && emailDone && env !== 'checking' && <div style={{ fontSize: 14.5, fontWeight: 800, margin: '18px 0 8px' }}>ורוצים גם התראה לנייד? (רשות)</div>}

          {env === 'checking' && <div style={{ fontSize: 14, color: 'var(--text-tertiary)' }}>רגע…</div>}

          {needDetailsFirst && (
            <>
              <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 8 }}>{env === 'inapp' ? 'שלב 1 מתוך 2: משאירים שם ונייד, ואז פותחים בדפדפן' : 'שלב 1 מתוך 2: משאירים שם ונייד, ואז מוסיפים למסך הבית'}</div>
              {detailsForm('המשך', saveDetailsFirst)}
            </>
          )}

          {(!emailFirst || emailDone) && env === 'inapp' && !needDetailsFirst && (
            <div style={box}>
              <b>נשאר צעד אחד: לפתוח את העמוד בדפדפן הרגיל.</b>
              <div style={{ marginTop: 4, fontSize: 13.5, color: 'var(--text-secondary)' }}>בתוך ווטסאפ, אינסטגרם או פייסבוק הטלפון לא מאפשר התראות.</div>
              <button type="button" onClick={openInBrowser} className={emailFirst ? undefined : 'btn-primary'} style={emailFirst ? { width: '100%', marginTop: 10, padding: '11px', borderRadius: 10, border: '1px solid var(--border-hairline-strong)', background: 'transparent', color: 'var(--text-primary)', fontFamily: 'inherit', fontSize: 15, fontWeight: 700, cursor: 'pointer' } : { width: '100%', marginTop: 10, fontSize: 17, padding: '14px' }}>{android ? 'לפתוח בכרום' : 'לפתוח בספארי'}</button>
              <div style={{ marginTop: 10, fontSize: 13.5 }}>
                לא נפתח? {android
                  ? <>לוחצים על שלוש הנקודות <b>⋮</b> למעלה ← <b>&quot;פתיחה בכרום&quot;</b>.</>
                  : <>לוחצים על סמל המצפן <b>🧭</b> או על <b>&quot;פתיחה בספארי&quot;</b>, או מעתיקים את הקישור ומדביקים בספארי:</>}
              </div>
              <button type="button" onClick={copyLink} style={{ width: '100%', marginTop: 8, padding: '10px', borderRadius: 10, border: '1px solid var(--border-hairline-strong)', background: 'transparent', color: 'var(--text-primary)', fontFamily: 'inherit', fontSize: 14.5, cursor: 'pointer' }}>{copied ? 'הקישור הועתק ✓ עכשיו להדביק בדפדפן' : 'להעתיק את הקישור'}</button>
            </div>
          )}

          {(!emailFirst || emailDone) && env === 'ios-install' && !compact && !iosChrome && (
            <div aria-hidden style={{ position: 'fixed', left: '50%', bottom: 'calc(env(safe-area-inset-bottom, 0px) + 10px)', transform: 'translateX(-50%)', zIndex: 60, background: '#0A84FF', color: '#fff', fontWeight: 800, fontSize: 14.5, borderRadius: 999, padding: '9px 16px', boxShadow: '0 4px 16px rgba(0,0,0,0.35)', animation: 'sd-bounce 1.4s ease-in-out infinite', whiteSpace: 'nowrap' }}>
              כפתור השיתוף נמצא כאן למטה ⬇
              <style>{'@keyframes sd-bounce{0%,100%{transform:translate(-50%,0)}50%{transform:translate(-50%,6px)}}@media (prefers-reduced-motion: reduce){[style*="sd-bounce"]{animation:none!important}}'}</style>
            </div>
          )}

          {(!emailFirst || emailDone) && env === 'ios-install' && !needDetailsFirst && (
            <div style={box}>
              <b>באייפון אפל מאפשרת התראות רק ממסך הבית. עושים את זה פעם אחת:</b>
              <div style={{ display: 'grid', gap: 10, marginTop: 10 }}>
                {[
                  { n: 1, icon: <ShareIcon />, text: iosChrome
                    ? <>לוחצים על כפתור השיתוף <b>למעלה, ליד הכתובת</b> (ריבוע עם חץ למעלה)</>
                    : <>לוחצים על כפתור השיתוף (ריבוע עם חץ למעלה) - <b>בפס הכי תחתון של המסך, ליד החיצים ‹ ›</b>. לא רואים אותו? לוחצים על <b>שלוש הנקודות ⋯</b> ליד הכתובת, ושם <b>&quot;שיתוף&quot;</b></> },
                  { n: 2, icon: <AddIcon />, text: <>גוללים קצת למטה ובוחרים <b>&quot;הוספה למסך הבית&quot;</b>, ואז <b>&quot;הוסף&quot;</b></> },
                  { n: 3, icon: <span style={{ fontSize: 22 }} aria-hidden>🔔</span>, text: <>פותחים את האייקון <b>&quot;שירן דימור&quot;</b> שנוסף למסך הבית - העמוד הזה נפתח, ולוחצים <b>&quot;להפעיל התראות&quot;</b></> },
                ].map((st) => (
                  <div key={st.n} style={{ display: 'flex', gap: 10, alignItems: 'center', border: '1px solid var(--border-hairline-strong)', borderRadius: 10, padding: '10px 12px' }}>
                    <div style={{ flex: '0 0 28px', height: 28, borderRadius: 999, background: 'rgba(255,45,120,0.18)', color: 'var(--text-primary)', fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{st.n}</div>
                    <div style={{ flex: '0 0 30px', display: 'flex', justifyContent: 'center' }}>{st.icon}</div>
                    <div style={{ fontSize: 14.5, lineHeight: 1.6 }}>{st.text}</div>
                  </div>
                ))}
              </div>
              <div style={{ fontSize: 13, color: 'var(--text-tertiary)', marginTop: 8 }}>לא רואים את כפתור השיתוף? כנראה שהקישור נפתח בתוך ווטסאפ - לוחצים על סמל המצפן או &quot;פתיחה בספארי&quot;.</div>
            </div>
          )}

          {(!emailFirst || emailDone) && env === 'denied' && (
            <div style={box}>
              <b>ההתראות חסומות בדפדפן הזה.</b>
              <div style={{ marginTop: 6 }}>
                {android
                  ? <>לוחצים על סמל המנעול ליד הכתובת למעלה ← הרשאות ← התראות ← לאפשר, ואז מרעננים את העמוד.</>
                  : <>בהגדרות הטלפון ← התראות ← שירן דימור ← לאפשר התראות, ואז פותחים שוב.</>}
              </div>
            </div>
          )}

          {(!emailFirst || emailDone) && env === 'unsupported' && (
            <div style={box}>הדפדפן הזה לא תומך בהתראות. באנדרואיד ובמחשב - פותחים את האתר בכרום. באייפון - בספארי, ואז &quot;הוספה למסך הבית&quot;.</div>
          )}

          {(!emailFirst || emailDone) && env === 'ok' && (
            <>
              <button type="button" className="btn-primary" disabled={busy} onClick={enable} style={{ width: '100%', fontSize: 17, padding: '14px' }}>{busy ? 'רגע…' : 'להפעיל התראות'}</button>
              <div style={{ fontSize: 12.5, color: 'var(--text-tertiary)', marginTop: 8, textAlign: 'center' }}>אחרי הלחיצה הטלפון ישאל אם לאפשר התראות - לוחצים &quot;אישור&quot;. אפשר לבטל בכל רגע.</div>
            </>
          )}
          {err && <div style={{ color: 'var(--loss)', fontSize: 13.5, marginTop: 8 }}>{err}</div>}
          {(env === 'ios-install' || env === 'inapp') && member && <div style={{ marginTop: 14 }}>{value}</div>}
          {env === 'ok' && member && false && <div style={{ marginTop: 14 }}>{emailBox(false)}</div>}
        </div>
      )}

      {!member && !compact && (
        <p style={{ fontSize: 13, color: 'var(--text-tertiary)', lineHeight: 1.6 }}>
          בחינם מקבלים הודעה שנפתחה עסקה, ואת הסימבול והתוצאה כשהיא נסגרת. את כל הפרטים בזמן אמת (סימבול, כניסה, סטופ ויעד) מקבלים במנוי - <Link href="/subscribe" style={{ color: 'inherit' }}>החודש הראשון ב-₪1</Link>.
        </p>
      )}
    </>
  );
}
