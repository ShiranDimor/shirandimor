'use client';

// ניהול "הסורקים שלי" - קישורי FINVIZ שמוצגים רק למנויים בעמוד הבית שלהם (components/ScannersCard).
// הטבלה subscriber_scanners סגורה ב-RLS לאדמין בלבד; מנויים מקבלים אותה דרך /api/scanners.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';

type Scanner = { id: string; title: string; description: string | null; url: string; sort_order: number; active: boolean };

const box: React.CSSProperties = { background: 'var(--bg-surface)', border: '1px solid var(--border-hairline-strong)', borderRadius: 14, padding: 18, marginBottom: 16 };

export default function AdminScannersPage() {
  const [checking, setChecking] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [items, setItems] = useState<Scanner[]>([]);
  const [loading, setLoading] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [url, setUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setChecking(false); return; }
      const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
      const admin = profile?.role === 'admin';
      setIsAdmin(admin);
      setChecking(false);
      if (admin) load();
    })();
  }, []);

  async function load() {
    setLoading(true);
    const { data } = await supabase.from('subscriber_scanners').select('id, title, description, url, sort_order, active').order('sort_order').order('created_at');
    setItems(data || []);
    setLoading(false);
  }

  function resetForm() {
    setEditId(null); setTitle(''); setDescription(''); setUrl(''); setError('');
  }

  async function save() {
    const u = url.trim();
    if (!title.trim()) { setError('חסר שם לסורק'); return; }
    if (!/^https?:\/\//i.test(u)) { setError('הקישור צריך להתחיל ב-https://'); return; }
    setSaving(true);
    setError('');
    const row = { title: title.trim(), description: description.trim() || null, url: u, updated_at: new Date().toISOString() };
    const { error: err } = editId
      ? await supabase.from('subscriber_scanners').update(row).eq('id', editId)
      : await supabase.from('subscriber_scanners').insert({ ...row, sort_order: items.length });
    setSaving(false);
    if (err) { setError('השמירה נכשלה - כדאי לנסות שוב'); return; }
    resetForm();
    load();
  }

  function startEdit(s: Scanner) {
    setEditId(s.id); setTitle(s.title); setDescription(s.description || ''); setUrl(s.url); setError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function toggle(s: Scanner) {
    await supabase.from('subscriber_scanners').update({ active: !s.active, updated_at: new Date().toISOString() }).eq('id', s.id);
    load();
  }

  async function remove(s: Scanner) {
    if (!window.confirm(`למחוק את "${s.title}"?`)) return;
    await supabase.from('subscriber_scanners').delete().eq('id', s.id);
    load();
  }

  async function move(index: number, dir: -1 | 1) {
    const j = index + dir;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[index], next[j]] = [next[j], next[index]];
    setItems(next);
    await Promise.all(next.map((s, i) => supabase.from('subscriber_scanners').update({ sort_order: i }).eq('id', s.id)));
  }

  if (checking) return <div className="wrap"><p style={{ padding: 40, textAlign: 'center' }}>בודקים הרשאות...</p></div>;
  if (!isAdmin) {
    return <div className="wrap"><p style={{ padding: '40px 0', textAlign: 'center' }}>העמוד הזה רק לניהול. <Link href="/login" style={{ color: 'var(--teal)' }}>כניסה</Link></p></div>;
  }

  return (
    <div className="wrap">
      <h1 style={{ fontSize: 22, fontWeight: 800, margin: '16px 0 4px' }}>🔎 הסורקים שלי (FINVIZ)</h1>
      <p style={{ fontSize: 14, color: 'var(--text-secondary)', margin: '0 0 18px' }}>
        הסורקים שמופיעים כאן מוצגים רק למנויים פעילים, בכרטיס &quot;הסורקים שלי&quot; בעמוד הבית שלהם. כל עוד אין סורק פעיל - הכרטיס לא מוצג.
      </p>

      <div style={box}>
        <div style={{ fontWeight: 700, marginBottom: 10 }}>{editId ? 'עריכת סורק' : 'הוספת סורק'}</div>
        <div className="field"><label>שם קצר</label><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="למשל: פריצות עם ווליום" /></div>
        <div className="field"><label>למה הוא משמש (משפט אחד, לא חובה)</label><input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="למשל: מניות שפורצות שיא של 20 יום עם ווליום חריג" /></div>
        <div className="field"><label>הקישור מ-FINVIZ</label><input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://finviz.com/screener.ashx?..." style={{ direction: 'ltr' }} /></div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn-primary" onClick={save} disabled={saving}>{saving ? 'שומרים...' : editId ? 'שמירת שינויים' : 'הוספה'}</button>
          {editId && <button className="btn-primary" style={{ background: 'var(--bg-surface)', color: 'var(--text-primary)', border: '1px solid var(--border-hairline-strong)' }} onClick={resetForm}>ביטול</button>}
        </div>
        {error && <p style={{ color: 'var(--loss)', fontSize: 13, marginTop: 10 }}>{error}</p>}
      </div>

      {loading && <p style={{ fontSize: 13, color: 'var(--text-tertiary)' }}>טוענים...</p>}
      {!loading && items.length === 0 && <p style={{ fontSize: 13, color: 'var(--text-tertiary)' }}>אין עדיין סורקים - מוסיפים את הראשון בטופס למעלה.</p>}

      {items.map((s, i) => (
        <div key={s.id} style={{ ...box, padding: 14, opacity: s.active ? 1 : 0.6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700 }}>{s.title} {!s.active && <span style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>(מוסתר ממנויים)</span>}</div>
              {s.description && <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>{s.description}</div>}
              <a href={s.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: 'var(--lavender)', direction: 'ltr', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginTop: 4 }}>{s.url}</a>
            </div>
            <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
              <button onClick={() => move(i, -1)} disabled={i === 0} aria-label="להזיז למעלה" style={smallBtn}>↑</button>
              <button onClick={() => move(i, 1)} disabled={i === items.length - 1} aria-label="להזיז למטה" style={smallBtn}>↓</button>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button onClick={() => startEdit(s)} style={smallBtn}>עריכה</button>
            <button onClick={() => toggle(s)} style={smallBtn}>{s.active ? 'הסתרה ממנויים' : 'הצגה למנויים'}</button>
            <button onClick={() => remove(s)} style={{ ...smallBtn, color: 'var(--loss)' }}>מחיקה</button>
          </div>
        </div>
      ))}
    </div>
  );
}

const smallBtn: React.CSSProperties = { fontSize: 12.5, padding: '6px 11px', borderRadius: 7, border: '1px solid var(--border-hairline-strong)', background: 'var(--bg-surface)', color: 'var(--text-primary)', cursor: 'pointer', fontFamily: 'inherit' };
