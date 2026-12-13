#!/usr/bin/env python3
"""Plan the marble's path so it hits one plate exactly on every onset.

Timeline (same structure as the reference video):
  1. INTRO  : marble rolls down a zig-zag blue wire rail (switchbacks), then drops.
  2. MUSIC  : marble falls and bounces from plate to plate, one plate per onset.
              Long gaps between onsets (> --rail-gap) become short rail rides.
  3. OUTRO  : after the last hit the marble lands on a rail and rolls into a red tube.

Physics: between two contacts the marble flies a true ballistic arc under gravity.
Each plate is oriented with its normal = normalize(v_out - v_in), i.e. a real
reflection, so every bounce looks physically right.

Usage:
  python3 plan.py onsets.json -o scene.json [--intro 6.5] [--seed 7] [--rail-gap 1.6]
                  [--watermark @NAME] [--overlay-dir frames/ --overlay-fps 30
                   --overlay-start 0 --overlay-end 7]
"""
import argparse, json, math, random

G = 28.0          # gravity (scene units / s^2) - strong so every bounce reads clearly
BOUNCE_UP = 2.0   # min upward speed after each hit (clear 'tok' reversal on the beat)
R = 0.27          # marble radius
PLATE_T = 0.12    # plate thickness
MIN_NY = 0.85     # plates tilt at most ~32 deg from horizontal
ROLL_SPEED = 3.0  # rail rolling speed
DROP = 0.42       # free-fall time off a rail end


def v3(x=0., y=0., z=0.): return [float(x), float(y), float(z)]
def add(a, b): return [a[i] + b[i] for i in range(3)]
def sub(a, b): return [a[i] - b[i] for i in range(3)]
def mul(a, s): return [a[i] * s for i in range(3)]
def norm(a):
    l = math.sqrt(sum(c * c for c in a)) or 1.0
    return [c / l for c in a]

GV = v3(0, -G, 0)


def arc(t0, t1, p0, p1):
    """ballistic segment from p0@t0 to p1@t1. returns seg, v0, v1"""
    dt = t1 - t0
    v0 = sub(mul(sub(p1, p0), 1 / dt), mul(GV, 0.5 * dt))
    v1 = add(v0, mul(GV, dt))
    return {"type": "arc", "t0": t0, "t1": t1, "p0": p0, "v0": v0}, v0, v1


def free_fall(t0, dt, p0, v0):
    p1 = add(add(p0, mul(v0, dt)), mul(GV, 0.5 * dt * dt))
    return {"type": "arc", "t0": t0, "t1": t0 + dt, "p0": p0, "v0": v0}, p1, add(v0, mul(GV, dt))


def rail_points(start, direction, length, slope=0.2, switchbacks=0, rng=None):
    """polyline of the ball-centre path for a rail. direction = +1/-1 in x.
    switchbacks>0 makes a stacked zig-zag ramp (legs alternate between z=0 and z=-1.4)."""
    pts = [start]
    p = list(start)
    legs = max(1, switchbacks)
    leg_len = length / legs
    d = direction
    for k in range(legs):
        n = 8
        for j in range(1, n + 1):
            q = [p[0] + d * leg_len * j / n,
                 p[1] - slope * leg_len * j / n,
                 p[2] + (rng.uniform(-0.05, 0.05) if rng else 0)]
            pts.append(q)
        p = pts[-1]
        if k < legs - 1:  # U-turn going back/forward in z
            zdir = -1.4 if (k % 2 == 0) else 1.4
            cx, cz = p[0] + d * 0.0, p[2] + zdir / 2
            for j in range(1, 9):
                a = math.pi * j / 8
                pts.append([cx + d * 0.7 * math.sin(a), p[1] - 0.75 * j / 8,
                            cz - (zdir / 2) * math.cos(a)])
            p = pts[-1]
            d = -d
    return pts


def path_len(pts):
    return sum(math.dist(pts[i], pts[i + 1]) for i in range(len(pts) - 1))


def roll_seg(t0, t1, pts):
    seg = {"type": "roll", "t0": t0, "t1": t1, "pts": pts}
    a, b = pts[-2], pts[-1]
    v = mul(sub(b, a), path_len(pts) / (t1 - t0) / max(1e-6, math.dist(a, b)))
    return seg, v


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("onsets")
    ap.add_argument("-o", "--out", default="scene.json")
    ap.add_argument("--intro", type=float, default=6.5, help="seconds of rail intro before hits")
    ap.add_argument("--rail-gap", type=float, default=1.6, help="gap (s) that becomes a rail ride")
    ap.add_argument("--outro", type=float, default=2.5, help="seconds at the end: rail + red tube")
    ap.add_argument("--rail-at", default="", help="forced rail rides, e.g. '15-17,40-41.5'")
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--fps", type=int, default=30)
    ap.add_argument("--width", type=int, default=720)
    ap.add_argument("--height", type=int, default=1280)
    ap.add_argument("--watermark", default="")
    ap.add_argument("--duration", type=float, default=0, help="override video length")
    ap.add_argument("--overlay-dir", default="", help="folder of overlay jpg frames (world billboard)")
    ap.add_argument("--overlay-fps", type=float, default=30)
    ap.add_argument("--overlay-start", type=float, default=0)
    ap.add_argument("--overlay-end", type=float, default=7)
    ap.add_argument("--overlay-count", type=int, default=0)
    a = ap.parse_args()
    rng = random.Random(a.seed)

    data = json.load(open(a.onsets))
    duration = a.duration or data["duration"]
    hits = [t for t in data["onsets"] if t >= a.intro + DROP * 0.9 and t <= duration - max(0.15, a.outro)]
    forced = set()
    for rng_s in filter(None, a.rail_at.split(",")):
        r0_, r1_ = map(float, rng_s.split("-"))
        before = [t for t in hits if t <= r0_]
        hits = [t for t in hits if not (r0_ < t < r1_)]
        if before:
            forced.add(before[-1])
    if not hits:
        raise SystemExit("no onsets after intro; lower --intro")

    segs, plates, rails = [], [], []
    # ---------- INTRO rail ----------
    t_rail_end = hits[0] - DROP
    intro_t = max(0.6, t_rail_end)
    sw = max(1, round(intro_t / 2.3))
    length = ROLL_SPEED * intro_t
    start = v3(-length / sw / 2, 0.0, 0.0)
    pts = rail_points(start, +1, length, switchbacks=sw, rng=rng)
    # rescale time to fit real path length
    seg, v_end = roll_seg(0.0, t_rail_end, pts)
    segs.append(seg); rails.append({"pts": pts, "kind": "rail"})
    s2, p, v_in = free_fall(t_rail_end, hits[0] - t_rail_end, pts[-1], v_end)
    segs.append(s2)
    pos = p
    side = 1 if v_end[0] >= 0 else -1

    def plate_at(i, t, p, vin, vout):
        n = norm(sub(vout, vin))
        if n[1] < 0.25:  # keep plates facing up-ish
            n = norm([n[0], 0.25 + abs(n[1]), n[2]])
        centre = sub(p, mul(n, R + PLATE_T / 2))
        plates.append({"t": t, "i": i, "c": centre, "n": n,
                       "yaw": rng.uniform(-0.5, 0.5), "len": rng.uniform(0.95, 1.25)})

    # ---------- MUSIC ----------
    for i, t in enumerate(hits):
        last = i == len(hits) - 1
        t_next = hits[i + 1] if not last else None
        gap = (t_next - t) if t_next else (duration - t)
        x = pos[0] - 0  # keep the column roughly centred around x=0 drift
        if last or gap > a.rail_gap or t in forced:
            # bounce onto a rail, ride it, then drop to next plate (or into tube)
            fly = 0.38
            side = -1 if x > 1.5 else (1 if x < -1.5 else rng.choice([-1, 1]))
            r0 = add(pos, v3(side * 0.9, -0.7, rng.uniform(-0.2, 0.2)))
            s, vout, vland = arc(t, t + fly, pos, r0)
            plate_at(i, t, pos, v_in, vout)
            segs.append(s)
            t_roll_end = (t + gap - DROP) if not last else duration - 0.7
            rl = ROLL_SPEED * (t_roll_end - t - fly)
            rp = rail_points(r0, side, max(0.6, rl), slope=0.14, rng=rng)
            s, v_end = roll_seg(t + fly, t_roll_end, rp)
            segs.append(s)
            rails.append({"pts": rp, "kind": "tube" if last else "rail"})
            if last:  # roll on into the red tube and disappear
                e, q = rp[-1], rp[-2]
                d = norm(sub(e, q))
                tube = [add(e, mul(d, -0.6)), add(e, mul(d, 0.4)),
                        add(add(e, mul(d, 1.0)), v3(0, -0.35, -0.3)),
                        add(add(e, mul(d, 1.3)), v3(0, -1.2, -0.7))]
                rails[-1]["tube"] = tube
                segs.append({"type": "roll", "t0": duration - 0.7, "t1": duration + 0.3,
                             "pts": [e] + tube[1:]})
                break
            s, pos, v_in = free_fall(t_roll_end, DROP, rp[-1], v_end)
            segs.append(s)
            continue
        dt = gap
        if abs(x) > 2.2:
            side = -1 if x > 0 else 1
        elif rng.random() < 0.45:
            side = -side
        dx = side * (0.55 + 1.1 * dt) * rng.uniform(0.8, 1.2)
        dy = -(0.3 + 1.4 * dt) * rng.uniform(0.85, 1.15)
        dy = max(dy, (BOUNCE_UP - 0.5 * G * dt) * dt)  # marble must go UP after the hit
        dz = rng.uniform(-0.35, 0.35) - pos[2] * 0.3
        # keep every plate facing UP (tilt <= ~32 deg) so the marble visibly lands ON it,
        # never grazes its side: shrink the sideways hop until the reflection normal is upright
        for _ in range(12):
            nxt = add(pos, v3(dx, dy, dz))
            _, vout, _ = arc(t, t_next, pos, nxt)
            if norm(sub(vout, v_in))[1] >= MIN_NY:
                break
            dx *= 0.75; dz *= 0.75
            if abs(dx) < 0.15:
                dx = abs(dx) * (1 if v_in[0] >= 0 else -1)  # follow the incoming direction
        side = 1 if dx >= 0 else -1
        s, vout, v_next_in = arc(t, t_next, pos, nxt)
        plate_at(i, t, pos, v_in, vout)
        segs.append(s)
        pos, v_in = nxt, v_next_in

    scene = {"fps": a.fps, "width": a.width, "height": a.height, "duration": duration,
             "gravity": G, "radius": R, "plateT": PLATE_T, "segments": segs, "plates": plates,
             "rails": rails, "watermark": a.watermark}
    if a.overlay_dir:
        anchor = add(rails[0]["pts"][len(rails[0]["pts"]) // 3], v3(1.2, -1.6, 0.4))
        scene["overlay"] = {"dir": a.overlay_dir, "fps": a.overlay_fps, "start": a.overlay_start,
                            "end": a.overlay_end, "count": a.overlay_count, "pos": anchor}
    json.dump(scene, open(a.out, "w"))
    print(f"planned {len(plates)} plates, {len(rails)} rails, {duration:.2f}s -> {a.out}")


if __name__ == "__main__":
    main()
