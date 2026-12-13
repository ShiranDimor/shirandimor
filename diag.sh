B=https://vpkujbccfqevylsdpbyh.supabase.co/storage/v1/object/public/marketing-media/reels
for id in e3b59d10-dd08-4c6d-b1c6-02aa5c46e944 40c860fe-3b63-445b-9cc8-0d56e6ef5725 1a97cbca-9901-4340-8789-e8c8c838f5ad 4229cc44-9df9-4c81-9cb4-8dbd2c128c81 c8e50cfe-7410-431b-ae27-6e7c926b5558; do
  curl -sSfL -o v.mp4 "$B/$id.mp4" || { echo "FAIL $id"; continue; }
  echo "===== $id $(stat -c %s v.mp4)"
  ffprobe -v error -show_entries stream=index,codec_name,profile,width,height,r_frame_rate,avg_frame_rate,start_time,duration,nb_frames,has_b_frames,sample_rate,channels,bit_rate:format=duration,start_time -of compact v.mp4
  echo "-- elst:"; ffprobe -v trace v.mp4 2>&1 | grep -iE "elst|edit list|track\[|duration=.*time=" | head -12
  echo "-- atoms order:"; ffprobe -v trace v.mp4 2>&1 | grep -oE "type:'(moov|mdat|ftyp)'" | head -4 | tr '\n' ' '; echo
  echo "-- first video packets:"; ffprobe -v error -select_streams v -show_entries packet=pts_time,dts_time,duration_time,flags -of csv=p=0 -read_intervals "%+1.5" v.mp4 | head -40 | tr '\n' ' '; echo
  echo "-- first audio packets:"; ffprobe -v error -select_streams a -show_entries packet=pts_time,duration_time -of csv=p=0 -read_intervals "%+0.2" v.mp4 | head -6 | tr '\n' ' '; echo
  echo "-- keyframes first 6s:"; ffprobe -v error -select_streams v -skip_frame nokey -show_entries frame=pts_time -of csv=p=0 -read_intervals "%+6" v.mp4 | tr '\n' ' '; echo
  echo "-- frame md5 first 2.5s (dup runs):"; ffmpeg -v error -t 2.5 -i v.mp4 -map 0:v -f framemd5 - | grep -v '^#' | awk -F, '{print $6}' | uniq -c | awk '{printf "%s ", $1}'; echo
  echo "-- per-frame mean diff first 60:"; ffmpeg -v error -t 2.5 -i v.mp4 -vf "scale=180:320,signalstats,metadata=print:key=lavfi.signalstats.YDIF" -f null - 2>&1 | grep -oE "YDIF=[0-9.]+" | cut -d= -f2 | awk '{printf "%.1f ", $1}'; echo
done
