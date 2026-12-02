// פלטת העיצוב של "חדר הבקרה של שירן" - אותו רקע כהה, אותם צבעי מותג (ורוד/זהב/רווח/הפסד)
// ואותו גופן (Rubik) כמו כל שאר האתר (app/globals.css), כדי שזה יישאר מזוהה כאותו אתר.
// הכרטיסים/הגבולות לא מעתיקים את 3 הגוונים הכהים-כמעט-זהים של האתר הציבורי (שם זה עובד כי
// יש מעט תוכן על המסך) - באזור ניהול עמוס בטבלאות וטקסט זה "נבלע" לכתם שחור אחיד (כך שירן
// תיארה את זה בפועל). במקום זה - כיסוי לבן שקוף-חלקית מעל הרקע הכהה, שיוצר "קומות" ברורות
// ולא פלטה נוספת - עדיין אותו bg-void מתחת לכל שכבה.
export const ceo = {
  bg: 'var(--bg-void)',
  surface: 'rgba(255, 255, 255, 0.045)',
  surfaceRaised: 'rgba(255, 255, 255, 0.075)',
  border: 'rgba(255, 255, 255, 0.11)',
  borderSoft: 'rgba(255, 255, 255, 0.07)',
  borderStrong: 'rgba(255, 255, 255, 0.18)',
  sidebarBg: 'var(--bg-void)',
  sidebarActiveBg: 'rgba(255, 255, 255, 0.075)',
  sidebarText: 'var(--text-secondary)',
  sidebarTextMuted: 'var(--text-tertiary)',
  sidebarDivider: 'rgba(255, 255, 255, 0.11)',
  textPrimary: 'var(--text-primary)',
  textSecondary: 'var(--text-secondary)',
  textTertiary: 'var(--text-tertiary)',
  accent: 'var(--teal)',
  accentSoft: 'rgba(255, 45, 120, 0.12)',
  info: 'var(--sky)',
  infoBg: 'var(--sky-bg)',
  success: 'var(--profit)',
  successBg: 'var(--profit-bg)',
  warning: 'var(--orange)',
  warningBg: 'var(--orange-bg)',
  danger: 'var(--loss)',
  dangerBg: 'var(--loss-bg)',
  neutral: 'var(--text-tertiary)',
  neutralBg: 'rgba(255, 255, 255, 0.07)',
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
