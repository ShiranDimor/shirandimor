B=https://vpkujbccfqevylsdpbyh.supabase.co/storage/v1/object/public/marketing-media/reels
mkdir -p sheets
for id in cf9108a8-d0f2-4c94-8d8f-b1ce9b52b3d4 1a97cbca-9901-4340-8789-e8c8c838f5ad; do
 curl -sSfL -o v.mp4 "$B/$id.mp4" || { echo fail $id; continue; }
 echo "== $id $(ffprobe -v error -select_streams v -show_entries stream=r_frame_rate,nb_frames -of csv=p=0 v.mp4)"
 python3 - <<'PY'
import subprocess, numpy as np
raw=subprocess.run(['ffmpeg','-v','error','-t','10','-i','v.mp4','-vf','crop=1080:420:0:880,scale=216:84,format=gray','-f','rawvideo','-'],capture_output=True).stdout
a=np.frombuffer(raw,np.uint8).reshape(-1,84,216).astype(np.float32)
fps=float(eval(subprocess.run(['ffprobe','-v','error','-select_streams','v','-show_entries','stream=r_frame_rate','-of','csv=p=0','v.mp4'],capture_output=True,text=True).stdout.strip()))
d=[np.abs(a[i]-a[i-1]).mean() for i in range(1,len(a))]
s=''.join('0' if x<0.3 else '1' for x in d)
print('cam motion string first 10s (0=same frame):'); print(s)
runs=[]; i=0
while i<len(s):
    if s[i]=='0':
        j=i
        while j<len(s) and s[j]=='0': j+=1
        if j-i>=3: runs.append((round((i+1)/fps,2), round((j-i)/fps,2)))
        i=j
    else: i+=1
print('frozen runs >=3 frames (t,len):', runs)
PY
done
