# zoom איטי ורציף על אזור הגרף לכל אורך הרילס (14.12, פורמט "chart") - כדי שאין אף רגע קפוא גם כשהגרף עצמו לא זז.
# כל פריים זז קצת (תת-פיקסל, cv2), הכיוון מתחלף כל ~12 שנ' בתנועה רכה (סינוס), כך שאין קפיצה ואין עצירה.
# שימוש: python3 kenburns.py IN OUT Y0 H [ZOOM=1.12]
# 16.12.2026: הפלט תמיד ב-30fps - ה-zoom מחושב לכל פריים פלט (כל 1/30 שנ'), ופריים המקור נבחר לפי הזמן.
# ב-24fps ה-zoom האיטי נראה בטלפון כמו קפיצות קטנות (24 לא מתחלק בקצב המסך) - זה ה"מקוטע" של רילסי ה-chart.
import json, os, subprocess, sys
import numpy as np, cv2

src, out, y0, h = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
zmax = float(sys.argv[5]) if len(sys.argv) > 5 else 1.12
info = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height,r_frame_rate',
                                  '-of', 'json', src], capture_output=True, text=True).stdout)['streams'][0]
W, H = int(info['width']), int(info['height'])
n, d = info['r_frame_rate'].split('/'); fps = float(n) / float(d)
CUTS = os.environ.get('REEL_CUTS') == '1'
# 17.12 (הבדיקה עם שירן): קטע גולמי מהלייב ב-24fps המקוריים, בלי zoom - עלה חלק גם מהטלפון וגם בהעלאה האוטומטית.
# הקפיצות נוצרו אצלנו: המרה 24→30 (כל פריים רביעי כפול) + zoom/חיתוכים. מעכשיו ברירת המחדל: הקצב המקורי, בלי תנועה.
STATIC = os.environ.get('REEL_MOTION') != '1' and not CUTS
OUT_FPS = round(fps) if STATIC else 30
CUT_SEC = 2.4
FRAMES = [(1.0, 0.5), (1.14, 0.38), (1.0, 0.5), (1.14, 0.62)]
gop = OUT_FPS
dec = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', src, '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-'], stdout=subprocess.PIPE)
tmp = out + '.tmp.mp4'
enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(OUT_FPS), '-i', '-',
                        '-i', src, '-map', '0:v', '-map', '1:a?', '-c:v', 'libx264', '-preset', 'medium', '-profile:v', 'high', '-level', '4.1',
                        '-crf', '17', '-maxrate', '9M', '-bufsize', '12M', '-g', str(gop), '-keyint_min', str(gop), '-sc_threshold', '0', '-bf', '0',
                        '-flags', '+cgop', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-shortest', '-movflags', '+faststart', '-use_editlist', '0', tmp], stdin=subprocess.PIPE)
size, i, period = W * H * 3, 0, 20.0
src_i, cur = -1, None  # פריים המקור הנוכחי
while True:
    t = i / OUT_FPS
    want = int(t * fps + 1e-6)  # פריים המקור שמוצג ברגע t
    ended = False
    while src_i < want:
        buf = dec.stdout.read(size)
        if len(buf) < size:
            ended = True
            break
        cur, src_i = buf, src_i + 1
    if ended or cur is None:
        break
    if STATIC:
        enc.stdin.write(cur)
        i += 1
        continue
    if CUTS:
        # 17.12 (שירן: "עדיין מקוטע"): בלי תנועה רציפה - מסגור קבוע שמתחלף בחיתוך חד כל CUT_SEC שניות.
        # תנועה איטית רציפה על גרף מלא פרטים נהרסת בכיווץ של אינסטגרם/פייסבוק; פריימים זהים בין חיתוכים - לא
        # החיתוך הראשון כבר אחרי שנייה - הפתיחה לא נראית עומדת
        seg = 0 if t < 1.0 else (1 + int((t - 1.0) // CUT_SEC)) % len(FRAMES)
        z, fx = FRAMES[seg]
        cx, cy = W * fx, h / 2
        f = np.frombuffer(cur, np.uint8).reshape(H, W, 3).copy()
        if z != 1.0:
            reg = f[y0:y0 + h]
            m = np.float32([[z, 0, (1 - z) * cx], [0, z, (1 - z) * cy]])
            f[y0:y0 + h] = cv2.warpAffine(reg, m, (W, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
        enc.stdin.write(f.tobytes())
        i += 1
        continue
    # 1.0 → zmax → 1.0 בגל סינוס איטי, והמרכז נע מעט לרוחב - תנועה בכל פריים, בלי עצירה
    z = 1 + (zmax - 1) * (0.5 - 0.5 * np.cos(2 * np.pi * (t + 3) / period))
    cx = W / 2 + 0.06 * W * np.sin(2 * np.pi * (t + 7) / (period * 1.37))  # מחזור אחר מה-zoom - אף פעם לא נעצרים שניהם יחד
    cy = h / 2
    f = np.frombuffer(cur, np.uint8).reshape(H, W, 3).copy()
    reg = f[y0:y0 + h]
    m = np.float32([[z, 0, (1 - z) * cx], [0, z, (1 - z) * cy]])
    f[y0:y0 + h] = cv2.warpAffine(reg, m, (W, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
    enc.stdin.write(f.tobytes())
    i += 1
dec.stdout.close()
enc.stdin.close(); dec.wait()
if enc.wait() != 0:
    sys.exit('encode failed')
os.replace(tmp, out)
print(json.dumps({'frames': i, 'fps': OUT_FPS, 'source_fps': fps}))
