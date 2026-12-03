import { supabase } from '@/lib/supabase';

// מצב "לראות כמנויה" - שומרים את החיבור של שירן כאדמין כדי לחזור אליו בלחיצה
const KEY = 'sd_admin_return';

export function inMemberMode(): boolean {
  try { return !!localStorage.getItem(KEY); } catch { return false; }
}

export async function enterMemberMode(reset: boolean): Promise<string | null> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return 'צריך להיות מחוברת';
  const res = await fetch('/api/admin/member-mode', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify({ reset }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.access_token) return j.error || 'שגיאה';
  try { localStorage.setItem(KEY, JSON.stringify({ access_token: session.access_token, refresh_token: session.refresh_token })); } catch { /* ignore */ }
  const { error } = await supabase.auth.setSession({ access_token: j.access_token, refresh_token: j.refresh_token });
  if (error) { try { localStorage.removeItem(KEY); } catch { /* ignore */ } return error.message; }
  // הצעדים הראשונים/השאלה נשמרים גם מקומית - מנקים כדי לראות בדיוק מה מנויה חדשה רואה
  try { Object.keys(localStorage).filter((k) => k.startsWith('sd_onb_') || k.startsWith('sd_act_')).forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ }
  window.location.href = '/';
  return null;
}

export async function exitMemberMode() {
  let saved: { access_token: string; refresh_token: string } | null = null;
  try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* ignore */ }
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  const { error } = saved ? await supabase.auth.setSession(saved) : { error: new Error('no saved session') };
  if (error) { await supabase.auth.signOut(); window.location.href = '/login'; return; }
  // אם במצב מנויה הופעלו התראות - המכשיר נרשם על חשבון הבדיקה. מחזירים אותו לחשבון של שירן
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    const { data: { session } } = await supabase.auth.getSession();
    if (sub && session) {
      const j = sub.toJSON();
      await fetch('/api/push/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify({ endpoint: j.endpoint, keys: j.keys }) });
    }
  } catch { /* ignore */ }
  window.location.href = '/admin';
}
