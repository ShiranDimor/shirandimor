// פלטת העיצוב של "חדר הבקרה של שירן". אחרי שתי סבבי משוב משירן שהעיצוב הכהה הקודם (שחזר
// ממש על 2-3 הגוונים הכהים-כמעט-שחורים של האתר הציבורי) נראה "שחור ולא נעים לעין" - קיבלנו
// אישור מפורש ממנה לעצב משהו נעים יותר לעין גם אם הוא "טיפה שונה מהאתר עצמו" (2.12.2026).
// הפלטה הזו שומרת על זהות המותג (אותם צבעי רווח/הפסד/ורוד/זהב, אותו גופן Rubik) אבל עם
// גוונים אפורים-כהים מכוונים (לא שקיפות על גבי שחור) לניגודיות אמיתית בין רקע/כרטיס/גבול -
// מתאים יותר למסך ניהול עמוס בטבלאות וטפסים מאשר הפלטה הדלילה של האתר הציבורי.
// 3.12.2026 - שירן: "תשנה שהרקע יהיה לבן או בהיר ולא כהה שחור". עברנו לפלטה בהירה: רקע אפור-לבן,
// כרטיסים לבנים, טקסט כמעט-שחור, וצבעי המותג (ורוד/ירוק/כתום/אדום) בגוונים כהים מספיק לקריאות על לבן.
// 16.12.2026 - שירן: "כל הבורד שנות ה-80... תתקדם ל-2026". סרגל צד כהה, כרטיסים מעוגלים עם צל רך,
// כפתורים בגרדיאנט המותג (ורוד-כתום), כותרות גדולות. השינויים הגלובליים ב-CeoShell (style).
export const ceo = {
  bg: '#F6F6FA',
  surface: '#FFFFFF',
  surfaceRaised: '#F3F4F7',
  border: 'rgba(17, 24, 39, 0.08)',
  borderSoft: 'rgba(17, 24, 39, 0.07)',
  borderStrong: 'rgba(17, 24, 39, 0.18)',
  sidebarBg: '#14131C',
  sidebarActiveBg: 'rgba(255, 45, 120, 0.16)',
  sidebarText: '#D9D6E3',
  sidebarTextMuted: '#8E8AA0',
  sidebarDivider: 'rgba(255, 255, 255, 0.08)',
  textPrimary: '#151821',
  textSecondary: '#4B5160',
  textTertiary: '#7A8091',
  accent: '#E0186A',
  accentSoft: 'rgba(224, 24, 106, 0.10)',
  info: '#2563EB',
  infoBg: 'rgba(37, 99, 235, 0.10)',
  success: '#15803D',
  successBg: 'rgba(21, 128, 61, 0.10)',
  warning: '#B45309',
  warningBg: 'rgba(217, 119, 6, 0.12)',
  danger: '#DC2626',
  dangerBg: 'rgba(220, 38, 38, 0.09)',
  neutral: '#6B7280',
  neutralBg: 'rgba(17, 24, 39, 0.06)',
  font: 'var(--font-body)',
} as const;

export const CEO_NAV = [
  // 18.12 (שירן: "כל לשונית - מה רלוונטי"): תפריט לפי מסע הלקוח, רק מה שעובדים איתו כל יום.
  // דפי נתונים (₪1 שווה?, כמה זמן מנוי נשאר, יעדים) נפתחים מהאריחים בלוח; השאר תחת "עוד"
  { href: '/admin', label: 'לוח המנכ"לית', icon: 'dashboard', section: '' },
  { href: '/admin/today', label: '✅ משימות היום', icon: 'goals', section: '' },
  { href: '/admin/trades', label: '💼 תיק המסחר', icon: 'portfolio', section: '' },
  { href: '/admin/new-leads', label: '📲 לידים חדשים', icon: 'goals', section: 'לקוחות' },
  { href: '/admin/trials', label: '🌱 מנויי ₪1', icon: 'goals', section: 'לקוחות' },
  { href: '/admin/cancellations', label: '👋 ביטולים', icon: 'goals', section: 'לקוחות' },
  { href: '/admin/channel', label: '📣 הערוץ - מה מפרסמים היום', icon: 'goals', section: 'שיווק' },
  { href: '/admin/channel-invites', label: '📨 הזמנות לערוץ', icon: 'goals', section: 'שיווק' },
  { href: '/admin/marketing', label: '📈 סושיאל וקמפיין', icon: 'goals', section: 'שיווק' },
  { href: '/admin/agents', label: 'הצוות שלי (הסוכנים)', icon: 'team', section: 'עוד' },
  { href: '/admin/trial-stats', label: '📊 האם ה-₪1 שווה?', icon: 'goals', section: 'עוד' },
  { href: '/admin/member-lifetime', label: '⏳ כמה זמן מנוי נשאר', icon: 'goals', section: 'עוד' },
  { href: '/admin/goals', label: 'יעדים', icon: 'goals', section: 'עוד' },
  { href: '/admin/announcements', label: '📌 לוח מודעות', icon: 'goals', section: 'עוד' },
  { href: '/admin/updates-group', label: '💬 קבוצת העדכונים', icon: 'goals', section: 'עוד' },
  { href: '/admin/automations', label: 'אוטומציות והודעות לאתר', icon: 'automations', section: 'עוד' },
  { href: '/admin/ceo-assistant', label: 'עוזרת המנכ"לית', icon: 'assistant', section: 'עוד' },
] as const;

export const STATUS_LABELS: Record<string, { label: string; color: string; bg: string }> = {
  active: { label: 'פעיל', color: ceo.success, bg: ceo.successBg },
  paused: { label: 'מושהה', color: ceo.neutral, bg: ceo.neutralBg },
  archived: { label: 'הועבר לארכיון', color: ceo.neutral, bg: ceo.neutralBg },
  planned: { label: 'מתוכנן', color: ceo.neutral, bg: ceo.neutralBg },
  in_progress: { label: 'בביצוע', color: ceo.info, bg: ceo.infoBg },
  blocked: { label: 'חסום', color: ceo.danger, bg: ceo.dangerBg },
  at_risk: { label: 'בסיכון', color: ceo.warning, bg: ceo.warningBg },
  completed: { label: 'הושלם', color: ceo.success, bg: ceo.successBg },
  cancelled: { label: 'בוטל', color: ceo.neutral, bg: ceo.neutralBg },
  new: { label: 'חדש', color: ceo.neutral, bg: ceo.neutralBg },
  waiting: { label: 'ממתין', color: ceo.neutral, bg: ceo.neutralBg },
  review: { label: 'בבדיקה', color: ceo.info, bg: ceo.infoBg },
  done: { label: 'הושלם', color: ceo.success, bg: ceo.successBg },
  pending: { label: 'ממתין לטיפול', color: ceo.warning, bg: ceo.warningBg },
  approved: { label: 'אושר', color: ceo.success, bg: ceo.successBg },
  rejected: { label: 'נדחה', color: ceo.danger, bg: ceo.dangerBg },
  evaluating: { label: 'בבחינה', color: ceo.info, bg: ceo.infoBg },
  not_connected: { label: 'לא מחובר', color: ceo.neutral, bg: ceo.neutralBg },
  failed: { label: 'נכשל', color: ceo.danger, bg: ceo.dangerBg },
};

export const PRIORITY_LABELS: Record<string, { label: string; color: string; bg: string }> = {
  critical: { label: 'קריטי', color: ceo.danger, bg: ceo.dangerBg },
  high: { label: 'גבוהה', color: ceo.warning, bg: ceo.warningBg },
  medium: { label: 'בינונית', color: ceo.info, bg: ceo.infoBg },
  low: { label: 'נמוכה', color: ceo.neutral, bg: ceo.neutralBg },
};

export function statusBadge(status: string) {
  return STATUS_LABELS[status] || { label: status, color: ceo.neutral, bg: ceo.neutralBg };
}

export function priorityBadge(priority: string) {
  return PRIORITY_LABELS[priority] || { label: priority, color: ceo.neutral, bg: ceo.neutralBg };
}

export function formatHeDate(iso: string | null | undefined) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', year: 'numeric' });
}

export function formatHeDateTime(iso: string | null | undefined) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
}
