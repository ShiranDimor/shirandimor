import json, sys, time, wave, os, numpy as np
from faster_whisper import WhisperModel
OUT='/tmp/claude-0/rec/transcript_0112.jsonl'
done_until = 0.0
if os.path.exists(OUT):
    for l in open(OUT):
        done_until = max(done_until, json.loads(l)['end'])
model = WhisperModel('ivrit-ai/whisper-large-v3-turbo-ct2', device='cpu', compute_type='int8', cpu_threads=2)
wf = wave.open('/tmp/claude-0/rec/audio.wav'); sr = wf.getframerate(); n = wf.getnframes()
CH = 600
start = int(done_until // CH) * CH
with open(OUT, 'a') as f:
    for t in range(start, int(n / sr) + 1, CH):
        wf.setpos(t * sr); a = np.frombuffer(wf.readframes(CH * sr), dtype=np.int16).astype(np.float32) / 32768.0
        segs, _ = model.transcribe(a, language='he', vad_filter=True, beam_size=1, word_timestamps=True)
        for s in segs:
            if t + s.end <= done_until: continue
            row = {'start': round(t + s.start, 2), 'end': round(t + s.end, 2), 'text': s.text.strip(),
                   'words': [[round(t + w.start, 2), round(t + w.end, 2), w.word] for w in (s.words or [])]}
            f.write(json.dumps(row, ensure_ascii=False) + '\n'); f.flush()
        print('chunk', t, flush=True)
print('done', flush=True)
