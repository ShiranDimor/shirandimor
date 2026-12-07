'use client';

// באנר בראש הלוח: כמה לידים חדשים מחכים להודעה ממנה (ר' /admin/new-leads). מוצג רק כשיש.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';

export default function NewLeadsBanner() {
  const [n, setN] = useState<{ first: number; follow: number; group: number } | null>(null);
  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch('/api/admin/new-leads', { headers: { Authorization: `Bearer ${session?.access_token}` }, cache: 'no-store' }).catch(() => null);
      const j = res?.ok ? await res.json().catch(() => null) : null;
      if (!j?.leads) return;
      const leads = j.leads as { step: number }[];
      setN({ first: leads.filter((l) => l.step === 1 || l.step === 6).length, follow: leads.filter((l) => l.step !== 1 && l.step !== 6).length, group: (j.onPushLeads || []).length });
    })();
  }, []);
  if (!n || n.first + n.follow + n.group === 0) return null;
  const parts = [n.first ? `${n.first} לידים חדשים מחכים להודעה ממך` : '', n.follow ? `${n.follow} להודעה נוספת` : '', n.group ? `${n.group} להוסיף לקבוצת הווטסאפ` : ''].filter(Boolean).join(' · ');
  return (
    <Link href="/admin/new-leads" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, background: '#25D366', color: '#fff', borderRadius: '14px', padding: '14px 18px', marginBottom: '12px', textDecoration: 'none', fontWeight: 700 }}>
      <span>📲 {parts}</span>
      <span style={{ flexShrink: 0 }}>לפתוח ←</span>
    </Link>
  );
}
