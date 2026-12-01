# עריכה בסיסית להקלטת לייב לפני העלאה לספרייה: חותכים את ההמתנה בהתחלה (לפני שמתחילים לדבר) ואת
# השקט בסוף, ומנרמלים את עוצמת הקול. הווידאו עצמו לא מקודד מחדש (בלי איבוד איכות, ומהיר).
import re, subprocess, sys
src, out = sys.argv[1], sys.argv[2]
dur = float(subprocess.check_output(['ffprobe', '-v', '0', '-show_entries', 'format=duration', '-of', 'csv=p=0', src]).decode().strip())
log = subprocess.run(['ffmpeg', '-hide_banner', '-i', src, '-vn', '-af', 'silencedetect=noise=-42dB:d=15', '-f', 'null', '-'], capture_output=True, text=True).stderr
starts = [float(x) for x in re.findall(r'silence_start: ([\d.]+)', log)]
ends = [float(x) for x in re.findall(r'silence_end: ([\d.]+)', log)]
start, end = 0.0, dur
if starts and starts[0] < 2 and ends:
    start = max(0.0, ends[0] - 2)          # שקט מההתחלה - מתחילים 2 שניות לפני הדיבור הראשון
if len(starts) > len(ends):                  # שקט שנמשך עד הסוף
    end = min(dur, starts[-1] + 2)
elif starts and ends and ends[-1] > dur - 1.5:
    end = min(dur, starts[-1] + 2)
if end - start < 60:
    start, end = 0.0, dur
print(f'trim {start:.1f} -> {end:.1f} of {dur:.1f}', flush=True)
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{start:.2f}', '-i', src, '-t', f'{end - start:.2f}',
                '-map', '0:v:0', '-map', '0:a:0', '-c:v', 'copy', '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11',
                '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-movflags', '+faststart', out], check=True)
open('duration_minutes', 'w').write(str(round((end - start) / 60)))
