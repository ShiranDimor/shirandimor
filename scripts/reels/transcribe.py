# תמלול מלא של הקלטת לייב עם זמנים למילים - כדי לבחור קטעים לרילסים שמתחילים בתחילת משפט.
# שימוש: python3 transcribe.py <src.mp4> <out.json>
# פלט: [{"s": start, "e": end, "t": text, "w": [[start, end, word], ...]}, ...]
import sys, json, subprocess
import numpy as np
from faster_whisper import WhisperModel

src, out = sys.argv[1], sys.argv[2]
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', src, '-f', 's16le', '-ac', '1', '-ar', '16000', '-'], check=True, capture_output=True).stdout
audio = np.frombuffer(raw, np.int16).astype(np.float32) / 32768.0
model = WhisperModel('ivrit-ai/whisper-large-v3-turbo-ct2', device='cpu', compute_type='int8')
segs, _ = model.transcribe(audio, language='he', vad_filter=True, beam_size=1, word_timestamps=True)
res = []
for s in segs:
    words = [[round(w.start, 2), round(w.end, 2), w.word.strip()] for w in (s.words or []) if w.word.strip()]
    res.append({'s': round(s.start, 2), 'e': round(s.end, 2), 't': s.text.strip(), 'w': words})
json.dump(res, open(out, 'w'), ensure_ascii=False)
print('segments', len(res))
