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
import { getJoinSource } from '@/lib/attribution';
import { setPathLead } from '@/lib/course/progress';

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

export default function AlertsSignup() {
  const [env, setEnv] = useState<Env>('checking');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [android, setAndroid] = useState(false);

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
    } catch { /* אין גישה לאחסון - ממלאים שוב */ }
    trackFunnelEvent('alerts_view');

    (async () => {
      // כבר מקבלים התראות במכשיר הזה (למשל פתחו את האפליקציה מהמסך הבית אחרי שהפעילו) - אין מה לעשות כאן
      if ('serviceWorker' in navigator && 'PushManager' in window && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        const reg = await navigator.serviceWorker.getRegistration().catch(() => undefined);
        const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
        // האפליקציה מהמסך הבית נפתחת כאן (manifest start_url) - מי שכבר מקבל התראות ממשיך ישר לדף הבית
        if (sub) { if (standalone) { window.location.replace('/'); return; } setEnv('done'); return; }
      }
      if (inApp) { setEnv('inapp'); trackFunnelEvent('alerts_inapp_browser'); return; }
      if (isIos && !standalone) { setEnv('ios-install'); trackFunnelEvent('alerts_ios_guide'); return; }
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || typeof Notification === 'undefined') { setEnv('unsupported'); return; }
      if (Notification.permission === 'denied') { setEnv('denied'); return; }
      setEnv('ok');
    })();
  }, []);

  function saveLocal(n: string, p: string) {
    try { localStorage.setItem(LS_KEY, JSON.stringify({ name: n, phone: p })); } catch { /* לא קריטי */ }
  }

  // ההרשאה חייבת להתבקש ישר מהלחיצה (בלי await לפני) - אחרת ספארי דוחה בשקט
  function enable() {
    const digits = phone.replace(/\D/g, '');
    if (!name.trim() || !/^05\d{8}$/.test(digits)) { setErr('צריך שם ומספר נייד תקין (10 ספרות, לדוגמה 0501234567)'); return; }
    setErr('');
    setBusy(true);
    saveLocal(name.trim(), digits);
    trackFunnelEvent('alerts_click', { phone: digits });
    Notification.requestPermission().then(async (permission) => {
      if (permission !== 'granted') { trackFunnelEvent('alerts_denied', { phone: digits }); setEnv('denied'); setBusy(false); return; }
      try {
        const reg = await navigator.serviceWorker.register('/sw.js');
        await navigator.serviceWorker.ready;
        const vapid = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
        if (!vapid) throw new Error('no vapid');
        const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapid) });
        const j = sub.toJSON();
        const res = await fetch('/api/push/subscribe', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: j.endpoint, keys: j.keys, name: name.trim(), phone: digits, email: '' }),
        });
        if (!res.ok) throw new Error('save failed');
        // הליד גם נכנס למאנדיי כמו כל טופס באתר, ומסלול הסוחר נפתח לגמרי (התראות = כל התחנות)
        fetch('/api/lead', {
          method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: name.trim(), phone: digits, source: 'הפעלת התראות - /alerts', refSrc: getJoinSource() }),
        }).catch(() => {});
        setPathLead({ name: name.trim(), phone: digits, at: new Date().toISOString() });
        trackFunnelEvent('alerts_enabled', { phone: digits });
        setEnv('done');
      } catch {
        trackFunnelEvent('alerts_error', { phone: digits });
        setErr('משהו השתבש בהפעלה - כדאי לנסות שוב בעוד רגע');
      }
      setBusy(false);
    }).catch(() => { setErr('הדפדפן לא אפשר לבקש הרשאה - כדאי לנסות שוב'); setBusy(false); });
  }

  async function copyLink() {
    const url = 'https://www.shirandimor.com/alerts';
    try { await navigator.clipboard.writeText(url); setCopied(true); } catch { setCopied(false); }
  }

  const value = (
    <ul style={{ margin: '0 0 14px', paddingInlineStart: 18, fontSize: 15, lineHeight: 1.8, color: 'var(--text-secondary)' }}>
      <li><b style={{ color: 'var(--text-primary)' }}>ברגע שאני פותחת עסקה חדשה</b> - התראה ישר לטלפון (במנוי - עם כל הפרטים)</li>
      <li>תזכורת לפני כל לייב, ועדכונים חשובים מהשוק</li>
      <li>כל <b style={{ color: 'var(--text-primary)' }}>מסלול הסוחר</b> פתוח - 10 תחנות קצרות</li>
    </ul>
  );

  return (
    <>
      <div style={{ margin: '18px 0 20px' }}>
        <h1 style={{ fontSize: 30, fontWeight: 800, margin: '0 0 8px', letterSpacing: '-0.5px', lineHeight: 1.25 }}>התראות ממני, ישר לטלפון 🔔</h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: 15.5, lineHeight: 1.6, margin: 0 }}>בלי אפליקציה להוריד. חצי דקה, פעם אחת, וזה מוכן.</p>
      </div>

      {env === 'done' ? (
        <div style={card}>
          <div style={{ fontSize: 19, fontWeight: 800, marginBottom: 6 }}>מעולה, ההתראות פועלות 🎉</div>
          <p style={{ margin: '0 0 14px', fontSize: 15, color: 'var(--text-secondary)', lineHeight: 1.6 }}>מעכשיו כשאני פותחת עסקה חדשה, או שיש לייב - זה מגיע ישר לטלפון. בינתיים כל מסלול הסוחר פתוח בשבילך:</p>
          <Link href="/path" className="btn-primary" style={{ display: 'block', textAlign: 'center' }}>למסלול הסוחר</Link>
        </div>
      ) : (
        <div style={card}>
          {value}

          {env === 'checking' && <div style={{ fontSize: 14, color: 'var(--text-tertiary)' }}>רגע…</div>}

          {env === 'inapp' && (
            <div style={box}>
              <b>הקישור נפתח בתוך אפליקציה, ושם התראות לא עובדות.</b>
              <div style={{ marginTop: 6 }}>
                {android
                  ? <>לוחצים על שלוש הנקודות ⋮ למעלה ← &quot;פתיחה בכרום&quot;.</>
                  : <>לוחצים על הקישור ← &quot;פתיחה בספארי&quot; (או מעתיקים את הקישור ומדביקים בספארי).</>}
              </div>
              <button type="button" onClick={copyLink} className="btn-primary" style={{ width: '100%', marginTop: 10 }}>{copied ? 'הקישור הועתק ✓ עכשיו להדביק בדפדפן' : 'להעתיק את הקישור'}</button>
            </div>
          )}

          {env === 'ios-install' && (
            <div style={box}>
              <b>באייפון אפל מאפשרת התראות רק מהמסך הבית. עושים את זה פעם אחת:</b>
              <ol style={{ margin: '8px 0 0', paddingInlineStart: 20 }}>
                <li>לוחצים למטה על כפתור השיתוף <span aria-hidden>⬆️</span> (ריבוע עם חץ)</li>
                <li>גוללים ובוחרים <b>&quot;הוספה למסך הבית&quot;</b> ← &quot;הוסף&quot;</li>
                <li>פותחים את האייקון החדש של שירן דימור במסך הבית - ונפתח ישר כאן, עם הכפתור להפעלה</li>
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
            <div style={box}>הדפדפן הזה לא תומך בהתראות. באנדרואיד ובמחשב - פותחים את הקישור בכרום. באייפון - בספארי, ואז &quot;הוספה למסך הבית&quot;.</div>
          )}

          {env === 'ok' && (
            <>
              <input style={input} placeholder="שם" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
              <input style={input} placeholder="נייד (10 ספרות)" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" dir="ltr" />
              <button type="button" className="btn-primary" disabled={busy} onClick={enable} style={{ width: '100%', fontSize: 17, padding: '14px' }}>{busy ? 'רגע…' : 'להפעיל התראות'}</button>
              <div style={{ fontSize: 12.5, color: 'var(--text-tertiary)', marginTop: 8, textAlign: 'center' }}>אחרי הלחיצה הטלפון ישאל אם לאפשר התראות - לוחצים &quot;אישור&quot;. אפשר לבטל בכל רגע.</div>
            </>
          )}
          {err && <div style={{ color: 'var(--loss)', fontSize: 13.5, marginTop: 8 }}>{err}</div>}
        </div>
      )}

      <p style={{ fontSize: 13, color: 'var(--text-tertiary)', lineHeight: 1.6 }}>
        העסקאות עצמן (כניסה, סטופ ויעד) פתוחות למנויים. בהתראה מקבלים שנפתחה עסקה, ואפשר להחליט אם להצטרף - <Link href="/subscribe" style={{ color: 'inherit' }}>החודש הראשון ב-₪1</Link>.
      </p>
    </>
  );
}
