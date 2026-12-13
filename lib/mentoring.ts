// אזור הליווי האישי - טיפוסים ועזרים משותפים לצד התלמיד/ה (app/my-mentoring) ולצד הניהול
// (app/admin/mentoring). בלי קוד שרת - בטוח לייבוא מ-'use client'.
// הטבלאות: mentoring_students / mentoring_sessions / mentoring_trades / mentoring_tasks,
// עם RLS: כל תלמיד/ה רואה רק את שלו/ה, ו-trigger בבסיס הנתונים מונע מתלמיד/ה לשנות
// הערות/ציונים/אישורים של שירן. צילומי גרף נשמרים ב-bucket פרטי 'mentoring' תחת <user_id>/

export type TradeStyle = 'swing' | 'intraday';

export const STYLE_LABEL: Record<TradeStyle, string> = { swing: 'סווינג', intraday: 'תוך-יומי' };

export type MentoringStudent = {
  user_id: string;
  track_label: string;
  total_sessions: number;
  started_at: string;
  ends_at: string | null;
  goal: string | null;
  instruments: string | null;
  default_style: TradeStyle;
  broker: string | null;
  planned_broker: string | null;
  capital_ils: number | null;
  concerns: string | null;
  risk_usd: number | null;
  goal_monthly_usd: number | null;
  goal_starts_on?: string | null;
  active: boolean;
};

export type MentoringSession = {
  id: string;
  student_id: string;
  lesson_number: number;
  title: string;
  held_at: string;
  video_url: string | null;
  start_seconds: number;
  slides_url: string | null;
  summary: string | null;
  key_points: string[];
  seen_by_student: boolean;
  created_at: string;
};

export type MentoringMessage = {
  id: string;
  student_id: string;
  title: string;
  body: string;
  sent_push: boolean;
  sent_email: boolean;
  seen_by_student: boolean;
  created_at: string;
};

export type Verdict = 'great' | 'good' | 'fix';

export type MentoringTrade = {
  id: string;
  student_id: string;
  traded_at: string;
  closed_at: string | null;
  trade_style: TradeStyle;
  instrument: string;
  direction: 'long' | 'short';
  contracts: number;
  entry_price: number | null;
  stop_price: number | null;
  target_price: number | null;
  exit_price: number | null;
  pnl_usd: number | null;
  r_multiple: number | null;
  setup: string | null;
  entry_reason: string | null;
  exit_reason: string | null;
  followed_plan: boolean | null;
  emotion: string | null;
  discipline_score: number | null;
  lesson_learned: string | null;
  mental_tags?: string[];
  mental_note?: string | null;
  stress_level?: number | null;
  entry_time?: string | null;
  current_price?: number | null;
  current_price_updated_at?: string | null;
  chart_paths: string[];
  is_example?: boolean;
  coach_comment: string | null;
  coach_verdict: Verdict | null;
  reviewed_at: string | null;
  seen_by_student: boolean;
  created_at: string;
};

export type TaskStatus = 'open' | 'done' | 'approved' | 'returned';

export type MentoringTask = {
  id: string;
  student_id: string;
  title: string;
  details: string | null;
  due_date: string | null;
  session_id: string | null;
  trade_id: string | null;
  status: TaskStatus;
  attachment_paths: string[];
  attachment_notes?: Record<string, string>;
  student_note: string | null;
  coach_note: string | null;
  seen_by_student: boolean;
  done_at: string | null;
  created_at: string;
};

// שווי נקודה בדולרים לחוזה אחד - לחישוב אוטומטי של רווח/הפסד ו-R ביומן.
// "מניה" = מחיר * כמות (לשלב שבו נעבור גם למניות)
export const INSTRUMENTS: { code: string; label: string; pointValue: number }[] = [
  { code: 'MNQ', label: 'MNQ', pointValue: 2 },
  { code: 'NQ', label: 'NQ', pointValue: 20 },
  { code: 'MES', label: 'MES', pointValue: 5 },
  { code: 'ES', label: 'ES', pointValue: 50 },
  { code: 'MGC', label: 'MGC', pointValue: 10 },
  { code: 'STOCK', label: 'מניה', pointValue: 1 },
];

export function pointValue(instrument: string): number {
  return INSTRUMENTS.find((i) => i.code === instrument)?.pointValue ?? 1;
}

export const SETUP_OPTIONS = ['פריצה', 'פולבק', 'היפוך', 'פתיחת מסחר', 'טווח / VWAP', 'אחר'];
export const EMOTION_OPTIONS = ['רוגע', 'מיקוד', 'לחץ', 'FOMO', 'נקמה', 'שעמום', 'ביטחון יתר'];

// החלק המנטלי: מה קרה בראש בזמן העסקה. good=התנהגות שרוצים לחזק, bad=דפוס שעובדים עליו
export const MENTAL_TAGS: { label: string; tone: 'good' | 'bad' }[] = [
  { label: 'נתתי לעסקה לעבוד בשקט', tone: 'good' },
  { label: 'סגרתי את המסך ושחררתי', tone: 'good' },
  { label: 'קיבלתי את ההפסד בשלום', tone: 'good' },
  { label: 'חיכיתי בסבלנות לסטאפ', tone: 'good' },
  { label: 'בדקתי את הגרף שוב ושוב', tone: 'bad' },
  { label: 'פחדתי להפסיד', tone: 'bad' },
  { label: 'יצאתי מוקדם מפחד', tone: 'bad' },
  { label: 'הזזתי סטופ', tone: 'bad' },
  { label: 'היססתי ופספסתי כניסה', tone: 'bad' },
  { label: 'נכנסתי בלי סטאפ ברור', tone: 'bad' },
  { label: 'רציתי להחזיר הפסד', tone: 'bad' },
  { label: 'הגדלתי כמות מעבר לתוכנית', tone: 'bad' },
];
export const BAD_MENTAL = new Set(MENTAL_TAGS.filter((m) => m.tone === 'bad').map((m) => m.label));
export const STRESS_LABEL = ['', 'רגוע לגמרי', 'די רגוע', 'בינוני', 'לחוץ', 'מאוד לחוץ'];

export const VERDICT_META: Record<Verdict, { label: string; icon: string; color: string }> = {
  great: { label: 'מעולה', icon: '🔥', color: 'var(--profit)' },
  good: { label: 'בכיוון', icon: '👍', color: 'var(--lavender)' },
  fix: { label: 'לתיקון', icon: '🛠️', color: 'var(--loss)' },
};

export const TASK_STATUS_META: Record<TaskStatus, { label: string; color: string }> = {
  open: { label: 'פתוחה', color: 'var(--sky)' },
  done: { label: 'ממתינה לאישור', color: 'var(--lavender)' },
  approved: { label: 'אושרה ✓', color: 'var(--profit)' },
  returned: { label: 'חזרה לתיקון', color: 'var(--loss)' },
};

// רווח/הפסד ו-R מחושבים מהמחירים. R = כמה "סיכונים" הרווחת/הפסדת (יציאה מול כניסה, ביחס למרחק לסטופ)
export function computeTradeNumbers(t: {
  instrument: string; direction: 'long' | 'short'; contracts: number;
  entry: number | null; stop: number | null; exit: number | null;
}): { pnl: number | null; r: number | null } {
  const { entry, stop, exit } = t;
  if (entry == null || exit == null || !Number.isFinite(entry) || !Number.isFinite(exit)) return { pnl: null, r: null };
  const sign = t.direction === 'short' ? -1 : 1;
  const points = (exit - entry) * sign;
  const pnl = Math.round(points * pointValue(t.instrument) * (t.contracts || 1) * 100) / 100;
  let r: number | null = null;
  if (stop != null && Number.isFinite(stop) && stop !== entry) {
    r = Math.round((points / Math.abs(entry - stop)) * 100) / 100;
  }
  return { pnl, r };
}

// הסיכון בפועל בדולרים: מרחק כניסה-סטופ × כמות × שווי נקודה
export function tradeRiskUsd(t: Pick<MentoringTrade, 'entry_price' | 'stop_price' | 'contracts' | 'instrument'>): number | null {
  if (t.entry_price == null || t.stop_price == null) return null;
  return Math.round(Math.abs(t.entry_price - t.stop_price) * (t.contracts || 1) * pointValue(t.instrument));
}

// חריגה מהסיכון שהתלמיד/ה קבע/ה (עם 10% מרווח לעיגולים)
export function isOverRisk(t: Pick<MentoringTrade, 'entry_price' | 'stop_price' | 'contracts' | 'instrument'>, limit: number | null | undefined): boolean {
  const r = tradeRiskUsd(t);
  return !!limit && r != null && r > limit * 1.1;
}

export function isOpenTrade(t: Pick<MentoringTrade, 'exit_price'>): boolean {
  return t.exit_price == null;
}

export function journalStats(allTrades: MentoringTrade[]) {
  // עסקאות לדוגמה (שירן מוסיפה כדי להראות איך ממלאים) לא נספרות בסטטיסטיקה
  const trades = allTrades.filter((t) => !t.is_example);
  const withPnl = trades.filter((t) => t.pnl_usd != null);
  const wins = withPnl.filter((t) => (t.pnl_usd as number) > 0).length;
  const net = withPnl.reduce((s, t) => s + (t.pnl_usd as number), 0);
  const withR = trades.filter((t) => t.r_multiple != null);
  const avgR = withR.length ? withR.reduce((s, t) => s + (t.r_multiple as number), 0) / withR.length : null;
  const planAnswered = trades.filter((t) => t.followed_plan != null);
  const planPct = planAnswered.length ? Math.round((planAnswered.filter((t) => t.followed_plan).length / planAnswered.length) * 100) : null;
  return {
    count: trades.length,
    winRate: withPnl.length ? Math.round((wins / withPnl.length) * 100) : null,
    net: Math.round(net),
    avgR: avgR == null ? null : Math.round(avgR * 100) / 100,
    planPct,
  };
}

// ממירים כל צורת לינק נפוצה (יוטיוב לא-רשום - ברירת המחדל, כמו בספריית השיעורים; דרייב; לום;
// וימאו) לכתובת הטמעה. בדרייב הקובץ חייב להיות משותף, וגם אז הטמעה בנייד לא תמיד עובדת
// startSeconds - מאיפה ההקלטה מתחילה (למשל לדלג על דקות של בעיות טכניות לפני שהשיעור התחיל)
export function videoEmbedSrc(url: string | null | undefined, startSeconds = 0): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  const s = Math.max(0, Math.floor(startSeconds || 0));
  try {
    const u = new URL(trimmed);
    if (u.hostname.includes('drive.google.com')) {
      const m = u.pathname.match(/\/file\/d\/([\w-]+)/);
      const id = m ? m[1] : u.searchParams.get('id');
      return id ? `https://drive.google.com/file/d/${id}/preview${s ? `?t=${s}` : ''}` : null;
    }
    if (u.hostname.includes('youtu.be')) return `https://www.youtube-nocookie.com/embed/${u.pathname.slice(1)}?rel=0${s ? `&start=${s}` : ''}`;
    if (u.hostname.includes('youtube.com')) {
      const v = u.searchParams.get('v') || u.pathname.match(/\/(embed|shorts|live)\/([\w-]{11})/)?.[2];
      return v ? `https://www.youtube-nocookie.com/embed/${v}?rel=0${s ? `&start=${s}` : ''}` : null;
    }
    if (u.hostname.includes('loom.com')) return trimmed.replace('/share/', '/embed/') + (s ? `?t=${s}` : '');
    if (u.hostname.includes('vimeo.com')) {
      const id = u.pathname.split('/').filter(Boolean).find((p) => /^\d+$/.test(p));
      return id ? `https://player.vimeo.com/video/${id}${s ? `#t=${s}s` : ''}` : null;
    }
  } catch {
    return null;
  }
  return null;
}

export function daysLeft(endsAt: string | null): number | null {
  if (!endsAt) return null;
  const diff = new Date(endsAt + 'T23:59:59').getTime() - Date.now();
  return Math.max(0, Math.ceil(diff / 86400000));
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '';
  return new Date(iso.length === 10 ? iso + 'T12:00:00' : iso).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' });
}

export function fmtUsd(n: number | null | undefined): string {
  if (n == null) return '—';
  const sign = n > 0 ? '+' : n < 0 ? '−' : '';
  return `${sign}$${Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
}

export function fmtR(n: number | null | undefined): string {
  if (n == null) return '—';
  return `${n > 0 ? '+' : ''}${n}R`;
}

export type MentoringEvent =
  | 'trade_reviewed' | 'session_added' | 'task_added' | 'task_reviewed' // שירן ← לתלמיד/ה
  | 'custom' // הודעה חופשית משירן
  | 'trade_submitted' | 'task_done'; // תלמיד/ה ← לשירן

// משימות לפי שיעור: השיעור האחרון פתוח, שיעורים קודמים מקופלים (פתוחים רק אם יש בהם משימה
// שחזרה לתיקון). משימות בלי שיעור קשור - בקבוצת "כללי"
export type TaskGroup = { key: string; label: string; tasks: MentoringTask[]; defaultOpen: boolean; openCount: number; doneCount: number };

export function groupTasksBySession(tasks: MentoringTask[], sessions: Pick<MentoringSession, 'id' | 'lesson_number' | 'title'>[]): TaskGroup[] {
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const map = new Map<string, MentoringTask[]>();
  for (const t of tasks) {
    const k = t.session_id && byId.has(t.session_id) ? t.session_id : 'general';
    map.set(k, [...(map.get(k) || []), t]);
  }
  const latest = [...sessions].sort((a, b) => b.lesson_number - a.lesson_number).find((s) => map.has(s.id));
  const groups: TaskGroup[] = Array.from(map.entries()).map(([k, list]) => {
    const s = byId.get(k);
    const openCount = list.filter((t) => t.status === 'open' || t.status === 'returned').length;
    return {
      key: k,
      label: s ? `שיעור ${s.lesson_number} · ${s.title}` : 'כללי',
      tasks: list,
      defaultOpen: (latest ? k === latest.id : true) || k === 'general' && openCount > 0 || list.some((t) => t.status === 'returned'),
      openCount,
      doneCount: list.filter((t) => t.status === 'approved' || t.status === 'done').length,
    };
  });
  const num = (k: string) => byId.get(k)?.lesson_number ?? -1;
  return groups.sort((a, b) => num(b.key) - num(a.key));
}
