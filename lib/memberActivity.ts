import { supabase } from '@/lib/supabase';

// מסלול החודש הראשון (שירן 3.12): רישום של מה המנוי עשה - צפייה בשיעור, כניסה ללייב, היכרות עם התיק.
// נרשם רק למשתמש מחובר, פעם אחת לכל פריט (localStorage), ולא חוסם שום דבר אם נכשל
export async function logMemberActivity(kind: 'lesson_view' | 'live_join' | 'portfolio_view', ref?: string) {
  if (typeof window === 'undefined') return;
  const key = `sd_act_${kind}_${ref || ''}`;
  try { if (localStorage.getItem(key)) return; } catch { /* ignore */ }
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const uid = session?.user?.id;
    if (!uid) return;
    const { error } = await supabase.from('member_activity').insert({ user_id: uid, kind, ref: ref || null });
    if (!error) { try { localStorage.setItem(key, '1'); } catch { /* ignore */ } }
  } catch { /* ignore */ }
}
