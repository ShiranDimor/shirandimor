// הנוסח המוכן לווטסאפ בכרטיס השימור ובמשימות "לדבר עם..." (שירן 3.12: "צריך משהו יותר אישי").
// שירן 9.12: "אתה מתאים את ההודעה למה שחסר לו?" - כן: הנוסח נבנה לפי הדבר הכי חשוב שחסר לאותו מנוי
// (התראות → מסלול הסוחר → שיעור → לייב), מכיר במה שכבר עשה, ומציע צעד אחד עם קישור אחד.
// כתיב שמתאים לשני המינים ("הפעלת", "נכנסת"). שירן שולחת בעצמה - זה רק טקסט מוכן ל-wa.me

export type WaInput = {
  firstName: string; pushOk: boolean; daysSinceSeen: number | null;
  did?: { lesson: boolean; live: boolean; path: number; pathTotal: number };
};

const S = 'shirandimor.com';

export function personalWaText(p: WaInput): string {
  // מנוי כבר מכיר אותה - בלי שורת ההיכרות (שירן 8.12)
  const hi = `היי ${p.firstName || ''}, מה שלומך?`.replace(' ,', ',');
  const d = p.did;
  const away = p.daysSinceSeen !== null && p.daysSinceSeen >= 5;
  const awayLine = away ? `לא ראיתי אותך באתר כבר ${p.daysSinceSeen} ימים, אז רציתי לבדוק שהכל בסדר.` : '';

  // מה כבר עשה - מילה טובה לפני שמבקשים משהו
  const praise = d && d.path >= d.pathTotal ? `ראיתי שסיימת את כל מסלול הסוחר שלי - כל הכבוד!`
    : d && d.path > 0 ? `ראיתי שכבר עברת ${d.path === 1 ? 'תחנה אחת' : `${d.path} תחנות`} במסלול הסוחר שלי - כל הכבוד!`
    : d?.lesson ? 'ראיתי שכבר צפית בשיעורים, כיף לראות.' : '';

  let ask: string;
  if (!p.pushOk) {
    ask = `דבר אחד שחסר אצלך: ההתראות באתר עוד לא מופעלות, אז העסקאות והעדכונים לא מגיעים אליך בזמן אמת. זה לוקח דקה:\n\n${S}/alerts`;
  } else if (d && d.path === 0) {
    ask = `הכי שווה להתחיל מ*מסלול הסוחר שלי* - תחנות קצרות, מהבסיס ועד העסקה הראשונה. התחנה הראשונה לוקחת כמה דקות:\n\n${S}/path`;
  } else if (d && d.path > 0 && d.path < d.pathTotal) {
    ask = `התחנה הבאה במסלול מחכה לך כאן:\n\n${S}/path`;
  } else if (d && !d.lesson) {
    ask = `בספריית השיעורים יש הקלטות של כל הלייבים לפי נושאים - שווה להתחיל מאחד:\n\n${S}/lessons`;
  } else if (d && !d.live) {
    ask = `עוד לא יצא לך להגיע ללייב - שם רואים את העסקאות בזמן אמת ואפשר לשאול הכל. הלוח של הלייבים כאן:\n\n${S}/lives`;
  } else {
    ask = 'רציתי לבדוק איך הולך לך בקהילה עד עכשיו.';
  }

  const lines = [hi, awayLine, praise, ask.includes('\n\n') ? `${ask}\n` : ask, 'ואם משהו לא ברור או תקוע - פשוט לכתוב לי כאן.'].filter(Boolean);
  return lines.join('\n');
}

export function waLinkFor(phone: string | null, text: string): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '').replace(/^0/, '972');
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
