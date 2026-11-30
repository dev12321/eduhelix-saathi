#!/bin/bash
set -e
C=cap/out; A=film/assets/audio
n() { ffmpeg -loglevel error -y $2 -i "$1" -af "loudnorm=I=-16:TP=-1.5:LRA=11" -ar 48000 -ac 2 -c:a aac -b:a 192k "$3"; }
n $C/wide/tts-02.mp3 "" $A/s02.m4a.tmp.m4a; ffmpeg -loglevel error -y -i $A/s02.m4a.tmp.m4a -t 9.1 -c copy $A/s02.m4a
n $C/wide/tts-03.mp3 "" $A/t.m4a; ffmpeg -loglevel error -y -i $A/t.m4a -t 12.7 -c copy $A/s03.m4a
n $C/wide/tts-04.mp3 "" $A/t.m4a; ffmpeg -loglevel error -y -i $A/t.m4a -t 7.8 -c copy $A/s04.m4a
n $C/wide/tts-06.mp3 "" $A/t.m4a; ffmpeg -loglevel error -y -ss 13.2 -i $A/t.m4a -t 5.9 -c copy $A/s06.m4a
n $C/ta/tts-02.mp3 "" $A/t.m4a; ffmpeg -loglevel error -y -i $A/t.m4a -t 6.3 -c copy $A/sta.m4a
rm -f $A/t.m4a $A/s02.m4a.tmp.m4a
for f in voice/lines/n*.mp3; do b=$(basename $f .mp3); n $f "" $A/$b.m4a; done
