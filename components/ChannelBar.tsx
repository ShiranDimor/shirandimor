'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

// פס "ערוץ הווטסאפ החדש" (שירן 15.12.2026): קבוצת הווטסאפ נסגרה ונפתח ערוץ. לינק בלבד - שום חיבור לווטסאפ.
// בתוך הזרימה של העמוד (לא צף), כדי לא לחסום כפתורים. אפשר לסגור - נעלם ל-7 ימים במכשיר הזה.
export const CHANNEL_URL = 'https://whatsapp.com/channel/0029Vb9nCc7FSAt9uD2RZN21';
const KEY = 'channel_bar_closed_at';
const HIDE_ON = ['/admin', '/alerts', '/subscribe', '/business', '/dor-english'];

export default function ChannelBar() {
  const pathname = usePathname() || '';
  const [show, setShow] = useState(false);
  useEffect(() => {
    let closed = 0;
    try { closed = Number(localStorage.getItem(KEY) || 0); } catch {}
    setShow(Date.now() - closed > 7 * 864e5);
  }, []);
  if (!show || HIDE_ON.some((p) => pathname.startsWith(p))) return null;
  function close() {
    try { localStorage.setItem(KEY, String(Date.now())); } catch {}
    setShow(false);
  }
  return (
    <div dir="rtl" style={{ background: '#0F2A1A', borderBottom: '1px solid #1F5A36', padding: '10px 16px 10px 72px', minHeight: 64, boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, flexWrap: 'wrap', fontSize: 14, color: '#E8F5EC', position: 'relative' }}>
      <span>📣 פתחתי ערוץ ווטסאפ חדש - עדכונים מהשוק ישר לנייד</span>
      <a href={CHANNEL_URL} target="_blank" rel="noopener noreferrer" style={{ background: '#25D366', color: '#0B2E17', fontWeight: 700, borderRadius: 999, padding: '5px 14px', textDecoration: 'none', whiteSpace: 'nowrap' }}>להצטרפות לערוץ</a>
      <button onClick={close} aria-label="סגירה" style={{ background: 'none', border: 'none', color: '#9FC9AE', fontSize: 18, cursor: 'pointer', padding: '0 4px', lineHeight: 1 }}>×</button>
    </div>
  );
}
