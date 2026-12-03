import { supabase } from '@/lib/supabase';
import { hasActiveEntitlement } from '@/lib/entitlement';

export type Access = { userId: string | null; allowed: boolean; isAdmin: boolean; passed: Set<string> };

// מי יכול להיכנס למסלול ומה כבר עבר. אדמין (שירן) רואה הכל פתוח - לבדיקה
export async function loadAccess(): Promise<Access> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return { userId: null, allowed: false, isAdmin: false, passed: new Set() };
  const [{ data: profile }, { data: rows }] = await Promise.all([
    supabase.from('profiles').select('role, subscription_status, subscription_paid_until').eq('id', session.user.id).maybeSingle(),
    supabase.from('course_progress').select('station_key, passed_at').eq('user_id', session.user.id),
  ]);
  const isAdmin = profile?.role === 'admin';
  return {
    userId: session.user.id,
    allowed: isAdmin || hasActiveEntitlement(profile),
    isAdmin,
    passed: new Set((rows || []).filter((r: any) => r.passed_at).map((r: any) => r.station_key)),
  };
}

export async function saveProgress(userId: string, key: string, patch: { watched?: boolean; passed?: boolean; attempt?: boolean }) {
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
