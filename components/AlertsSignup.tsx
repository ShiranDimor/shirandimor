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
import { captureSourceFromUrl, getJoinSource } from '@/lib/attribution';
import { setPathLead } from '@/lib/course/progress';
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

const card: React.CSSProperties = { background: 'radial-gradient(120% 140% at 100% 0%, rgba(255,45,120,0.16), transparent 60%), var(--bg-surface)', border: '1px solid rgba(255,45,120,0.35)', borderRadius: 16, padding: 20, margin: '0 0 18px' };
const input: React.CSSProperties = { width: '100%', padding: '12px 12px', borderRadius: 8, border: '1px solid var(--border-hairline-strong)', background: 'var(--bg-surface)', color: 'var(--text-primary)', fontSize: 16, fontFamily: 'var(--font-body)', marginBottom: 8 };
const box: React.CSSProperties = { fontSize: 14.5, lineHeight: 1.75, background: 'var(--bg-surface)', border: '1px solid var(--border-hairline-strong)', borderRadius: 12, padding: '12px 14px' };

const LS_KEY = 'sd_alerts_lead';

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
  const [member, setMember] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  // באייפון/בתוך אפליקציה: האם כבר השאירו שם ונייד (אז מציגים ישר את ההוראות)
  const [detailsSaved, setDetailsSaved] = useState(false);

  useEffect(() => {
    const ua = navigator.userAgent || '';
    const isIos = /iPad|iPhone|iPod/.test(ua);
    setAndroid(/Android/i.test(ua));
    const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone;
    const inApp = /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Line\/|; wv\)/i.test(ua);
    try {
      const saved = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
      if (saved?.name) setName(saved.name);
      if (saved?.phone) setPhone(saved.phone);
      if (saved?.name && saved?.phone) setDetailsSaved(true);
    } catch { /* אין גישה לאחסון - ממלאים שוב */ }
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
  function enable() {
    let digits = '';
    if (!member) {
      const d = validDetails();
      if (!d) return;
      digits = d;
      saveLocal(name.trim(), digits);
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
        const payload = member ? { endpoint: j.endpoint, keys: j.keys } : { endpoint: j.endpoint, keys: j.keys, name: name.trim(), phone: digits };
        const res = await fetch('/api/push/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error('save failed');
        if (!member) {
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
      <li><b style={{ color: 'var(--text-primary)' }}>ברגע שאני פותחת עסקה חדשה</b> - התראה ישר לטלפון (במנוי - עם כל הפרטים)</li>
      <li>תזכורת לפני כל לייב, ועדכונים חשובים מהשוק</li>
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

  // באייפון/בתוך אפליקציה, ליד שעוד לא השאיר פרטים: קודם שם ונייד, אחר כך ההוראות
  const needDetailsFirst = !member && !detailsSaved && (env === 'inapp' || env === 'ios-install');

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
          <h1 style={{ fontSize: 30, fontWeight: 800, margin: '0 0 8px', letterSpacing: '-0.5px', lineHeight: 1.25 }}>התראות ממני, ישר לטלפון 🔔</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: 15.5, lineHeight: 1.6, margin: 0 }}>בלי אפליקציה להוריד. חצי דקה, פעם אחת, וזה מוכן.</p>
        </div>
      )}

      {env === 'done' ? (
        compact ? (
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
              </>
            )}
          </div>
        )
      ) : (
        <div style={card}>
          {compact && <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 8 }}>{member ? 'התראות על כל עסקה, ישר לטלפון 🔔' : 'התראות ממני, ישר לטלפון 🔔'}</div>}
          {value}

          {env === 'checking' && <div style={{ fontSize: 14, color: 'var(--text-tertiary)' }}>רגע…</div>}

          {needDetailsFirst && (
            <>
              <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 8 }}>{env === 'inapp' ? 'שלב 1 מתוך 2: משאירים שם ונייד, ואז פותחים בדפדפן' : 'שלב 1 מתוך 2: משאירים שם ונייד, ואז מוסיפים למסך הבית'}</div>
              {detailsForm('המשך', saveDetailsFirst)}
            </>
          )}

          {env === 'inapp' && !needDetailsFirst && (
            <div style={box}>
              <b>{member ? '' : 'נשמר ✓ '}הקישור נפתח בתוך אפליקציה, ושם התראות לא עובדות.</b>
              <div style={{ marginTop: 6 }}>
                {android
                  ? <>לוחצים על שלוש הנקודות ⋮ למעלה ← &quot;פתיחה בכרום&quot;.</>
                  : <>לוחצים על הקישור ← &quot;פתיחה בספארי&quot; (או מעתיקים את הקישור ומדביקים בספארי).</>}
              </div>
              <button type="button" onClick={copyLink} className="btn-primary" style={{ width: '100%', marginTop: 10 }}>{copied ? 'הקישור הועתק ✓ עכשיו להדביק בדפדפן' : 'להעתיק את הקישור'}</button>
            </div>
          )}

          {env === 'ios-install' && !needDetailsFirst && (
            <div style={box}>
              <b>{member ? '' : 'נשמר ✓ '}באייפון אפל מאפשרת התראות רק מהמסך הבית. עושים את זה פעם אחת:</b>
              <ol style={{ margin: '8px 0 0', paddingInlineStart: 20 }}>
                <li>לוחצים למטה על כפתור השיתוף <span aria-hidden>⬆️</span> (ריבוע עם חץ)</li>
                <li>גוללים ובוחרים <b>&quot;הוספה למסך הבית&quot;</b> ← &quot;הוסף&quot;</li>
                <li>פותחים את האייקון החדש של שירן דימור במסך הבית - נפתח ישר עמוד ההפעלה, ולוחצים &quot;להפעיל התראות&quot;</li>
              </ol>
              <div style={{ fontSize: 13, color: 'var(--text-tertiary)', marginTop: 8 }}>לא רואים את כפתור השיתוף? כנראה שהקישור נפתח בתוך ווטסאפ - לוחצים על סמל המצפן או &quot;פתיחה בספארי&quot;.</div>
            </div>
          )}

          {env === 'denied' && (
            <div style={box}>
              <b>ההתראות חסומות בדפדפן הזה.</b>
              <div style={{ marginTop: 6 }}>
                {android
                  ? <>לוחצים על סמל המנעול ליד הכתובת למעלה ← הרשאות ← התראות ← לאפשר, ואז מרעננים את העמוד.</>
                  : <>בהגדרות הטלפון ← התראות ← שירן דימור ← לאפשר התראות, ואז פותחים שוב.</>}
              </div>
            </div>
          )}

          {env === 'unsupported' && (
            <div style={box}>הדפדפן הזה לא תומך בהתראות. באנדרואיד ובמחשב - פותחים את האתר בכרום. באייפון - בספארי, ואז &quot;הוספה למסך הבית&quot;.</div>
          )}

          {env === 'ok' && (
            <>
              {member ? (
                <button type="button" className="btn-primary" disabled={busy} onClick={enable} style={{ width: '100%', fontSize: 17, padding: '14px' }}>{busy ? 'רגע…' : 'להפעיל התראות'}</button>
              ) : detailsForm('להפעיל התראות', enable)}
              <div style={{ fontSize: 12.5, color: 'var(--text-tertiary)', marginTop: 8, textAlign: 'center' }}>אחרי הלחיצה הטלפון ישאל אם לאפשר התראות - לוחצים &quot;אישור&quot;. אפשר לבטל בכל רגע.</div>
            </>
          )}
          {err && <div style={{ color: 'var(--loss)', fontSize: 13.5, marginTop: 8 }}>{err}</div>}
        </div>
      )}

      {!member && !compact && (
        <p style={{ fontSize: 13, color: 'var(--text-tertiary)', lineHeight: 1.6 }}>
          העסקאות עצמן (כניסה, סטופ ויעד) פתוחות למנויים. בהתראה מקבלים שנפתחה עסקה, ואפשר להחליט אם להצטרף - <Link href="/subscribe" style={{ color: 'inherit' }}>החודש הראשון ב-₪1</Link>.
        </p>
      )}
    </>
  );
}
