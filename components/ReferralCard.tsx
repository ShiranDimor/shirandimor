'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

// "חבר מביא חבר" בעמוד החשבון: לינק אישי, שיתוף/העתקה, ואילו חברים כבר הצטרפו דרכו.
// על כל חבר/ה שממשיך/ה אחרי החודש הראשון - חודש חינם (רק לממליץ/ה). ר' lib/referrals.ts
type Data = { eligible: boolean; link?: string | null; friends?: { name: string; status: 'lead' | 'trial' | 'reward_due' | 'reward_given' }[]; monthsEarned?: number };

const STATUS_LABEL = { lead: 'השאיר/ה פרטים', trial: 'בחודש הראשון', reward_due: 'הרווחת חודש חינם 🎁', reward_given: 'חודש חינם ניתן ✓' };

export default function ReferralCard() {
  const [data, setData] = useState<Data | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const res = await fetch('/api/referral', { headers: { Authorization: `Bearer ${session.access_token}` }, cache: 'no-store' });
      if (res.ok) setData(await res.json());
    })();
  }, []);

  if (!data?.eligible || !data.link) return null;
  const link = data.link;
  const text = `מצטרף/ת לקהילה של שירן דימור? דרך הלינק שלי: ${link}`;

  async function share() {
    try {
      if (navigator.share) { await navigator.share({ title: 'מדברים עסקאות - שירן דימור', text, url: link }); return; }
    } catch { /* בוטל */ }
    copy();
  }
  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { /* */ }
  }

  return (
    <div className="ref-card" id="referral">
      <div className="ref-top">
        <div>
          <div className="ref-kicker">🎁 חבר מביא חבר</div>
          <div className="ref-title">על כל חבר/ה שמצטרף/ת וממשיך/ה - חודש חינם בשבילך</div>
        </div>
        {(data.monthsEarned || 0) > 0 && <div className="ref-earned"><b>{data.monthsEarned}</b><span>חודשים חינם</span></div>}
      </div>
      <p className="ref-sub">החבר/ה מצטרף/ת דרך הלינק שלך עם החודש הראשון ב-₪1. כשהוא/היא ממשיך/ה לחודש השני - את/ה מקבל/ת חודש חינם. בלי הגבלה.</p>
      <div className="ref-link">
        <span dir="ltr">{link.replace('https://', '')}</span>
        <button onClick={copy}>{copied ? '✓ הועתק' : 'העתקה'}</button>
      </div>
      <button className="btn-primary ref-share" onClick={share}>שיתוף הלינק שלי</button>
      {data.friends && data.friends.length > 0 && (
        <ul className="ref-friends">
          {data.friends.map((f, i) => (
            <li key={i}><span>{f.name}</span><em className={f.status}>{STATUS_LABEL[f.status]}</em></li>
          ))}
        </ul>
      )}
    </div>
  );
}
