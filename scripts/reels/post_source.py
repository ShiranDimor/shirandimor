# שולח תמלול + פריימים של הקלטה ל-/api/internal/reel-source (אימות OIDC של GitHub). רץ בתוך reel-build.yml.
# שימוש: python3 post_source.py <live_key> <src.mp4> <transcript.json> "<drive title>"
import sys, os, json, base64, subprocess, urllib.request

key, src, tr, title = sys.argv[1:5]
site = os.environ.get('SITE', 'https://www.shirandimor.com')


def probe(e):
    return subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v', '-show_entries', e, '-of', 'csv=p=0', src], capture_output=True, text=True).stdout.strip()


w, h = [int(x) for x in probe('stream=width,height').split(',')[:2]]
fps = eval(probe('stream=r_frame_rate').split('\n')[0])
dur = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', src], capture_output=True, text=True).stdout)
frames = []
for t in (90, max(1, dur * 0.35), max(1, dur * 0.7)):
    jpg = subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(t), '-i', src, '-frames:v', '1', '-vf', 'scale=960:-1', '-q:v', '5', '-f', 'mjpeg', '-'], capture_output=True).stdout
    frames.append({'t': round(t, 1), 'jpg': base64.b64encode(jpg).decode()})

tok = json.loads(urllib.request.urlopen(urllib.request.Request(f"{os.environ['ACTIONS_ID_TOKEN_REQUEST_URL']}&audience=shirandimor.com", headers={'Authorization': f"bearer {os.environ['ACTIONS_ID_TOKEN_REQUEST_TOKEN']}"})).read())['value']
body = json.dumps({'live_key': key, 'drive_title': title, 'duration': round(dur, 1), 'fps': round(fps, 3), 'width': w, 'height': h,
                   'transcript': json.load(open(tr)), 'frames': frames}, ensure_ascii=False).encode()
req = urllib.request.Request(f'{site}/api/internal/reel-source', data=body, method='POST', headers={'Content-Type': 'application/json', 'Authorization': f'Bearer {tok}'})
print(urllib.request.urlopen(req).read().decode())
