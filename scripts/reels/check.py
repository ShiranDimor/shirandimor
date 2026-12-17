# בדיקת רילס לפני תזמון - חובה (שירן 6.12: "כל הסרטונים עולים מקוטעים בשניות הראשונות").
# רילס עם סרטון לא עולה אוטומטית בלי video_checked_at (שער בפרסום המתוזמן), ואת זה ממלאים רק אחרי PASS כאן.
#
# שימוש: python3 scripts/reels/check.py <file.mp4> [--graphic] [--short]
#   --graphic  רילס גרפי (טקסט מונפש) - עצירות מתוכננות, לא בודקים קיפאון מצלמה
#   --short    רילס קצר במכוון (פרומו/הכרזה) - בלי דרישת אורך מינימלית
# הפלט: שורת JSON אחת {"pass": bool, "fails": [...], ...} - להעתיק אותה ל-marketing_posts.video_check
#
# מה נבדק:
# 1. פתיחה: לפחות 0.3 שנייה שקט לפני המילה הראשונה (אחרת הרילס נפתח באמצע מילה/משפט - זה ה"מקוטע" שהיא שומעת),
#    ולא יותר מ-1.2 שנייה (פתיחה מתה).
# 2. סוף: 0.4 שנייה אחרונות שקטות (נגמר בסוף משפט, לא נחתך).
# 3. חלקות (רילס מצלמה): ב-3 השניות הראשונות אין שני פריימים קפואים ברצף; בכל הרילס אין רצף קיפאון של 3+ פריימים,
#    לכל היותר 2 רצפים של 2 פריימים, ופריימים כפולים לא יותר מ-0.5 לשנייה.
# 3ב. קפיצות (שירן 7.12, רילס 26.11 עלה מקוטע למרות PASS): פריים בודד שהתנועה בו פי 2.8+ מהשכנים = פריים שנפל במקור
#    (הקלטת Meet עם ניתוקי רשת). נכשל אם יותר מ-2 קפיצות ל-10 שניות, או קפיצה חזקה (פי 4+) ב-3 השניות הראשונות.
# 3ג. הופעה פתאומית בהתחלה (שירן 13.12, רילס 12.12 "קפץ בשניות הראשונות" למרות PASS): כותרת/שקופית שקופצת לתוך
#    הפריים ב-1.2 השניות הראשונות. נבדק בכל סוג רילס (גם מסך וגרפי). תיקון:
#    (קודם: הכותרת מופיעה כבר בפריים הראשון, ואז scripts/reels/motion_open.py לתנועה רכה - לא להחזיק פריים)
# 4. אורך: רילס שמלמד משהו - 40 עד 90 שניות (שירן 6.12: "יותר ארוכים טיפה שבאמת ילמדו מזה משהו"). פחות מ-40 = נכשל.
import sys, json, subprocess, numpy as np

f = sys.argv[1]
graphic = '--graphic' in sys.argv or '--screen' in sys.argv  # --screen = הקלטת מסך (שקופיות/גרפים) - כמו גרפי
short = '--short' in sys.argv
fails = []

def probe(entries, stream=None):
    args = ['ffprobe', '-v', 'error'] + (['-select_streams', stream] if stream else []) + ['-show_entries', entries, '-of', 'csv=p=0', f]
    return subprocess.run(args, capture_output=True, text=True).stdout.strip()

dur = float(probe('format=duration') or 0)
fps = float(eval(probe('stream=r_frame_rate', 'v').split('\n')[0] or '0'))

# שמע: עוצמה כל 50ms
sr = 16000
pcm = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-vn', '-ac', '1', '-ar', str(sr), '-f', 's16le', '-'], capture_output=True).stdout
audio = np.frombuffer(pcm, np.int16).astype(np.float32) / 32768
win = int(sr * 0.05)
if len(audio) >= win:
    rms = np.sqrt(np.mean(audio[: len(audio) // win * win].reshape(-1, win) ** 2, axis=1))
    db = 20 * np.log10(rms + 1e-9)
    speech = db > max(-38.0, np.percentile(db, 90) - 22)  # סף יחסי לעוצמת הדיבור של הקובץ
    first = int(np.argmax(speech)) if speech.any() else len(speech)
    lead_in = first * 0.05
    tail_quiet = (not speech[-8:].any()) if len(speech) >= 8 else False
else:
    lead_in, tail_quiet = 0.0, False
    fails.append('אין שמע')
if graphic:
    pass  # רילס גרפי עם מוזיקה - אין "משפט" שנחתך
elif lead_in < 0.3:
    fails.append(f'נפתח באמצע דיבור (רק {lead_in:.2f} שנ\' לפני המילה הראשונה; צריך 0.3-1.2) - לחתוך מוקדם יותר, בתחילת משפט')
elif lead_in > 1.2:
    fails.append(f'פתיחה שקטה ארוכה מדי ({lead_in:.2f} שנ\')')
if not graphic and not tail_quiet:
    fails.append('נגמר באמצע דיבור - לסיים בסוף משפט + 0.4-0.6 שנ\' שקט/fade')

# חלקות - אזור התנועה (המצלמה)
runs_out, dup_per_sec, first3, jumps, jumps_per10 = [], 0.0, '', [], 0.0
if not graphic:
    w, h = 270, 480
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-vf', f'scale={w}:{h}', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], capture_output=True).stdout
    a = np.frombuffer(raw, np.uint8).reshape(-1, h, w).astype(np.int16)
    mot = np.abs(np.diff(a, axis=0)).mean(axis=(0, 2))
    band = np.argsort(mot)[-80:]
    d = np.array([9] + [np.abs(a[i][band] - a[i - 1][band]).mean() for i in range(1, len(a))])
    frozen = d < 0.25
    runs = []
    for i in np.where(frozen)[0]:
        if runs and i == runs[-1][1] + 1:
            runs[-1][1] = i
        else:
            runs.append([i, i])
    runs_out = [(round(s / fps, 2), int(e - s + 1)) for s, e in runs if e - s + 1 >= 2]
    dup_per_sec = float(frozen.sum()) / max(dur, 1)
    first3 = ''.join('0' if x else '.' for x in frozen[: int(fps * 3)])
    if '00' in first3:
        fails.append('קפיצה/קיפאון ב-3 השניות הראשונות')
    if any(n >= 3 for _, n in runs_out):
        fails.append(f'רצף קיפאון של 3+ פריימים: {[r for r in runs_out if r[1] >= 3][:5]}')
    if sum(1 for _, n in runs_out if n == 2) > 2:
        fails.append(f'יותר מדי קפיצות קטנות ({sum(1 for _, n in runs_out if n == 2)} רצפים של 2 פריימים)')
    jumps = []
    for i in range(5, len(d) - 5):
        nb = float(np.median(np.r_[d[i - 4:i], d[i + 1:i + 5]]))
        if d[i] > 2.6 and d[i] > 2.8 * max(nb, 0.3):
            jumps.append((round(i / fps, 2), round(float(d[i]) / max(nb, 0.3), 1)))
    jumps_per10 = len(jumps) / max(dur, 1) * 10
    if any(t < 3 and r >= 4 for t, r in jumps):
        fails.append(f'קפיצה ב-3 השניות הראשונות (פריים שנפל במקור): {[j for j in jumps if j[0] < 3]}')
    if jumps_per10 > 2:
        fails.append(f'המצלמה קופצת ({jumps_per10:.1f} קפיצות ל-10 שנ\') - ההקלטה המקורית מקוטעת; לבחור קטע/לייב אחר')
    if dup_per_sec > 0.5:
        fails.append(f'יותר מדי פריימים כפולים ({dup_per_sec:.2f} לשנייה) - לתקן עם drop.py ממקור ב-fps המקורי')

# 3ג - הופעה פתאומית בתחילת הרילס (כל הסוגים)
_w, _h = 108, 192
_raw = subprocess.run(['ffmpeg', '-v', 'error', '-t', '1.3', '-i', f, '-vf', f'scale={_w}:{_h},format=gray', '-f', 'rawvideo', '-'], capture_output=True).stdout
_n = len(_raw) // (_w * _h)
pop_in = []
if _n > 2:
    _fr = np.frombuffer(_raw[:_n * _w * _h], np.uint8).reshape(_n, _h, _w).astype(np.int16)
    _rate = _n / 1.3
    for i in range(_n - 1):
        # רק אזורי הכותרת והכתוביות (14.12): תנועה של הגרף/המצלמה באמצע היא תנועה רצויה, לא "קפיצה" של טקסט
        _dd = np.abs(_fr[i + 1] - _fr[i]) > 30
        pct = float(np.concatenate([_dd[:42].ravel(), _dd[136:].ravel()]).mean() * 100)
        if pct > 0.3 and (i + 1) / _rate <= 1.2:
            pop_in.append((round((i + 1) / _rate, 2), round(pct, 1)))
if pop_in:
    fails.append(f'משהו קופץ לתוך הפריים ב-1.2 השניות הראשונות {pop_in[:3]} - שהכותרת תופיע כבר בפריים הראשון, ואז scripts/reels/motion_open.py')

# 3ד. פתיחה תקועה (שירן 13.12: "הסרטונים שעולים תקועים בשניות הראשונות"). נמדד: אינסטגרם מגיש את הקובץ כמו שהוא -
#     ה"תקוע" הוא תמונה סטטית לגמרי בפתיחה (כותרת/שקופית בלי תנועה 1.7-3.4 שנ'). בכל סוג רילס: ב-2.5 השניות הראשונות
#     אין רגע של 0.4 שנ' ומעלה בלי תנועה. תיקון: scripts/reels/motion_open.py (zoom רך מהפריים הראשון). לא להחזיק פריים.
_w2, _h2 = 216, 384
_raw2 = subprocess.run(['ffmpeg', '-v', 'error', '-t', '2.6', '-i', f, '-vf', f'scale={_w2}:{_h2},format=gray', '-f', 'rawvideo', '-'], capture_output=True).stdout
_n2 = len(_raw2) // (_w2 * _h2)
still_open = 0.0
if _n2 > 6 and fps > 0:
    _g = np.frombuffer(_raw2[:_n2 * _w2 * _h2], np.uint8).reshape(_n2, _h2, _w2).astype(np.float32)
    _k = max(1, int(round(fps / 10)))
    _still = [float(np.abs(_g[i + _k] - _g[i]).mean()) < 0.05 for i in range(_n2 - _k)]
    run = best = 0
    for s in _still:
        run = run + 1 if s else 0
        best = max(best, run)
    still_open = round((best + _k) / fps, 2) if best else 0.0
    if '--static' not in sys.argv and still_open >= (1.2 if '--cuts' in sys.argv else 0.4):
        fails.append(f'הפתיחה תקועה - {still_open} שנ\' בלי שום תנועה ב-2.5 השניות הראשונות (נראה כמו סרטון תקוע) - להריץ scripts/reels/motion_open.py ולבדוק שוב')

# 3ה. תקוע באמצע (14.12): ברילסים מהקלטת OBS השקופית עמדה 3-7 שנ' בלי תנועה (רק הכתוביות התחלפו) - נראה תקוע לכל האורך.
#     בכל סוג רילס: אין רגע של 1.5 שנ' ומעלה בלי תנועה בתמונה (כתוביות לא נחשבות - נמדד באזור שמעל הכתוביות)
_raw3 = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-vf', f'crop=iw:ih*0.62:0:ih*0.1,scale={_w2}:{_h2},format=gray', '-f', 'rawvideo', '-'], capture_output=True).stdout
_n3 = len(_raw3) // (_w2 * _h2)
still_any = 0.0
if _n3 > 10 and fps > 0:
    _g3 = np.frombuffer(_raw3[:_n3 * _w2 * _h2], np.uint8).reshape(_n3, _h2, _w2).astype(np.float32)
    _k3 = max(1, int(round(fps / 10)))
    run = best = 0
    for i in range(_n3 - _k3):
        if float(np.abs(_g3[i + _k3] - _g3[i]).mean()) < 0.05:
            run += 1; best = max(best, run)
        else:
            run = 0
    still_any = round((best + _k3) / fps, 2) if best else 0.0
    if '--static' not in sys.argv and still_any >= (3.0 if '--cuts' in sys.argv else 1.5):
        fails.append(f'תמונה עומדת {still_any} שנ\' באמצע הרילס (נראה תקוע) - פורמט "chart" עם תנועה רציפה, או קטע אחר')

# 0. מפרט מטא להעלאה דרך ה-API (16.12.2026, אחרי "כל הסרטונים עדיין מקוטעים"): בלי edit lists, moov בתחילת הקובץ,
#    30fps קבוע (24fps + zoom איטי = קפיצות בטלפון), 1080x1920, שמע AAC 48kHz. הכלי שמסדר את כל זה: scripts/reels/finalize.py
spec_fails = []
_data = open(f, 'rb').read()
_moov, _mdat = _data.find(b'moov'), _data.find(b'mdat')
if b'elst' in _data:
    spec_fails.append('יש edit list בקובץ (מטא דורשת שלא יהיה)')
if _moov < 0 or (_mdat >= 0 and _moov > _mdat):
    spec_fails.append('moov לא בתחילת הקובץ (faststart)')
_vs = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,avg_frame_rate,r_frame_rate,sample_rate,pix_fmt',
                                 '-of', 'json', f], capture_output=True, text=True).stdout).get('streams', [])
_v = next((x for x in _vs if x.get('codec_type') == 'video'), {})
_a = next((x for x in _vs if x.get('codec_type') == 'audio'), {})
if (_v.get('width'), _v.get('height')) != (1080, 1920):
    spec_fails.append(f"רזולוציה {_v.get('width')}x{_v.get('height')} (צריך 1080x1920)")
if _v.get('pix_fmt') != 'yuv420p':
    spec_fails.append(f"pix_fmt {_v.get('pix_fmt')} (צריך yuv420p)")
_avg = eval(_v.get('avg_frame_rate', '0/1') or '0') if _v.get('avg_frame_rate', '0/0') != '0/0' else 0
# 17.12: גם 24/25 קבוע מותר (מטא: 23-60) - לסרטונים שנבנו ב-24 ושאין בהם זום רציף; המרה ל-30 משכפלת פריים מכל 4 ויוצרת קפיצה
_ok_rates = [r for r in (24, 25, 30) if abs(fps - r) < 0.01 and abs(_avg - r) < 0.3]
if not _ok_rates:
    spec_fails.append(f'קצב {fps:.2f}/{_avg:.2f} פריימים לשנייה (צריך קבוע: 30, או 24/25)')
if _a and str(_a.get('sample_rate')) != '48000':
    spec_fails.append(f"שמע ב-{_a.get('sample_rate')}Hz (צריך 48000)")
_pts = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v', '-show_entries', 'packet=duration_time', '-of', 'csv=p=0', f], capture_output=True, text=True).stdout.split()
_pd = [float(x) for x in _pts if x not in ('', 'N/A')][1:]  # הפריים הראשון מתארך ב~21ms בגלל ה-priming של AAC בלי edit list - תקין
if _pd and (max(_pd) - min(_pd)) > 0.002:
    spec_fails.append(f'קצב פריימים לא קבוע (משכי פריים {min(_pd):.3f}-{max(_pd):.3f})')
if spec_fails:
    fails.append('לא עומד במפרט - להריץ scripts/reels/finalize.py ולבדוק שוב: ' + '; '.join(spec_fails))

if not short and dur < 40:
    fails.append(f'קצר מדי ללמד משהו ({dur:.0f} שנ\'; צריך 40-90)')
if dur > 90:
    fails.append(f'ארוך מדי ({dur:.0f} שנ\'; עד 90)')

print(json.dumps({'file': f, 'pass': not fails, 'fails': fails, 'duration': round(dur, 1), 'fps': round(fps, 2), 'lead_in': round(lead_in, 2),
                  'tail_quiet': bool(tail_quiet), 'freeze_runs': [[float(t), int(n)] for t, n in runs_out[:10]], 'dup_per_sec': round(dup_per_sec, 2), 'jumps_per10s': round(jumps_per10, 1), 'pop_in': pop_in, 'still_open': still_open, 'still_any': still_any, 'graphic': graphic, 'spec_ok': not spec_fails, 'spec_fails': spec_fails}, ensure_ascii=False))
