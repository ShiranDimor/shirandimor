# מריץ את תיקון הפתיחה על רילסים מתוזמנים (reel-fix.yml). קלט: reel-fix.json {"ids": [...]}
# לכל רילס: הורדה → motion_open.py → check.py (עם הדגל המתאים) → העלאה לאחסון → עדכון השורה. ושומר דף פריימים לפני/אחרי.
import json, os, subprocess, sys, urllib.request
site = os.environ.get('SITE', 'https://www.shirandimor.com')
here = os.path.dirname(os.path.abspath(__file__))
def _tok():
    # 17.12: טוקן חדש לכל קריאה - טוקן OIDC פג אחרי כמה דקות, ובריצה של עשרות סרטונים הקריאות המאוחרות נכשלו ב-401
    return json.loads(urllib.request.urlopen(urllib.request.Request(f"{os.environ['ACTIONS_ID_TOKEN_REQUEST_URL']}&audience=shirandimor.com", headers={'Authorization': f"bearer {os.environ['ACTIONS_ID_TOKEN_REQUEST_TOKEN']}"})).read())['value']

def api(body):
    tok = _tok()
    req = urllib.request.Request(f'{site}/api/internal/reel-fix', data=json.dumps(body).encode(), method='POST', headers={'Content-Type': 'application/json', 'Authorization': f'Bearer {tok}'})
    return json.loads(urllib.request.urlopen(req).read())

os.makedirs('fix-out', exist_ok=True)
res = []
dry = '--dry' in sys.argv
job = json.load(open('reel-fix.json'))
# 17.12: mode "spec" = רק finalize.py (30fps קבוע, GOP סגור, בלי edit lists, moov בהתחלה) - לסרטונים שנבנו לפני 16.12
mode = job.get('mode', 'open')
def probe(f):
    pr = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,profile,width,height,r_frame_rate,avg_frame_rate,nb_frames,has_b_frames,pix_fmt:format=duration,bit_rate', '-of', 'json', f], capture_output=True, text=True).stdout)
    ts = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'packet=pts_time,duration_time', '-of', 'csv=p=0', '-read_intervals', '%+6', f], capture_output=True, text=True).stdout.split()
    durs = sorted({round(float(x.split(',')[1]), 4) for x in ts if ',' in x and x.split(',')[1] not in ('', 'N/A')})
    elst = b'elst' in open(f, 'rb').read(400000)
    return {'stream': pr.get('streams', [{}])[0], 'format': pr.get('format', {}), 'pkt_durations_first6s': durs[:12], 'edit_list': elst}
for rid in job['ids']:
    try:
        g = api({'id': rid, 'action': 'get'})
        vc = g.get('video_check') or {}
        flags = ['--graphic', '--short'] if vc.get('graphic') else (['--screen'] if vc.get('screen') else [])
        if job.get('cuts'):
            flags = flags + ['--cuts']
        # 17.12: "sources" - קובץ חדש (למשל רילס שנבנה מחדש ב-30fps בענף reel-job) במקום הסרטון הנוכחי של הפוסט
        src_path = (job.get('sources') or {}).get(rid)
        if src_path:
            subprocess.run(['cp', src_path, 'in.mp4'], check=True)
        else:
            subprocess.run(['curl', '-sSfL', '-o', 'in.mp4', g['video_url']], check=True)
        if mode == 'asis':
            # 17.12: בדיקת אבחון - מעלים את הקובץ בדיוק כמו שהוא (בלי finalize ובלי שינוי)
            subprocess.run(['cp', 'in.mp4', 'out.mp4'], check=True)
        elif mode == 'spec':
            subprocess.run([sys.executable, f'{here}/finalize.py', 'in.mp4', 'out.mp4'] + (['--keep-fps'] if job.get('keep_fps') else []), check=True, capture_output=True)
        else:
            subprocess.run([sys.executable, f'{here}/motion_open.py', 'in.mp4', 'out.mp4'], check=True, capture_output=True)
        chk = json.loads(subprocess.run([sys.executable, f'{here}/check.py', 'out.mp4'] + flags, capture_output=True, text=True).stdout.strip().splitlines()[-1])
        chk['file'] = vc.get('file')
        if mode == 'asis':
            chk['pass'] = True; chk['fails'] = []
        elif mode == 'spec' and g.get('content_type') == 'story':
            chk['pass'] = bool(chk.get('spec_ok')); chk['fails'] = chk.get('spec_fails', [])
        before = json.loads(subprocess.run([sys.executable, f'{here}/check.py', 'in.mp4'] + flags, capture_output=True, text=True).stdout.strip().splitlines()[-1])
        for tag, f in (('before', 'in.mp4'), ('after', 'out.mp4')):
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-t', '3', '-i', f, '-vf', 'fps=4,scale=144:-1,tile=12x1', '-frames:v', '1', f'fix-out/{rid[:8]}_{tag}.jpg'], check=True)
        row = {'id': rid, 'mode': mode, 'probe_in': probe('in.mp4'), 'probe_out': probe('out.mp4'), 'check_in': before, 'flags': flags, 'before_still': before.get('still_open'), 'after_still': chk.get('still_open'), 'pass': chk['pass'], 'fails': chk['fails']}
        if not dry:
            u = api({'id': rid, 'action': 'upload_url'})
            subprocess.run(['curl', '-sSf', '-X', 'PUT', '-H', 'Content-Type: video/mp4', '--data-binary', '@out.mp4', u['signedUrl']], check=True, capture_output=True)
            row['finalize'] = api({'id': rid, 'action': 'finalize', 'path': u['path'], 'check': chk})
        res.append(row)
    except Exception as e:
        res.append({'id': rid, 'error': str(e)[:300]})
    print(json.dumps(res[-1], ensure_ascii=False), flush=True)
json.dump(res, open('fix-out/summary.json', 'w'), ensure_ascii=False, indent=1)
