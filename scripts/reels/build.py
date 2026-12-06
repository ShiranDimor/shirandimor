# בניית רילסים מהקלטת לייב לפי מפרט (reel-job.json, mode "build") - רץ ב-GitHub Actions (reel-build.yml).
# לכל רילס: חיתוך הקטעים מההקלטה המקורית (עם ריפוד), הרכבה (compose3.py), הורדת פריימים כפולים (drop.py) ובדיקה (check.py).
# הפלט: reels-out/<name>.mp4 + reels-out/<name>.check.json
# מפרט רילס: {"name", "title", "kicker", "cam":[w,h,x,y], "chart_x", "chart_w", "chart_y", "fps",
#              "segments": [[a,b],...] (שניות בהקלטה, כל קטע מתחיל ~0.5 שנ' לפני המילה הראשונה ונגמר אחרי סוף משפט),
#              "chunks": [[a,b,"כתובית"], ...] (שניות בהקלטה)}
import json, os, subprocess, sys

job = json.load(open(sys.argv[1]))
SRC = sys.argv[2]
OUT = os.path.abspath('reels-out')
os.makedirs(OUT, exist_ok=True)
os.environ['REELS_OUT'] = OUT
here = os.path.dirname(os.path.abspath(__file__))


def rel(segs, chunks):
    out = []
    for a, b, t in chunks:
        off = 0
        for s0, s1 in segs:
            if s0 - 0.01 <= a <= s1 + 0.01:
                out.append([round(1 + off + max(a, s0) - s0, 2), round(1 + off + min(b, s1) - s0, 2), t])
                break
            off += s1 - s0
    return out


summary = []
for r in job['reels']:
    name = r['name']
    segs = r['segments']
    # קטעים מההקלטה המקורית, עם שנייה ריפוד בתחילת הראשון ובסוף האחרון (compose חותך לפי segments בתוך ה-pre)
    pad = [list(x) for x in segs]
    pad[0][0] -= 1
    pad[-1][1] += 1
    parts = []
    for i, (a, b) in enumerate(pad):
        f = f'{OUT}/part_{name}_{i}.mp4'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', str(a), '-t', str(round(b - a, 2)), '-i', SRC, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-c:a', 'aac', '-ar', '48000', f], check=True)
        parts.append(f)
    lst = f'{OUT}/lst_{name}.txt'
    open(lst, 'w').write(''.join(f"file '{p}'\n" for p in parts))
    pre = f'{OUT}/pre_{name}.mp4'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', pre], check=True)
    dur = sum(b - a for a, b in segs)
    spec = {k: r[k] for k in ('cam', 'chart_x', 'chart_w', 'chart_y', 'fps', 'kicker', 'title') if k in r}
    spec.update({'src': pre, 'name': f'raw_{name}', 'segments': [[1, round(1 + dur, 2)]], 'chunks': rel(segs, r['chunks'])})
    sp = f'{OUT}/spec_{name}.json'
    json.dump(spec, open(sp, 'w'), ensure_ascii=False)
    subprocess.run([sys.executable, f'{here}/compose3.py', sp], check=True)
    final = f'{OUT}/{name}.mp4'
    subprocess.run([sys.executable, f'{here}/drop.py', f'{OUT}/raw_{name}.mp4', final], check=True)
    chk = subprocess.run([sys.executable, f'{here}/check.py', final], capture_output=True, text=True).stdout.strip().splitlines()[-1]
    open(f'{OUT}/{name}.check.json', 'w').write(chk)
    summary.append(json.loads(chk))
    for f in parts + [pre, lst, f'{OUT}/raw_{name}.mp4']:
        try: os.remove(f)
        except OSError: pass
    print(name, 'PASS' if summary[-1]['pass'] else 'FAIL', summary[-1]['fails'])

json.dump(summary, open(f'{OUT}/summary.json', 'w'), ensure_ascii=False, indent=1)
