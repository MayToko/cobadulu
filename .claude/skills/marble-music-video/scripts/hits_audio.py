#!/usr/bin/env python3
"""Mix a soft glass/wood 'tick' at every plate hit (optional, --hit-sound).
usage: hits_audio.py scene.json in.wav out.wav [--gain 0.35]"""
import json, subprocess, sys, wave
import numpy as np

SR = 44100


def main():
    scene, src, dst = sys.argv[1:4]
    gain = float(sys.argv[sys.argv.index("--gain") + 1]) if "--gain" in sys.argv else 0.35
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", src, "-ac", "2", "-ar", str(SR), "-f", "s16le", "-"],
                         check=True, stdout=subprocess.PIPE).stdout
    x = np.frombuffer(raw, np.int16).reshape(-1, 2).astype(np.float32) / 32768
    n = int(0.25 * SR); t = np.arange(n) / SR
    tick = (np.sin(2 * np.pi * 2350 * t) * 0.6 + np.sin(2 * np.pi * 3720 * t) * 0.4) * np.exp(-t * 38)
    for p in json.load(open(scene))["plates"]:
        i = int(p["t"] * SR)
        j = min(len(x), i + n)
        if i < len(x):
            x[i:j] += (tick[: j - i] * gain)[:, None]
    x = np.clip(x, -1, 1)
    with wave.open(dst, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((x * 32767).astype(np.int16).tobytes())


if __name__ == "__main__":
    main()
