"""Append a white silhouette of every foe pose to the cel atlas (v8 hit flash, gdd/02 玩家特效色).

  game/src/assets/cel/actors.png + actors.json  ->  same files, plus frames "<kind>/<pose>!w" packed below the poses
  (stored at half the poses' resolution: render/cel.js draws them at 2x)

A struck foe shows its white silhouette on top of the pose for a few frames: one more sprite from the same atlas, so no
filter and no extra draw call. Idempotent: earlier "!w" frames are dropped (the atlas is cut back to the poses' height)
before the new ones are packed. cel_build.py calls this at the end; run it alone after hand edits to the atlas.
"""
import json
from pathlib import Path
from PIL import Image

OUT = Path(__file__).resolve().parents[1].parent / "game" / "src" / "assets" / "cel"
WIDTH, PAD = 1024, 2


def main():
    data = json.loads((OUT / "actors.json").read_text(encoding="utf-8"))
    frames = {k: v for k, v in data["frames"].items() if not k.endswith("!w")}
    base_h = max(f["frame"]["y"] + f["frame"]["h"] for f in frames.values())
    atlas = Image.open(OUT / "actors.png").convert("RGBA").crop((0, 0, WIDTH, base_h))
    items = []
    for name, f in frames.items():
        if name.startswith("player/"): continue
        r = f["frame"]
        crop = atlas.crop((r["x"], r["y"], r["x"] + r["w"], r["y"] + r["h"]))
        # half resolution, four alpha levels: the flash shows for a few frames, so it costs few bytes and palette slots
        a = crop.getchannel("A").resize((max(1, crop.width // 2), max(1, crop.height // 2)), Image.Resampling.BOX)
        a = a.point(lambda v: 0 if v < 32 else 96 if v < 112 else 176 if v < 192 else 255)
        white = Image.new("RGBA", a.size, (255, 255, 255, 0))
        white.putalpha(a)
        items.append((name, white, f["anchor"]))
    items.sort(key=lambda t: -t[1].height)
    x = y = row_h = 0
    pos = []
    for name, im, anchor in items:
        if x + im.width > WIDTH: x, y, row_h = 0, y + row_h + PAD, 0
        pos.append((name, im, anchor, x, base_h + PAD + y))
        x += im.width + PAD; row_h = max(row_h, im.height)
    H = base_h + PAD + y + row_h
    out = Image.new("RGBA", (WIDTH, H), (0, 0, 0, 0))
    out.paste(atlas, (0, 0))
    for name, im, anchor, px, py in pos:
        out.paste(im, (px, py))
        frames[name + "!w"] = {"frame": {"x": px, "y": py, "w": im.width, "h": im.height}, "anchor": anchor}
    out.quantize(256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(OUT / "actors.png", optimize=True)
    data["frames"] = frames
    data["meta"]["size"] = {"w": WIDTH, "h": H}
    (OUT / "actors.json").write_text(json.dumps(data, indent=1) + "\n", encoding="utf-8")
    print(f"actors.png {WIDTH}x{H}: {len(pos)} flash silhouettes, {(OUT / 'actors.png').stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
