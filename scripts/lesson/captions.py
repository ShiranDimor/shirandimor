# כתוביות בעברית לשיעור (שירן, 1.12: "כל שיעור שאתה מעלה לספרייה וליוטיוב - עם כתוביות").
# תמלול עם faster-whisper (מודל ivrit-ai), ופירוק לשורות קצרות וקריאות (עד ~6 שניות, עד 2 שורות של ~40 תווים).
import sys, subprocess
import numpy as np
from faster_whisper import WhisperModel
src, out = sys.argv[1], sys.argv[2]
# מפענחים את האודיו בעצמנו עם ffmpeg (16kHz מונו) ולא דרך PyAV - גרסה חדשה של av שברה את
# decode_audio של faster-whisper (3.12: "open() got an unexpected keyword argument 'metadata_errors'")
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', src, '-f', 's16le', '-ac', '1', '-ar', '16000', '-'], check=True, capture_output=True).stdout
audio = np.frombuffer(raw, np.int16).astype(np.float32) / 32768.0
model = WhisperModel('ivrit-ai/whisper-large-v3-turbo-ct2', device='cpu', compute_type='int8')
segs, _ = model.transcribe(audio, language='he', vad_filter=True, beam_size=1, word_timestamps=True)
def ts(t):
    h, r = divmod(max(t, 0), 3600); m, s = divmod(r, 60)
    return f'{int(h):02d}:{int(m):02d}:{int(s):02d},{int(round((s - int(s)) * 1000)):03d}'
cues = []
for s in segs:
    words = [w for w in (s.words or []) if w.word.strip()]
    if not words:
        continue
    cur = []
    for w in words:
        cur.append(w)
        text = ''.join(x.word for x in cur).strip()
        if len(text) > 78 or (cur[-1].end - cur[0].start) > 6.0:
            cues.append((cur[0].start, cur[-1].end, text)); cur = []
    if cur:
        cues.append((cur[0].start, cur[-1].end, ''.join(x.word for x in cur).strip()))
    print(f'{s.end:.0f}s', flush=True) if int(s.end) % 300 < 6 else None
def wrap(t):
    if len(t) <= 40:
        return t
    words = t.split(); mid = len(t) // 2; acc = 0
    for i, w in enumerate(words):
        acc += len(w) + 1
        if acc >= mid:
            return ' '.join(words[:i + 1]) + '\n' + ' '.join(words[i + 1:])
    return t
with open(out, 'w', encoding='utf-8') as f:
    for i, (a, b, t) in enumerate(cues, 1):
        f.write(f'{i}\n{ts(a)} --> {ts(max(min(b, a + len(t) * 0.09 + 1.4), a + 0.8))}\n{wrap(t)}\n\n')
print('cues', len(cues))
