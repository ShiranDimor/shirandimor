// סיבות עזיבה - משותף לדף /leaving, ל-API ולוח הבקרה
export const EXIT_REASONS: { key: string; label: string }[] = [
  { key: 'price', label: 'המחיר גבוה לי כרגע' },
  { key: 'time', label: 'אין לי זמן לזה עכשיו' },
  { key: 'results', label: 'לא הצלחתי ליישם / הפסדתי' },
  { key: 'not_fit', label: 'זה לא מה שחיפשתי' },
  { key: 'other_place', label: 'עברתי למקום אחר' },
  { key: 'other', label: 'סיבה אחרת' },
];
export const EXIT_REASON_LABEL: Record<string, string> = Object.fromEntries(EXIT_REASONS.map((r) => [r.key, r.label]));
