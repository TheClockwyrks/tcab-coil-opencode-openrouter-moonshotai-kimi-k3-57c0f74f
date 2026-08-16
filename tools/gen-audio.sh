#!/usr/bin/env bash
# gen-audio.sh — one-time audio production for Coil.
#
# Produces the committed sound effects and music bed under assets/audio/ using
# the `sfx-synth`, `sfx-sample`, and `music` tools. This is a production
# script, NOT part of the build: `npm run build` only bundles the committed
# WAVs and never invokes these tools.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/assets/audio"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

mkdir -p "$OUT"
cd "$WORK"

synth_cfg() { # $1 = wav name, $2 = max ms
  cat > sfx-synth.config.json <<EOF
{
  "sample_rate": 44100,
  "channels": "stereo",
  "max_duration_ms": $2,
  "seed": 20260816,
  "actions": "$WORK/synth-actions.json",
  "preview": "$WORK/synth-preview.png",
  "wav": "$OUT/$1"
}
EOF
}

sample_cfg() { # $1 = wav name, $2 = max ms
  cat > sfx-sample.config.json <<EOF
{
  "sample_rate": 44100,
  "channels": "stereo",
  "max_duration_ms": $2,
  "seed": 20260816,
  "sample_pack": "/opt/sample-packs/pack",
  "actions": "$WORK/sample-actions.json",
  "preview": "$WORK/sample-preview.png",
  "wav": "$OUT/$1"
}
EOF
}

# ---------------------------------------------------------------------------
# eat.wav — short bright blip when a pellet is eaten (~220 ms).
# ---------------------------------------------------------------------------
synth_cfg eat.wav 800
sfx-synth init
sfx-synth add-voice --name body --wave square --freq 620 --gain -7 --dur 150
sfx-synth set-pitch --voice body --slide-to 940 --over 90
sfx-synth set-envelope --voice body --env pluck
sfx-synth add-voice --name top --wave sine --freq 1240 --gain -13 --dur 120
sfx-synth set-pitch --voice top --slide-to 1860 --over 80
sfx-synth set-envelope --voice top --env pluck
sfx-synth add-voice --name snap --wave noise --gain -20 --dur 28
sfx-synth set-envelope --voice snap --env pluck
sfx-synth add-filter --voice snap --type highpass --cutoff 3000
sfx-synth render

# ---------------------------------------------------------------------------
# combo-up.wav — brighter rising arpeggio when the multiplier rises (~360 ms).
# ---------------------------------------------------------------------------
synth_cfg combo-up.wav 900
sfx-synth init
# A5 -> C#6 -> E6 -> A6 staircase, square + sine shimmer
sfx-synth add-voice --name n1 --wave square --freq 880 --gain -9 --dur 90 --start 0
sfx-synth set-envelope --voice n1 --env pluck
sfx-synth add-voice --name n2 --wave square --freq 1108.73 --gain -9 --dur 90 --start 70
sfx-synth set-envelope --voice n2 --env pluck
sfx-synth add-voice --name n3 --wave square --freq 1318.51 --gain -9 --dur 110 --start 140
sfx-synth set-envelope --voice n3 --env pluck
sfx-synth add-voice --name n4 --wave square --freq 1760 --gain -10 --dur 160 --start 210
sfx-synth set-envelope --voice n4 --env pluck
sfx-synth add-voice --name shimmer --wave sine --freq 2637 --gain -16 --dur 200 --start 140
sfx-synth set-pitch --voice shimmer --slide-to 3520 --over 160
sfx-synth set-envelope --voice shimmer --env pluck
sfx-synth add-voice --name sparkle --wave noise --gain -22 --dur 120 --start 180
sfx-synth set-envelope --voice sparkle --env pluck
sfx-synth add-filter --voice sparkle --type highpass --cutoff 5000
sfx-synth add-reverb --size 0.35 --mix 0.18
sfx-synth render

# ---------------------------------------------------------------------------
# death.wav — distinct down-sweep + impact when the snake dies (~1 s).
# ---------------------------------------------------------------------------
sample_cfg death.wav 1600
sfx-sample init
sfx-sample add-sample --name zap_electric --t 0 --gain -6
sfx-sample add-sample --name boom_low_kick --t 70 --gain -9 --pitch -5
sfx-sample add-voice --name drop --wave saw --freq 320 --gain -9 --dur 620 --start 20
sfx-sample set-pitch --voice drop --slide-to 52 --over 560
sfx-sample set-envelope --voice drop --attack 4 --decay 560 --sustain 0 --release 60
sfx-sample add-filter --voice drop --type lowpass --cutoff 2400 --sweep-to 240
sfx-sample add-voice --name hiss --wave noise --gain -17 --dur 480 --start 30
sfx-sample set-envelope --voice hiss --env linear
sfx-sample add-filter --voice hiss --type lowpass --cutoff 5200 --sweep-to 500
sfx-sample add-reverb --size 0.5 --mix 0.22
sfx-sample render

# ---------------------------------------------------------------------------
# music-loop.wav — low-key looping background bed (8 bars @ 84 BPM, 4/4).
# ---------------------------------------------------------------------------
cat > music.config.json <<EOF
{
  "sample_rate": 44100,
  "channels": "stereo",
  "max_duration_ms": 26000,
  "seed": 20260816,
  "instrument_bank": "/opt/instrument-banks/gm-lite",
  "actions": "$WORK/music-actions.json",
  "preview": "$WORK/music-preview.png",
  "wav": "$OUT/music-loop.wav",
  "mid": "$OUT/music-loop.mid"
}
EOF
music init
music set-tempo --bpm 84
music set-time-signature --num 4 --den 4

music define-track --name pad --instrument synth_pad
music set-track-fx --track pad --gain -8 --reverb 0.35 --env swell
music define-track --name bass --instrument bass_electric
music set-track-fx --track bass --gain -7 --env gate
music define-track --name melody --instrument music_box
music set-track-fx --track melody --gain -10 --reverb 0.45 --env pluck
music define-track --name hat --instrument drum_hat_closed
music set-track-fx --track hat --gain -23
music define-track --name kick --instrument drum_kick
music set-track-fx --track kick --gain -14

# Chord loop: Am, F, C, G, Am, F, C, E  (one chord per bar, 8 bars)
# Bar 1: Am
music add-note --track pad --pitch A2 --t 0 --dur 4 --velocity 70
music add-note --track pad --pitch C3 --t 0 --dur 4 --velocity 66
music add-note --track pad --pitch E3 --t 0 --dur 4 --velocity 66
# Bar 2: F
music add-note --track pad --pitch F2 --t 4 --dur 4 --velocity 70
music add-note --track pad --pitch A2 --t 4 --dur 4 --velocity 66
music add-note --track pad --pitch C3 --t 4 --dur 4 --velocity 66
# Bar 3: C
music add-note --track pad --pitch C3 --t 8 --dur 4 --velocity 70
music add-note --track pad --pitch E3 --t 8 --dur 4 --velocity 66
music add-note --track pad --pitch G3 --t 8 --dur 4 --velocity 66
# Bar 4: G
music add-note --track pad --pitch G2 --t 12 --dur 4 --velocity 70
music add-note --track pad --pitch B2 --t 12 --dur 4 --velocity 66
music add-note --track pad --pitch D3 --t 12 --dur 4 --velocity 66
# Bar 5: Am
music add-note --track pad --pitch A2 --t 16 --dur 4 --velocity 70
music add-note --track pad --pitch C3 --t 16 --dur 4 --velocity 66
music add-note --track pad --pitch E3 --t 16 --dur 4 --velocity 66
# Bar 6: F
music add-note --track pad --pitch F2 --t 20 --dur 4 --velocity 70
music add-note --track pad --pitch A2 --t 20 --dur 4 --velocity 66
music add-note --track pad --pitch C3 --t 20 --dur 4 --velocity 66
# Bar 7: C
music add-note --track pad --pitch C3 --t 24 --dur 4 --velocity 70
music add-note --track pad --pitch E3 --t 24 --dur 4 --velocity 66
music add-note --track pad --pitch G3 --t 24 --dur 4 --velocity 66
# Bar 8: E (tension back to Am)
music add-note --track pad --pitch E2 --t 28 --dur 4 --velocity 70
music add-note --track pad --pitch G#2 --t 28 --dur 4 --velocity 66
music add-note --track pad --pitch B2 --t 28 --dur 4 --velocity 66

# Bass: root on 1 and 3, fifth pickup on 3.5 of bars 4 and 8
for bar in 0 1 2 3 4 5 6 7; do
  case $bar in
    0|4) R=A1; F=E2 ;;
    1|5) R=F1; F=C2 ;;
    2|6) R=C2; F=G2 ;;
    3)   R=G1; F=D2 ;;
    7)   R=E2; F=B2 ;;
  esac
  t0=$((bar*4))
  music add-note --track bass --pitch $R --t $t0 --dur 1.5 --velocity 78
  music add-note --track bass --pitch $R --t $((t0+2)) --dur 1 --velocity 72
  if [ "$bar" = "3" ] || [ "$bar" = "7" ]; then
    music add-note --track bass --pitch $F --t $((t0+3)) --dur 0.5 --velocity 68
  fi
done

# Melody: sparse music-box motif (A minor pentatonic), bars 3-4 and 7-8
music add-note --track melody --pitch A4 --t 8 --dur 0.5 --velocity 64
music add-note --track melody --pitch C5 --t 8.75 --dur 0.5 --velocity 60
music add-note --track melody --pitch E5 --t 9.5 --dur 1 --velocity 64
music add-note --track melody --pitch D5 --t 11 --dur 0.5 --velocity 58
music add-note --track melody --pitch B4 --t 11.5 --dur 0.5 --velocity 58
music add-note --track melody --pitch G4 --t 12 --dur 1.5 --velocity 60
music add-note --track melody --pitch E5 --t 24 --dur 0.5 --velocity 64
music add-note --track melody --pitch G5 --t 24.75 --dur 0.5 --velocity 60
music add-note --track melody --pitch A5 --t 25.5 --dur 1 --velocity 64
music add-note --track melody --pitch G5 --t 27 --dur 0.5 --velocity 58
music add-note --track melody --pitch E5 --t 27.5 --dur 0.5 --velocity 58
music add-note --track melody --pitch D5 --t 28 --dur 1.5 --velocity 60
music add-note --track melody --pitch B4 --t 30 --dur 1 --velocity 56

# Hats: straight 8ths, very low
for bar in 0 1 2 3 4 5 6 7; do
  for e in 0 1 2 3 4 5 6 7; do
    t=$(python3 -c "print($bar*4 + $e*0.5)")
    music add-note --track hat --pitch 60 --t $t --dur 0.25 --velocity 40
  done
done

# Kick: beats 1 and 3
for bar in 0 1 2 3 4 5 6 7; do
  music add-note --track kick --pitch 60 --t $((bar*4)) --dur 0.25 --velocity 66
  music add-note --track kick --pitch 60 --t $((bar*4+2)) --dur 0.25 --velocity 60
done

music render

echo "audio written to $OUT"
