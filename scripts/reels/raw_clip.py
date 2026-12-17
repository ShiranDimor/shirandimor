# בדיקת אבחון (שירן 17.12): קטע מהלייב בלי זום ובלי שינוי קצב פריימים - רק חיתוך אזור הגרף+המצלמה
# (בלי סרגל החשבון למעלה ובלי שורת המשימות), כדי לבדוק אם הקפיצות באות מההקלטה עצמה או מהעיבוד/ההעלאה.
# גם מודד את תזמון הפריימים של המקור בקטע. שימוש: raw_clip.py job.json src.mp4
import json, subprocess, sys, statistics, os, re
job = json.load(open(sys.argv[1])); src = sys.argv[2]
a, b = job['start'], job['end']
os.makedirs('reels-out', exist_ok=True)
def run(c): return subprocess.run(c, capture_output=True, text=True)
info = json.loads(run(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=width,height,r_frame_rate,avg_frame_rate,codec_name','-of','json',src]).stdout)['streams'][0]
pts = [float(x) for x in run(['ffprobe','-v','error','-select_streams','v:0','-read_intervals',f'{a}%{b}','-show_entries','frame=pts_time','-of','csv=p=0',src]).stdout.split() if x.strip()]
pts = [p for p in pts if a <= p <= b]
d = [round(pts[i+1]-pts[i],4) for i in range(len(pts)-1)]
hist = {}
for x in d: k = round(x*1000); hist[k] = hist.get(k,0)+1
# כמה פריימים שונים באמת (mpdecimate מוריד כפולים)
dec = run(['ffmpeg','-v','info','-ss',str(a),'-t',str(b-a),'-i',src,'-vf','mpdecimate,showinfo','-an','-f','null','-'])
uniq = len(re.findall(r'Parsed_showinfo.*?\sn:\s*\d+', dec.stderr))
W, H = info['width'], info['height']; s = W/1920
cw, ch, cx, cy = int(1200*s)//2*2, int(620*s)//2*2, int(720*s), int(280*s)
vf = f"crop={cw}:{ch}:{cx}:{cy},scale=1080:-2,pad=1080:1920:0:(oh-ih)/2:black"
r = run(['ffmpeg','-y','-ss',str(a),'-t',str(b-a),'-i',src,'-vf',vf,'-fps_mode','passthrough','-c:v','libx264','-crf','18','-preset','veryfast','-pix_fmt','yuv420p','-c:a','aac','-b:a','160k','-movflags','+faststart','reels-out/raw_test.mp4'])
for i,t in enumerate([a+2, (a+b)/2]):
    run(['ffmpeg','-y','-ss',str(t),'-i','reels-out/raw_test.mp4' if False else src,'-frames:v','1','-vf',vf+',scale=540:-2',f'reels-out/raw_frame_{i}.jpg'])
out = {'source': info, 'frames_in_segment': len(pts), 'seconds': b-a, 'real_fps': round(len(pts)/(b-a),2),
       'unique_frames': uniq, 'unique_fps': round(uniq/(b-a),2),
       'frame_gap_ms_histogram': dict(sorted(hist.items(), key=lambda kv:-kv[1])[:12]),
       'gap_max_ms': round(max(d)*1000) if d else None, 'gap_median_ms': round(statistics.median(d)*1000) if d else None,
       'encode_ok': r.returncode == 0, 'encode_err': r.stderr[-800:] if r.returncode else ''}
json.dump(out, open('reels-out/raw_report.json','w'), indent=1, ensure_ascii=False); print(json.dumps(out, indent=1))
