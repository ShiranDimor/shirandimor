import { supabaseAdmin } from '@/lib/instantLogin';

// "חבר מביא חבר" (החלטה של שירן, 1.12.2026): כל מנוי/ה פעיל/ה מקבל/ת לינק אישי
// (shirandimor.com/?src=ref_<קוד>). מי שמצטרף/ת דרכו ב-₪1 נרשם/ת כחבר/ה של הממליץ/ה, וכשהחבר/ה
// משלם/ת חיוב ראשון של ₪400 - רק הממליץ/ה מקבל/ת חודש חינם (לא המצטרף/ת). את החודש החינם
// שירן נותנת ידנית ב-Grow, ולכן זה נכנס אצלה ללוח הבקרה ("מה מחכה לך היום") + משימה.

const SITE = 'https://shirandimor.com';
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

function digits9(raw: string | null | undefined) {
  return (raw || '').replace(/\D/g, '').slice(-9);
}

export function referralLink(code: string) {
  return `${SITE}/?src=ref_${code}`;
}

export async function ensureReferralCode(userId: string): Promise<string | null> {
  const { data } = await supabaseAdmin.from('profiles').select('referral_code').eq('id', userId).maybeSingle();
  if (data?.referral_code) return data.referral_code;
  for (let i = 0; i < 6; i++) {
    const code = Array.from({ length: 6 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');
    const { error } = await supabaseAdmin.from('profiles').update({ referral_code: code }).eq('id', userId).is('referral_code', null);
    if (!error) {
      const { data: again } = await supabaseAdmin.from('profiles').select('referral_code').eq('id', userId).maybeSingle();
      if (again?.referral_code) return again.referral_code;
    }
  }
  return null;
}

// ליד שהגיע מלינק של חבר (השאיר שם+נייד בדף ה-₪1 / טופס באתר): נרשם מיד כ"חבר מביא חבר" בשלב ליד,
// כדי ששירן תדע מי המליץ ותוכל לפנות. מחזיר את פרטי הממליץ/ה לתיוג הליד במאנדיי ולהתראה.
export async function recordReferralLead(src: string | null | undefined, friend: { name?: string | null; phone?: string | null; email?: string | null }) {
  const m = (src || '').trim().match(/^ref_([a-z0-9]{4,12})$/);
  if (!m) return null;
  const { data: referrer } = await supabaseAdmin.from('profiles').select('id, full_name, email, phone').eq('referral_code', m[1]).maybeSingle();
  if (!referrer) return null;
  const p9 = digits9(friend.phone);
  if (p9 && digits9(referrer.phone) === p9) return null;
  if (p9) {
    const { data: existing } = await supabaseAdmin.from('referrals').select('id').eq('recommended_phone', p9).not('referral_code', 'is', null).limit(1);
    if (!existing?.length) {
      await supabaseAdmin.from('referrals').insert({
        referrer_user_id: referrer.id, referrer_name: referrer.full_name, referrer_email: referrer.email,
        recommended_name: friend.name || null, recommended_phone: p9, recommended_email: friend.email || null,
        referral_code: m[1], notes: 'השאיר/ה פרטים דרך הלינק האישי', contacted: false, is_completed: false,
      });
    }
  }
  return { name: referrer.full_name || 'מנוי/ה', phone: referrer.phone || null };
}

// נקרא מה-webhook של Grow על כל תשלום. ₪1 = הצטרפות (רושמים חבר אם הגיע מלינק של חבר).
// תשלום מלא = בודקים אם זה חבר שהגיע דרך המלצה והגיע הזמן לחודש חינם לממליץ/ה.
export async function handleReferralPayment(payment: { phone?: string | null; email?: string | null; fullName?: string | null; amount?: number | null }) {
  const p9 = digits9(payment.phone);
  if (payment.amount === 1) {
    if (!p9 && !payment.email) return;
    const since = new Date(Date.now() - 30 * 24 * 3600_000).toISOString();
    let q = supabaseAdmin.from('signup_sources').select('source').gte('created_at', since).order('created_at', { ascending: false }).limit(1);
    q = p9 ? q.eq('phone_normalized', p9) : q.eq('email', (payment.email || '').toLowerCase());
    const { data: src } = await q;
    const source = src?.[0]?.source || '';
    const m = source.match(/^ref_([a-z0-9]{4,12})$/);
    if (!m) return;
    const { data: referrer } = await supabaseAdmin.from('profiles').select('id, full_name, email, phone').eq('referral_code', m[1]).maybeSingle();
    if (!referrer) return;
    if (p9 && digits9(referrer.phone) === p9) return; // לא ממליצים על עצמך
    if (p9) {
      const { data: existing } = await supabaseAdmin.from('referrals').select('id, joined_at').eq('recommended_phone', p9).not('referral_code', 'is', null).limit(1);
      if (existing?.length) {
        // כבר נרשם/ה כליד של חבר - עכשיו הצטרף/ה בפועל
        if (!existing[0].joined_at) await supabaseAdmin.from('referrals').update({ joined_at: new Date().toISOString(), notes: 'הצטרף/ה ב-₪1 דרך הלינק האישי', recommended_name: payment.fullName || undefined }).eq('id', existing[0].id);
        return;
      }
    }
    await supabaseAdmin.from('referrals').insert({
      referrer_user_id: referrer.id,
      referrer_name: referrer.full_name,
      referrer_email: referrer.email,
      recommended_name: payment.fullName || null,
      recommended_phone: p9 || null,
      recommended_email: payment.email || null,
      referral_code: m[1],
      joined_at: new Date().toISOString(),
      notes: 'הצטרף/ה ב-₪1 דרך הלינק האישי',
      contacted: true,
      is_completed: false,
    });
  } else if ((payment.amount || 0) > 1 && p9) {
    await completeReferral({ phone9: p9 });
  }
}

async function completeReferral(match: { phone9?: string; id?: number }) {
  let q = supabaseAdmin.from('referrals').select('id, referrer_user_id, referrer_name, recommended_name').eq('is_completed', false).not('referral_code', 'is', null);
  q = match.id != null ? q.eq('id', match.id) : q.eq('recommended_phone', match.phone9!);
  const { data: rows } = await q;
  for (const r of rows || []) {
    const { data: updated } = await supabaseAdmin.from('referrals')
      .update({ is_completed: true, completed_at: new Date().toISOString() })
      .eq('id', r.id).eq('is_completed', false).select('id');
    if (!updated?.length) continue; // מישהו אחר כבר סימן - בלי כפילות
    const { data: ref } = await supabaseAdmin.from('profiles').select('phone').eq('id', r.referrer_user_id).maybeSingle();
    await supabaseAdmin.from('board_items').insert({
      kind: 'referral_reward',
      title: 'מגיע חודש חינם (חבר מביא חבר)',
      person_name: r.referrer_name,
      person_phone: ref?.phone || null,
      detail: `${r.recommended_name || 'החבר/ה'} שילם/ה חיוב ראשון של ₪400. לתת ל${r.referrer_name || 'ממליץ/ה'} חודש חינם ב-Grow`,
      link: '/admin/subscribers',
      priority: 25,
      source: 'referral_program',
    });
  }
}

// רשת ביטחון (נקראת מלוח הבקרה): חבר/ה שכבר משלם/ת מלא באתר (אחרי סנכרון מאנדיי) אבל החודש
// החינם עוד לא נרשם - למקרה שה-webhook של התשלום המלא לא הגיע
export async function sweepReferralRewards() {
  const { data: open } = await supabaseAdmin.from('referrals').select('id, recommended_phone').eq('is_completed', false).not('referral_code', 'is', null);
  if (!open?.length) return;
  const { data: profiles } = await supabaseAdmin.from('profiles').select('phone, monthly_price, subscription_status').eq('subscription_status', 'active');
  const paying = new Set((profiles || []).filter((p) => Number(p.monthly_price) > 1).map((p) => digits9(p.phone)).filter(Boolean));
  for (const r of open) {
    if (r.recommended_phone && paying.has(r.recommended_phone)) await completeReferral({ id: r.id });
  }
}

export async function referralSummaryForUser(userId: string) {
  const code = await ensureReferralCode(userId);
  const { data: rows } = await supabaseAdmin.from('referrals').select('recommended_name, joined_at, is_completed, reward_given_at').eq('referrer_user_id', userId).not('referral_code', 'is', null).order('joined_at', { ascending: false });
  const friends = (rows || []).map((r) => ({
    name: (r.recommended_name || 'חבר/ה').split(' ')[0],
    status: r.reward_given_at ? 'reward_given' : r.is_completed ? 'reward_due' : r.joined_at ? 'trial' : 'lead',
  }));
  return { code, link: code ? referralLink(code) : null, friends, monthsEarned: friends.filter((f) => f.status === 'reward_due' || f.status === 'reward_given').length };
}

export async function referrerLabel(src: string): Promise<string | null> {
  const m = src.match(/^ref_([a-z0-9]{4,12})$/);
  if (!m) return null;
  const { data } = await supabaseAdmin.from('profiles').select('full_name, phone').eq('referral_code', m[1]).maybeSingle();
  return data ? `חבר מביא חבר - הומלץ ע"י ${data.full_name || 'מנוי/ה'}${data.phone ? ` (${data.phone})` : ''}` : null;
}
