'use client';

import { usePathname } from 'next/navigation';

// פס "ערוץ הווטסאפ החדש" (שירן 15.12.2026): קבוצת הווטסאפ נסגרה ונפתח ערוץ. לינק בלבד - שום חיבור לווטסאפ.
// בתוך הזרימה של העמוד (לא צף), כדי לא לחסום כפתורים. שירן 15.12: בלי אפשרות לסגור - מוצג תמיד.
export const CHANNEL_URL = 'https://whatsapp.com/channel/0029Vb9nCc7FSAt9uD2RZN21';
const HIDE_ON = ['/admin', '/alerts', '/subscribe', '/business', '/dor-english', '/lives', '/path', '/ad', '/trial'];

// 18.12 (תוכנית 30 יום, שירן אישרה): הערוץ = עדכונים, לא שלב במשפך. בעמודי המשפך (בית, מפגשים, מסלול)
// הפס לא מוצג כדי לא להוציא מבקרים מהאתר לפני שהשאירו פרטים. הערוץ מוצע אחרי ההרשמה (AlertsSignup).
export default function ChannelBar() {
  const pathname = usePathname() || '';
  if (pathname === '/' || HIDE_ON.some((p) => pathname.startsWith(p))) return null;
  return (
    <div dir="rtl" style={{ background: 'linear-gradient(90deg, #0E2418, #12301F)', borderBottom: '1px solid rgba(37,211,102,0.25)', padding: '8px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, fontSize: 13.5, color: '#E8F5EC' }}>
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>📣 ערוץ הווטסאפ שלי - עדכונים מהשוק</span>
      <a href={CHANNEL_URL} target="_blank" rel="noopener noreferrer" style={{ background: '#25D366', color: '#0B2E17', fontWeight: 700, borderRadius: 999, padding: '5px 14px', textDecoration: 'none', whiteSpace: 'nowrap', fontSize: 13 }}>להצטרף</a>
    </div>
  );
}
