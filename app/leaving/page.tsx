'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { EXIT_REASONS } from '@/lib/exitReasons';

// "הפסקת המנוי": שאלה אחת למה, הצעה מותאמת לסיבה, ובקשה שמגיעה לשירן (היא מבטלת ב-Grow).
// אין הקפאת מנוי (החלטה של שירן). מי שכבר עזב/ה ומגיע/ה מרצף ההחזרה - רק עונה "מה היה חסר".
type Step = 'reason' | 'offer' | 'done';

export default function LeavingPage() {
  const [checking, setChecking] = useState(true);
  const [loggedIn, setLoggedIn] = useState(false);
  const [active, setActive] = useState(false);
  const [name, setName] = useState('');
  const [step, setStep] = useState<Step>('reason');
  const [reason, setReason] = useState('');
  const [detail, setDetail] = useState('');
  const [choice, setChoice] = useState('');
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        setLoggedIn(true);
        const { data } = await supabase.from('profiles').select('full_name, subscription_status').eq('id', user.id).maybeSingle();
        setActive(data?.subscription_status === 'active');
        setName((data?.full_name || '').split(' ')[0]);
      }
      setChecking(false);
    })();
  }, []);

  async function submit(c: string) {
    setSending(true); setErr('');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch('/api/subscription/leaving', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session?.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason, detail: detail.trim() || null, choice: c }),
      });
      if (!res.ok) throw new Error();
      setChoice(c); setStep('done');
    } catch {
      setErr('משהו השתבש. אפשר לנסות שוב, או לכתוב לדור בצ׳אט באתר.');
    }
    setSending(false);
  }

  function next() {
    if (!reason) return;
    if (!active) { submit('feedback_only'); return; }
    setStep('offer');
  }

  const shell = (children: React.ReactNode) => (
    <div className="wrap">
      <header>
        <Link href="/" className="brand">מסחר <span>אחראי</span> במניות</Link>
        <Link href="/account" className="nav-link">החשבון שלי</Link>
      </header>
      <div className="leave-card">{children}</div>
    </div>
  );

  if (checking) return shell(<p className="leave-sub">טוענים...</p>);
  if (!loggedIn) return shell(<>
    <h1>צריך להתחבר קודם</h1>
    <p className="leave-sub">כדי שנדע מי את/ה, צריך להיכנס לחשבון.</p>
    <Link href="/login?returnTo=/leaving" className="btn-primary" style={{ display: 'block', textAlign: 'center', textDecoration: 'none' }}>כניסה</Link>
  </>);

  if (step === 'done') return shell(<>
    {choice === 'offer_200' && <><h1>מעולה, נשארים 🤍</h1><p className="leave-sub">החיוב הבא שלך יהיה ₪200 במקום ₪400, פעם אחת. שירן מעדכנת את זה ידנית ותאשר לך כשזה בוצע.</p></>}
    {choice === 'talk_first' && <><h1>שירן תחזור אלייך</h1><p className="leave-sub">קיבלה את ההודעה ותיצור קשר בקרוב. בינתיים שום דבר לא משתנה במנוי.</p></>}
    {choice === 'cancel' && <><h1>הבקשה התקבלה</h1><p className="leave-sub">שירן מבטלת את הוראת הקבע בעצמה ותעדכן אותך כשזה בוצע. תודה שהיית איתנו 🤍</p></>}
    {choice === 'feedback_only' && <><h1>תודה 🤍</h1><p className="leave-sub">זה באמת עוזר. ואם תרצה/י לחזור - הדלת פתוחה.</p></>}
    <Link href="/" className="btn-outline" style={{ display: 'block', textAlign: 'center', textDecoration: 'none', marginTop: 14 }}>חזרה לאתר</Link>
  </>);

  if (step === 'offer') return shell(<>
    {reason === 'price' ? (<>
      <h1>רגע לפני - הצעה אחת</h1>
      <p className="leave-sub">אם המחיר הוא מה שמפריע, אפשר להישאר עוד חודש ב-₪200 במקום ₪400. פעם אחת, בלי התחייבות להמשך.</p>
      <button className="btn-primary" disabled={sending} onClick={() => submit('offer_200')}>כן, אני נשאר/ת בחודש ב-₪200</button>
    </>) : (reason === 'results' || reason === 'not_fit') ? (<>
      <h1>אפשר לדבר רגע לפני?</h1>
      <p className="leave-sub">הרבה פעמים זה עניין של התאמה - טווח זמן, גודל עסקה או איך מיישמים. שירן תשמח לדבר איתך לפני שמחליטים.</p>
      <button className="btn-primary" disabled={sending} onClick={() => submit('talk_first')}>כן, שירן תחזור אליי</button>
    </>) : (<>
      <h1>מבינה לגמרי</h1>
      <p className="leave-sub">אם תרצה/י, שירן יכולה לחזור אלייך לפני הביטול - או שפשוט מבטלים.</p>
      <button className="btn-primary" disabled={sending} onClick={() => submit('talk_first')}>שירן תחזור אליי קודם</button>
    </>)}
    <button className="leave-cancel" disabled={sending} onClick={() => submit('cancel')}>לא תודה, לבטל את המנוי</button>
    {err && <p className="leave-err">{err}</p>}
  </>);

  return shell(<>
    <h1>{active ? `${name ? `${name}, ` : ''}חבל שאת/ה שוקל/ת לעזוב` : 'מה היה חסר?'}</h1>
    <p className="leave-sub">{active ? 'שאלה אחת לפני: מה הסיבה העיקרית?' : 'שאלה אחת, ומה שתכתוב/י באמת עוזר לשפר.'}</p>
    <div className="leave-reasons">
      {EXIT_REASONS.map((r) => (
        <button key={r.key} className={reason === r.key ? 'on' : ''} onClick={() => setReason(r.key)}>{r.label}</button>
      ))}
    </div>
    <textarea placeholder="רוצה להוסיף משהו? (לא חובה)" value={detail} onChange={(e) => setDetail(e.target.value)} rows={3} />
    <button className="btn-primary" disabled={!reason || sending} onClick={next}>{active ? 'המשך' : 'שליחה'}</button>
    {err && <p className="leave-err">{err}</p>}
  </>);
}
