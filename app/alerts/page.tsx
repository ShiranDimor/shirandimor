import type { Metadata } from 'next';
import SiteHeader from '@/components/SiteHeader';
import AlertsSignup from '@/components/AlertsSignup';

// הקישור ששירן שולחת לקבוצת הווטסאפ: הפעלת התראות בחינם בלי מנוי (ר' components/AlertsSignup.tsx)
export const metadata: Metadata = {
  title: 'עדכונים ממני, בחינם | שירן דימור',
  description: 'הודעה ברגע שאני נכנסת לעסקה, והתוצאה כשהיא נסגרת - במייל או כהתראה בטלפון. בחינם, בלי מנוי. וכל מסלול הסוחר נפתח.',
};

export default function AlertsPage() {
  return (
    <div className="wrap">
      <SiteHeader />
      <AlertsSignup />
    </div>
  );
}
