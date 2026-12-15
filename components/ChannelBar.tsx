'use client';

import { usePathname } from 'next/navigation';

// פס "ערוץ הווטסאפ החדש" (שירן 15.12.2026): קבוצת הווטסאפ נסגרה ונפתח ערוץ. לינק בלבד - שום חיבור לווטסאפ.
// בתוך הזרימה של העמוד (לא צף), כדי לא לחסום כפתורים. שירן 15.12: בלי אפשרות לסגור - מוצג תמיד.
export const CHANNEL_URL = 'https://whatsapp.com/channel/0029Vb9nCc7FSAt9uD2RZN21';
const HIDE_ON = ['/admin', '/alerts', '/subscribe', '/business', '/dor-english'];

export default function ChannelBar() {
  const pathname = usePathname() || '';
  if (HIDE_ON.some((p) => pathname.startsWith(p))) return null;
  return (
    <div dir="rtl" style={{ background: '#0F2A1A', borderBottom: '1px solid #1F5A36', padding: '10px 16px 10px 72px', minHeight: 64, boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, flexWrap: 'wrap', fontSize: 14, color: '#E8F5EC', position: 'relative' }}>
      <span>📣 פתחתי ערוץ ווטסאפ חדש - עדכונים מהשוק ישר לנייד</span>
      <a href={CHANNEL_URL} target="_blank" rel="noopener noreferrer" style={{ background: '#25D366', color: '#0B2E17', fontWeight: 700, borderRadius: 999, padding: '5px 14px', textDecoration: 'none', whiteSpace: 'nowrap' }}>להצטרפות לערוץ</a>
    </div>
  );
}
