"""Compose a vertical reel from the live recording: her camera tile + burned-in captions, editorial frame.

Usage: python3 compose.py <spec.json>
spec: {"name", "start", "end", "kicker", "title", "chunks": [[t0, t1, "text"], ...] (seconds from clip start)}
"""
import json, os, subprocess, sys
from playwright.sync_api import sync_playwright

OUT = os.environ.get('REELS_OUT', '/tmp/claude-0/rec/out')
INK, PAPER, MUTE, RULE, PINK = '#1A181C', '#F3EFE8', '#9A949C', '#3A353D', '#FF2D78'
FONTS = 'https://fonts.googleapis.com/css2?family=Frank+Ruhl+Libre:wght@700;900&family=Rubik:wght@400;500;600;700&display=swap'
spec = json.load(open(sys.argv[1]))
# layout "chart" (14.12): בלי המצלמה (ב-Meet היא נקלטת בקפיצות) - הגרף גדול באמצע, והתנועה נוספת אחר כך ב-kenburns.py
LAYOUT = spec.get('layout', 'cam')
if LAYOUT == 'chart':
    CHART_Y, CHART_H = 480, 820  # מתחת לכותרת של שתי שורות
    VIDEO_Y, VIDEO_H = CHART_Y + CHART_H, 0
else:
    CHART_Y, CHART_H = 470, 400
    VIDEO_Y, VIDEO_H = 880, 420  # camera tile scaled to 1080 wide, under the chart
SRC = spec.get('src', '/tmp/claude-0/rec/live1211.mp4')
CAM = spec.get('cam', [476, 207, 1443, 412])
name = spec['name']
work = os.path.join(OUT, name)
os.makedirs(work, exist_ok=True)

head = f'<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><link href="{FONTS}" rel="stylesheet"><style>*{{margin:0;padding:0;box-sizing:border-box}}body{{width:1080px;height:1920px;font-family:Rubik,sans-serif;direction:rtl}}</style></head>'

bg_html = head + (
    f'<body style="background:{INK};color:{PAPER}"><div style="position:absolute;inset:0;padding:230px 88px 0">'
    f'<div style="display:flex;justify-content:space-between;align-items:center;padding-bottom:22px;border-bottom:2px solid {PAPER}">'
    f'<span style="display:flex;align-items:center;gap:14px"><span style="width:14px;height:14px;background:{PINK}"></span>'
    f'<span style="font-size:26px;font-weight:500;letter-spacing:.06em">{spec["kicker"]}</span></span>'
    f'<span style="font-size:26px;color:{MUTE};letter-spacing:.06em">מסחר לייב</span></div>'
    f'<h1 style="font-family:\'Frank Ruhl Libre\',serif;font-weight:900;font-size:66px;line-height:1.1;margin-top:34px">{spec["title"]}</h1></div>'
    f'<div style="position:absolute;left:0;top:{CHART_Y}px;width:1080px;height:{CHART_H + VIDEO_H}px;background:#000"></div>'
    f'<div style="position:absolute;left:88px;right:88px;bottom:250px;display:flex;justify-content:space-between;padding-top:22px;border-top:1px solid {RULE};font-size:26px;letter-spacing:.06em">'
    f'<span>שירן דימור <span style="color:{MUTE}">· מסחר אחראי במניות</span></span><span style="color:{MUTE}">shirandimor.com</span></div>'
    f'</body></html>')


def cap_html(text):
    return head + (f'<body style="background:transparent"><div style="position:absolute;left:88px;right:88px;top:{VIDEO_Y + VIDEO_H + 40}px;'
                   f'font-size:58px;font-weight:600;line-height:1.3;color:{PAPER}">{text}</div></body></html>')


with sync_playwright() as p:
    chrome = os.environ.get('CHROME_PATH', '/usr/bin/google-chrome')
    b = p.chromium.launch(executable_path=chrome) if os.path.exists(chrome) else p.chromium.launch()
    pg = b.new_page(viewport={'width': 1080, 'height': 1920})
    pg.set_content(bg_html, wait_until='networkidle'); pg.evaluate('document.fonts.ready')
    pg.screenshot(path=f'{work}/bg.png')
    for i, (_, _, text) in enumerate(spec['chunks']):
        pg.set_content(cap_html(text), wait_until='networkidle'); pg.evaluate('document.fonts.ready')
        pg.screenshot(path=f'{work}/cap{i:02d}.png', omit_background=True)
    b.close()

segments = spec.get('segments') or [[spec['start'], spec['end']]]
dur = sum(b - a for a, b in segments)
inputs = ['-loop', '1', '-framerate', str(spec.get('fps', 30)), '-t', f'{dur}', '-i', f'{work}/bg.png', '-ss', f'{max(0, segments[0][0] - 6)}', '-t', f'{segments[-1][1] - max(0, segments[0][0] - 6) + 1}', '-i', SRC]
base = max(0, segments[0][0] - 6)
for i in range(len(spec['chunks'])):
    inputs += ['-i', f'{work}/cap{i:02d}.png']
# camera tile 476x250 at (1443,406) -> 1080 wide, gently sharpened
cy = spec.get('chart_y', 170)
CX, CW = spec.get('chart_x', 0), spec.get('chart_w', 1392)
parts = []
for k, (a, b) in enumerate(segments):
    parts.append(f'[1:v]trim=start={a - base}:end={b - base},setpts=PTS-STARTPTS[sv{k}]')
    parts.append(f'[1:a]atrim=start={a - base}:end={b - base},asetpts=PTS-STARTPTS[sa{k}]')
parts.append(''.join(f'[sv{k}][sa{k}]' for k in range(len(segments))) + f'concat=n={len(segments)}:v=1:a=1[srcv][rawa]')
parts.append('[rawa]loudnorm=I=-16:TP=-1.5:LRA=11[srca]')
if LAYOUT == 'chart':
    # chart_h = גובה האזור בהקלטה (ברירת מחדל: יחס שממלא את כל החלון). האזור מוקטן/מוגדל לרוחב 1080 וממורכז בחלון
    ch = int(spec.get('chart_h') or CW * CHART_H / 1080) // 2 * 2
    oh = min(CHART_H, int(1080 * ch / CW) // 2 * 2)
    oy = CHART_Y + (CHART_H - oh) // 2
    fc = parts + [f'[srcv]crop={CW}:{ch}:{CX}:{cy},scale=1080:{oh}:flags=lanczos,unsharp=5:5:0.5,setsar=1[chart]',
                  f'[0:v][chart]overlay=0:{oy}[v0]']
else:
    fc = parts + [f'[srcv]split[s1][s2]',
      f'[s1]crop={CW}:{int(CW*CHART_H/1080)}:{CX}:{cy},scale=1080:{CHART_H}:flags=lanczos,setsar=1[chart]',
      f'[s2]crop={CAM[0]}:{CAM[1]}:{CAM[2]}:{CAM[3]},scale=1080:{VIDEO_H}:flags=lanczos,unsharp=5:5:0.6,eq=brightness=0.05:contrast=1.05:saturation=1.05,setsar=1[cam]',
      f'[0:v][chart]overlay=0:{CHART_Y}[c0]',
      f'[c0][cam]overlay=0:{VIDEO_Y}[v0]']
last = 'v0'
for i, (t0, t1, _) in enumerate(spec['chunks']):
    fc.append(f"[{last}][{i + 2}:v]overlay=0:0:enable='between(t,{t0},{t1})'[v{i + 1}]")
    last = f'v{i + 1}'
cmd = ['ffmpeg', '-y', '-loglevel', 'error'] + inputs + ['-filter_complex', ';'.join(fc), '-map', f'[{last}]', '-map', '[srca]',
       '-c:v', 'libx264', '-preset', 'medium', '-profile:v', 'high', '-level', '4.1', '-crf', '17', '-maxrate', '9M', '-bufsize', '12M',
       '-g', '30', '-keyint_min', '30', '-sc_threshold', '0', '-bf', '0', '-pix_fmt', 'yuv420p',
       '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', '-shortest', f'{OUT}/{name}.mp4']
subprocess.run(cmd, check=True)
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-ss', str(min(2.0, dur / 3)), '-i', f'{OUT}/{name}.mp4', '-frames:v', '1', f'{OUT}/{name}_cover.png'], check=True)
print('ok', f'{OUT}/{name}.mp4', round(dur, 1), 's')
