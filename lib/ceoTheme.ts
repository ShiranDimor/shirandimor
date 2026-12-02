// פלטת העיצוב של "חדר הבקרה של שירן" - מערכת ניהול העסק החדשה. נפרדת לגמרי מ-app/globals.css
// (שמשרת את האתר הציבורי בעיצוב כהה) - כל קובץ חדש תחת app/admin/(ceo)/... משתמש רק בעיצוב
// הזה, דרך סגנונות inline (כמו שאר האתר), כדי לא לגעת בשום דף אדמין קיים ולא באתר הציבורי
export const ceo = {
  bg: '#F3F4F7',
  surface: '#FFFFFF',
  border: '#E7E8ED',
  borderSoft: '#F0F1F4',
  sidebarBg: '#13141B',
  sidebarActiveBg: '#1E2030',
  sidebarText: '#C7C9D4',
  sidebarTextMuted: '#9699A8',
  sidebarDivider: '#262836',
  textPrimary: '#15171C',
  textSecondary: '#5B5E68',
  textTertiary: '#8B8F99',
  accent: '#4338CA',
  accentSoft: '#EEEDFB',
  success: '#1E9E6C',
  successBg: '#E7F6EE',
  warning: '#B8750C',
  warningBg: '#FBF1DD',
  danger: '#D64545',
  dangerBg: '#FCEAEA',
  neutral: '#8B8F99',
  neutralBg: '#F0F1F4',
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
  in_progress: { label: 'בביצוע', color: ceo.accent, bg: ceo.accentSoft },
  blocked: { label: 'חסום', color: ceo.danger, bg: ceo.dangerBg },
  at_risk: { label: 'בסיכון', color: ceo.warning, bg: ceo.warningBg },
  completed: { label: 'הושלם', color: ceo.success, bg: ceo.successBg },
  cancelled: { label: 'בוטל', color: ceo.neutral, bg: ceo.neutralBg },
  new: { label: 'חדש', color: ceo.neutral, bg: ceo.neutralBg },
  waiting: { label: 'ממתין', color: ceo.neutral, bg: ceo.neutralBg },
  review: { label: 'בבדיקה', color: ceo.accent, bg: ceo.accentSoft },
  done: { label: 'הושלם', color: ceo.success, bg: ceo.successBg },
  pending: { label: 'ממתין לטיפול', color: ceo.warning, bg: ceo.warningBg },
  approved: { label: 'אושר', color: ceo.success, bg: ceo.successBg },
  rejected: { label: 'נדחה', color: ceo.danger, bg: ceo.dangerBg },
  evaluating: { label: 'בבחינה', color: ceo.accent, bg: ceo.accentSoft },
  not_connected: { label: 'לא מחובר', color: ceo.neutral, bg: ceo.neutralBg },
  failed: { label: 'נכשל', color: ceo.danger, bg: ceo.dangerBg },
};

export const PRIORITY_LABELS: Record<string, { label: string; color: string; bg: string }> = {
  critical: { label: 'קריטי', color: ceo.danger, bg: ceo.dangerBg },
  high: { label: 'גבוהה', color: ceo.warning, bg: ceo.warningBg },
  medium: { label: 'בינונית', color: ceo.accent, bg: ceo.accentSoft },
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
