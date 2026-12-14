# מכניס רילסים בנויים לסטודיו כטיוטה (reel-ingest.yml). קלט: reel-ingest.json
# {"items": [{"branch": "reel-job/...", "name": "r2910_mini", "hook", "caption", "topic", "scheduled_at"}]}
# לכל אחד: מוריד את ה-mp4 וה-check מהענף, בודק שוב (check.py), מעלה לאחסון ויוצר טיוטה. רק PASS נכנס.
import json, os, subprocess, sys, urllib.request
site = os.environ.get('SITE', 'https://www.shirandimor.com')
here = os.path.dirname(os.path.abspath(__file__))
tok = json.loads(urllib.request.urlopen(urllib.request.Request(f"{os.environ['ACTIONS_ID_TOKEN_REQUEST_URL']}&audience=shirandimor.com", headers={'Authorization': f"bearer {os.environ['ACTIONS_ID_TOKEN_REQUEST_TOKEN']}"})).read())['value']
def api(body):
    req = urllib.request.Request(f'{site}/api/internal/reel-ingest', data=json.dumps(body, ensure_ascii=False).encode(), method='POST', headers={'Content-Type': 'application/json', 'Authorization': f'Bearer {tok}'})
    try:
        return json.loads(urllib.request.urlopen(req).read())
    except urllib.error.HTTPError as e:
        return {'error': e.code, 'body': e.read().decode()[:300]}
out = []
for it in json.load(open('reel-ingest.json'))['items']:
    name = it['name']
    try:
        subprocess.run(['git', 'fetch', '-q', 'origin', f"+refs/heads/{it['branch']}:refs/remotes/origin/{it['branch']}"], check=True)
        with open('v.mp4', 'wb') as f:
            subprocess.run(['git', 'show', f"origin/{it['branch']}:reels-out/{name}.mp4"], stdout=f, check=True)
        old = json.loads(subprocess.run(['git', 'show', f"origin/{it['branch']}:reels-out/{name}.check.json"], capture_output=True, text=True, check=True).stdout)
        flags = ['--screen'] if it.get('layout') == 'chart' else []
        chk = json.loads(subprocess.run([sys.executable, f'{here}/check.py', 'v.mp4'] + flags, capture_output=True, text=True).stdout.strip().splitlines()[-1])
        row = {'name': name, 'pass': chk['pass'], 'fails': chk['fails']}
        if chk['pass']:
            u = api({'slug': name, 'action': 'upload_url'})
            subprocess.run(['curl', '-sSf', '-X', 'PUT', '-H', 'Content-Type: video/mp4', '--data-binary', '@v.mp4', u['signedUrl']], check=True, capture_output=True)
            row['create'] = api({'slug': name, 'action': 'create', 'path': u['path'], 'check': chk, 'hook': it['hook'], 'caption': it['caption'], 'topic': it.get('topic', ''), 'scheduled_at': it['scheduled_at']})
        out.append(row)
    except Exception as e:
        out.append({'name': name, 'error': str(e)[:300]})
    print(json.dumps(out[-1], ensure_ascii=False), flush=True)
os.makedirs('ingest-out', exist_ok=True)
json.dump(out, open('ingest-out/summary.json', 'w'), ensure_ascii=False, indent=1)
