#!/bin/sh
# procesar.sh entrada.wav salida.mp3 [tono]
# tono: 0.885 baja dos semitonos (por defecto); 1 lo deja igual (risas).
# Aspereza de garganta, compresión de grito y volumen parejo.
TONO=${3:-0.885}
TEMPO=$(awk "BEGIN{print 1.027/$TONO}")
ffmpeg -v error -y -i "$1" -af "\
silenceremove=start_periods=1:start_threshold=-42dB,areverse,silenceremove=start_periods=1:start_threshold=-42dB,areverse,\
aresample=44100,asetrate=44100*$TONO,aresample=44100,atempo=$TEMPO,\
highpass=f=70,equalizer=f=150:t=q:w=1:g=4,equalizer=f=2700:t=q:w=1:g=3.5,\
tremolo=f=62:d=0.16,volume=6dB,asoftclip=type=tanh,\
acompressor=threshold=-20dB:ratio=4:attack=4:release=90:makeup=2,\
loudnorm=I=-14:TP=-1.5:LRA=7,aresample=44100,apad=pad_dur=0.05" -ac 1 -f wav - | ffmpeg -v error -y -i - -b:a 64k -map_metadata -1 "$2"
