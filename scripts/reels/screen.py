"""רילס מהקלטת מסך של לייב (בלי מצלמה) - לייב 10.12 "סוחרים עם המצפנים" הוקלט כמסך בלבד (30fps).

שימוש: python3 scripts/reels/screen.py <src.mp4> <spec.json> <out.mp4>
spec: {"name", "kicker", "title", "crop" (רשות): [w, h, x, y] - בלי זה: אוטומטי, שקופית PowerPoint או חלונות הגרף, לפי מה שעל המסך,
       "segments": [[a, b], ...] (שניות בהקלטה; כל קטע מתחיל 0.4-0.8 שנ' לפני המילה הראשונה ונגמר אחרי סוף משפט),
       "chunks": [[a, b, "כתובית"], ...] (שניות בהקלטה)}

- קידוד מחדש מלא מהפריים הראשון (בלי -c copy) - אין קפיצה בפתיחה.
- fps של המקור (30), בלי המרה.
- בסוף: 2.2 שנ' עצירה שקטה עם שקופית "שווה לעקוב" + fade.
"""
import json, os, subprocess, sys
from playwright.sync_api import sync_playwright

SRC, SPEC, OUTF = sys.argv[1], sys.argv[2], sys.argv[3]
spec = json.load(open(SPEC))
work = os.path.splitext(OUTF)[0] + '_work'
os.makedirs(work, exist_ok=True)
INK, PAPER, MUTE, RULE, PINK, TEAL = '#1A181C', '#F3EFE8', '#9A949C', '#3A353D', '#FF2D78', '#22C5E0'
FONTS = 'https://fonts.googleapis.com/css2?family=Frank+Ruhl+Libre:wght@700;900&family=Rubik:wght@400;500;600;700&display=swap'
FPS = spec.get('fps', 30)
BOX_Y, BOX_H = 540, 680          # אזור המסך ברילס
CAP_Y = BOX_Y + BOX_H + 50       # כתוביות מתחת למסך
END = 2.2                        # עצירה בסוף
SLIDE = [1600, 900, 230, 94]     # שקופית ב-PowerPoint (בלי הסרגלים ושורת המשימות)
CHART = [1920, 1000, 0, 40]      # שני חלונות הגרף ב-TradeStation (בלי שורת המשימות)


def layout_at(t):
    """'slide' אם ברגע t על המסך PowerPoint (פס התמונות הממוזערות משמאל בהיר), אחרת 'chart'."""
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{t:.2f}', '-i', SRC, '-frames:v', '1', '-vf', 'crop=90:800:0:120,scale=45:400',
                          '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], capture_output=True).stdout
    return 'slide' if raw and sum(raw) / len(raw) > 110 else 'chart'


def crop_of(kind):
    return spec.get('crop') or (SLIDE if kind == 'slide' else CHART)


head = f'<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><link href="{FONTS}" rel="stylesheet"><style>*{{margin:0;padding:0;box-sizing:border-box}}html{{overflow:hidden}}body{{width:1080px;height:1920px;font-family:Rubik,sans-serif;direction:rtl}}</style></head>'
bg_html = head + (
    f'<body style="background:{INK};color:{PAPER};position:relative;overflow:hidden">'
    f'<div style="position:absolute;inset:0;overflow:hidden"><div style="position:absolute;width:420px;height:420px;border-radius:50%;background:{TEAL};opacity:.16;left:-160px;top:-140px"></div>'
    f'<div style="position:absolute;width:14px;height:300px;background:#A98BF5;right:0;top:1250px;opacity:.7"></div></div>'
    f'<div style="position:absolute;inset:0;padding:230px 88px 0">'
    f'<div style="display:flex;justify-content:space-between;align-items:center;padding-bottom:22px;border-bottom:2px solid {PAPER}">'
    f'<span style="display:flex;align-items:center;gap:14px"><span style="width:14px;height:14px;background:{PINK}"></span>'
    f'<span style="font-size:26px;font-weight:500;letter-spacing:.06em">{spec["kicker"]}</span></span>'
    f'<span style="font-size:26px;color:{MUTE};letter-spacing:.06em">מסחר לייב · 10.12</span></div>'
    f'<h1 style="font-family:\'Frank Ruhl Libre\',serif;font-weight:900;font-size:64px;line-height:1.1;margin-top:30px">{spec["title"]}</h1></div>'
    f'<div style="position:absolute;left:0;top:{BOX_Y}px;width:1080px;height:{BOX_H}px;background:#000"></div>'
    f'<div style="position:absolute;left:88px;right:88px;bottom:250px;display:flex;justify-content:space-between;padding-top:22px;border-top:1px solid {RULE};font-size:26px;letter-spacing:.06em">'
    f'<span>שירן דימור <span style="color:{MUTE}">· מסחר אחראי במניות</span></span><span style="color:{MUTE}">shirandimor.com</span></div>'
    f'</body></html>')


def cap_html(text):
    return head + (f'<body style="background:transparent"><div style="position:absolute;left:88px;right:88px;top:{CAP_Y}px;'
                   f'font-size:56px;font-weight:600;line-height:1.3;color:{PAPER}">{text}</div></body></html>')


end_html = head + (
    f'<body style="background:transparent"><div style="position:absolute;left:70px;right:70px;top:{CAP_Y - 20}px;background:{PINK};padding:34px 40px;color:#fff">'
    f'<div style="font-size:50px;font-weight:700;line-height:1.25">כל יום אני מראה כאן עסקה אמיתית. שווה לעקוב.</div>'
    f'<div style="font-size:36px;font-weight:500;margin-top:16px">חודש ראשון ב-<bdi dir="ltr">₪1</bdi> · shirandimor.com</div></div></body></html>')

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 1080, 'height': 1920})
    pg.set_content(bg_html, wait_until='networkidle'); pg.evaluate('document.fonts.ready')
    pg.screenshot(path=f'{work}/bg.png')
    pg.set_content(end_html, wait_until='networkidle'); pg.evaluate('document.fonts.ready')
    pg.screenshot(path=f'{work}/end.png', omit_background=True)
    for i, (_, _, text) in enumerate(spec['chunks']):
        pg.set_content(cap_html(text), wait_until='networkidle'); pg.evaluate('document.fonts.ready')
        pg.screenshot(path=f'{work}/cap{i:02d}.png', omit_background=True)
    b.close()

segs = spec['segments']
dur = sum(b - a for a, b in segs)
PAD = float(spec.get('lead_pad', 0))  # שקט בפתיחה כשההפסקה במקור קצרה מ-0.3 שנ' (הפריים הראשון נשאר, השמע שקט)
total = PAD + dur + END


def rel(t):
    off = 0
    for a, b in segs:
        if a - 0.01 <= t <= b + 0.01:
            return PAD + off + min(max(t, a), b) - a
        off += b - a
    return None


base = max(0, segs[0][0] - 2)
inputs = ['-loop', '1', '-framerate', str(FPS), '-t', f'{total}', '-i', f'{work}/bg.png',
          '-f', 'lavfi', '-t', '1', '-i', 'anullsrc=r=48000:cl=mono',
          '-loop', '1', '-framerate', str(FPS), '-t', f'{total}', '-i', f'{work}/end.png']
# כל הכתוביות = קלט אחד (concat של תמונות עם משכים) - פריים רק כשהכתובית מתחלפת, במקום עשרות תמונות בלולאה
with sync_playwright() as p:
    b_ = p.chromium.launch(); pg = b_.new_page(viewport={'width': 1080, 'height': 1920})
    pg.set_content(head + '<body style="background:transparent"></body></html>'); pg.screenshot(path=f'{work}/blank.png', omit_background=True)
    b_.close()
ev = []
for i, (t0, t1, _) in enumerate(spec['chunks']):
    r0, r1 = rel(t0), rel(t1)
    if r0 is not None and r1 is not None and r1 > r0:
        ev.append((r0, r1, f'{work}/cap{i:02d}.png'))
ev.sort()
lines, t = [], 0.0
for r0, r1, img in ev:
    r0 = max(r0, t)
    if r0 > t + 0.001:
        lines += [f"file '{work}/blank.png'", f'duration {r0 - t:.3f}']
    if r1 > r0:
        lines += [f"file '{img}'", f'duration {r1 - r0:.3f}']
        t = r1
lines += [f"file '{work}/blank.png'", f'duration {max(0.1, total - t):.3f}', f"file '{work}/blank.png'"]
open(f'{work}/caps.txt', 'w').write('\n'.join(lines) + '\n')
inputs += ['-f', 'concat', '-safe', '0', '-i', f'{work}/caps.txt']
# כל קטע מתחלק לחתיכות לפי מה שעל המסך (שקופית / גרף) - לכל אחת החיתוך שלה, מרופדת לגובה האזור
pieces = []
for a, b in segs:
    ts = [a + 1.0 * i for i in range(int(b - a) + 1)]
    kinds = [layout_at(t) for t in ts]
    # מחליקים: מצב שנמשך פחות מ-2 שנ' נבלע בשכנים
    for i in range(1, len(kinds) - 1):
        if kinds[i] != kinds[i - 1] and kinds[i - 1] == kinds[min(len(kinds) - 1, i + 2)]:
            kinds[i] = kinds[i - 1]
    p0, cur = a, kinds[0]
    for t, k in zip(ts, kinds):
        if k != cur:
            pieces.append((p0, t, cur)); p0, cur = t, k
    pieces.append((p0, b, cur))
print('pieces', [(round(x, 1), round(y, 1), k) for x, y, k in pieces])
fc = []
# כל חתיכה = קלט נפרד עם חיפוש מדויק (-ss לפני -i + קידוד מחדש) - בלי להחזיק בזיכרון את כל ההקלטה בין הקטעים
first_piece = 4
for k, (a, b, kind) in enumerate(pieces):
    inputs += ['-ss', f'{a:.3f}', '-t', f'{b - a:.3f}', '-i', SRC]
    cw, ch, cx, cy = crop_of(kind)
    n = first_piece + k
    fc.append(f'[{n}:v]setpts=PTS-STARTPTS,fps={FPS},crop={cw}:{ch}:{cx}:{cy},'
              f'scale=1080:-2:flags=lanczos,setsar=1,pad=1080:{BOX_H}:0:(oh-ih)/2:black[sv{k}]')
    fc.append(f'[{n}:a]asetpts=PTS-STARTPTS,atrim=0:{b - a:.3f}[sa{k}]')
fc.append(''.join(f'[sv{k}][sa{k}]' for k in range(len(pieces))) + f'concat=n={len(pieces)}:v=1:a=1[cv][ca]')
# עצירה בסוף: הפריים האחרון נשאר END שניות, השמע - שקט
fc.append(f'[cv]tpad=start_mode=clone:start_duration={PAD}:stop_mode=clone:stop_duration={END}[scr]')
fc.append(f'[ca]loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,afade=t=out:st={dur - 0.35}:d=0.35,adelay={int(PAD * 1000)}:all=1,apad=pad_dur={END}[aout]')
fc.append(f'[0:v][scr]overlay=0:{BOX_Y}:shortest=1[v0]')
fc.append('[3:v]format=rgba,setpts=PTS-STARTPTS[caps]')
fc.append('[v0][caps]overlay=0:0:eof_action=repeat[vc]')
last = 'vc'
fc.append(f"[{last}][2:v]overlay=0:0:enable='gte(t,{PAD + dur + 0.1:.2f})',fade=t=out:st={total - 0.5:.2f}:d=0.5[vout]")
cmd = ['ffmpeg', '-y', '-loglevel', 'error'] + inputs + ['-filter_complex', ';'.join(fc), '-map', '[vout]', '-map', '[aout]',
       '-t', f'{total:.2f}', '-r', str(FPS),
       '-c:v', 'libx264', '-preset', 'medium', '-profile:v', 'high', '-level', '4.1', '-crf', '17', '-maxrate', '9M', '-bufsize', '12M',
       '-g', str(FPS), '-keyint_min', str(FPS), '-sc_threshold', '0', '-bf', '0', '-pix_fmt', 'yuv420p',
       '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', OUTF]
subprocess.run(cmd, check=True)
print('ok', OUTF, round(total, 1), 's')
