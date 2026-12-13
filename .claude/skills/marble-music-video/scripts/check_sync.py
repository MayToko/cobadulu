#!/usr/bin/env python3
"""Check audio/visual sync: for every plate hit in scene.json, find the nearest sharp
audio attack in the final video and report the lag (ms). + = sound comes AFTER the hit.
usage: check_sync.py scene.json final.mp4
Target: |median| <= 15 ms and most hits within +-35 ms."""
import json, subprocess, sys
import numpy as np

SR, H = 24000, 72  # 3 ms envelope


def main():
    scene, video = sys.argv[1:3]
    hits = [p["t"] for p in json.load(open(scene))["plates"]]
    x = np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", video, "-ac", "1", "-ar", str(SR),
                                      "-f", "f32le", "-"], check=True, stdout=subprocess.PIPE).stdout, np.float32)
    e = np.sqrt(np.convolve(x.astype(np.float64) ** 2, np.ones(H) / H, "valid")[::H])
    rise = np.diff(np.log(e + 1e-4))
    dt = H / SR
    lags = []
    for t in hits:
        i = int(round(t / dt)); a, b = max(0, i - 25), min(len(rise), i + 25)
        if b > a:
            lags.append(((a + int(np.argmax(rise[a:b])) + 1) * dt - t) * 1000)
    lags = np.array(lags)
    ok = np.mean(np.abs(lags) <= 35) * 100
    print(f"{len(lags)} hits | median lag {np.median(lags):+.0f} ms | within +-35 ms: {ok:.0f}%")
    if abs(np.median(lags)) > 15:
        print(f"suggest: re-run with --offset {np.median(lags) / 1000:+.3f}")


if __name__ == "__main__":
    main()
