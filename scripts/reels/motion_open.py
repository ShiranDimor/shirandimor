# פתיחה בתנועה (שירן 13.12: "הסרטונים שעולים תקועים בשניות הראשונות").
# נמדד 13.12: אינסטגרם מגיש בדיוק את הקובץ שהעלינו - ה"תקוע" הוא בקובץ עצמו: ברילסים של מסך/גרפיקה התמונה קפואה
# לגמרי 1.7-3.4 שניות בפתיחה (כותרת/שקופית סטטית), והצופה רואה "סרטון תקוע". (fixpop.sh הישן החזיק פריים - החמיר.)
# התיקון: zoom-out רך על כל הפריים מהפריים הראשון - מ-ZOOM ל-1.0 עם האטה (ease-out), כך שיש תנועה בכל פריים
# ב-SECS השניות הראשונות והיא נעצרת במסגור המקורי בלי קפיצה. שאר הסרטון והשמע לא משתנים (קידוד אחד מלא, בלי -c copy).
# שימוש: python3 scripts/reels/motion_open.py IN OUT [SECS=3.5] [ZOOM=1.10]
import subprocess, sys, json
import numpy as np
import cv2

src, out = sys.argv[1], sys.argv[2]
secs = float(sys.argv[3]) if len(sys.argv) > 3 else 3.5
zoom = float(sys.argv[4]) if len(sys.argv) > 4 else 1.10

info = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height,r_frame_rate',
                                  '-of', 'json', src], capture_output=True, text=True).stdout)['streams'][0]
W, H = int(info['width']), int(info['height'])
n, d = info['r_frame_rate'].split('/')
fps = float(n) / float(d)
N = int(round(secs * fps))
gop = max(1, int(round(fps)))

dec = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', src, '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-'], stdout=subprocess.PIPE)
tmp = out + '.tmp.mp4'
enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', info['r_frame_rate'], '-i', '-',
                        '-i', src, '-map', '0:v', '-map', '1:a?',
                        '-c:v', 'libx264', '-preset', 'medium', '-profile:v', 'high', '-level', '4.1', '-crf', '17', '-maxrate', '9M', '-bufsize', '12M',
                        '-g', str(gop), '-keyint_min', str(gop), '-sc_threshold', '0', '-bf', '0', '-pix_fmt', 'yuv420p',
                        '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-shortest', '-movflags', '+faststart', tmp], stdin=subprocess.PIPE)
size = W * H * 3
i = 0
while True:
    buf = dec.stdout.read(size)
    if len(buf) < size:
        break
    if i < N:
        p = i / N
        z = 1 + (zoom - 1) * (1 - p) ** 2  # ease-out: הכי מהיר בהתחלה, נעצר בדיוק ב-1.0
        f = np.frombuffer(buf, np.uint8).reshape(H, W, 3)
        m = np.float32([[z, 0, (1 - z) * W / 2], [0, z, (1 - z) * H / 2]])
        buf = cv2.warpAffine(f, m, (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT).tobytes()
    enc.stdin.write(buf)
    i += 1
enc.stdin.close()
dec.wait()
if enc.wait() != 0:
    sys.exit('encode failed')
import os
os.replace(tmp, out)
print(json.dumps({'frames': i, 'motion_frames': min(i, N), 'fps': fps, 'zoom': zoom, 'secs': secs}))
