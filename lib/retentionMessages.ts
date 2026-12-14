import { supabaseAdmin } from '@/lib/instantLogin';
import { sendPushToUser } from '@/lib/webPush';
import { isQuietNow } from '@/lib/quietHours';

// נוסחי ההודעות של סוכן השימור (3.12) - בקול של שירן, גוף ראשון, בלי הייפ. כל הודעה מופיעה
// גם כהודעה אישית בעמוד הבית באתר וגם כהתראה (התראה רק בשעות המותרות). ווטסאפ - רק לינק wa.me
// שהמנוי לוחץ עליו בעצמו, אף פעם לא שליחה אוטומטית
import { RETENTION_TEMPLATES, type RetentionKind } from '@/lib/retentionTemplates';
export { RETENTION_TEMPLATES, type RetentionKind };

export async function sendRetentionMessage(userId: string, kind: RetentionKind, opts: { test?: boolean } = {}) {
  const t = RETENTION_TEMPLATES[kind];
  const { data: row, error } = await supabaseAdmin.from('member_messages').insert({
    user_id: userId, kind, title: t.title, body: t.body, cta_label: t.ctaLabel, cta_url: t.ctaUrl, is_test: !!opts.test,
  }).select('id').single();
  if (error || !row) return { ok: false, error: error?.message || 'insert_failed' };
  // התראה: בבדיקה לשירן עצמה - תמיד (התראות אליה לא מוגבלות בשעות). למנויים - רק בשעות המותרות;
  // מחוץ להן ההודעה מחכה באתר ולא נשלחת התראה
  let pushed = false;
  if (opts.test || !isQuietNow()) {
    const r = await sendPushToUser(userId, { title: `${opts.test ? '🧪 ' : ''}${t.title}`, body: t.push, url: `/message/${row.id}` });
    pushed = (r as { sent?: number }).sent ? true : false;
  }
  return { ok: true, pushed };
}

// מסלול ההפעלה למנויי ₪1 (שירן 14.12): הודעה אישית שנבנית מהנתונים של המנוי (מה בחר כחשוב לו, מה כבר עשה)
// על הצעד הבא שחסר לו. אותו ערוץ כמו שאר הודעות השימור: הודעה באתר + התראה רק בשעות המותרות
export async function sendCustomMemberMessage(userId: string, kind: string, m: { title: string; body: string; push: string; ctaLabel: string; ctaUrl: string }) {
  const { data: row, error } = await supabaseAdmin.from('member_messages').insert({
    user_id: userId, kind, title: m.title, body: m.body, cta_label: m.ctaLabel, cta_url: m.ctaUrl, is_test: false,
  }).select('id').single();
  if (error || !row) return { ok: false, error: error?.message || 'insert_failed' };
  let pushed = false;
  if (!isQuietNow()) {
    const r = await sendPushToUser(userId, { title: m.title, body: m.push, url: `/message/${row.id}` });
    pushed = (r as { sent?: number }).sent ? true : false;
  }
  return { ok: true, pushed };
}
