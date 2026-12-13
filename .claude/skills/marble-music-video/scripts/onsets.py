#!/usr/bin/env python3
"""Detect note/beat onsets in an audio file (numpy only, ffmpeg for decoding).

Each onset becomes one marble hit on a glowing plate.

Usage:
  python3 onsets.py song.mp3 -o onsets.json [--min-gap 0.22] [--sensitivity 1.0]
                    [--start 0] [--end 0] [--band low|mid|high|full]
Output JSON: {"duration": float, "onsets": [t0, t1, ...]}
"""
import argparse, json, subprocess, sys
import numpy as np

SR = 22050


def decode(path):
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
        check=True, stdout=subprocess.PIPE).stdout
    return np.frombuffer(raw, dtype=np.float32)


def onset_envelope(x, n_fft=1024, hop=256, band="full"):
    win = np.hanning(n_fft).astype(np.float32)
    n_frames = 1 + max(0, (len(x) - n_fft) // hop)
    frames = np.lib.stride_tricks.as_strided(
        x, shape=(n_frames, n_fft), strides=(x.strides[0] * hop, x.strides[0]))
    spec = np.abs(np.fft.rfft(frames * win, axis=1))
    freqs = np.fft.rfftfreq(n_fft, 1 / SR)
    lo, hi = {"low": (30, 250), "mid": (250, 2500), "high": (2500, 10000), "full": (30, 10000)}[band]
    spec = spec[:, (freqs >= lo) & (freqs <= hi)]
    logs = np.log1p(100 * spec)
    flux = np.maximum(0, np.diff(logs, axis=0)).sum(axis=1)
    flux = np.concatenate([[0], flux])
    k = np.array([0.25, 0.5, 0.25])
    flux = np.convolve(flux, k, mode="same")
    return flux, hop / SR


def pick_peaks(env, dt, min_gap, sensitivity):
    n = len(env)
    w = max(1, int(0.5 / dt))
    pad = np.pad(env, (w, w), mode="edge")
    med = np.array([np.median(pad[i:i + 2 * w + 1]) for i in range(n)])
    thr = med + (env.std() * 0.35) / max(sensitivity, 1e-3)
    peaks = [i for i in range(1, n - 1)
             if env[i] > thr[i] and env[i] >= env[i - 1] and env[i] >= env[i + 1]]
    out, last = [], -1e9
    # greedy in time, keep stronger peak inside min_gap
    for i in peaks:
        t = i * dt
        if t - last >= min_gap:
            out.append([t, env[i]])
            last = t
        elif env[i] > out[-1][1]:
            out[-1] = [t, env[i]]
            last = t
    return [round(t, 4) for t, _ in out]


def refine(x, ts, back=0.04, fwd=0.07):
    """Move every onset to the sharpest energy rise (the audible attack) at ~3 ms precision.
    The STFT flux is ~25-45 ms early (window latency); this removes that bias."""
    h = 64
    e = np.sqrt(np.convolve(x.astype(np.float64) ** 2, np.ones(h) / h, "valid")[::h])
    rise = np.diff(np.log(e + 1e-4))
    dt = h / SR
    out = []
    for t in ts:
        a, b = max(0, int((t - back) / dt)), min(len(rise), int((t + fwd) / dt))
        if b - a < 3:
            out.append(t); continue
        j = a + int(np.argmax(rise[a:b]))
        out.append(round((j + 1) * dt, 4))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("audio")
    ap.add_argument("-o", "--out", default="onsets.json")
    ap.add_argument("--min-gap", type=float, default=0.22, help="seconds between hits (min)")
    ap.add_argument("--sensitivity", type=float, default=1.0, help=">1 = more hits")
    ap.add_argument("--band", default="full", choices=["low", "mid", "high", "full"])
    ap.add_argument("--start", type=float, default=0.0, help="ignore onsets before")
    ap.add_argument("--end", type=float, default=0.0, help="ignore onsets after (0 = none)")
    ap.add_argument("--offset", type=float, default=0.0,
                    help="shift all hits (s); + = later. Use to fine-tune sync by ear")
    a = ap.parse_args()
    x = decode(a.audio)
    dur = len(x) / SR
    env, dt = onset_envelope(x, band=a.band)
    ts = pick_peaks(env, dt, a.min_gap, a.sensitivity)
    ts = refine(x, ts)
    if a.offset:
        ts = [round(t + a.offset, 4) for t in ts]
    ts = [t for t in ts if t >= a.start and (a.end <= 0 or t <= a.end)]
    json.dump({"duration": round(dur, 4), "onsets": ts}, open(a.out, "w"), indent=1)
    gaps = np.diff(ts) if len(ts) > 1 else np.array([0])
    print(f"{len(ts)} onsets in {dur:.2f}s  (median gap {np.median(gaps):.3f}s) -> {a.out}",
          file=sys.stderr)


if __name__ == "__main__":
    main()
