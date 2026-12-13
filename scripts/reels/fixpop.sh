#!/bin/bash
# fixpop.sh IN OUT T  - holds the frame at time T for 0..T (no pop-in at the start), audio untouched
set -e
IN="$1"; OUT="$2"; T="$3"
ffmpeg -v error -y -i "$IN" -filter_complex "[0:v]split[a][b];[a]trim=start=${T},setpts=PTS-STARTPTS[rest];[b]trim=start=${T}:duration=0.04,setpts=PTS-STARTPTS,loop=loop=200:size=1:start=0,trim=duration=${T},setpts=PTS-STARTPTS[hold];[hold][rest]concat=n=2:v=1:a=0,fps=30,format=yuv420p[v]" -map "[v]" -map 0:a -c:a copy -c:v libx264 -crf 18 -preset veryfast -movflags +faststart "$OUT.tmp.mp4"
mv "$OUT.tmp.mp4" "$OUT"
