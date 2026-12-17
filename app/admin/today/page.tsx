'use client';

// משימות היום (שירן 17.12: "משימות להיום - אני נכנסת ורואה עמוד של משימות להיום"). מקום אחד לכל מה שמחכה לה:
// הצ'קליסט (נבנה מהנתונים עצמם), המשימות לעשות היום עם ווטסאפ מוכן, בקשות מהצוות, ומי שדיבר עם דור.
import { useEffect, useState } from 'react';
import CeoShell from '@/components/admin/ceo/CeoShell';
import DailyChecklist from '@/components/admin/DailyChecklist';
import TodayTasks from '@/components/admin/ceo/TodayTasks';
import CommandInbox from '@/components/admin/ceo/CommandInbox';
import DorFollowups from '@/components/admin/DorFollowups';
import MeetingCard from '@/components/admin/ceo/MeetingCard';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';

export default function TodayPage() {
  const [mentoringPending, setMentoringPending] = useState(0);
  const [termsMissing, setTermsMissing] = useState(0);
  useEffect(() => {
    (async () => {
      const [mTrades, mTasks, tm] = await Promise.all([
        supabase.from('mentoring_trades').select('id', { count: 'exact', head: true }).is('reviewed_at', null),
        supabase.from('mentoring_tasks').select('id', { count: 'exact', head: true }).eq('status', 'done'),
        supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'subscriber').eq('subscription_status', 'active').eq('excluded_from_subscriber_list', false)
          .is('terms_accepted_at', null).lt('subscription_started_at', new Date(Date.now() - 2 * 86400000).toISOString()),
      ]);
      setMentoringPending((mTrades.count || 0) + (mTasks.count || 0));
      setTermsMissing(tm.count || 0);
    })();
  }, []);

  return (
    <CeoShell title="משימות היום">
      <div style={{ maxWidth: 900, margin: '0 auto' }}>
        <DailyChecklist />
        <div id="today-tasks" style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 26, padding: '16px 18px', marginBottom: 16, scrollMarginTop: 80 }}>
          <TodayTasks />
        </div>
        <div id="command-inbox" style={{ scrollMarginTop: 80 }}>
          <CommandInbox extras={[
            ...(mentoringPending > 0 ? [{ text: `ליווי אישי: ${mentoringPending} ${mentoringPending === 1 ? 'פריט מחכה' : 'פריטים מחכים'} לניתוח שלך`, href: '/admin/mentoring' }] : []),
            ...(termsMissing > 0 ? [{ text: `הסכם: ${termsMissing === 1 ? 'מנוי אחד עוד לא אישר' : `${termsMissing} מנויים עוד לא אישרו`} (נכנסים לאתר ומאשרים בכניסה הראשונה)`, href: '/admin/subscribers?terms=missing' }] : []),
          ]} />
        </div>
        <div id="dor-followups" style={{ scrollMarginTop: 80 }}><DorFollowups /></div>
        <MeetingCard />
      </div>
    </CeoShell>
  );
}
