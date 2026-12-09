# ספריית מוזיקה מקורית לרילסים ולסטוריז (9.12.2026).
# כל הטראקים נוצרים כאן מאפס בקוד (סינתזה) - בלי דגימות ובלי זכויות יוצרים של אף אחד.
# שימוש: python3 scripts/music/make_tracks.py <out_dir> [seconds]
# פלט: 01.mp3 ... 10.mp3 (לופי רגוע: פסנתר חשמלי + באס + תופים רכים), אותו פלט בכל הרצה (seed קבוע).
import sys, os, subprocess, numpy as np
from scipy.signal import fftconvolve, butter, lfilter

SR = 44100
out = sys.argv[1] if len(sys.argv) > 1 else 'music'
SECS = float(sys.argv[2]) if len(sys.argv) > 2 else 96
os.makedirs(out, exist_ok=True)

def midi(n): return 440.0 * 2 ** ((n - 69) / 12)

def env(n, a, d, s, r_len):
    t = np.arange(n) / SR
    e = np.minimum(1, t / max(a, 1e-4))
    e *= s + (1 - s) * np.exp(-t / d)
    tail = int(r_len * SR)
    if tail and n > tail: e[-tail:] *= np.linspace(1, 0, tail)
    return e

def epiano(f, dur, vel, rng):
    n = int(dur * SR); t = np.arange(n) / SR
    det = 1 + rng.uniform(-0.0008, 0.0008)
    x = (np.sin(2 * np.pi * f * det * t) + 0.35 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t * 3)
         + 0.12 * np.sin(2 * np.pi * 3 * f * t) * np.exp(-t * 6) + 0.05 * np.sin(2 * np.pi * 7 * f * t) * np.exp(-t * 14))
    x *= 1 + 0.12 * np.sin(2 * np.pi * 4.5 * t)  # tremolo רך
    return x * env(n, 0.006, 1.1, 0.25, 0.25) * vel

def pad(f, dur, vel):
    n = int(dur * SR); t = np.arange(n) / SR
    x = sum(np.sin(2 * np.pi * f * k * t + k) / k ** 1.6 for k in range(1, 6))
    x += 0.6 * np.sin(2 * np.pi * f * 1.003 * t)
    return x * env(n, 0.8, 9, 0.9, 0.9) * vel

def bass(f, dur, vel):
    n = int(dur * SR); t = np.arange(n) / SR
    x = np.sin(2 * np.pi * f * t) + 0.25 * np.sin(2 * np.pi * 2 * f * t)
    return np.tanh(1.5 * x) * env(n, 0.01, 0.6, 0.55, 0.08) * vel

def kick(vel):
    n = int(0.35 * SR); t = np.arange(n) / SR
    f = 48 + 90 * np.exp(-t * 28)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 9) * vel

def snare(vel, rng):
    n = int(0.25 * SR); t = np.arange(n) / SR
    b, a = butter(2, [1200 / (SR / 2), 7000 / (SR / 2)], 'band')
    nz = lfilter(b, a, rng.standard_normal(n))
    return (0.7 * nz + 0.3 * np.sin(2 * np.pi * 190 * t)) * np.exp(-t * 18) * vel

def hat(vel, rng):
    n = int(0.06 * SR); t = np.arange(n) / SR
    b, a = butter(2, 7000 / (SR / 2), 'high')
    return lfilter(b, a, rng.standard_normal(n)) * np.exp(-t * 60) * vel

def place(buf, x, at):
    i = int(at * SR)
    if i >= len(buf): return
    j = min(len(buf), i + len(x)); buf[i:j] += x[: j - i]

def reverb(x, secs=2.2, mix=0.22, seed=0):
    rng = np.random.default_rng(seed)
    n = int(secs * SR); t = np.arange(n) / SR
    ir = rng.standard_normal(n) * np.exp(-t * 3.2)
    b, a = butter(1, 5000 / (SR / 2), 'low'); ir = lfilter(b, a, ir); ir /= np.sqrt(np.sum(ir ** 2))
    wet = fftconvolve(x, ir)[: len(x)]
    return (1 - mix) * x + mix * wet

# (שם, טונליקה, bpm, מהלך אקורדים כ-(דרגה, סוג), אופי תופים)
MAJ7, MIN7, DOM7, ADD9 = [0, 4, 7, 11], [0, 3, 7, 10], [0, 4, 7, 10], [0, 4, 7, 14]
TRACKS = [
    (57, 78, [(0, MIN7), (5, MAJ7), (3, MAJ7), (7, MIN7)], 'lofi'),
    (60, 84, [(0, MAJ7), (9, MIN7), (5, MAJ7), (7, DOM7)], 'lofi'),
    (62, 72, [(0, MIN7), (10, MAJ7), (8, MAJ7), (7, MIN7)], 'soft'),
    (55, 90, [(0, ADD9), (7, ADD9), (9, MIN7), (5, MAJ7)], 'pop'),
    (64, 80, [(0, MIN7), (8, MAJ7), (3, MAJ7), (10, DOM7)], 'lofi'),
    (58, 86, [(5, MAJ7), (7, DOM7), (4, MIN7), (9, MIN7)], 'pop'),
    (53, 70, [(0, MAJ7), (4, MIN7), (5, MAJ7), (5, MIN7)], 'soft'),
    (61, 82, [(0, MIN7), (5, MIN7), (10, DOM7), (3, MAJ7)], 'lofi'),
    (59, 94, [(0, ADD9), (5, ADD9), (9, MIN7), (7, ADD9)], 'pop'),
    (56, 76, [(9, MIN7), (5, MAJ7), (0, MAJ7), (7, DOM7)], 'soft'),
]

for idx, (root, bpm, prog, style) in enumerate(TRACKS, 1):
    rng = np.random.default_rng(1000 + idx)
    beat = 60 / bpm; bar = 4 * beat
    n = int(SECS * SR) + SR
    keys, bs, dr, pd = (np.zeros(n) for _ in range(4))
    bars = int(SECS / bar) + 1
    for b in range(bars):
        deg, shape = prog[b % len(prog)]
        t0 = b * bar
        chord = [root + deg + iv - 12 for iv in shape]
        # פסנתר: אקורד מפורק בעדינות
        pattern = [0, 1.5, 2.5] if style != 'soft' else [0, 2]
        for k, pos in enumerate(pattern):
            for j, note in enumerate(chord):
                v = 0.11 * (0.85 if k else 1) * rng.uniform(0.8, 1.0)
                place(keys, epiano(midi(note), bar - pos * beat + 0.4, v, rng), t0 + pos * beat + j * 0.012 + rng.uniform(0, 0.01))
        # מלודיה קצרה מעל (תווים מהאקורד) בחלק מהתיבות
        if b % 2 == 1 and b > 1:
            for q in range(3):
                note = chord[rng.integers(1, len(chord))] + 12
                place(keys, epiano(midi(note), beat * 1.5, 0.07, rng), t0 + (q * 1.25 + 0.5) * beat)
        place(pd, pad(midi(root + deg - 12), bar + 0.9, 0.05), t0)
        bnote = midi(root + deg - 24)
        if b >= 1:
            place(bs, bass(bnote, beat * 1.6, 0.22), t0)
            place(bs, bass(bnote, beat * 0.9, 0.16), t0 + 2.5 * beat)
        if b >= 2 and style != 'soft' or (style == 'soft' and b >= 4):
            sw = 0.06 * beat if style == 'lofi' else 0
            kv = 0.55 if style != 'soft' else 0.35
            place(dr, kick(kv), t0); place(dr, kick(kv * 0.8), t0 + 2.5 * beat)
            place(dr, snare(0.18 if style != 'soft' else 0.1, rng), t0 + beat); place(dr, snare(0.18 if style != 'soft' else 0.1, rng), t0 + 3 * beat)
            for h in range(8):
                place(dr, hat(0.05 * (1.2 if h % 2 == 0 else 0.8), rng), t0 + h * beat / 2 + (sw if h % 2 else 0))
    # מיקס
    lp_b, lp_a = butter(2, 4200 / (SR / 2), 'low')
    keys = lfilter(lp_b, lp_a, keys)  # צבע "לופי" חם
    mix = reverb(keys + pd, mix=0.28, seed=idx) + bs + reverb(dr, 1.0, 0.1, seed=idx + 50)
    mix = mix[: int(SECS * SR)]
    fade = int(2.5 * SR); mix[-fade:] *= np.linspace(1, 0, fade)
    fin = int(1.0 * SR); mix[:fin] *= np.linspace(0, 1, fin)
    mix = np.tanh(mix * 1.3) / np.tanh(1.3)
    mix /= np.max(np.abs(mix)) + 1e-9; mix *= 0.89
    st = np.stack([mix, np.roll(mix, int(0.011 * SR)) * 0.97], 1)  # סטריאו רחב קצת
    pcm = (st * 32767).astype(np.int16).tobytes()
    path = os.path.join(out, f'{idx:02d}.mp3')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '2', '-i', '-',
                    '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '192k', path], input=pcm, check=True)
    print(path)
