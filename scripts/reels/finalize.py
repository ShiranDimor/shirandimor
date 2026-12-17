# שלב אחרון חובה לכל סרטון לפני העלאה (16.12.2026, שירן: "כל הסרטונים עדיין מקוטעים").
# מה מצאנו: (1) הרילסים יצאו ב-24 פריימים לשנייה, וה-zoom האיטי הרציף (kenburns) ב-24fps נראה בטלפון (60/120Hz)
# כמו קפיצות קטנות - הקצב 24 לא מתחלק במסך, כל פריים מוצג פעם 2 ופעם 3 רענונים; (2) הקבצים לא עמדו במפרט של מטא
# להעלאה דרך ה-API: היו בהם edit lists (אסור), שמע ב-44.1kHz בחלק מהם, ופחות מ-30fps (האפליקציה של אינסטגרם מזהירה).
# הכלי הזה מייצר קובץ שעומד במפרט: 1080x1920, 30fps קבוע, H.264 High 4.1, GOP סגור של שנייה, בלי B-frames ובלי edit lists,
# moov בתחילת הקובץ, AAC 48kHz סטריאו. תנועה סינתטית (zoom/פאן) צריכה להיות מרונדרת כבר ב-30fps (ר' kenburns.py) -
# הכלי הזה לא ממציא פריימים: מקור שאינו 30 עובר המרה בבחירת הפריים הקרוב בזמן (מצלמה מדברת - לא מורגש).
# שימוש: python3 scripts/reels/finalize.py IN.mp4 OUT.mp4
import json, os, subprocess, sys

src, out = sys.argv[1], sys.argv[2]
# 17.12: --keep-fps - שומר את הקצב המקורי אם הוא 24/25/30 קבוע (בלי לשכפל פריימים), ורק מסדר את המפרט: בלי edit lists,
# GOP סגור, moov בהתחלה, שמע 48kHz. כך תוקנו הרילסים שנבנו ב-24fps לפני 16.12
keep = '--keep-fps' in sys.argv
_r = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate', '-of', 'csv=p=0', src], capture_output=True, text=True).stdout.strip()
try:
    _n, _d = _r.split('/'); src_fps = round(int(_n) / int(_d), 3)
except Exception:
    src_fps = 30
rate = int(round(src_fps)) if keep and int(round(src_fps)) in (24, 25, 30) else 30
info = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type,width,height', '-of', 'json', src],
                                 capture_output=True, text=True).stdout)
has_audio = any(s.get('codec_type') == 'audio' for s in info['streams'])
vf = ('scale=1080:1920:force_original_aspect_ratio=decrease:flags=lanczos,'
      f'pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=black,fps={rate},format=yuv420p,setsar=1')
tmp = out + '.tmp.mp4'
cmd = ['ffmpeg', '-v', 'error', '-y', '-i', src]
if not has_audio:  # מטא דורשת שמע ברילס דרך ה-API? לא חובה - אבל שקט לא מזיק ומונע דחייה בפייסבוק
    cmd += ['-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000']
cmd += ['-map', '0:v:0', '-map', '0:a:0' if has_audio else '1:a:0', '-vf', vf, '-fps_mode', 'cfr',
        '-c:v', 'libx264', '-preset', 'slow', '-profile:v', 'high', '-level', '4.1', '-crf', '17', '-maxrate', '12M', '-bufsize', '16M',
        '-g', str(rate), '-keyint_min', str(rate), '-sc_threshold', '0', '-bf', '0', '-flags', '+cgop',
        '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-shortest',
        '-movflags', '+faststart', '-use_editlist', '0', tmp]
r = subprocess.run(cmd)
if r.returncode != 0:
    sys.exit('finalize failed')
os.replace(tmp, out)
print(json.dumps({'out': out, 'ok': True}))
