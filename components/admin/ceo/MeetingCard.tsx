'use client';

// ישיבת ההנהלה היומית (שירן 16.12.2026: "בניין - בכל קומה מחלקה... ישיבה שעוברים על הכל, מהמאקרו למיקרו").
// המשימה המתוזמנת "ישיבת הנהלה יומית" כותבת כל בוקר ל-admin_kv (meeting-<תאריך>) - כאן רק מציגים.
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';

type Floor = { floor: number; name: string; status: 'ok' | 'watch' | 'stuck'; number?: string; worked?: string; stuck?: string; fixed?: string };
type Meeting = { date: string; headline: string; floors: Floor[]; decisions?: string[] };

const todayIL = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
const DOT: Record<Floor['status'], string> = { ok: '#16A34A', watch: '#D97706', stuck: '#DC2626' };
const LABEL: Record<Floor['status'], string> = { ok: 'תקין', watch: 'לשים לב', stuck: 'תקוע' };

export default function MeetingCard() {
  const [m, setM] = useState<Meeting | null | undefined>(undefined);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    (async () => {
      const { data } = await supabase.from('admin_kv').select('value').eq('key', `meeting-${todayIL()}`).maybeSingle();
      try { setM(data?.value ? (JSON.parse(data.value) as Meeting) : null); } catch { setM(null); }
    })();
  }, []);
  if (!m) return null;
  return (
    <div style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 20, padding: '16px 18px', marginBottom: 16 }}>
      <button onClick={() => setOpen(!open)} style={{ all: 'unset', cursor: 'pointer', display: 'block', width: '100%' }}>
        <div style={{ fontSize: 12.5, color: ceo.textTertiary }}>ישיבת ההנהלה של הבוקר · {m.date.split('-').reverse().slice(0, 2).join('.')}</div>
        <div style={{ fontSize: 16, fontWeight: 800, marginTop: 2 }}>{m.headline}</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          {m.floors.map((f) => (
            <span key={f.floor} style={{ fontSize: 12.5, borderRadius: 999, padding: '4px 10px', background: ceo.surfaceRaised, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <i style={{ width: 8, height: 8, borderRadius: 99, background: DOT[f.status] }} />קומה {f.floor} · {f.name}
            </span>
          ))}
          <span style={{ fontSize: 12.5, color: ceo.accent, fontWeight: 700 }}>{open ? 'לסגור ▲' : 'לכל הישיבה ▼'}</span>
        </div>
      </button>
      {open && (
        <div style={{ display: 'grid', gap: 10, marginTop: 14 }}>
          {m.floors.map((f) => (
            <div key={f.floor} style={{ border: `1px solid ${ceo.borderSoft}`, borderRadius: 16, padding: '12px 14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <b>קומה {f.floor} · {f.name}</b>
                <span style={{ fontSize: 12.5, color: DOT[f.status], fontWeight: 700 }}>{LABEL[f.status]}{f.number ? ` · ${f.number}` : ''}</span>
              </div>
              <div style={{ fontSize: 13.5, color: ceo.textSecondary, lineHeight: 1.7, marginTop: 6 }}>
                {f.worked && <div>✓ {f.worked}</div>}
                {f.stuck && <div>⚠ {f.stuck}</div>}
                {f.fixed && <div>🔧 {f.fixed}</div>}
              </div>
            </div>
          ))}
          {!!m.decisions?.length && (
            <div style={{ background: ceo.accentSoft, borderRadius: 16, padding: '12px 14px', fontSize: 14 }}>
              <b>מחכה להחלטה שלך:</b>
              {m.decisions.map((d) => <div key={d} style={{ marginTop: 4 }}>• {d}</div>)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
