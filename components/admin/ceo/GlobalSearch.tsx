'use client';

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';

type Result = { id: string; label: string; typeLabel: string; href: string };

export default function GlobalSearch() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Result[]>([]);
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  function onChange(value: string) {
    setQuery(value);
    if (timer.current) clearTimeout(timer.current);
    if (value.trim().length < 2) { setResults([]); setOpen(false); return; }
    timer.current = setTimeout(() => runSearch(value.trim()), 300);
  }

  async function runSearch(q: string) {
    setSearching(true);
    const like = `%${q}%`;
    const [tasks, projects, decisions, ideas, areas, processes] = await Promise.all([
      supabase.from('tasks').select('id, title').ilike('title', like).limit(5),
      supabase.from('projects').select('id, name').ilike('name', like).limit(5),
      supabase.from('decisions').select('id, title').ilike('title', like).limit(5),
      supabase.from('ideas').select('id, title').ilike('title', like).limit(5),
      supabase.from('business_areas').select('id, name').ilike('name', like).limit(5),
      supabase.from('processes').select('id, name').ilike('name', like).limit(5),
    ]);
    const r: Result[] = [
      ...(tasks.data || []).map((x) => ({ id: x.id, label: x.title, typeLabel: 'משימה', href: '/admin/projects' })),
      ...(projects.data || []).map((x) => ({ id: x.id, label: x.name, typeLabel: 'פרויקט', href: '/admin/projects' })),
      ...(decisions.data || []).map((x) => ({ id: x.id, label: x.title, typeLabel: 'החלטה', href: '/admin/projects' })),
      ...(ideas.data || []).map((x) => ({ id: x.id, label: x.title, typeLabel: 'רעיון', href: '/admin/goals' })),
      ...(areas.data || []).map((x) => ({ id: x.id, label: x.name, typeLabel: 'תחום עסק', href: '/admin/business-areas' })),
      ...(processes.data || []).map((x) => ({ id: x.id, label: x.name, typeLabel: 'תהליך עסקי', href: '/admin/projects' })),
    ];
    setResults(r);
    setSearching(false);
    setOpen(true);
  }

  return (
    <div ref={boxRef} style={{ position: 'relative', width: '220px' }}>
      <input
        placeholder="חיפוש במשימות, פרויקטים, החלטות..."
        value={query}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => { if (results.length > 0) setOpen(true); }}
        style={{ width: '100%', padding: '9px 12px', borderRadius: '9px', border: `1px solid ${ceo.border}`, background: ceo.surfaceRaised, color: ceo.textPrimary, fontSize: '12.5px', fontFamily: 'inherit', colorScheme: 'light' }}
      />
      {open && (
        <div style={{ position: 'absolute', top: 'calc(100% + 6px)', insetInlineStart: 0, width: '280px', background: ceo.surfaceRaised, border: `1px solid ${ceo.border}`, borderRadius: '10px', boxShadow: '0 8px 24px rgba(0,0,0,0.4)', zIndex: 50, overflow: 'hidden' }}>
          {searching && <div style={{ padding: '10px 12px', fontSize: '12px', color: ceo.textTertiary }}>מחפשים...</div>}
          {!searching && results.length === 0 && <div style={{ padding: '10px 12px', fontSize: '12px', color: ceo.textTertiary }}>אין תוצאות</div>}
          {!searching && results.map((r) => (
            <Link key={`${r.typeLabel}-${r.id}`} href={r.href} onClick={() => setOpen(false)} style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', padding: '9px 12px', textDecoration: 'none', color: ceo.textPrimary, fontSize: '12.5px', borderTop: `1px solid ${ceo.border}` }}>
              <span>{r.label}</span>
              <span style={{ color: ceo.textTertiary, flexShrink: 0 }}>{r.typeLabel}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
