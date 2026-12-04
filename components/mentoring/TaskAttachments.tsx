'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '@/lib/supabase';

// צילומי מסך למשימה - התלמיד/ה מצרף/ת ישירות למשימה (במקום לשלוח בוואטסאפ), ושירן רואה אותם
// בתור לניתוח. נשמרים ב-bucket הפרטי 'mentoring' תחת <user_id>/tasks/...
// לחיצה על תמונה פותחת גלריה: מעבר בחצים (גם במקלדת ובהחלקה בנייד), ולכל תמונה הערה משלה -
// שירן כותבת (canNote), התלמיד/ה רואה. ההערות ב-attachment_notes (path -> טקסט), ותלמיד/ה לא
// יכול/ה לשנות אותן (trigger בבסיס הנתונים)
const MAX_FILES = 6;

export default function TaskAttachments({
  taskId, paths, ownerId, editable, onChange, notes, canNote, onNotesChange,
}: {
  taskId: string;
  paths: string[];
  ownerId: string;
  editable?: boolean;
  onChange?: (paths: string[]) => void;
  notes?: Record<string, string>;
  canNote?: boolean;
  onNotesChange?: (notes: Record<string, string>) => void;
}) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [viewIdx, setViewIdx] = useState<number | null>(null);
  const noteMap = notes || {};
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const missing = paths.filter((p) => !urls[p]);
    if (!missing.length) return;
    supabase.storage.from('mentoring').createSignedUrls(missing, 3600).then(({ data }) => {
      const next: Record<string, string> = {};
      (data || []).forEach((d) => { if (d.path && d.signedUrl) next[d.path] = d.signedUrl; });
      setUrls((u) => ({ ...u, ...next }));
    });
  }, [paths.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save(next: string[]) {
    const { error: dbErr } = await supabase.from('mentoring_tasks').update({ attachment_paths: next }).eq('id', taskId);
    if (dbErr) { setError('השמירה נכשלה, אפשר לנסות שוב'); return false; }
    onChange?.(next);
    return true;
  }

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setError('');
    const room = MAX_FILES - paths.length;
    if (room <= 0) { setError(`עד ${MAX_FILES} תמונות למשימה`); return; }
    setBusy(true);
    const added: string[] = [];
    for (const f of Array.from(files).slice(0, room)) {
      if (!f.type.startsWith('image/')) continue;
      const ext = (f.name.split('.').pop() || 'png').toLowerCase();
      const path = `${ownerId}/tasks/${taskId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
      const { error: upErr } = await supabase.storage.from('mentoring').upload(path, f, { contentType: f.type });
      if (upErr) { setError('העלאה נכשלה - אפשר לנסות תמונה קטנה יותר (עד 8MB)'); continue; }
      added.push(path);
    }
    if (added.length) await save([...paths, ...added]);
    setBusy(false);
    if (inputRef.current) inputRef.current.value = '';
  }

  async function remove(p: string) {
    if (!confirm('להסיר את התמונה?')) return;
    if (await save(paths.filter((x) => x !== p))) supabase.storage.from('mentoring').remove([p]).then(() => {});
  }

  if (!editable && !paths.length) return null;

  return (
    <div className="mt-attach">
      {paths.length > 0 && (
        <div className="mt-attach-grid">
          {paths.map((p) => (
            <div key={p} className="mt-attach-item">
              {urls[p]
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={urls[p]} alt="צילום מסך" onClick={() => setViewIdx(paths.indexOf(p))} />
                : <div className="mt-attach-ph" />}
              {editable && <button type="button" className="mt-attach-x" onClick={() => remove(p)} aria-label="הסרה">✕</button>}
              {noteMap[p] && <span className="mt-attach-note" aria-label="יש הערה לתמונה">💬</span>}
            </div>
          ))}
        </div>
      )}
      {editable && paths.length < MAX_FILES && (
        <label className={`mt-attach-add${busy ? ' busy' : ''}`}>
          <input ref={inputRef} type="file" accept="image/*" multiple hidden disabled={busy} onChange={(e) => upload(e.target.files)} />
          {busy ? 'מעלה...' : paths.length ? '📎 הוספת עוד צילום' : '📎 צירוף צילומי מסך'}
        </label>
      )}
      {error && <p className="mt-sub" style={{ color: 'var(--loss)', marginTop: 6 }}>{error}</p>}
      {viewIdx != null && paths[viewIdx] && (
        <Gallery
          paths={paths}
          urls={urls}
          index={viewIdx}
          onIndex={setViewIdx}
          onClose={() => setViewIdx(null)}
          notes={noteMap}
          canNote={!!canNote}
          onSaveNote={async (path, text) => {
            const next = { ...noteMap };
            if (text.trim()) next[path] = text.trim(); else delete next[path];
            const { error: dbErr } = await supabase.from('mentoring_tasks').update({ attachment_notes: next }).eq('id', taskId);
            if (dbErr) return false;
            onNotesChange?.(next);
            return true;
          }}
        />
      )}
    </div>
  );
}

export function Gallery({
  paths, urls, index, onIndex, onClose, notes, canNote, onSaveNote,
}: {
  paths: string[];
  urls: Record<string, string>;
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
  notes: Record<string, string>;
  canNote: boolean;
  onSaveNote: (path: string, text: string) => Promise<boolean>;
}) {
  const path = paths[index];
  const [draft, setDraft] = useState(notes[path] || '');
  const [state, setState] = useState<'' | 'saving' | 'saved' | 'error'>('');
  const touchX = useRef<number | null>(null);
  const many = paths.length > 1;

  useEffect(() => { setDraft(notes[path] || ''); setState(''); }, [path]); // eslint-disable-line react-hooks/exhaustive-deps

  // RTL: "הבא" בצד שמאל. חץ שמאלה במקלדת = הבא, חץ ימינה = הקודם
  const next = useCallback(() => many && onIndex((index + 1) % paths.length), [many, index, paths.length, onIndex]);
  const prev = useCallback(() => many && onIndex((index - 1 + paths.length) % paths.length), [many, index, paths.length, onIndex]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'TEXTAREA') { if (e.key === 'Escape') onClose(); return; }
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft') next();
      else if (e.key === 'ArrowRight') prev();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [next, prev, onClose]);

  async function save() {
    setState('saving');
    setState((await onSaveNote(path, draft)) ? 'saved' : 'error');
  }

  return createPortal(
    <div className="mt-gallery" role="dialog" aria-modal="true" aria-label="צילומי המשימה">
      <div className="mt-gallery-top">
        <span dir="ltr">{many ? `${index + 1} / ${paths.length}` : ''}</span>
        <button type="button" className="mt-gallery-close" onClick={onClose} aria-label="סגירה">✕</button>
      </div>
      <div
        className="mt-gallery-stage"
        onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
        onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
        onTouchEnd={(e) => {
          if (touchX.current == null) return;
          const dx = e.changedTouches[0].clientX - touchX.current;
          touchX.current = null;
          if (Math.abs(dx) > 50) (dx > 0 ? next() : prev());
        }}
      >
        {many && <button type="button" className="mt-gallery-nav prev" onClick={prev} aria-label="התמונה הקודמת">›</button>}
        {urls[path]
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={urls[path]} alt={`צילום ${index + 1}`} />
          : <div className="mt-sub">טוען...</div>}
        {many && <button type="button" className="mt-gallery-nav next" onClick={next} aria-label="התמונה הבאה">‹</button>}
      </div>
      <div className="mt-gallery-note">
        {canNote ? (
          <>
            <textarea
              className="mt-textarea"
              value={draft}
              onChange={(e) => { setDraft(e.target.value); setState(''); }}
              placeholder="הערה לתמונה הזו (גלויה לתלמיד בליווי)"
            />
            <div className="mt-actions" style={{ marginTop: 8 }}>
              <button type="button" className="mt-btn-small" onClick={save} disabled={state === 'saving' || draft.trim() === (notes[path] || '')}>
                {state === 'saving' ? 'שומרת...' : 'שמירת הערה'}
              </button>
              {state === 'saved' && <span className="mt-sub" style={{ color: 'var(--profit)' }}>נשמר ✓</span>}
              {state === 'error' && <span className="mt-sub" style={{ color: 'var(--loss)' }}>השמירה נכשלה</span>}
            </div>
          </>
        ) : notes[path] ? (
          <div className="mt-coach" style={{ marginTop: 0 }}>
            <div className="mt-coach-head">💬 שירן</div>
            <p>{notes[path]}</p>
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
