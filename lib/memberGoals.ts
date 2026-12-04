// מה חשוב למנוי (שאלה אחת, בחירה מרובה) - משותף לכרטיס באתר, לסוכן השימור וללוח
export const GOAL_OPTIONS: { key: string; label: string }[] = [
  { key: 'trades', label: 'לקבל את העסקאות ולפעול בעצמי' },
  { key: 'learn', label: 'ללמוד ולהבין (שיעורים והסברים)' },
  { key: 'lives', label: 'לסחור יחד איתך בלייבים' },
  { key: 'unsure', label: 'עוד לא ברור לי' },
];
export const GOAL_LABEL: Record<string, string> = Object.fromEntries(GOAL_OPTIONS.map((o) => [o.key, o.label]));
