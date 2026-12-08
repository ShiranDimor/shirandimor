// הנוסח המוכן לווטסאפ בכרטיס השימור ובמשימות "לדבר עם..." (שירן 3.12: "צריך משהו יותר אישי").
// בנוי לפי מה שבאמת קורה אצל המנוי - התראות כבויות / לא נכנס הרבה זמן - ובמילים שלה.
// כתיב שמתאים לשני המינים ("הפעלת", "נכנסת"). שירן שולחת בעצמה - זה רק טקסט מוכן ל-wa.me
import { WA_INTRO } from '@/lib/waIntro';

export function personalWaText(p: { firstName: string; pushOk: boolean; daysSinceSeen: number | null }): string {
  const hi = `${`היי ${p.firstName || ''}, מה שלומך?`.replace(' ,', ',')}\n${WA_INTRO}`;
  const away = p.daysSinceSeen !== null && p.daysSinceSeen >= 5;
  let mid: string;
  if (!p.pushOk && away) mid = 'אני רואה שעדיין לא הפעלת את ההתראות באתר ולא נכנסת יותר מדי, וחבל.';
  else if (!p.pushOk) mid = 'אני רואה שעדיין לא הפעלת את ההתראות באתר, וחבל - ככה העסקאות וכל העדכונים לא מגיעים אליך בזמן אמת.';
  else if (away) mid = `אני רואה שלא נכנסת לאתר כבר ${p.daysSinceSeen} ימים, וחבל.`;
  else mid = 'רציתי לבדוק איך הולך לך בקהילה עד עכשיו.';
  return `${hi}\n${mid}\nבמה אפשר לעזור? זה די פשוט, ולפעמים שאלה קטנה יכולה לפתור את הכל.`;
}

export function waLinkFor(phone: string | null, text: string): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '').replace(/^0/, '972');
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
