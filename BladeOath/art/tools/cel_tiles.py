"""Scrolling scenery as tiles (2026-11-27): replaces the whole far / near strips with small seamless pieces that
render/world.js lays out along each stage by program (render/terrain.js). Source: the same raws as before
(art/raw/cel_far_<stage>_t1.png, cel_near_<stage>_t1.png); nothing is regenerated.

  far   -> game/src/assets/cel/far_<stage>.png     one horizontally periodic tile (the right edge runs into the left)
  near  -> game/src/assets/cel/tiles_<stage>.png   wall variants (row 1) and floor variants (row 2), all edge-matched
  index -> game/src/assets/cel/tiles.json          frame rects per stage

Edge matching: every variant starts with source column e and ends with source column e - 1 of the same band, each
blended over B px into its own content, so ANY sequence of variants joins without a seam. Variants come from different
x of the painted band, so the program can vary the order per stage without new art.
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image

ART = Path(__file__).resolve().parents[1]
RAW, OUT = ART / "raw", ART.parent / "game" / "src" / "assets" / "cel"
STAGES = ["gate", "forest", "well", "hall", "cloister", "terrace"]
# (wall top, floor top) as fractions of each near picture's height (same numbers as cel_build.NEAR_CUT)
NEAR_CUT = {"gate": (0.0, 0.33), "forest": (0.0, 0.40), "well": (0.0, 0.40), "hall": (0.0, 0.40),
            "cloister": (0.0, 0.35), "terrace": (0.30, 0.45)}
FAR_H, WALL_H, FLOOR_H = 150, 34, 120          # world px
RES = 2                                          # near tiles: texture px per world px (sharp next to the actors)
FAR_RES = 1                                      # far layer: distant and parallaxed, one texture px per world px
TILE_W = 160                                     # world px per near tile
WALLS, FLOORS = 3, 3                             # variants per stage
BLEND = 16                                       # world px of overlap at each tile end, joined by a minimum-error cut
COLORS = 96


def band(img, y0, y1, h):
    """Rows y0..y1 (fractions) of img scaled to height h, keeping the aspect ratio."""
    c = img.crop((0, round(y0 * img.height), img.width, round(y1 * img.height)))
    return c.resize((round(c.width * h / c.height), h), Image.Resampling.LANCZOS)


def periodic(img, b):
    """Make img wrap horizontally: its last b columns fade into its first b, then are dropped."""
    a = np.asarray(img, dtype=np.float32); w = a.shape[1]
    out = a[:, : w - b].copy()
    t = np.linspace(0, 1, b, endpoint=False)[None, :, None]
    out[:, :b] = a[:, w - b:] * (1 - t) + a[:, :b] * t
    return Image.fromarray(out.round().clip(0, 255).astype(np.uint8))


def seam(a, b):
    """Minimum-error vertical cut through two overlapping strips (image quilting): per row, the column from which b
    takes over from a. The cut follows where the two already agree (stone joints, dark gaps), not a straight line."""
    err = ((a - b) ** 2).sum(axis=2)
    h, o = err.shape
    err[:, 0] = err[:, -1] = 1e12                                    # column 0 stays a, the last column stays b
    cost = err.copy()
    for y in range(1, h):
        prev = cost[y - 1]
        cost[y] += np.minimum(prev, np.minimum(np.r_[1e12, prev[:-1]], np.r_[prev[1:], 1e12]))
    path = np.empty(h, int); path[-1] = int(np.argmin(cost[-1]))
    for y in range(h - 2, -1, -1):
        x = path[y + 1]; lo, hi = max(0, x - 1), min(o, x + 2)
        path[y] = lo + int(np.argmin(cost[y, lo:hi]))
    return path


def stitch(a, b, feather=1.5):
    """a on the left of the cut, b on the right, with a soft edge of `feather` px."""
    h, o = a.shape[:2]
    path = seam(a, b)
    xs = np.arange(o)[None, :]
    m = np.clip((xs - path[:, None] + feather) / (2 * feather), 0, 1)[..., None]   # 0 = a, 1 = b
    m[:, 0] = 0; m[:, -1] = 1
    return a * (1 - m) + b * m


def matched(img, n, tw, b):
    """n tiles from different x of img that all start with column e and end with column e - 1, so any order joins.
    Each tile's first b px come from the strip right after e and its last b px from the strip right before e; inside
    those overlaps the tile's own content takes over along a minimum-error cut (stitch), so flagstones and roots are
    not torn along a straight line. Cut positions are searched: a tile starts where the content already looks like the
    strip after e and ends where it looks like the strip before e (widths 0.6–1.3 x tw). e is the quietest column
    near the middle."""
    a = np.asarray(img, dtype=np.float32); h, w = a.shape[:2]
    grad = np.abs(np.diff(a, axis=1)).mean(axis=(0, 2))
    mid = np.arange(max(b, w // 3), min(w - b, 2 * w // 3))
    e = int(mid[np.argmin(grad[mid - 1] + grad[mid])])
    head, tail = a[:, e: e + b], a[:, e - b: e]                    # what every tile starts with / ends with
    ds = np.full(w, np.inf); dt = np.full(w, np.inf)
    for x in range(0, w - b):
        ds[x] = np.abs(a[:, x: x + b] - head).mean()                  # region at x looks like the head strip
    for x in range(b - 1, w):
        dt[x] = np.abs(a[:, x - b + 1: x + 1] - tail).mean()          # region ending at x looks like the tail strip
    lo, hi = int(tw * 0.6), int(tw * 1.3)
    used = np.zeros(w, bool); used[e - b: e + b] = True
    tiles = []
    for _ in range(n):
        best = None
        for s0 in np.argsort(ds)[:900]:
            if used[s0]: continue
            ends = np.arange(s0 + lo, min(w, s0 + hi))
            ends = ends[[not used[s0: x + 1].any() for x in ends]] if len(ends) else ends
            if not len(ends): continue
            x1 = ends[np.argmin(dt[ends])]
            cost = ds[s0] + dt[x1]
            if best is None or cost < best[0]: best = (cost, int(s0), int(x1))
        if best is None: break
        _, s0, x1 = best; q = (x1 - s0) // 3; used[s0 + q: x1 + 1 - q] = True   # variants may share their outer thirds
        if (x1 - s0 + 1) % RES: x1 -= (x1 - s0 + 1) % RES          # whole world px wide: tiles land on whole pixels
        c = a[:, s0: x1 + 1].copy(); cw = c.shape[1]
        c[:, :b] = stitch(head, c[:, :b])
        c[:, cw - b:] = stitch(c[:, cw - b:], tail)
        tiles.append(Image.fromarray(c.round().clip(0, 255).astype(np.uint8)))
    return tiles


def quant(img):
    return img.quantize(COLORS, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)


def main():
    index = {"res": RES, "farRes": FAR_RES, "tileW": TILE_W, "wallH": WALL_H, "floorH": FLOOR_H, "stages": {}}
    total = 0
    for sid in STAGES:
        far = band(Image.open(RAW / f"cel_far_{sid}_t1.png").convert("RGB"), 0, 1, FAR_H * FAR_RES)
        far = periodic(far, 64 * FAR_RES)
        fp = OUT / f"far_{sid}.png"; quant(far).save(fp, optimize=True)
        near = Image.open(RAW / f"cel_near_{sid}_t1.png").convert("RGB")
        w0, f0 = NEAR_CUT[sid]
        floor = band(near, f0, 1, FLOOR_H * RES)
        # the wall band is short in the picture: stretch it to the floor's width, as the approved strips did
        wall = near.crop((0, round(w0 * near.height), near.width, round(f0 * near.height))).resize((floor.width, WALL_H * RES), Image.Resampling.LANCZOS)
        tw, b = TILE_W * RES, BLEND * RES
        walls, floors = matched(wall, WALLS, tw, b), matched(floor, FLOORS, tw, b)
        # Each tile is pasted with its edge pixels copied PAD px outward, so linear filtering at a tile's border samples
        # the tile itself, never the gap (a dark seam line otherwise).
        PAD = 2
        W = max(sum(t.width + 2 * PAD for t in walls), sum(t.width + 2 * PAD for t in floors))
        H = WALL_H * RES + FLOOR_H * RES + 4 * PAD
        sheet = Image.new("RGB", (W, H))
        rects = {"wall": [], "floor": []}
        for key, row, y in (("wall", walls, PAD), ("floor", floors, WALL_H * RES + 3 * PAD)):
            x = PAD
            for t in row:
                ext = Image.fromarray(np.pad(np.asarray(t), ((PAD, PAD), (PAD, PAD), (0, 0)), mode="edge"))
                sheet.paste(ext, (x - PAD, y - PAD)); rects[key].append([x, y, t.width, t.height]); x += t.width + 2 * PAD
        tp = OUT / f"tiles_{sid}.png"; quant(sheet).save(tp, optimize=True)
        index["stages"][sid] = {"far": [far.width, far.height], **rects}
        size = fp.stat().st_size + tp.stat().st_size; total += size
        print(f"{sid:9s} far {far.width}x{far.height} {fp.stat().st_size // 1024} KB, tiles {W}x{H} {tp.stat().st_size // 1024} KB")
    (OUT / "tiles.json").write_text(json.dumps(index, indent=1) + "\n", encoding="utf-8")
    print(f"total {total // 1024} KB")


if __name__ == "__main__":
    main()
