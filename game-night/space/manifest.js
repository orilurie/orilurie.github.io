// "תחנת החלל" — asset manifest [ASSETS]
// Art: Kenney (www.kenney.nl, CC0), Screaming Brain Studios (CC0), JellyCat (CC0). Audio: Kenney (CC0) + CC0 music
// from OpenGameArt. Full list: space/CREDITS.txt. Every path below exists (checked by a node script during the build).
//
// Conventions
// - Paths are relative to game-night/ (the page). Prefix with BASE: `BASE + ATLASES.sprites.json`.
// - Atlases are PixiJS "JSON hash" spritesheets with WebP images (Pixi v7/v8: `await Assets.load(BASE + json)`,
//   then `Texture.from(frameName)` / `sheet.textures[frameName]`). Frames are untrimmed, 2px gutter, edge-extruded.
// - Orientation: every sprite faces UP (0 rad = nose/barrels toward the top of the screen), except the robot (side
//   view, faces right) and the horizontal strips (beam_h, comet_tail: they extend along +x).
// - FX textures are WHITE on transparent: set `tint` (and usually blendMode 'add'). Nebulas are greyscale: tint them.
// - Multi-layer machines: the extra layers (`overlay`) share the centre of the base frame (anchor 0.5).
// - Sizes are texture pixels. `scale` in MACHINES is a suggested display size as a fraction of the asteroid's
//   on-screen DIAMETER (so it works at any resolution).

export const BASE = 'space/';
export const ASSET_VERSION = 1;

export const ATLASES = {
  asteroid: { json: 'atlas/asteroid.json', image: 'atlas/asteroid.webp', size: [2048, 1008] }, // 7 layers, 500x500 each
  sprites:  { json: 'atlas/sprites.json',  image: 'atlas/sprites.webp',  size: [2048, 636] },  // machines, comet, gate, planets, debris
  fx:       { json: 'atlas/fx.json',       image: 'atlas/fx.webp',       size: [1024, 920] },  // white particle textures
  icons:    { json: 'atlas/icons.json',    image: 'atlas/icons.webp',    size: [1024, 700] },  // 96x96 UI icons (also CSS, see iconStyle)
};
export const ATLAS_LIST = Object.values(ATLASES).map(a => BASE + a.json);

// ---------- backgrounds ----------
// nebulas: 1024x1024 seamless greyscale JPG -> TilingSprite, tint with GALAXIES[i].nebula, alpha ~0.55-0.8.
// stars: 1024x1024 seamless WebP with alpha (white-ish stars) -> 3 parallax TilingSprites.
export const BG = {
  nebulas: ['bg/nebula1.jpg', 'bg/nebula2.jpg', 'bg/nebula3.jpg'],
  stars: [
    { src: 'bg/stars1.webp', speed: 0.15, alpha: 0.9, scale: 1.0 },  // far, dense
    { src: 'bg/stars2.webp', speed: 0.35, alpha: 0.8, scale: 1.25 }, // mid
    { src: 'bg/stars3.webp', speed: 0.7, alpha: 1.0, scale: 1.6 },   // near, sparse (skip on quality=low)
  ],
};

// ---------- the big asteroid (atlas 'asteroid'; all layers 500x500, same centre; rock ~430 px across) ----------
// Draw order (back -> front): halo (tint accent, add, alpha .35-.6) -> asteroid -> crack1..3 (show progressively,
// e.g. on rapid tapping/combo, or by gate stage) -> crystals (tint GALAXIES[i].crystal, or leave untinted) ->
// crystal_glow (tint crystal colour, blend add, pulse alpha .2-.7).
// Squash on tap: scale.x *= 1.06, scale.y *= 0.94 for ~80 ms, elastic back. Rock silhouette radius ≈ 0.43 * 500.
export const ASTEROID = {
  size: 500, radius: 215,
  layers: ['asteroid_halo', 'asteroid', 'asteroid_crack1', 'asteroid_crack2', 'asteroid_crack3', 'asteroid_crystals', 'asteroid_crystal_glow'],
  base: 'asteroid', halo: 'asteroid_halo', crystals: 'asteroid_crystals', crystalGlow: 'asteroid_crystal_glow',
  cracks: ['asteroid_crack1', 'asteroid_crack2', 'asteroid_crack3'],
  debris: ['rock_tiny1', 'rock_tiny2', 'rock_small1', 'rock_small2'],     // sprites atlas, brown rock chips
  shards: ['crystal_shard', 'crystal', 'crystal_pink'],                    // crystals flying to the counter
  bgRocks: ['bgrock_brownbig1', 'bgrock_greybig1', 'bgrock_greybig3', 'rock_med1', 'rock_med3'], // drifting decor
};

// ---------- machines (keyed by space-econ.js MACHINES[i].id, same order) ----------
// anim: suggested animation style. zone: where to place them. max: sprites to show (count -> sprites, e.g.
// min(max, 1 + floor(log2(count)))). overlay: extra layers (same centre) for the animation.
export const MACHINES = [
  { id: 'drone', frame: 'm_drone', icon: 'm_drone', scale: 0.11, zone: 'orbit-inner', max: 6,
    anim: 'orbit', note: 'orbit the asteroid at r≈0.62D, bob ±4px, now and then fire a short laser zap (fx beam_h tint #6ff0ff) at the surface',
    zap: { fx: 'beam_h', tint: 0x6ff0ff, sprite: 'laserBlue16' } },
  { id: 'laser', frame: 'm_laser', icon: 'm_laser', scale: 0.13, zone: 'orbit-inner', max: 5,
    anim: 'beam', note: 'hover at fixed angles, rotate so barrels face the asteroid, continuous pulsing beam (fx beam_h, tint #ff5577, add) + spark fx at the hit point',
    beam: { fx: 'beam_h', tint: 0xff5577, hit: 'spark' } },
  { id: 'robot', frame: 'm_robot', icon: 'm_robot', scale: 0.12, zone: 'surface', max: 5,
    anim: 'walk', note: 'walk along the rim (rotate to the tangent, faces right in the texture), small hop every step, dust fx puffs',
    dust: 'dust' },
  { id: 'refinery', frame: 'm_refinery', icon: 'm_refinery', scale: 0.15, zone: 'surface', max: 4,
    anim: 'smoke', note: 'sits on the rim (bottom edge on the surface), gentle breathing scale 1±0.03, smoke fx puffs rising from the roof',
    smoke: 'smoke' },
  { id: 'cargo', frame: 'm_cargo', icon: 'm_cargo', scale: 0.15, zone: 'flyby', max: 4,
    anim: 'flyby', note: 'fly in from off-screen, park near the asteroid for a moment, fly out; rotate along velocity (texture faces up); thruster flame fire16 under the tail',
    thruster: 'fire16' },
  { id: 'station', frame: 'm_station', icon: 'm_station', scale: 0.2, zone: 'orbit-outer', max: 3,
    anim: 'rotate', note: 'slow orbit at r≈0.95D while spinning slowly on its own axis (0.2 rad/s), blinking light (fx dot)' },
  { id: 'accel', frame: 'm_accel', icon: 'm_accel', scale: 0.2, zone: 'corner', max: 3,
    anim: 'spin-ring', note: 'base static; overlay m_accel_ring (white, tint #ffb36b, add) spins fast and pulses; a fx dot races around the ring',
    overlay: [{ frame: 'm_accel_ring', blend: 'add', tint: 0xffb36b, spin: 3 }] },
  { id: 'reactor', frame: 'm_reactor', icon: 'm_reactor', scale: 0.22, zone: 'corner', max: 3,
    anim: 'pulse', note: 'base static; overlay m_reactor_core pulses scale 1±0.06 and rotates slowly; add fx glow (tint #ffaa44) behind',
    overlay: [{ frame: 'm_reactor_core', spin: 0.15, pulse: 0.06 }, { fx: 'glow', tint: 0xffaa44, blend: 'add', scale: 2.2 }] },
  { id: 'blackhole', frame: 'm_blackhole', icon: 'm_blackhole', scale: 0.24, zone: 'far', max: 2,
    anim: 'swirl', note: 'draw m_blackhole_base, then fx swirl (tint #b07cff, add) + swirl2 (tint #ffaa55, add) rotating in opposite directions; small debris spiral in',
    base: 'm_blackhole_base',
    overlay: [{ fx: 'swirl', tint: 0xb07cff, blend: 'add', spin: -1.2, scale: 1.45 }, { fx: 'swirl2', tint: 0xffaa55, blend: 'add', spin: 0.8, scale: 1.1 }] },
  { id: 'reality', frame: 'm_reality', icon: 'm_reality', scale: 0.24, zone: 'far', max: 2,
    anim: 'warp', note: 'base static; m_reality_core wobbles (scale.x/scale.y out of phase); fx rune (tint #96f0ff, add) rotates slowly; occasional fx ring shockwave',
    overlay: [{ frame: 'm_reality_core', pulse: 0.05 }, { fx: 'rune', tint: 0x96f0ff, blend: 'add', spin: 0.3, scale: 1.6 }] },
];
export const MACHINE_BY_ID = Object.fromEntries(MACHINES.map(m => [m.id, m]));

// galaxy bonus pieces (keyed by GALAXIES[i].bonus in space-econ.js): a decoration that appears in that galaxy
export const BONUS = {
  cradle:     { frame: 'b_cradle', icon: 'b_cradle', anim: 'rotate', note: 'drone dock, slow spin, drones launch from it' },
  comets:     { frame: 'b_comets', icon: 'b_comets', anim: 'pulse', note: 'comet antenna, blinking dish' },
  goldenHand: { frame: 'b_goldenHand', icon: 'b_goldenHand', anim: 'orbit', note: 'golden UFO near the asteroid' },
  bargain:    { frame: 'b_bargain', icon: 'b_bargain', anim: 'flyby', note: 'trade rocket flies by' },
  synergy:    { frame: 'b_synergy', icon: 'b_synergy', anim: 'orbit', note: 'solar array' },
  starburst:  { frame: 'b_starburst', icon: 'b_starburst', anim: 'flyby', note: 'star cruiser' },
  resonance:  { frame: 'b_resonance', icon: 'b_resonance', anim: 'pulse', note: 'resonance crystal, glow pulse' },
};

// ---------- comet ----------
// head (gold rock + glow) + tail strip (white; tint 0xffd36b, add; anchor (1,0.5) at the head; rotate to velocity;
// scale.x grows with speed). Sparkle trail: fx spark/twinkle particles. On catch: fx burst + ring + crystal shards.
export const COMET = { head: 'comet', tail: 'comet_tail', tailTint: 0xffd36b, trail: ['spark', 'twinkle'], catchFx: ['burst', 'ring', 'star'] };

// ---------- intergalactic gate (10 stages) ----------
// Built around (or behind) the asteroid. Ring radius = 300 texture px -> scale the gate container so the ring is
// ~1.25-1.5x the asteroid's diameter. Stage n (1..10) shows segments 0..n-1:
//   seg = new Sprite('gate_segment')  // anchor is preset in the atlas to the ring centre
//   seg.position = ringCentre; seg.rotation = i * 2π/10      (segment 0 at the top, going clockwise)
// gate_node: put one at every segment joint (angle (i*36-18)°, radius 300) - small diamond pylons.
// gate_scaffold: stand 1-2 at the next unbuilt joint while "under construction".
// gate_ghost: dim outline of the whole planned ring (360px = half scale: draw at scale 2 * gateScale, alpha .25).
// gate_portal: white swirl; after stage 10 fade in at scale portalScale, tint GALAXIES[i].accent, add, rotate.
export const GATE = {
  stages: 10, ringRadius: 300, band: 56,
  segment: 'gate_segment', segAnchor: [0.4976, 4.5694], segAngle: Math.PI / 5,
  node: 'gate_node', scaffold: 'gate_scaffold', ghost: 'gate_ghost', ghostScale: 2,
  portal: 'gate_portal', portalScale: 1.4375, energy: ['lightning', 'swirl', 'ring'],
};

// ---------- particle / fx textures (atlas 'fx', white) ----------
export const FX = {
  dot: 'dot', glow: 'glow', ring: 'ring', ringSoft: 'ring_soft', lightRing: 'light_ring', spark: 'spark', star: 'star',
  twinkle: 'twinkle', flare: 'flare', burst: 'burst', magic: 'magic', rune: 'rune', swirl: 'swirl', swirl2: 'swirl2',
  smoke: 'smoke', smoke2: 'smoke2', dust: 'dust', trace: 'trace', beam: 'beam', beamH: 'beam_h', lightning: 'lightning',
  shock: 'shock', fire: 'fire', muzzle: 'muzzle', cometTail: 'comet_tail',
};
// suggested recipes
export const FX_RECIPES = {
  tap:        { tex: ['rock_tiny1', 'rock_tiny2', 'dust'], count: [4, 7], note: 'rock chips (sprites atlas) + 1 dust puff + crystal shard every few taps' },
  buy:        { tex: ['ring', 'flare'], note: 'white flash ring at the new machine (add), machine drops in with scale 1.6->1 (back-out)' },
  milestone:  { tex: ['light_ring', 'star'], note: 'golden ring + rising stars around all sprites of that type' },
  cometCatch: { tex: ['burst', 'ring', 'spark'], note: 'gold burst + 20 sparks + crystals fly to the counter' },
  supernova:  { tex: ['burst', 'shock', 'ring', 'light_ring', 'smoke2'], note: 'charge (glow grows) -> white flash -> shock ring x3 -> screen shake -> smoke' },
  gateStage:  { tex: ['lightning', 'ring', 'spark'], note: 'lightning arcs along the new segment, sparks at the nodes' },
};

// ---------- galaxies (index 0..6 = galaxy 1..7; same tints as space-econ.js GALAXIES[i].tint) ----------
// bg: clear colour. nebula/nebula2: tints for 2 nebula TilingSprites (second one with a different texture, slower,
// lower alpha). accent: halo, portal, UI accent. crystal: tint for asteroid_crystals/glow (0xffffff keeps blue).
// planet: background planet sprite (sprites atlas). nebulaTex: index into BG.nebulas.
export const GALAXIES = [
  { name: 'שביל החלב', bg: 0x140c33, nebula: 0x5b3fa8, nebula2: 0xff7ad9, accent: 0xff7ad9, crystal: 0xffffff, planet: 'planet1', nebulaTex: [0, 1], music: 0 },
  { name: 'אנדרומדה',  bg: 0x06182e, nebula: 0x1f7ab8, nebula2: 0x6ff0ff, accent: 0x6ff0ff, crystal: 0xbff8ff, planet: 'planet7', nebulaTex: [1, 0], music: 1 },
  { name: 'המערבולת',  bg: 0x1e0730, nebula: 0x9b2fc9, nebula2: 0xffd36b, accent: 0xffd36b, crystal: 0xffd8ff, planet: 'planet9', nebulaTex: [2, 0], music: 2 },
  { name: 'הסומבררו',  bg: 0x2a1204, nebula: 0xc46a1b, nebula2: 0xffe08a, accent: 0xffe08a, crystal: 0xfff0c0, planet: 'planet5', nebulaTex: [0, 2], music: 0 },
  { name: 'ענני מגלן', bg: 0x03241f, nebula: 0x1fa88a, nebula2: 0xb6ffdf, accent: 0xb6ffdf, crystal: 0xc8ffe8, planet: 'planet3', nebulaTex: [2, 1], music: 1 },
  { name: 'הסיגר',     bg: 0x2c0610, nebula: 0xd23a4f, nebula2: 0xffb36b, accent: 0xffb36b, crystal: 0xffd0d8, planet: 'planet8', nebulaTex: [1, 2], music: 2 },
  { name: 'לב הקוסמוס', bg: 0x05051a, nebula: 0x4b4bd8, nebula2: 0xe8e8ff, accent: 0xe8e8ff, crystal: 0xffffff, planet: 'planet0', nebulaTex: [0, 1], music: 0 },
];
// endless galaxies (∞N): deterministic random palette
export function galaxyPalette(n) {
  if (n >= 1 && n <= 7) return GALAXIES[n - 1];
  let h = (n * 2654435761) >>> 0;
  const rnd = () => ((h = (h ^ (h << 13)) >>> 0, h = (h ^ (h >>> 17)) >>> 0, h = (h ^ (h << 5)) >>> 0) % 1000) / 1000;
  const hsl = (H, S, L) => {
    const f = (k) => { const a = S * Math.min(L, 1 - L), m = (k + H * 12) % 12; return L - a * Math.max(-1, Math.min(m - 3, 9 - m, 1)); };
    return (Math.round(f(0) * 255) << 16) | (Math.round(f(8) * 255) << 8) | Math.round(f(4) * 255);
  };
  const hue = rnd(), hue2 = (hue + 0.3 + rnd() * 0.4) % 1;
  return { name: null, bg: hsl(hue, 0.6, 0.06), nebula: hsl(hue, 0.6, 0.42), nebula2: hsl(hue2, 0.9, 0.72), accent: hsl(hue2, 0.95, 0.75),
    crystal: hsl(hue2, 0.8, 0.9), planet: 'planet' + Math.floor(rnd() * 10), nebulaTex: [Math.floor(rnd() * 3), Math.floor(rnd() * 3)], music: n % 3 };
}

// ---------- UI icons (atlas 'icons', 96x96 cells) ----------
// Atlas frame names are prefixed 'ic_' (so they never collide with the sprites atlas in Pixi's texture cache):
// in Pixi use Texture.from(iconFrame(name)); in HTML/CSS: el.style.cssText += iconStyle(name, 40) (no JSON fetch).
// Locked/unknown: add `filter: grayscale(1) brightness(.6)`.
export const ICON_SHEET = { image: 'atlas/icons.webp', w: 1024, h: 700, cell: 96 };
export const ICON_FRAMES = {
  "ach_allbuffs": [2, 2],
  "ach_challenge": [102, 2],
  "ach_comets": [202, 2],
  "ach_daily": [302, 2],
  "ach_endless": [402, 2],
  "ach_first_accel": [502, 2],
  "ach_first_blackhole": [602, 2],
  "ach_first_cargo": [702, 2],
  "ach_first_drone": [802, 2],
  "ach_first_laser": [902, 2],
  "ach_first_reactor": [2, 102],
  "ach_first_reality": [102, 102],
  "ach_first_refinery": [202, 102],
  "ach_first_robot": [302, 102],
  "ach_first_station": [402, 102],
  "ach_fleet": [502, 102],
  "ach_gate": [602, 102],
  "ach_hundred": [702, 102],
  "ach_ngplus": [802, 102],
  "ach_nova": [902, 102],
  "ach_offline": [2, 202],
  "ach_prod": [102, 202],
  "ach_taps": [202, 202],
  "ach_total": [302, 202],
  "ach_ups": [402, 202],
  "b_bargain": [502, 202],
  "b_comets": [602, 202],
  "b_cradle": [702, 202],
  "b_goldenHand": [802, 202],
  "b_resonance": [902, 202],
  "b_starburst": [2, 302],
  "b_synergy": [102, 302],
  "buff_bundle": [202, 302],
  "buff_frenzy": [302, 302],
  "buff_rain": [402, 302],
  "buff_tapstorm": [502, 302],
  "comet": [602, 302],
  "crystal": [702, 302],
  "crystal_pink": [802, 302],
  "galaxy": [902, 302],
  "gate": [2, 402],
  "m_accel": [102, 402],
  "m_blackhole": [202, 402],
  "m_cargo": [302, 402],
  "m_drone": [402, 402],
  "m_laser": [502, 402],
  "m_reactor": [602, 402],
  "m_reality": [702, 402],
  "m_refinery": [802, 402],
  "m_robot": [902, 402],
  "m_station": [2, 502],
  "shield_bronze": [102, 502],
  "shield_gold": [202, 502],
  "shield_silver": [302, 502],
  "shop_autoTap": [402, 502],
  "shop_cometFreq": [502, 502],
  "shop_offlineCap": [602, 502],
  "shop_offlineRate": [702, 502],
  "shop_startDrones": [802, 502],
  "star_bronze": [902, 502],
  "star_gold": [2, 602],
  "star_silver": [102, 602],
  "stardust": [202, 602],
  "supernova": [302, 602],
  "up_comet": [402, 602],
  "up_global": [502, 602],
  "up_machine": [602, 602],
  "up_tap": [702, 602],
};
export const iconFrame = (name) => 'ic_' + name;
export function iconStyle(name, px = 40) {
  const f = ICON_FRAMES[name] || ICON_FRAMES.crystal, s = px / ICON_SHEET.cell;
  return `display:inline-block;width:${px}px;height:${px}px;background:url(${BASE}${ICON_SHEET.image}) ${-f[0] * s}px ${-f[1] * s}px / ${ICON_SHEET.w * s}px ${ICON_SHEET.h * s}px no-repeat;`;
}
export const CURRENCY_ICONS = { crystal: 'crystal', stardust: 'stardust', comet: 'comet', gate: 'gate', supernova: 'supernova', galaxy: 'galaxy' };
// upgrades from space-econ.js: kind machine -> the machine's icon (badge 'up_machine' small in a corner if wanted)
export function upgradeIcon(u, machineIds = MACHINES.map(m => m.id)) {
  if (!u) return 'up_global';
  if (u.kind === 'machine') return 'm_' + (machineIds[u.machine] || 'drone');
  return { tap: 'up_tap', global: 'up_global', comet: 'up_comet' }[u.kind] || 'up_global';
}
export const SHOP_ICONS = { startDrones: 'shop_startDrones', autoTap: 'shop_autoTap', offlineCap: 'shop_offlineCap', offlineRate: 'shop_offlineRate', cometFreq: 'shop_cometFreq' };
export const BUFF_ICONS = { frenzy: 'buff_frenzy', tapstorm: 'buff_tapstorm', bundle: 'buff_bundle', rain: 'buff_rain' };
export const BONUS_ICONS = Object.fromEntries(Object.entries(BONUS).map(([k, v]) => [k, v.icon]));
// achievements (space-econ.js ids): one badge per category; tiers can use CSS hue/brightness if wanted
export function achievementIcon(id) {
  if (id.startsWith('first_')) return 'ach_' + id;
  const p = [['fleet', 'ach_fleet'], ['total', 'ach_total'], ['taps', 'ach_taps'], ['comets', 'ach_comets'], ['nova', 'ach_nova'],
    ['gate', 'ach_gate'], ['prod', 'ach_prod'], ['ups', 'ach_ups'], ['daily', 'ach_daily'], ['offline', 'ach_offline'],
    ['hundred', 'ach_hundred'], ['allbuffs', 'ach_allbuffs'], ['endless', 'ach_endless'], ['ngplus', 'ach_ngplus'], ['challenge', 'ach_challenge']];
  for (const [k, v] of p) if (id.startsWith(k)) return v;
  return 'ach_challenge';
}
export const MEDALS = { bronze: 'star_bronze', silver: 'star_silver', gold: 'star_gold', shieldBronze: 'shield_bronze', shieldSilver: 'shield_silver', shieldGold: 'shield_gold' };

// ---------- audio (mp3; sfx mono 64 kbps, peak-normalised) ----------
// vol = suggested gain. Arrays = random variants. Music loops are seamless (crossfaded) mono 64 kbps.
export const SFX = {
  tap:         { src: ['audio/tap1.mp3', 'audio/tap2.mp3', 'audio/tap3.mp3'], vol: 0.5 },
  crit:        { src: 'audio/crit.mp3', vol: 0.6 },
  crystal:     { src: 'audio/crystal.mp3', vol: 0.35 },   // crystal arrives at the counter (throttle!)
  click:       { src: 'audio/click.mp3', vol: 0.5 },
  open:        { src: 'audio/open.mp3', vol: 0.4 },
  close:       { src: 'audio/close.mp3', vol: 0.4 },
  error:       { src: 'audio/error.mp3', vol: 0.5 },      // can't afford
  buy:         { src: 'audio/buy.mp3', vol: 0.6 },
  buyBig:      { src: 'audio/buy_big.mp3', vol: 0.7 },    // first machine of a type / unlock
  upgrade:     { src: 'audio/upgrade.mp3', vol: 0.6 },
  milestone:   { src: 'audio/milestone.mp3', vol: 0.7 },
  unlock:      { src: 'audio/unlock.mp3', vol: 0.7 },
  cometAppear: { src: 'audio/comet_appear.mp3', vol: 0.5 },
  comet:       { src: 'audio/comet_catch.mp3', vol: 0.8 },
  buff:        { src: 'audio/buff.mp3', vol: 0.7 },
  buffEnd:     { src: 'audio/buff_end.mp3', vol: 0.5 },
  achievement: { src: 'audio/achievement.mp3', vol: 0.8 },
  daily:       { src: 'audio/daily.mp3', vol: 0.8 },
  laser:       { src: 'audio/laser.mp3', vol: 0.25 },      // optional machine ambience
  zap:         { src: 'audio/zap.mp3', vol: 0.25 },
  whoosh:      { src: 'audio/whoosh.mp3', vol: 0.4 },      // cargo ship / comet fly-by
  supernovaCharge: { src: 'audio/supernova_charge.mp3', vol: 0.8 },  // 2.6 s build-up, then:
  supernova:   { src: 'audio/supernova.mp3', vol: 1.0 },
  gate:        { src: 'audio/gate_build.mp3', vol: 0.9 },
  gateOpen:    { src: 'audio/gate_open.mp3', vol: 1.0 },
  fanfare:     { src: 'audio/fanfare.mp3', vol: 0.9 },     // 24 s, stereo, ending / credits
};
export const MUSIC = [
  { src: 'audio/music1.mp3', title: 'Observing The Star', by: 'yd', len: 124.5 },
  { src: 'audio/music2.mp3', title: 'Floating in Space', by: 'Umplix', len: 81.7 },
  { src: 'audio/music3.mp3', title: 'The Magnificent Cosmos', by: 'Adiutorium', len: 133.6 },
];
export const MUSIC_VOLUME = 0.45;

export const CREDITS_SHORT = 'גרפיקה: Kenney, Screaming Brain Studios, JellyCat (CC0) · צלילים: Kenney (CC0) · מוזיקה: yd, Umplix, Adiutorium, Bobjt (CC0, OpenGameArt)';
