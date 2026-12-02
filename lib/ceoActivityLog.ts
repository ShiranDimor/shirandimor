import { supabase } from '@/lib/supabase';

// רישום פעולה אחת ליומן הפעילות של חדר הבקרה (ceo_activity_log). קריאה "best effort" - כשלון
// ברישום לא אמור לעצור פעולה אמיתית של המשתמשת, אז השגיאה נבלעת בשקט (לא נזרקת).
export async function logActivity(
  action: string,
  entityType: string,
  entityId: string | null,
  details?: Record<string, unknown>
) {
  try {
    await supabase.from('ceo_activity_log').insert({
      actor_type: 'user',
      actor_name: 'שירן דימור',
      action,
      entity_type: entityType,
      entity_id: entityId,
      details: details || null,
    });
  } catch {
    // לא קריטי - לא עוצר את הפעולה האמיתית
  }
}
