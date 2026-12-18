'use client';

import { rememberAlertsLead } from '@/components/AlertsSignup';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getJoinSource } from '@/lib/attribution';
import { trackFunnelEvent } from '@/lib/trackEvent';
import { FREE_LEAD_STATIONS, getPathLead, setPathLead, type Tier } from '@/lib/course/progress';

// השער של המסלול החינמי (שירן 6.12):
//  שלב 1 - שם + נייד → 4 התחנות הראשונות נפתחות, והליד נכנס למאנדיי ("לידים חדשים") כמו כל טופס באתר
//  שלב 2 - הפעלת התראות (חינם) → כל המסלול נפתח. ההתראות הן הערוץ שדרכו מגיעים אחר כך ל-₪1.
//  באייפון התראות עובדות רק אחרי "הוספה למסך הבית" - לכן הסבר מסודר במקום כפתור שלא עובד.
// מנוי/ה פעיל/ה לא רואה את זה בכלל (tier === 'member')

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

const card: React.CSSProperties = { background: 'radial-gradient(120% 140% at 100% 0%, rgba(255,45,120,0.16), transparent 60%), var(--bg-surface)', border: '1px solid rgba(255,45,120,0.35)', borderRadius: 24, padding: 20, margin: '0 0 18px' };
const input: React.CSSProperties = { width: '100%', padding: '13px 16px', borderRadius: 14, border: '1px solid var(--border-hairline-strong)', background: 'var(--bg-surface)', color: 'var(--text-primary)', fontSize: 16, fontFamily: 'var(--font-body)', marginBottom: 8 };

export default function PathFreeGate({ tier, onChange, compact = false }: { tier: Tier; onChange: () => void; compact?: boolean }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [env, setEnv] = useState<'ok' | 'ios-install' | 'unsupported' | 'denied'>('ok');
  const [email, setEmail] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent);
    const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone;
    if (isIos && !standalone) setEnv('ios-install');
    else if (!('serviceWorker' in navigator) || !('PushManager' in window)) setEnv('unsupported');
    else if (typeof Notification !== 'undefined' && Notification.permission === 'denied') setEnv('denied');
  }, []);

  if (tier === 'member' || tier === 'push') return null;

  // 16.12 (שירן: מייל חובה ללידים): שם + מייל (נייד רשות) פותחים את כל המסלול בבת אחת, והמסלול נשלח גם למייל
  async function submitLead() {
    const n = name.trim();
    const e = email.trim();
    const digits = phone.replace(/\D/g, '');
    if (n.length < 2) { setErr('איך קוראים לך?'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) { setErr('צריך כתובת מייל תקינה'); return; }
    if (!/^05\d{8}$/.test(digits)) { setErr('צריך גם מספר נייד תקין (10 ספרות, לדוגמה 0501234567)'); return; }
    setErr('');
    setBusy(true);
    const res = await fetch('/api/alerts/email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, name: n, phone: digits, source: getJoinSource() || 'path_gate', withPhone: !!digits }) }).catch(() => null);
    if (!res?.ok) { const j = await res?.json().catch(() => ({})); setErr(j?.error || 'לא נשמר - כדאי לנסות שוב'); setBusy(false); return; }
    if (digits) {
      fetch('/api/lead', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: n, phone: digits, email: e, source: 'מסלול הסוחר - חינם', refSrc: getJoinSource() }),
      }).catch(() => {});
      rememberAlertsLead(n, digits);
    }
    setPathLead({ name: n, phone: digits, at: new Date().toISOString(), email: true });
    trackFunnelEvent('path_lead', digits ? { phone: digits } : undefined);
    trackFunnelEvent('alerts_email_signup');
    setBusy(false);
    onChange();
  }

  // 14.12: עדכונים חינמיים במייל פותחים את כל המסלול כמו התראות - שדה אחד, בלי צעדי אייפון
  async function unlockByEmail() {
    const e = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) { setErr('צריך כתובת מייל תקינה'); return; }
    const lead = getPathLead();
    setErr(''); setBusy(true);
    const res = await fetch('/api/alerts/email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, name: lead?.name, phone: lead?.phone, source: 'path_gate', withPhone: !!lead?.phone }) }).catch(() => null);
    setBusy(false);
    if (!res?.ok) { const j = await res?.json().catch(() => ({})); setErr(j?.error || 'לא נשמר - כדאי לנסות שוב'); return; }
    setPathLead({ name: lead?.name || '', phone: lead?.phone || '', at: new Date().toISOString(), email: true });
    trackFunnelEvent('alerts_email_signup');
    onChange();
  }

  // חייב לקרוא ל-Notification.requestPermission ישר מהלחיצה (בלי await לפני) - אחרת ספארי דוחה בשקט
  async function enablePush() {
    const lead = getPathLead();
    setBusy(true);
    setErr('');
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') { setEnv('denied'); setBusy(false); return; }
      const reg = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      const vapid = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!vapid) throw new Error('no vapid');
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapid) });
      const j = sub.toJSON();
      const res = await fetch('/api/push/subscribe', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: j.endpoint, keys: j.keys, name: lead?.name, phone: lead?.phone, email: '' }),
      });
      if (!res.ok) throw new Error('save failed');
      trackFunnelEvent('path_push_unlock', { phone: lead?.phone });
      onChange();
    } catch {
      setErr('משהו השתבש בהפעלה - כדאי לנסות שוב');
    }
    setBusy(false);
  }

  if (tier === 'none') {
    return (
      <div style={card}>
        <div style={{ fontSize: compact ? 15.5 : 17.5, fontWeight: 800, marginBottom: 4 }}>{compact ? 'להמשיך את המסלול - בחינם 🎁' : 'כל המסלול פתוח בחינם 🎁'}</div>
        <p style={{ margin: '0 0 12px', fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
          {compact
            ? 'משאירים שם, מייל ונייד - וכל 10 התחנות נפתחות מיד. המסלול נשלח גם למייל, כדי שאפשר יהיה לחזור אליו מכל מכשיר.'
            : 'התחנה הראשונה פתוחה לכולם - אפשר להתחיל עכשיו. כדי לפתוח את כל 10 התחנות משאירים שם, מייל ונייד: המסלול נשלח למייל שלך, ומעכשיו גם מייל ממני בכל עסקה שאני פותחת וסוגרת.'}
        </p>
        <input style={input} placeholder="איך קוראים לך?" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        <input style={input} type="email" placeholder="המייל שלך" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" dir="ltr" />
        <input style={input} placeholder="נייד (10 ספרות)" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" dir="ltr" />
        {err && <div style={{ color: 'var(--loss)', fontSize: 13, marginBottom: 8 }}>{err}</div>}
        <button type="button" className="btn-primary" disabled={busy} onClick={submitLead} style={{ width: '100%' }}>{busy ? 'רגע…' : 'לפתוח את כל המסלול ←'}</button>
        <div style={{ fontSize: 12, color: 'var(--text-tertiary)', marginTop: 8, textAlign: 'center' }}>בלי תשלום ובלי ספאם. <Link href="/login" style={{ color: 'inherit' }}>כבר במנוי? כניסה</Link></div>
      </div>
    );
  }

  // tier === 'lead' - 4 תחנות פתוחות, השאר עם התראות
  return (
    <div style={card}>
      <div style={{ fontSize: compact ? 15 : 16.5, fontWeight: 800, marginBottom: 4 }}>🔓 לפתוח את כל המסלול - בחינם</div>
      <p style={{ margin: '0 0 12px', fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
        {FREE_LEAD_STATIONS} התחנות הראשונות כבר פתוחות. כדי להמשיך לתחנות של בחירת עסקה, יעד, סטופ והראש - נרשמים לעדכונים ממני: כל עסקה שאני פותחת וסוגרת, עם התוצאה.
      </p>
      <input style={input} type="email" placeholder="המייל שלך" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" dir="ltr" />
      <button type="button" className="btn-primary" disabled={busy} onClick={unlockByEmail} style={{ width: '100%' }}>{busy ? 'רגע…' : 'לקבל עדכונים במייל ולפתוח הכל'}</button>
      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-secondary)', margin: '12px 0 6px' }}>או התראות לטלפון:</div>
      {env === 'ios-install' ? (
        <div style={{ fontSize: 13.5, lineHeight: 1.7, background: 'var(--bg-surface)', borderRadius: 12, padding: '10px 12px' }}>
          <b>באייפון זה עובד ככה (פעם אחת, חצי דקה):</b>
          <ol style={{ margin: '6px 0 0', paddingInlineStart: 18 }}>
            <li>למטה בספארי לוחצים על כפתור השיתוף (ריבוע עם חץ למעלה)</li>
            <li>בוחרים "הוספה למסך הבית"</li>
            <li>פותחים את האתר מהאייקון החדש, נכנסים שוב ל"מסלול הסוחר שלי" ומפעילים התראות</li>
          </ol>
        </div>
      ) : env === 'denied' ? (
        <div style={{ fontSize: 13.5, lineHeight: 1.6 }}>ההתראות חסומות בדפדפן הזה. כדי לפתוח: בהגדרות הדפדפן ← הרשאות האתר ← התראות ← לאפשר, ואז לרענן את העמוד.</div>
      ) : env === 'unsupported' ? (
        <div style={{ fontSize: 13.5, lineHeight: 1.6 }}>הדפדפן הזה לא תומך בהתראות. אפשר לפתוח את האתר בכרום (אנדרואיד/מחשב) או בספארי מהמסך הבית (אייפון).</div>
      ) : (
        <button type="button" disabled={busy} onClick={enablePush} style={{ width: '100%', padding: '11px', borderRadius: 10, border: '1px solid var(--border-hairline-strong)', background: 'transparent', color: 'var(--text-primary)', fontFamily: 'inherit', fontSize: 15, fontWeight: 700, cursor: 'pointer' }}>{busy ? 'רגע…' : 'להפעיל התראות ולפתוח הכל'}</button>
      )}
      {err && <div style={{ color: 'var(--loss)', fontSize: 13, marginTop: 8 }}>{err}</div>}
      {/* שירן 9.12: בסוף 4 התחנות החינמיות - גם הזמנה לראות את זה בעסקאות אמיתיות */}
      <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border-hairline-strong)', fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
        או לראות את זה קורה בעסקאות שלי בזמן אמת - כניסה, סטופ, יעד ולמה:{' '}
        <Link href="/subscribe?src=path_gate" onClick={() => trackFunnelEvent('path_offer_click')} style={{ color: 'var(--text-primary)', fontWeight: 700 }}>חודש ראשון ב-₪1</Link>
      </div>
    </div>
  );
}
