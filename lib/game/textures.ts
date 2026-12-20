/**
 * File: /lib/game/textures.ts
 * Reason: Generate 100% procedural CanvasTexture PBR maps (albedo in SRGBColorSpace,
 * roughness and bump maps in linear NoColorSpace) for a lifelike weathered travertine
 * and basalt Colosseum Stadium, heraldic tournament banners, folded Damascus steel,
 * and an atmospheric moonlit stadium night sky dome with zero external network fetches.
 */

import * as THREE from 'three';

/** Bundle of reusable procedural textures disposed together on engine teardown. */
export interface ArenaTexturePack {
  stoneAlbedo: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  stoneRoughness: THREE.CanvasTexture;
  stadiumWallAlbedo: THREE.CanvasTexture;
  bannerAlbedo: THREE.CanvasTexture;
  skyDome: THREE.CanvasTexture;
  steelAlbedo: THREE.CanvasTexture;
  steelBump: THREE.CanvasTexture;
  floorSigil: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Deterministic pseudo-random helper used inside procedural texture painting so
 * masonry, sand drift, and starfields stay crafted and repeatable across sessions.
 */
function seededNoise(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Generates weathered volcanic-travertine colosseum floor slab albedo, bump, and
 * roughness maps with warm arena dust settled in recessed mortar joints, subtle
 * blade-scrape wear marks, and realistic stone mineral variation.
 * Reason: Replaces flat uniform dark blocks with authentic worn gladiatorial stone.
 */
function createBasaltStoneTextures(maxAniso: number): {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const actx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  const rand = seededNoise(94761);

  // Deep charcoal-basalt mortar joints (high roughness, low albedo so cracks sit recessed)
  // Reason: Previous light tan base washed out into pinkish bright tiles under arena lights.
  actx.fillStyle = '#141215';
  actx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#242424';
  bctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#efefef';
  rctx.fillRect(0, 0, size, size);

  // Broad weathered volcanic-basalt flagstones with calm, low-contrast joints
  const rows = 4;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const cols = 2;
    const colW = size / cols;
    const offset = (r % 2) * (colW * 0.5);

    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset;
      const y = r * rowH;

      // Deep aged basalt-slate tone (24..36 range) keeps chiaroscuro contrast dramatic & realistic
      const base = Math.floor(24 + rand() * 11);
      const warm = Math.floor(rand() * 4);
      actx.fillStyle = `rgb(${base + warm + 1}, ${base + Math.floor(warm * 0.5)}, ${base + 2})`;
      actx.fillRect(x + 3, y + 3, colW - 6, rowH - 6);

      // Honed stone top catches subtle grazing moonlight & firelight speculars
      const rTone = Math.floor(155 + rand() * 52);
      rctx.fillStyle = `rgb(${rTone}, ${rTone}, ${rTone})`;
      rctx.fillRect(x + 3, y + 3, colW - 6, rowH - 6);

      const bumpTone = Math.floor(142 + rand() * 28);
      bctx.fillStyle = `rgb(${bumpTone}, ${bumpTone}, ${bumpTone})`;
      bctx.fillRect(x + 3, y + 3, colW - 6, rowH - 6);

      // Subtle worn stone edge chamfer & muted mortar seam (eliminates harsh grid static)
      actx.strokeStyle = 'rgba(180, 172, 162, 0.035)';
      actx.lineWidth = 1.2;
      actx.strokeRect(x + 3, y + 3, colW - 6, rowH - 6);

      actx.strokeStyle = 'rgba(10, 9, 11, 0.42)';
      actx.lineWidth = 2.5;
      actx.strokeRect(x + 1, y + 1, colW - 2, rowH - 2);

      bctx.strokeStyle = '#303030';
      bctx.lineWidth = 3.5;
      bctx.strokeRect(x + 1, y + 1, colW - 2, rowH - 2);
    }
  }

  // Fine mineral grain, dark volcanic pitting & sparse wind-drifted ash/sand
  for (let i = 0; i < 4200; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const s = 1 + rand() * 2.6;
    const roll = rand();
    if (roll > 0.72) {
      actx.fillStyle = 'rgba(128, 116, 102, 0.05)';
      rctx.fillStyle = 'rgba(235, 235, 235, 0.14)';
    } else if (roll > 0.32) {
      actx.fillStyle = 'rgba(6, 5, 8, 0.22)';
      rctx.fillStyle = 'rgba(200, 200, 200, 0.12)';
    } else {
      actx.fillStyle = 'rgba(190, 185, 180, 0.035)';
      rctx.fillStyle = 'rgba(115, 115, 115, 0.10)';
    }
    actx.fillRect(px, py, s, s);
    rctx.fillRect(px, py, s, s);
    bctx.fillStyle = roll > 0.5 ? 'rgba(210,210,210,0.10)' : 'rgba(30,30,30,0.16)';
    bctx.fillRect(px, py, s, s);
  }

  // Weathered combat gouges & stress fractures across slabs
  actx.strokeStyle = 'rgba(8, 7, 10, 0.52)';
  bctx.strokeStyle = 'rgba(22, 22, 22, 0.68)';
  actx.lineWidth = 1.2;
  bctx.lineWidth = 1.8;
  for (let f = 0; f < 14; f++) {
    let fx = rand() * size;
    let fy = rand() * size;
    actx.beginPath();
    bctx.beginPath();
    actx.moveTo(fx, fy);
    bctx.moveTo(fx, fy);
    for (let seg = 0; seg < 5; seg++) {
      fx += (rand() - 0.5) * 48;
      fy += (rand() - 0.5) * 48;
      actx.lineTo(fx, fy);
      bctx.lineTo(fx, fy);
    }
    actx.stroke();
    bctx.stroke();
  }

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.anisotropy = maxAniso;

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.colorSpace = THREE.NoColorSpace;
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.anisotropy = maxAniso;

  const roughness = new THREE.CanvasTexture(roughCanvas);
  roughness.colorSpace = THREE.NoColorSpace;
  roughness.wrapS = THREE.RepeatWrapping;
  roughness.wrapT = THREE.RepeatWrapping;
  roughness.anisotropy = maxAniso;

  return { albedo, bump, roughness };
}

/**
 * Generates weathered Roman-Gothic limestone/basalt colosseum wall courses
 * with torch-soot streaks and broad architectural masonry blocks.
 * Reason: Darkened nocturnal masonry prevents the curved stadium from reading like flat tan brick wallpaper.
 */
function createStadiumWallTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = seededNoise(314159);

  ctx.fillStyle = '#1f1c1d';
  ctx.fillRect(0, 0, size, size);

  // Broad weathered ashlar stone courses with low-contrast mortar joints
  const rows = 4;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const cols = 2;
    const colW = size / cols;
    const off = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + off;
      const y = r * rowH;
      const v = Math.floor(34 + rand() * 10);
      ctx.fillStyle = `rgb(${v + 4}, ${v + 2}, ${v + 1})`;
      ctx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);
      ctx.strokeStyle = 'rgba(14, 12, 14, 0.42)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, colW - 2, rowH - 2);
    }
  }

  // Soft vertical atmospheric rain & torch-soot weathering washes
  for (let i = 0; i < 28; i++) {
    const sx = rand() * size;
    const sw = 14 + rand() * 34;
    ctx.fillStyle = `rgba(8, 7, 10, ${0.08 + rand() * 0.12})`;
    ctx.fillRect(sx, 0, sw, size);
  }

  // Subtle carved weathered stone cornice trim line
  ctx.fillStyle = '#383029';
  ctx.fillRect(0, 18, size, 10);
  ctx.fillStyle = '#121012';
  ctx.fillRect(0, 28, size, 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Generates deep weathered oxblood-velvet & antique-bronze tournament banners suspended
 * along the stadium colonnade arches.
 * Reason: Deeper dye saturation blends authentically with moonlit stone instead of loud cartoon red flags.
 */
function createBannerTexture(maxAniso: number): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rand = seededNoise(77411);

  // Deep oxblood velvet cloth field
  ctx.fillStyle = '#4e0d14';
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical woven linen threads
  for (let x = 0; x < w; x += 3) {
    ctx.fillStyle = x % 6 === 0 ? 'rgba(255,235,210,0.025)' : 'rgba(6,4,6,0.10)';
    ctx.fillRect(x, 0, 1, h);
  }
  for (let y = 0; y < h; y += 4) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(0,0,0,0.09)' : 'rgba(255,240,220,0.018)';
    ctx.fillRect(0, y, w, 1);
  }

  // Obsidian side borders & weathered antique brass trim stripes
  ctx.fillStyle = '#110e13';
  ctx.fillRect(0, 0, 28, h);
  ctx.fillRect(w - 28, 0, 28, h);

  ctx.fillStyle = '#8b6d34';
  ctx.fillRect(30, 0, 5, h);
  ctx.fillRect(w - 35, 0, 5, h);
  ctx.fillRect(30, 22, w - 60, 7);
  ctx.fillRect(30, h - 56, w - 60, 7);

  // Subtle bone-silver humanist blade emblem stitched into velvet
  ctx.fillStyle = '#b9afa2';
  ctx.beginPath();
  ctx.moveTo(w / 2, 76);
  ctx.lineTo(w / 2 + 14, 118);
  ctx.lineTo(w / 2 + 9, 345);
  ctx.lineTo(w / 2, 372);
  ctx.lineTo(w / 2 - 9, 345);
  ctx.lineTo(w / 2 - 14, 118);
  ctx.closePath();
  ctx.fill();

  // Crossguard & dark oxblood fuller line
  ctx.fillStyle = '#8b6d34';
  ctx.fillRect(w / 2 - 38, 326, 76, 10);
  ctx.fillStyle = '#4e0d14';
  ctx.fillRect(w / 2 - 3, 115, 6, 205);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Generates a realistic moonlit twilight stadium sky dome texture featuring deep
 * twilight zenith, warm horizon torchlight atmospheric scatter, soft night cloud
 * bands, a pale crescent-lit full moon halo, and pinpoint stars.
 * Reason: Replaces the flat solid background color so looking upward during vertical
 * levitation feels genuinely open-air, atmospheric, and lifelike.
 */
function createSkyDomeTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rand = seededNoise(88123);

  // Smooth atmospheric twilight sky bands from night zenith down to warm torchlit horizon
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
  skyGrad.addColorStop(0.0, '#090b16');
  skyGrad.addColorStop(0.28, '#13182b');
  skyGrad.addColorStop(0.46, '#232438');
  skyGrad.addColorStop(0.55, '#3b2c32'); // Warm stadium brazier horizon glow
  skyGrad.addColorStop(0.66, '#1a151b');
  skyGrad.addColorStop(1.0, '#0d0b10');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  // Crisp subtle starfield in upper hemisphere
  for (let i = 0; i < 420; i++) {
    const sx = rand() * w;
    const sy = rand() * (h * 0.44);
    const r = 0.6 + rand() * 1.4;
    const alpha = 0.2 + rand() * 0.7;
    ctx.fillStyle = `rgba(235, 240, 255, ${alpha.toFixed(2)})`;
    ctx.fillRect(sx, sy, r, r);
  }

  // Pale harvest/blood-tinted full moon high in the upper sky dome
  const moonX = w * 0.24;
  const moonY = h * 0.21;
  const halo = ctx.createRadialGradient(moonX, moonY, 8, moonX, moonY, 96);
  halo.addColorStop(0, 'rgba(255, 244, 224, 0.92)');
  halo.addColorStop(0.2, 'rgba(240, 218, 192, 0.42)');
  halo.addColorStop(0.55, 'rgba(170, 165, 195, 0.12)');
  halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(moonX, moonY, 96, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fff5e4';
  ctx.beginPath();
  ctx.arc(moonX, moonY, 16, 0, Math.PI * 2);
  ctx.fill();

  // Soft layered nocturnal stratus cloud wisps near horizon & mid-sky
  for (let i = 0; i < 65; i++) {
    const cx = rand() * w;
    const cy = h * (0.24 + rand() * 0.28);
    const rx = 55 + rand() * 140;
    const ry = 8 + rand() * 20;
    const cGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    const warmCloud = cy > h * 0.42;
    cGrad.addColorStop(0, warmCloud ? 'rgba(98, 68, 62, 0.24)' : 'rgba(56, 62, 88, 0.22)');
    cGrad.addColorStop(1, 'rgba(20, 20, 32, 0)');
    ctx.fillStyle = cGrad;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Generates brushed folded Damascus steel textures for the player greatsword and
 * rival sentient blades so metallic reflections show forged striation grain.
 */
function createDamascusSteelTextures(maxAniso: number): {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const size = 256;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const actx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  actx.fillStyle = '#303138';
  actx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const wave =
        Math.sin(x * 0.14 + Math.sin(y * 0.045) * 3.2) * 0.5 +
        Math.cos((x + y * 0.35) * 0.08) * 0.5;
      const v = Math.floor(66 + wave * 28);
      actx.fillStyle = `rgb(${v}, ${v + 2}, ${v + 6})`;
      actx.fillRect(x, y, 2, 2);

      const bv = Math.floor(128 + wave * 34);
      bctx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
      bctx.fillRect(x, y, 2, 2);
    }
  }

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.anisotropy = maxAniso;

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.colorSpace = THREE.NoColorSpace;
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.anisotropy = maxAniso;

  return { albedo, bump };
}

/**
 * Generates an architectural humanist-modernist inlaid stone & brass dueling ring
 * etched into the stadium floor with worn weathering so it integrates naturally
 * into the stone paving.
 */
function createFloorSigilTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;

  ctx.clearRect(0, 0, size, size);

  // Outer weathered antique-bronze architectural compass rings
  // Reason: Muted bronze and dried oxblood inlays read like real carved stone metal rather than neon paint.
  ctx.strokeStyle = 'rgba(155, 128, 76, 0.55)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(c, c, 468, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(205, 198, 186, 0.24)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(c, c, 444, 0, Math.PI * 2);
  ctx.stroke();

  // Inner weathered oxblood tournament ring
  ctx.strokeStyle = 'rgba(148, 28, 36, 0.52)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(c, c, 290, 0, Math.PI * 2);
  ctx.stroke();

  // Subtle octagonal inscribed geometry
  ctx.strokeStyle = 'rgba(155, 128, 76, 0.42)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const x = c + Math.cos(a) * 444;
    const y = c + Math.sin(a) * 444;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.stroke();

  // Subtle radial sightlines
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const inner = i % 2 === 0 ? 130 : 290;
    const outer = i % 2 === 0 ? 468 : 444;
    ctx.strokeStyle = i % 4 === 0 ? 'rgba(148, 28, 36, 0.42)' : 'rgba(205, 198, 186, 0.16)';
    ctx.lineWidth = i % 4 === 0 ? 3.5 : 1.5;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * inner, c + Math.sin(a) * inner);
    ctx.lineTo(c + Math.cos(a) * outer, c + Math.sin(a) * outer);
    ctx.stroke();
  }

  // Quiet center plinth inlay diamond
  ctx.strokeStyle = 'rgba(205, 198, 186, 0.42)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(c, c - 90);
  ctx.lineTo(c + 52, c);
  ctx.lineTo(c, c + 90);
  ctx.lineTo(c - 52, c);
  ctx.closePath();
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAniso;
  return texture;
}

/**
 * Generates a soft dark contact shadow disc placed beneath levitating blades and
 * stone props so every floating entity reads cleanly against the arena stonework.
 */
function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;

  const grad = ctx.createRadialGradient(c, c, 4, c, c, c);
  grad.addColorStop(0, 'rgba(4, 3, 6, 0.88)');
  grad.addColorStop(0.55, 'rgba(4, 3, 6, 0.36)');
  grad.addColorStop(1, 'rgba(4, 3, 6, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Constructs and returns the complete procedural texture pack for the realistic stadium.
 */
export function createArenaTexturePack(maxAnisotropy: number): ArenaTexturePack {
  const safeAniso = Math.max(1, Math.min(maxAnisotropy, 8));
  const stone = createBasaltStoneTextures(safeAniso);
  const stadiumWallAlbedo = createStadiumWallTexture(safeAniso);
  const bannerAlbedo = createBannerTexture(safeAniso);
  const skyDome = createSkyDomeTexture();
  const steel = createDamascusSteelTextures(safeAniso);
  const floorSigil = createFloorSigilTexture(safeAniso);
  const contactShadow = createContactShadowTexture();

  return {
    stoneAlbedo: stone.albedo,
    stoneBump: stone.bump,
    stoneRoughness: stone.roughness,
    stadiumWallAlbedo,
    bannerAlbedo,
    skyDome,
    steelAlbedo: steel.albedo,
    steelBump: steel.bump,
    floorSigil,
    contactShadow,
    dispose: () => {
      stone.albedo.dispose();
      stone.bump.dispose();
      stone.roughness.dispose();
      stadiumWallAlbedo.dispose();
      bannerAlbedo.dispose();
      skyDome.dispose();
      steel.albedo.dispose();
      steel.bump.dispose();
      floorSigil.dispose();
      contactShadow.dispose();
    },
  };
}
