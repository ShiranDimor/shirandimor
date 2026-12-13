# מריץ את תיקון הפתיחה על רילסים מתוזמנים (reel-fix.yml). קלט: reel-fix.json {"ids": [...]}
# לכל רילס: הורדה → motion_open.py → check.py (עם הדגל המתאים) → העלאה לאחסון → עדכון השורה. ושומר דף פריימים לפני/אחרי.
import json, os, subprocess, sys, urllib.request
site = os.environ.get('SITE', 'https://www.shirandimor.com')
here = os.path.dirname(os.path.abspath(__file__))
tok = json.loads(urllib.request.urlopen(urllib.request.Request(f"{os.environ['ACTIONS_ID_TOKEN_REQUEST_URL']}&audience=shirandimor.com", headers={'Authorization': f"bearer {os.environ['ACTIONS_ID_TOKEN_REQUEST_TOKEN']}"})).read())['value']

def api(body):
    req = urllib.request.Request(f'{site}/api/internal/reel-fix', data=json.dumps(body).encode(), method='POST', headers={'Content-Type': 'application/json', 'Authorization': f'Bearer {tok}'})
    return json.loads(urllib.request.urlopen(req).read())

os.makedirs('fix-out', exist_ok=True)
res = []
dry = '--dry' in sys.argv
for rid in json.load(open('reel-fix.json'))['ids']:
    try:
        g = api({'id': rid, 'action': 'get'})
        vc = g.get('video_check') or {}
        flags = ['--graphic', '--short'] if vc.get('graphic') else (['--screen'] if vc.get('screen') else [])
        subprocess.run(['curl', '-sSfL', '-o', 'in.mp4', g['video_url']], check=True)
        subprocess.run([sys.executable, f'{here}/motion_open.py', 'in.mp4', 'out.mp4'], check=True, capture_output=True)
        chk = json.loads(subprocess.run([sys.executable, f'{here}/check.py', 'out.mp4'] + flags, capture_output=True, text=True).stdout.strip().splitlines()[-1])
        chk['file'] = vc.get('file')
        before = json.loads(subprocess.run([sys.executable, f'{here}/check.py', 'in.mp4'] + flags, capture_output=True, text=True).stdout.strip().splitlines()[-1])
        for tag, f in (('before', 'in.mp4'), ('after', 'out.mp4')):
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-t', '3', '-i', f, '-vf', 'fps=4,scale=144:-1,tile=12x1', '-frames:v', '1', f'fix-out/{rid[:8]}_{tag}.jpg'], check=True)
        row = {'id': rid, 'flags': flags, 'before_still': before.get('still_open'), 'after_still': chk.get('still_open'), 'pass': chk['pass'], 'fails': chk['fails']}
        if not dry:
            u = api({'id': rid, 'action': 'upload_url'})
            subprocess.run(['curl', '-sSf', '-X', 'PUT', '-H', 'Content-Type: video/mp4', '--data-binary', '@out.mp4', u['signedUrl']], check=True, capture_output=True)
            row['finalize'] = api({'id': rid, 'action': 'finalize', 'path': u['path'], 'check': chk})
        res.append(row)
    except Exception as e:
        res.append({'id': rid, 'error': str(e)[:300]})
    print(json.dumps(res[-1], ensure_ascii=False), flush=True)
json.dump(res, open('fix-out/summary.json', 'w'), ensure_ascii=False, indent=1)
