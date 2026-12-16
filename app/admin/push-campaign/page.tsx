import { redirect } from 'next/navigation';

// 16.12: קבוצת "מדברים עסקאות" נחסמה ונסגרה (15.12) - ההודעות לקבוצה כבר לא רלוונטיות.
// כל קישור ישן לכאן מוביל לעמוד הערוץ, שבו מה שמפרסמים היום. (הערכה הישנה בהיסטוריית git)
export default function PushCampaignClosed() {
  redirect('/admin/channel');
}
