import { supabase } from '@/lib/supabase';
import { hasActiveEntitlement } from '@/lib/entitlement';

// מסלול הסוחר פתוח לכולם בחינם (שירן 6.12 - "הטריגר שייכנס כי זה בחינם"), בשלוש מדרגות:
//   member - מנוי/ה פעיל/ה או אדמין: הכל, וההתקדמות נשמרת בשרת (course_progress)
//   push   - ליד שהשאיר שם+נייד והפעיל התראות: כל התחנות (ההתראות הן הערוץ שדרכו ממירים ל-₪1)
//   lead   - ליד שהשאיר שם+נייד: 4 התחנות הראשונות
//   none   - מבקר/ת: התחנה הראשונה פתוחה בלי הרשמה (שירן 9.12: "סולם" - קודם טועמים), השאר אחרי שם+נייד
// אצל מי שאינו מנוי ההתקדמות נשמרת בדפדפן (localStorage) - אין חשבון באתר למי שלא מנוי
export type Tier = 'member' | 'push' | 'lead' | 'none';
export type Access = { userId: string | null; allowed: boolean; isAdmin: boolean; passed: Set<string>; tier: Tier; openCount: number; name?: string };

export const FREE_LEAD_STATIONS = 4;
export const FREE_GUEST_STATIONS = 1;
const LEAD_KEY = 'sd_path_lead';
const PROGRESS_KEY = 'sd_path_progress';

export type PathLead = { name: string; phone: string; at: string; email?: boolean }; // email = נרשם לעדכונים החינמיים במייל (14.12) - פותח את כל המסלול כמו התראות

function readJson<T>(key: string): T | null {
  try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : null; } catch { return null; }
}
function writeJson(key: string, v: unknown) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch {}
}

export function getPathLead(): PathLead | null { return typeof window === 'undefined' ? null : readJson<PathLead>(LEAD_KEY); }
export function setPathLead(l: PathLead) { writeJson(LEAD_KEY, l); }

export async function hasPushSubscription(): Promise<boolean> {
  try {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) return false;
    const reg = await navigator.serviceWorker.getRegistration();
    return !!(await reg?.pushManager.getSubscription());
  } catch { return false; }
}

function localPassed(): Set<string> {
  const p = readJson<{ passed?: string[] }>(PROGRESS_KEY);
  return new Set(p?.passed || []);
}

export async function loadAccess(): Promise<Access> {
  const { data: { session } } = await supabase.auth.getSession();
  if (session) {
    const [{ data: profile }, { data: rows }] = await Promise.all([
      supabase.from('profiles').select('role, subscription_status, subscription_paid_until, full_name').eq('id', session.user.id).maybeSingle(),
      supabase.from('course_progress').select('station_key, passed_at').eq('user_id', session.user.id),
    ]);
    const isAdmin = profile?.role === 'admin';
    if (isAdmin || hasActiveEntitlement(profile)) {
      return { userId: session.user.id, allowed: true, isAdmin, passed: new Set((rows || []).filter((r: any) => r.passed_at).map((r: any) => r.station_key)), tier: 'member', openCount: 99, name: (profile as { full_name?: string | null } | null)?.full_name || undefined };
    }
  }
  // לא מנוי - המסלול החינמי
  // 16.12: קישור אישי מהמייל (?k=) - פותח את כל המסלול גם במכשיר שבו לא נרשמו
  try {
    const k = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('k') : null;
    if (k && !getPathLead()?.email) {
      const r = await fetch(`/api/alerts/verify?k=${encodeURIComponent(k)}`).then((x) => x.json()).catch(() => null);
      if (r?.ok) setPathLead({ name: r.name || '', phone: '', at: new Date().toISOString(), email: true });
    }
  } catch { /* ממשיכים כרגיל */ }
  const lead = getPathLead();
  const push = lead ? (lead.email || await hasPushSubscription()) : false;
  const tier: Tier = !lead ? 'none' : push ? 'push' : 'lead';
  return { userId: null, allowed: true, isAdmin: false, passed: localPassed(), tier, openCount: tier === 'push' ? 99 : tier === 'lead' ? FREE_LEAD_STATIONS : FREE_GUEST_STATIONS, name: lead?.name };
}

export async function saveProgress(userId: string | null, key: string, patch: { watched?: boolean; passed?: boolean; attempt?: boolean }) {
  if (!userId) {
    if (patch.passed) {
      const p = readJson<{ passed?: string[] }>(PROGRESS_KEY) || {};
      writeJson(PROGRESS_KEY, { passed: Array.from(new Set([...(p.passed || []), key])) });
    }
    return;
  }
  const { data: cur } = await supabase.from('course_progress').select('attempts, watched_at, passed_at').eq('user_id', userId).eq('station_key', key).maybeSingle();
  const now = new Date().toISOString();
  await supabase.from('course_progress').upsert({
    user_id: userId, station_key: key,
    watched_at: cur?.watched_at || (patch.watched ? now : null),
    passed_at: cur?.passed_at || (patch.passed ? now : null),
    attempts: (cur?.attempts || 0) + (patch.attempt ? 1 : 0),
    updated_at: now,
  });
}
