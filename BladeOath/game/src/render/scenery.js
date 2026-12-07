// Stage scenery (gdd/02 §3.2): per stage one periodic far tile and one sheet of edge-matched near tiles
// (art/tools/cel_tiles.py), laid out along the stage by render/terrain.js; plus one props sheet.
// Render only. Tiles load when their stage is entered; until then (or if a load fails) the baked placeholder stays.
import { Assets, Rectangle, Spritesheet, Texture } from 'pixi.js';
import propsPng from '../assets/cel/props.png';
import propsData from '../assets/cel/props.json';
import tilesIndex from '../assets/cel/tiles.json';

export const TILES = tilesIndex;              // { res, farRes, wallH, floorH, stages: { id: { far, wall: [rect], floor: [rect] } } }
const URLS = import.meta.glob('../assets/cel/{far,tiles}_*.png', { eager: true, import: 'default' });
const url = (layer, id) => URLS[`../assets/cel/${layer}_${id}.png`];
// Near tiles are cut 1 texture px wider and taller than their step, into the edge-extruded padding: neighbours then
// overlap by half a world px instead of meeting on an edge that a fractional canvas scale can leave a faint line on.
const OVERLAP = 1;
const sub = (base, [x, y, w, h], o = 0) => new Texture({ source: base.source, frame: new Rectangle(x, y, w + o, h + o) });

const cache = new Map();
/** Resolves to { far, farRes, wall, floor: Texture[], wallW, floorW: step widths (world px), res } for stage id, or null. */
export function stageTiles(id) {
  if (!cache.has(id)) {
    cache.set(id, (async () => {
      try {
        const info = TILES.stages[id];
        const [far, sheet] = await Promise.all([Assets.load(url('far', id)), Assets.load(url('tiles', id))]);
        return { far, farRes: TILES.farRes, res: TILES.res, wall: info.wall.map(r => sub(sheet, r, OVERLAP)), floor: info.floor.map(r => sub(sheet, r, OVERLAP)),
          wallW: info.wall.map(r => r[2] / TILES.res), floorW: info.floor.map(r => r[2] / TILES.res) };
      } catch (e) { console.warn('scenery failed for', id, e); return null; }
    })());
  }
  return cache.get(id);
}

/** Prop and item cutouts: { jar, crate, lamp, stele, bun, pill, ore, mound, chest, chestOpen } or null. */
export async function loadProps() {
  try {
    const tex = await Assets.load(propsPng);
    const sheet = new Spritesheet(tex, propsData);
    await sheet.parse();
    return sheet.textures;
  } catch (e) { console.warn('props sheet failed', e); return null; }
}
