import subprocess, numpy as np, json, sys
from faster_whisper import WhisperModel
m=WhisperModel('ivrit-ai/whisper-large-v3-turbo-ct2', device='cpu', compute_type='int8', cpu_threads=4)
out={}
for f in sys.argv[1:]:
    d=float(subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',f],capture_output=True,text=True).stdout)
    a=subprocess.run(['ffmpeg','-v','error','-i',f,'-f','s16le','-ac','1','-ar','16000','-'],capture_output=True).stdout
    x=np.frombuffer(a,np.int16).astype(np.float32)/32768
    segs,_=m.transcribe(x,language='he',beam_size=1,word_timestamps=True)
    segs=list(segs)
    words=[w for s in segs for w in (s.words or [])]
    last=words[-1].end if words else 0
    txt=' '.join(s.text.strip() for s in segs)
    out[f]=dict(dur=round(d,1), last_word_end=round(last,2), gap=round(d-last,2), tail=txt[-160:])
    print(f.split('/')[-1], out[f], flush=True)
json.dump(out,open('/tmp/claude-0/stut/tails.json','w'),ensure_ascii=False,indent=1)
