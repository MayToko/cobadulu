# Style sheet — measured from the reference video

Source: 44.47 s, 360×640 (9:16), 30 fps, H.264 + AAC 44.1 kHz stereo. One continuous shot
(no cuts; the camera only follows the marble).

## Timing
- Beat/hit interval: median 0.372 s (≈161 BPM); 108 onsets detected in 44.5 s.
- Intro rail ride: 0 → ~6.8 s. Mid rail break: ~15–17 s. Outro rail + red tube: last ~2.5 s.
- Audio: full song track; marble hits are synced to it (no separate hit sounds).

## Colours
- Backdrop: blue-grey, top `#6a7192` → bottom `#464c6a`, wall `#5f6788`.
- Rails: two blue metal wires `#4a63b8`, black ties/posts every ~0.55 units.
- Plates (unlit): off-white `#e9ebf2`, grey sides, black screw dot, black stand + long shadow.
- Hit glow palette (cycle): `#1fe0ff` cyan, `#35f07a` green, `#2f6bff` blue, `#ff3d9a` pink,
  `#ff3b3b` red, `#8f5bff` violet, `#22d3c5` aqua, `#38bdf8` sky, `#a3e635` lime, `#f472b6` rose.
  Each plate is a gradient from its colour to the next one. Additive light fan + halo.
- Marble: clear glass, light-cyan fresnel rim, specular dot; inner vanes red/yellow/green/blue.
- End tube: dark red `#9c1c17` with two black rings.
- Watermark: dark `#23263a`, semi-bold, ~3.7% of width, top-right (top 10%, right 9.5%).

## Geometry / camera (scene units)
- Marble radius 0.27; plate ≈ 0.95 × 0.12 × 0.6; gravity 28 u/s²; plates tilt ≤ 32°; marble always rebounds upward.
- Camera: FOV 42°, offset (+1.1, +4.4, +7.4) from smoothed marble position, looking 0.9 below
  it, rolled ~12° → plates appear diagonal like the reference. Marble sits near screen centre.
- Sun light from front-upper-right → shadows fall down-left onto the wall at z = −3.2.

## Glow envelope
- Plate colour: emissive 1.5 × exp(−Δt/1.6 s) — stays coloured for a few beats, then fades.
- Halo sprite: 0.55 × exp(−Δt/0.45 s); light fan: 0.55 × exp(−Δt/0.9 s).
- Plate dips 0.06 units along its normal for 0.25 s on impact.
