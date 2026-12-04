import { supabaseAdmin } from '@/lib/instantLogin';
import { sendPushToUsers } from '@/lib/webPush';
import { sendAnnouncementNotification } from '@/lib/announcementNotify';
import { isQuietNow, nextAllowedAt } from '@/lib/quietHours';

// שבת (כל היום) ויום שישי אחרי 15:00 - אף פעם לא יוצרים טיוטה ולא שולחים התראת פוש (גם לא
// אליה), בלי קשר לשעון קיץ/חורף של השרת - תמיד לפי שעון ישראל
export function isShabbatWindow(): boolean {
  // טריק מוכר בקוד הזה (ר' lib/revenueSnapshot.ts) - בונים תאריך "מוזז" לשעון ישראל, כדי
  // שגם getDay() וגם getHours() יחזירו את היום/השעה הנכונים בישראל, לא בשרת (UTC)
  const israelNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Jerusalem' }));
  const dayOfWeek = israelNow.getDay(); // 0=ראשון ... 5=שישי, 6=שבת
  // כל שבת, כולל מוצ"ש - שירן, 1.12: "גם במוצ"ש לא, בשבת בכלל לא, ובשישי עד 15:00"
  if (dayOfWeek === 6) return true;
  if (dayOfWeek === 5 && israelNow.getHours() >= 15) return true; // שישי אחרי 15:00
  return false;
}

// להתראות שממתינות ויוצאות אחר כך (רצפים, הודעות מתוזמנות): מעבר לשבת, גם ראשון לפני 08:00 -
// אחרת כל מה שנעצר בשבת היה יוצא ב-00:00 בלילה שבין שבת לראשון
export function isNotificationHoldWindow(): boolean {
  // שירן, 2.12: כל התראה יוצאת רק בין 08:00 ל-22:00 (ובלי שבת) - ר' lib/quietHours.ts
  return isQuietNow();
}

// נקודת כניסה משותפת לכל האוטומציות (סיכום שוק, תזכורות שבועיות, תזכורות לייב וכו') - כל אחת
// רק מכינה כותרת+תוכן, והפונקציה הזו דואגת לדברים המשותפים לכולן: לבדוק שלא שבת (ר' למעלה),
// לבדוק שהכלל מופעל (כפתור בעמוד /admin/automations), לשמור כטיוטה (published=false - אף פעם
// לא מתפרסם לבד), ולהתריע למנהלות שיש טיוטה חדשה לבדיקה. בלי זה היינו צריכים לשכפל את זה
// בכל אחד מ-7+ ה-cron-ים בנפרד
// תאריך "היום" לפי שעון ישראל, יציב להשוואה (לא תלוי UTC של השרת) - אותו רעיון בדיוק כמו
// israelDateKey ב-lib/automations.ts, רק שכאן זה חייב להישאר בקובץ הזה כדי לא ליצור תלות
// מעגלית בין שני הקבצים
function israelDateKey(d: Date): string {
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
}

export async function draftAutomatedAnnouncement(
  ruleKey: string,
  title: string,
  content: string
): Promise<{ drafted: boolean; reason?: string; autoPublished?: boolean }> {
  if (isShabbatWindow()) {
    return { drafted: false, reason: 'shabbat' };
  }

  const { data: rule } = await supabaseAdmin.from('automation_rules').select('enabled, auto_publish').eq('key', ruleKey).maybeSingle();
  if (rule && rule.enabled === false) {
    return { drafted: false, reason: 'disabled' };
  }

  // מגן כפילות - אם כבר נוצרה טיוטה לאוטומציה הזו היום (קרון שרץ פעמיים בטעות, או קרון+הרצה
  // ידנית מ-/admin/automations על אותו מפתח), לא יוצרים עוד אחת זהה. זה בדיוק מה שקרה בפועל
  // עם "הלייבים שלנו השבוע" - שתי טיוטות כמעט זהות אושרו ופורסמו בנפרד באותו יום
  // חריג: "שיעור חדש" - כל שיעור מקבל הודעה משלו, גם אם עלו שניים באותו יום. בודקים כפילות לפי
  // הכותרת (שכוללת את שם השיעור), לא לפי היום - ב-3.12 עלו שני שיעורים והשני לא קיבל הודעה בכלל
  if (ruleKey === 'new-lesson-announcement') {
    const { data: same } = await supabaseAdmin.from('announcements').select('id').eq('source_automation_key', ruleKey).eq('title', title).limit(1).maybeSingle();
    if (same) return { drafted: false, reason: 'already_announced' };
  } else {
    const { data: existingToday } = await supabaseAdmin
      .from('announcements')
      .select('id, created_at')
      .eq('source_automation_key', ruleKey)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (existingToday && israelDateKey(new Date(existingToday.created_at)) === israelDateKey(new Date())) {
      return { drafted: false, reason: 'already_today' };
    }
  }

  // auto_publish (כבוי כברירת מחדל, ר' /admin/automations) - שירן ביקשה "ניסיון" לדלג על
  // שלב האישור הידני עבור אוטומציה ספציפית: יוצרים את ההודעה כבר מפורסמת, ושולחים את
  // ההתראה בפועל לכולם מיד, בלי לחכות שהיא תיכנס ללוח המודעות ותאשר
  const autoPublish = rule?.auto_publish === true;

  const { data: inserted, error } = await supabaseAdmin
    .from('announcements')
    .insert({ title, content, published: autoPublish, source_automation_key: ruleKey })
    .select('id')
    .single();
  if (error || !inserted) {
    console.error(`אוטומציה ${ruleKey}: שגיאה בשמירת הטיוטה`, error);
    return { drafted: false, reason: 'save_error' };
  }

  await supabaseAdmin.from('automation_rules').update({ last_run_at: new Date().toISOString() }).eq('key', ruleKey);

  const { data: admins } = await supabaseAdmin.from('profiles').select('id').eq('role', 'admin');

  if (autoPublish) {
    // בשעות השקטות - ההודעה מתפרסמת באתר, אבל ההתראה עצמה ממתינה ויוצאת ב-08:00 (send-scheduled-announcements)
    if (isQuietNow()) {
      await supabaseAdmin.from('announcements').update({ scheduled_notify_at: nextAllowedAt().toISOString() }).eq('id', inserted.id);
    } else {
      await sendAnnouncementNotification(inserted.id);
    }
    // עדיין מודיעים לה - כדי שתדע שזה יצא בלי שהיא נגעה בזה, לא שתצטרך לפעול
    await sendPushToUsers(
      (admins || []).map((a) => a.id),
      { title: '✅ אוטומציה פורסמה אוטומטית', body: title, url: '/admin/announcements' }
    );
    return { drafted: true, autoPublished: true };
  }

  await sendPushToUsers(
    (admins || []).map((a) => a.id),
    { title: '📰 טיוטה חדשה מוכנה לאישור', body: title, url: '/admin/announcements' }
  );

  return { drafted: true };
}
