import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { normalizePhone } from '@/lib/subscriberStatus';

// POST - בודק לפי נייד (תמיד לפי נייד, גם למחוברים) (לפני מעבר לתשלום ב-/subscribe) אם מישהו כבר ניצל בעבר את הטבת
// "חודש ראשון ב-1 ש"ח" - כולל מי שלא מחובר/ת בכלל, כי שם אי אפשר לבדוק לפי session. זו
// הבדיקה היחידה שבאמת סוגרת את הפרצה למי שלא מחובר/ת (ר' lib/subscriberStatus.ts - חסימת
// ניצול חוזר בפועל קורית רק אחרי התשלום בפועל, כשה-webhook מגיע). לא חושף שום מידע מעבר
// ל-true/false - בלי שם/פרטים, כדי שלא יהיה אפשר "לדוג" מידע על מי שרשום אצלנו
export async function POST(request: Request) {
  const { phone } = await request.json().catch(() => ({ phone: '' }));
  const targetPhone = normalizePhone(typeof phone === 'string' ? phone : '');
  if (!targetPhone) return NextResponse.json({ usedTrialBefore: false });

  // מנוי/ה לשעבר מקבל/ת עוד חודש ₪1 אחד (חזרה) - פעם אחת בלבד (שירן 2.12.2026). חסום רק מי
  // שכבר ניצל/ה גם את החזרה (winback_trial_used_at), או מי שמנוי/ה פעיל/ה כרגע אחרי ₪1
  const { data } = await supabaseAdmin.from('profiles').select('phone, subscription_status, winback_trial_used_at').eq('trial_price_used', true).not('phone', 'is', null);
  const usedTrialBefore = (data || []).some((p) => normalizePhone(p.phone) === targetPhone && (!!p.winback_trial_used_at || p.subscription_status === 'active'));

  return NextResponse.json({ usedTrialBefore });
}
