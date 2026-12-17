# בניית רילסים מהקלטת לייב לפי מפרט (reel-job.json, mode "build") - רץ ב-GitHub Actions (reel-build.yml).
# לכל רילס: חיתוך הקטעים מההקלטה המקורית (עם ריפוד), הרכבה (compose3.py), הורדת פריימים כפולים (drop.py) ובדיקה (check.py).
# הפלט: reels-out/<name>.mp4 + reels-out/<name>.check.json
# מפרט רילס: {"name", "title", "kicker", "cam":[w,h,x,y], "chart_x", "chart_w", "chart_y", "fps",
#              "segments": [[a,b],...] (שניות בהקלטה, כל קטע מתחיל ~0.5 שנ' לפני המילה הראשונה ונגמר אחרי סוף משפט),
#              "chunks": [[a,b,"כתובית"], ...] (שניות בהקלטה),
#              "layout": "cam" (ברירת מחדל: גרף + המצלמה שלה) | "chart" (14.12: בלי מצלמה - הגרף גדול עם zoom רציף, הקול שלה + כתוביות.
#               לכל הקלטה שהמצלמה בה קופצת. chart_x/chart_w/chart_y = אזור הגרף בלבד, בלי משבצות משתתפים)}
import json, os, subprocess, sys
import numpy as np

job = json.load(open(sys.argv[1]))
job_cuts = bool(job.get("cuts"))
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
            if s0 - 0.8 <= a <= s1 + 0.01:
                out.append([round(1 + off + max(a, s0) - s0, 2), round(1 + off + min(b, s1) - s0, 2), t])
                break
            off += s1 - s0
    return out


def db_profile(a, b):
    # עוצמה כל 50ms בקטע [a,b] של ההקלטה המקורית
    pcm = subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(max(0, a)), '-t', str(b - max(0, a)), '-i', SRC, '-vn', '-ac', '1', '-ar', '16000', '-f', 's16le', '-'], capture_output=True).stdout
    x = np.frombuffer(pcm, np.int16).astype(np.float32) / 32768
    w = 800
    x = x[: len(x) // w * w].reshape(-1, w)
    return max(0, a), 20 * np.log10(np.sqrt((x ** 2).mean(axis=1)) + 1e-9)


def silences(a, b, thr, min_len):
    t0, db = db_profile(a, b)
    q = db < thr
    out, i = [], 0
    while i < len(q):
        if q[i]:
            j = i
            while j < len(q) and q[j]: j += 1
            if (j - i) * 0.05 >= min_len: out.append((t0 + i * 0.05, t0 + j * 0.05))
            i = j
        else:
            i += 1
    return out


def snap(segs):
    # זמני התמלול זזים בחצי שנייה ויותר - מיישרים כל גבול לשקט אמיתי בקול, כדי שכל קטע יתחיל לפני מילה ויסתיים אחרי מילה
    # (הבדיקה check.py דורשת 0.3-1.2 שנ' שקט בפתיחה ו-0.4 שנ' שקט בסוף)
    _, ref = db_profile(segs[0][0], segs[-1][1])
    thr = max(-38.0, float(np.percentile(ref, 90)) - 22) - 2  # קצת יותר מחמיר מ-check.py
    out = []
    for k, (a, b) in enumerate(segs):
        ss = silences(a - 1.5, a + 1.2, thr, 0.3)
        if ss:
            # עדיפות לשקט שנגמר לפני המילה הראשונה המשוערת (לא לדלג על מילים), האחרון מביניהם
            pre = [g for g in ss if g[1] <= a + 0.9]
            s0, s1 = max(pre, key=lambda g: g[1]) if pre else min(ss, key=lambda g: abs(g[1] - (a + 0.5)))
            a2 = max(s0 + 0.15, s1 - 0.6)  # לא בקצה השקט (נשימה/סוף מילה קודמת)
        else:
            a2 = a
            print('no silence before', a)
        es = silences(b - 3.0, b + 1.8, thr, 0.5) or silences(b - 3.0, b + 1.8, thr, 0.35)
        if es:
            # עדיפות לשקט שמתחיל אחרי המילה האחרונה המשוערת (לא לקטוע); אם אין - ההפסקה האחרונה לפני (לסיים קצת מוקדם, בסוף משפט)
            post = [g for g in es if g[0] >= b - 0.4]
            pre = [g for g in es if g[0] < b - 0.4]
            e0, e1 = min(post, key=lambda g: g[0]) if post else max(pre, key=lambda g: g[0])
            b2 = min(e1 - 0.3, e0 + 0.75)  # ההרכבה מקצרת קצת את הסוף - מוסיפים 0.25 בהרכבה (למטה)
        else:
            b2 = b
            print('no silence after', b)
        out.append([round(a2, 2), round(b2, 2)])
    return out


# פריימים מההקלטה המקורית (14.12) - לבחירת אזור הגרף בלי משתתפים ובלי מספר חשבון
for k, r in enumerate(job['reels'][:3]):
    t = r['segments'][0][0] + 5
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', str(t), '-i', SRC, '-frames:v', '1', '-vf', 'scale=960:-2', f'{OUT}/probe_{k}.jpg'])

summary = []
for r in job['reels']:
    name = r['name']
    segs = snap(r['segments']) if r.get('snap', True) else r['segments']
    print(name, 'segments', r['segments'], '->', segs)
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
    spec = {k: r[k] for k in ('cam', 'chart_x', 'chart_w', 'chart_y', 'chart_h', 'fps', 'kicker', 'title', 'layout') if k in r}
    if 'fps' not in spec:  # 17.12: תמיד בקצב של ההקלטה המקורית - המרת קצב יוצרת קפיצות
        _r = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate', '-of', 'csv=p=0', SRC], capture_output=True, text=True).stdout.strip().split('/')
        spec['fps'] = round(int(_r[0]) / int(_r[1] or 1))
    chunks = rel(segs, r['chunks'])
    # הכתובית הראשונה מופיעה כבר מהפריים הראשון (14.12) - אחרת היא "קופצת" לתוך הפריים בשנייה הראשונה (pop_in)
    if chunks:
        chunks[0][0] = 0
    spec.update({'src': pre, 'name': f'raw_{name}', 'segments': [[1, round(1 + dur + 0.25, 2)]], 'chunks': chunks})
    sp = f'{OUT}/spec_{name}.json'
    json.dump(spec, open(sp, 'w'), ensure_ascii=False)
    subprocess.run([sys.executable, f'{here}/compose3.py', sp], check=True)
    final = f'{OUT}/{name}.mp4'
    if r.get('layout') == 'chart':
        # בלי מצלמה אין מה ש-drop.py ינקה; התנועה הרציפה (zoom איטי על הגרף לכל האורך) מונעת "תקוע"
        # 17.12: ברירת מחדל - הקצב המקורי בלי zoom (ר' kenburns.py). cuts/motion רק אם ביקשו במפורש
        env = dict(os.environ, REEL_CUTS='1') if r.get('cuts') or job_cuts else (dict(os.environ, REEL_MOTION='1') if r.get('motion') else None)
        subprocess.run([sys.executable, f'{here}/kenburns.py', f'{OUT}/raw_{name}.mp4', final, '480', '820'], check=True, env=env)
        flags = ['--screen'] + (['--cuts'] if r.get('cuts') or job_cuts else ([] if r.get('motion') else ['--static']))
    else:
        subprocess.run([sys.executable, f'{here}/drop.py', f'{OUT}/raw_{name}.mp4', f'{OUT}/dr_{name}.mp4'], check=True)
        flags = []
        # עם המצלמה שלה יש תנועה מהפריים הראשון. zoom פתיחה (motion_open) רק אם הבדיקה מוצאת פתיחה עומדת -
        # zoom מיותר מזיז את כל הכותרות וגורם ל"קפיצה" (pop_in) בבדיקה (14.12)
        pre_chk = json.loads(subprocess.run([sys.executable, f'{here}/check.py', f'{OUT}/dr_{name}.mp4'], capture_output=True, text=True).stdout.strip().splitlines()[-1])
        if (pre_chk.get('still_open') or 0) >= 0.4:
            subprocess.run([sys.executable, f'{here}/motion_open.py', f'{OUT}/dr_{name}.mp4', final], check=True)
        else:
            os.replace(f'{OUT}/dr_{name}.mp4', final)
    chk = subprocess.run([sys.executable, f'{here}/check.py', final] + flags, capture_output=True, text=True).stdout.strip().splitlines()[-1]
    open(f'{OUT}/{name}.check.json', 'w').write(chk)
    summary.append(json.loads(chk))
    for f in parts + [pre, lst, f'{OUT}/raw_{name}.mp4', f'{OUT}/dr_{name}.mp4']:
        try: os.remove(f)
        except OSError: pass
    print(name, 'PASS' if summary[-1]['pass'] else 'FAIL', summary[-1]['fails'])

json.dump(summary, open(f'{OUT}/summary.json', 'w'), ensure_ascii=False, indent=1)
