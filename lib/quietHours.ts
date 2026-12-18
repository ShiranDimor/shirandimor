// שעות שקטות להתראות אוטומטיות למנויים וללידים (שירן, 2.12): שולחים רק בין 08:00 ל-22:00 שעון ישראל,
// לא חל על: התראות לשירן עצמה (בכל שעה), והתראות עסקאות שהיא מעלה/שולחת (תמיד בזמן אמת).
// ובנוסף אף פעם לא משישי 15:00 ועד סוף שבת (כולל מוצ"ש). מה שנופל מחוץ לחלון ממתין ויוצא בפתיחה
// הבאה (בדרך כלל 08:00 בבוקר). תמיד לפי שעון ישראל, בלי תלות בשעון השרת.
export const QUIET_START_HOUR = 22;
export const QUIET_END_HOUR = 8;

function israelParts(d: Date) {
  const il = new Date(d.toLocaleString('en-US', { timeZone: 'Asia/Jerusalem' }));
  return { day: il.getDay(), hour: il.getHours() };
}

export function isQuietAt(d: Date): boolean {
  const { day, hour } = israelParts(d);
  if (day === 6) return true; // שבת כולל מוצ"ש
  if (day === 5 && hour >= 15) return true; // שישי אחרי 15:00
  return hour < QUIET_END_HOUR || hour >= QUIET_START_HOUR;
}

// 18.12 (שירן): ללקוחות ולידים לא יוצא כלום משישי 15:00 ועד סוף שבת - גם לא תוכן מתוזמן ברשתות
export function isShabbatAt(d: Date): boolean {
  const { day, hour } = israelParts(d);
  return day === 6 || (day === 5 && hour >= 15);
}
export function isShabbatNow(): boolean {
  return isShabbatAt(new Date());
}

export function isQuietNow(): boolean {
  return isQuietAt(new Date());
}

// הרגע הקרוב שבו מותר לשלוח (בקפיצות של 5 דקות, עד 4 ימים קדימה)
export function nextAllowedAt(from: Date = new Date()): Date {
  const step = 5 * 60 * 1000;
  let t = new Date(Math.ceil(from.getTime() / step) * step);
  for (let i = 0; i < 4 * 24 * 12 && isQuietAt(t); i++) t = new Date(t.getTime() + step);
  return t;
}
