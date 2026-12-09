# רילס גרפי (בלי מצלמה): טקסט מונפש + "סולם מחירים" מעסקה אמיתית מהתיק + מוזיקה (9.12.2026).
# שימוש: python3 scripts/reels/graphic.py <spec.json> <out.mp4> --fonts <dir> --music <dir>
#   spec: {"theme": "dark"|"light", "track": 1..10, "scenes": [{"dur": שניות, "bg": "base"|"pink", "items": [...]}]}
#   item: {"text": "...", "size": 80, "font": "frank"|"rubik", "w": 700, "color": "fg"|"pink"|"teal"|"lav"|"muted", "at": שנייה, "mark": true}
#         {"ladder": {"entry": .., "stop": .., "target": .., "exit": .., "exit_label": "..", "symbol": ".."}, "at": 0}
#         {"gap": 40}
# הפונטים: Rubik + Frank Ruhl Libre (TTF מ-github.com/google/fonts). המוזיקה: scripts/music/make_tracks.py.
# אחרי הבנייה - חובה: python3 scripts/reels/check.py <out.mp4> --graphic --short
import sys, json, os, subprocess, argparse, numpy as np
from PIL import Image, ImageDraw, ImageFont

ap = argparse.ArgumentParser()
ap.add_argument('spec'); ap.add_argument('out')
ap.add_argument('--fonts', required=True); ap.add_argument('--music', required=True)
ap.add_argument('--fps', type=int, default=30)
ap.add_argument('--preview', type=float, nargs='*', help='רק תמונות PNG בזמנים האלה')
a = ap.parse_args()
spec = json.load(open(a.spec))
W, H, FPS = 1080, 1920, a.fps
PINK, TEAL, LAV = (255, 45, 120), (34, 197, 224), (169, 139, 245)
if spec.get('theme') == 'light':
    BG, FG, MUTED = (243, 239, 232), (26, 24, 28), (95, 90, 100)
else:
    BG, FG, MUTED = (26, 24, 28), (245, 242, 238), (175, 170, 180)
COL = {'fg': FG, 'pink': PINK, 'teal': TEAL, 'lav': LAV, 'muted': MUTED, 'white': (255, 255, 255)}

_fc = {}
def font(name, size, w):
    k = (name, size, w)
    if k not in _fc:
        f = ImageFont.truetype(os.path.join(a.fonts, 'Frank.ttf' if name == 'frank' else 'Rubik.ttf'), size)
        f.set_variation_by_axes([w]); _fc[k] = f
    return _fc[k]

MARGIN = 110
def wrap(text, f, maxw):
    lines = []
    for para in text.split('\n'):
        cur = ''
        for word in para.split(' '):
            t = (cur + ' ' + word).strip()
            if f.getlength(t, direction='rtl') <= maxw or not cur: cur = t
            else: lines.append(cur); cur = word
        lines.append(cur)
    return lines

def text_img(it, on_pink):
    f = font(it.get('font', 'rubik'), it.get('size', 64), it.get('w', 500))
    color = (255, 255, 255) if on_pink and it.get('color', 'fg') in ('fg', 'pink') else COL[it.get('color', 'fg')]
    if on_pink and it.get('color') == 'muted': color = (255, 235, 243)
    lines = wrap(it['text'], f, W - 2 * MARGIN)
    lh = int(it.get('size', 64) * 1.32)
    img = Image.new('RGBA', (W, lh * len(lines) + (26 if it.get('mark') else 0) + 8), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    for i, ln in enumerate(lines):
        d.text((W // 2, i * lh + lh // 2), ln, font=f, fill=color, anchor='mm', direction='rtl')
    if it.get('mark'):
        lw = f.getlength(lines[-1], direction='rtl')
        y = len(lines) * lh + 4
        d.rounded_rectangle((W // 2 - lw / 2, y, W // 2 + lw / 2, y + 12), 6, fill=(255, 255, 255) if on_pink else PINK)
    return img

def fmt(p):
    return f'{p:,.2f}' if p % 1 else f'{p:,.0f}'

def ladder_layers(L, theme_fg):
    """שכבות של סולם המחירים: כל שכבה (תמונה, זמן הופעה יחסי, סוג חשיפה)."""
    top, bot = 160, 1060  # בתוך תמונה בגובה 1220
    keys = [L[k] for k in ('entry', 'stop', 'target', 'exit') if L.get(k) is not None]
    hi, lo = max(keys), min(keys); pad = (hi - lo) * 0.12; hi += pad; lo -= pad
    y = lambda p: int(top + (hi - p) / (hi - lo) * (bot - top))
    x0, x1 = 150, W - 150
    layers = []
    def layer(): return Image.new('RGBA', (W, 1220), (0, 0, 0, 0))
    lab = font('rubik', 50, 600); small = font('rubik', 48, 600)
    # שם המניה
    im = layer(); d = ImageDraw.Draw(im)
    d.text((W // 2, 60), L.get('symbol', ''), font=font('rubik', 72, 800), fill=theme_fg, anchor='mm')
    layers.append((im, 0.0, 'fade'))
    def line(price, color, label, t, dash=False):
        im = layer(); d = ImageDraw.Draw(im); yy = y(price)
        if dash:
            for xx in range(x0, x1, 46): d.line((xx, yy, min(xx + 26, x1), yy), fill=color, width=8)
        else:
            d.line((x0, yy, x1, yy), fill=color, width=9)
        d.text((x1, yy - 44), f'{label} {fmt(price)}', font=lab, fill=color, anchor='rm', direction='rtl')
        layers.append((im, t, 'wipe'))
    # אזורי סיכון וסיכוי
    e = L['entry']
    if L.get('stop') is not None and L['stop'] < e:
        im = layer(); d = ImageDraw.Draw(im)
        d.rectangle((x0, y(e), x1, y(L['stop'])), fill=PINK + (60,))
        d.text((x0 + 20, (y(e) + y(L['stop'])) // 2), L.get('risk_label', 'הסיכון'), font=small, fill=PINK, anchor='lm', direction='rtl')
        layers.append((im, 2.2, 'down'))
    if L.get('target') is not None:
        im = layer(); d = ImageDraw.Draw(im)
        d.rectangle((x0, y(L['target']), x1, y(e)), fill=TEAL + (55,))
        d.text((x0 + 20, (y(e) + y(L['target'])) // 2), L.get('reward_label', 'היעד'), font=small, fill=TEAL, anchor='lm', direction='rtl')
        layers.append((im, 3.6, 'up'))
    if L.get('gain_zone') and L.get('exit') is not None and L['exit'] > e:  # רווח בפועל (כשלא היה יעד מוגדר)
        im = layer(); d = ImageDraw.Draw(im)
        d.rectangle((x0, y(L['exit']), x1, y(e)), fill=TEAL + (55,))
        d.text((x0 + 20, (y(e) + y(L['exit'])) // 2), L.get('gain_label', 'הרווח'), font=small, fill=TEAL, anchor='lm', direction='rtl')
        layers.append((im, 3.6, 'up'))
    if L.get('stop') is not None and L['stop'] > e:  # סטופ שהוזז מעל הכניסה
        im = layer(); d = ImageDraw.Draw(im)
        d.rectangle((x0, y(L['stop']), x1, y(e)), fill=TEAL + (55,))
        d.text((x0 + 20, (y(e) + y(L['stop'])) // 2), L.get('locked_label', 'רווח נעול'), font=small, fill=TEAL, anchor='lm', direction='rtl')
        layers.append((im, 3.6, 'up'))
    line(e, theme_fg, 'כניסה', 0.6)
    if L.get('stop') is not None: line(L['stop'], PINK, 'סטופ', 1.6)
    if L.get('target') is not None: line(L['target'], TEAL, 'יעד', 3.0)
    if L.get('exit') is not None:
        im = layer(); d = ImageDraw.Draw(im); yy = y(L['exit'])
        cx = x0 + 70
        d.ellipse((cx - 30, yy - 30, cx + 30, yy + 30), fill=LAV)
        d.ellipse((cx - 13, yy - 13, cx + 13, yy + 13), fill=(255, 255, 255))
        d.text((cx + 52, yy + 50), L.get('exit_label', f'יציאה {fmt(L["exit"])}'), font=lab, fill=LAV, anchor='lm', direction='rtl')
        layers.append((im, 5.0, 'pop'))
    return layers

def background(kind):
    if kind == 'pink':
        im = Image.new('RGB', (W, H), PINK); d = ImageDraw.Draw(im, 'RGBA')
        d.ellipse((W - 330, -260, W + 260, 330), fill=(255, 255, 255, 40))
        d.ellipse((-200, H - 420, 260, H + 40), fill=(255, 255, 255, 28))
        return im
    im = Image.new('RGB', (W, H), BG); d = ImageDraw.Draw(im, 'RGBA')
    d.ellipse((W - 300, -300, W + 300, 300), fill=TEAL + (235,))            # עיגול טורקיז מהפינה
    d.rounded_rectangle((-30, 560, 26, 1180), 28, fill=LAV + (230,))         # פס לבנדר בצד
    for (x, yy, r, c) in [(150, 250, 16, PINK), (205, 300, 10, TEAL), (940, 1560, 14, PINK), (880, 1610, 9, LAV), (120, 1500, 11, TEAL)]:
        d.ellipse((x - r, yy - r, x + r, yy + r), fill=c + (255,))
    return im

def ease(x): x = max(0.0, min(1.0, x)); return 1 - (1 - x) ** 3

# הכנת סצנות
scenes = []
for sc in spec['scenes']:
    pink = sc.get('bg') == 'pink'
    bg = background('pink' if pink else 'base')
    blocks = []
    for it in sc['items']:
        if 'gap' in it: blocks.append(('gap', it['gap'], 0, None)); continue
        if 'ladder' in it:
            blocks.append(('ladder', 1220, it.get('at', 0), ladder_layers(it['ladder'], FG))); continue
        im = text_img(it, pink); blocks.append(('text', im.height, it.get('at', 0), im))
    total = sum(b[1] for b in blocks)
    yy = max(300, (H - total) // 2 - 60)  # ממורכז, מחוץ לאזור הכיתוב של האפליקציה למטה
    placed = []
    for kind, h, at, obj in blocks:
        if kind != 'gap': placed.append((kind, yy, at, obj))
        yy += h
    scenes.append((sc['dur'], bg, placed, sc.get('hold_first', False)))

def render(si, t):
    dur, bg, placed, _ = scenes[si]
    im = bg.copy()
    for kind, y0, at, obj in placed:
        lt = t - at
        if kind == 'text':
            if si == 0 and at == 0: p = 1.0  # הפריים הראשון כבר מלא - בלי פתיחה ריקה
            else: p = ease(lt / 0.45)
            if p <= 0: continue
            o = obj if p >= 1 else obj.copy()
            if p < 1: o.putalpha(o.getchannel('A').point(lambda v: int(v * p)))
            im.paste(o, (0, y0 + int((1 - p) * 40)), o)
        else:
            for lay, lat, mode in obj:
                q = (lt - lat) / 0.7
                if q <= 0: continue
                p = ease(q); o = lay
                if p < 1:
                    if mode == 'wipe':
                        o = lay.copy(); a_ = o.getchannel('A'); m = Image.new('L', o.size, 0)
                        ImageDraw.Draw(m).rectangle((W - int(W * p), 0, W, o.height), fill=255)  # מימין לשמאל
                        o.putalpha(Image.fromarray(np.minimum(np.array(a_), np.array(m))))
                    elif mode in ('up', 'down', 'fade', 'pop'):
                        o = lay.copy(); o.putalpha(o.getchannel('A').point(lambda v: int(v * p)))
                im.paste(o, (0, y0), o)
    # מעבר: 0.25 שנ' אחרונות של סצנה (לא האחרונה) מתעמעמות לסצנה הבאה
    return im

frames_total = sum(int(round(s[0] * FPS)) for s in scenes)
if a.preview:
    for t in a.preview:
        acc = 0
        for si, s in enumerate(scenes):
            if t < acc + s[0]: render(si, t - acc).save(a.out.replace('.mp4', f'_{t:05.1f}.png')); break
            acc += s[0]
    sys.exit()

dur_total = frames_total / FPS
track = os.path.join(a.music, f"{int(spec.get('track', 1)):02d}.mp3")
cmd = ['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
       '-ss', str(spec.get('music_start', 0)), '-i', track,
       '-filter_complex', f'[1:a]atrim=0:{dur_total:.3f},afade=t=in:d=0.6,afade=t=out:st={dur_total - 1.6:.3f}:d=1.6,volume=0.9[a]',
       '-map', '0:v', '-map', '[a]', '-c:v', 'libx264', '-preset', 'medium', '-profile:v', 'high', '-crf', '17', '-g', str(FPS), '-bf', '0',
       '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-ar', '44100', '-movflags', '+faststart', '-shortest', a.out]
p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
prev = None
for si, s in enumerate(scenes):
    n = int(round(s[0] * FPS))
    for k in range(n):
        im = render(si, k / FPS)
        if si + 1 < len(scenes) and k >= n - 8:  # מעבר רך לסצנה הבאה
            nxt = render(si + 1, 0.0)
            im = Image.blend(im, nxt, (k - (n - 8) + 1) / 9)
        p.stdin.write(im.tobytes())
p.stdin.close(); p.wait()
print(a.out, f'{dur_total:.1f}s')
