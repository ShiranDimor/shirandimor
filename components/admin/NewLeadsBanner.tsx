'use client';

// באנר בראש הלוח: כמה לידים חדשים מחכים להודעה ממנה (ר' /admin/new-leads). מוצג רק כשיש.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';

export default function NewLeadsBanner() {
  const [n, setN] = useState<{ first: number; follow: number; group: number; warm: number; members: number } | null>(null);
  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch('/api/admin/new-leads', { headers: { Authorization: `Bearer ${session?.access_token}` }, cache: 'no-store' }).catch(() => null);
      const j = res?.ok ? await res.json().catch(() => null) : null;
      if (!j?.leads) return;
      const leads = j.leads as { step: number }[];
      const w = await fetch('/api/admin/warm-outreach', { headers: { Authorization: `Bearer ${session?.access_token}` }, cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      const nm = await fetch('/api/admin/new-members', { headers: { Authorization: `Bearer ${session?.access_token}` }, cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      const members = (nm?.members || []).length;
      const warm = w?.people ? Math.min(w.people.length, Math.max(0, 15 - (w.sentToday || 0))) : 0;
      setN({ first: leads.filter((l) => l.step === 1 || l.step === 6).length, follow: leads.filter((l) => l.step !== 1 && l.step !== 6).length, group: (j.onPushLeads || []).length, warm, members });
    })();
  }, []);
  if (!n || n.first + n.follow + n.group + n.warm + n.members === 0) return null;
  const parts = [n.members ? `${n.members} מנויים חדשים לקבל בברכה` : '', n.first ? `${n.first} לידים חדשים מחכים להודעה ממך` : '', n.follow ? `${n.follow} להודעה נוספת` : '', n.group ? `${n.group} להוסיף לקבוצת הווטסאפ` : '', n.warm ? `${n.warm} פניות אישיות להיום (₪1 עד 31.12)` : ''].filter(Boolean).join(' · ');
  return (
    <Link href="/admin/new-leads" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, background: '#25D366', color: '#fff', borderRadius: '14px', padding: '14px 18px', marginBottom: '12px', textDecoration: 'none', fontWeight: 700 }}>
      <span>📲 {parts}</span>
      <span style={{ flexShrink: 0 }}>לפתוח ←</span>
    </Link>
  );
}
