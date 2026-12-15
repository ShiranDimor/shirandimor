import React from 'react';

const URL_PATTERN = /(https?:\/\/[^\s*]+)/;

// תומך בהדגשה בסגנון וואטסאפ - *מודגש* הופך בתצוגה למילה/משפט מודגש בפועל (bold), בלי עורך
// טקסט עשיר בצד הניהול - רק מוסכמה פשוטה שכבר מוכרת למי שרגיל/ה לכתוב בוואטסאפ. קישורים
// (https://...) שמוקלדים בטקסט הופכים אוטומטית ללחיצים, בלי תחביר מיוחד בשביל זה
export function FormattedText({ text }: { text: string }) {
  const parts = text.split(/(\*[^*\n]+\*)/g);
  return (
    <>
      {parts.map((part, i) => {
        if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
          return <strong key={i}><Linkify text={part.slice(1, -1)} /></strong>;
        }
        return <Linkify key={i} text={part} />;
      })}
    </>
  );
}

// תצוגה קצרה וקריאה לקישורים (שירן 15.12.2026: קישור ארוך יצא מהמסך בנייד) - ההפניה עצמה לא משתנה
function linkLabel(url: string): string {
  if (/whatsapp\.com\/channel\//i.test(url)) return 'להצטרפות לערוץ הווטסאפ';
  const short = url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
  return short;
}

function Linkify({ text }: { text: string }) {
  const segments = text.split(URL_PATTERN);
  return (
    <>
      {segments.map((seg, i) =>
        URL_PATTERN.test(seg)
          ? <a key={i} href={seg} target="_blank" rel="noopener noreferrer" dir={/whatsapp\.com\/channel\//i.test(seg) ? undefined : 'ltr'} style={{ color: 'var(--teal)', textDecoration: 'underline', overflowWrap: 'anywhere', wordBreak: 'break-word', unicodeBidi: 'isolate' }}>{linkLabel(seg)}</a>
          : <React.Fragment key={i}>{seg}</React.Fragment>
      )}
    </>
  );
}
