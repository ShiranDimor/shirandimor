// פלטת העיצוב של "חדר הבקרה של שירן". אחרי שתי סבבי משוב משירן שהעיצוב הכהה הקודם (שחזר
// ממש על 2-3 הגוונים הכהים-כמעט-שחורים של האתר הציבורי) נראה "שחור ולא נעים לעין" - קיבלנו
// אישור מפורש ממנה לעצב משהו נעים יותר לעין גם אם הוא "טיפה שונה מהאתר עצמו" (2.12.2026).
// הפלטה הזו שומרת על זהות המותג (אותם צבעי רווח/הפסד/ורוד/זהב, אותו גופן Rubik) אבל עם
// גוונים אפורים-כהים מכוונים (לא שקיפות על גבי שחור) לניגודיות אמיתית בין רקע/כרטיס/גבול -
// מתאים יותר למסך ניהול עמוס בטבלאות וטפסים מאשר הפלטה הדלילה של האתר הציבורי.
export const ceo = {
  bg: '#0E1014',
  surface: '#181B22',
  surfaceRaised: '#20232C',
  border: 'rgba(255, 255, 255, 0.09)',
  borderSoft: 'rgba(255, 255, 255, 0.06)',
  borderStrong: 'rgba(255, 255, 255, 0.16)',
  sidebarBg: '#0B0C10',
  sidebarActiveBg: 'rgba(255, 255, 255, 0.08)',
  sidebarText: '#A0A3B1',
  sidebarTextMuted: '#6C6F7E',
  sidebarDivider: 'rgba(255, 255, 255, 0.09)',
  textPrimary: '#F5F6FA',
  textSecondary: '#A0A3B1',
  textTertiary: '#6C6F7E',
  accent: 'var(--teal)',
  // הרקעים ה"רכים" האלה לא משתמשים ב-var(--profit-bg) וכו' של האתר הציבורי - אותן שקיפויות
  // נמוכות (10-14%) שעובדות על הרקע הבהיר יותר של האתר הציבורי נראות "מלוכלכות"/חומות-כהות
  // על הרקע הכהה יותר כאן (שירן: "הצבעים לא נראים טוב") - צריך שקיפות גבוהה משמעותית כדי
  // שהתג/הכפתור ייראה כמו צבע ברור ולא כתם אפרפר-חום
  accentSoft: 'rgba(255, 45, 120, 0.30)',
  info: 'var(--sky)',
  infoBg: 'rgba(127, 168, 212, 0.28)',
  success: 'var(--profit)',
  successBg: 'rgba(61, 220, 132, 0.28)',
  warning: 'var(--orange)',
  warningBg: 'rgba(232, 163, 61, 0.28)',
  danger: 'var(--loss)',
  dangerBg: 'rgba(255, 92, 92, 0.26)',
  neutral: '#6C6F7E',
  neutralBg: 'rgba(255, 255, 255, 0.06)',
  font: 'var(--font-body)',
} as const;

export const CEO_NAV = [
  { href: '/admin', label: 'לוח המנכ"לית', icon: 'dashboard' },
  { href: '/admin/my-workspace', label: 'סביבת העבודה שלי', icon: 'workspace' },
  { href: '/admin/business-areas', label: 'מבנה העסק', icon: 'areas' },
  { href: '/admin/projects', label: 'ביצוע וניהול פרויקטים', icon: 'projects' },
  { href: '/admin/automations', label: 'בינה מלאכותית ואוטומציות', icon: 'automations' },
  { href: '/admin/goals', label: 'יעדים, ביצועים ופיתוח עסקי', icon: 'goals' },
  { href: '/admin/ceo-assistant', label: 'עוזרת המנכ"לית', icon: 'assistant' },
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
