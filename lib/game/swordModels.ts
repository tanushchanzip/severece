/**
 * File: /lib/game/swordModels.ts
 * Reason: Build intricate 7-12 part composite procedural 3D models (beveled
 * ExtrudeGeometry blades, LatheGeometry pommels, sculptural crossguards, orbiting
 * halo rings) for both the player's first-person greatsword and all four rival
 * tournament archetypes, plus the open-air Ossuary Sanctum stone arena.
 */

import * as THREE from 'three';
import type { RivalArchetype } from './types';
import type { ArenaTexturePack } from './textures';

/** Mutable visual references returned for the player's first-person blade rig. */
export interface PlayerBladeVisuals {
  root: THREE.Group;
  veinMat: THREE.MeshStandardMaterial;
  orbitRingA: THREE.Mesh;
  orbitRingB: THREE.Mesh;
  slashRibbon: THREE.Group;
  slashOuterMat: THREE.MeshBasicMaterial;
  slashCoreMat: THREE.MeshBasicMaterial;
  chargeAura: THREE.Mesh;
  chargeAuraMat: THREE.MeshBasicMaterial;
}

/** Mutable visual references returned for each rival sentient sword actor. */
export interface RivalSwordVisuals {
  root: THREE.Group;
  bladePivot: THREE.Group;
  accentMat: THREE.MeshStandardMaterial;
  steelMat: THREE.MeshStandardMaterial;
  haloGroup: THREE.Group;
  aegisGroup: THREE.Group;
  contactShadow: THREE.Mesh;
}

/**
 * Helper constructing a sharp beveled extruded blade profile along the +Y axis
 * so every sword reads as a sculpted forged weapon rather than a flat box.
 */
function createBeveledBladeGeometry(
  halfWidthBase: number,
  halfWidthMid: number,
  length: number,
  thickness: number,
  notched = false
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-halfWidthBase, 0);
  if (notched) {
    shape.lineTo(-halfWidthBase * 1.15, length * 0.25);
    shape.lineTo(-halfWidthBase * 0.78, length * 0.32);
    shape.lineTo(-halfWidthMid * 1.18, length * 0.65);
    shape.lineTo(-halfWidthMid * 0.9, length * 0.72);
    shape.lineTo(-halfWidthMid * 0.75, length * 0.88);
    shape.lineTo(0, length);
    shape.lineTo(halfWidthMid * 0.95, length * 0.84);
    shape.lineTo(halfWidthMid * 1.1, length * 0.55);
    shape.lineTo(halfWidthBase * 1.05, length * 0.15);
    shape.lineTo(halfWidthBase, 0);
  } else {
    shape.lineTo(-halfWidthMid, length * 0.78);
    shape.lineTo(0, length);
    shape.lineTo(halfWidthMid, length * 0.78);
    shape.lineTo(halfWidthBase, 0);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.65,
    bevelSize: halfWidthBase * 0.22,
    bevelSegments: 2,
    steps: 1,
  });

  // Center extrusion depth on Z = 0 so the blade aligns symmetrically along its spine.
  geo.translate(0, 0, -thickness / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Constructs the player's sentient first-person cursed greatsword ("VOWBREAKER").
 * Reason: Slenderized blade taper and added a dual-layer kinetic slash arc plus
 * skewer charge aura so pitching the sword forward into first-person depth looks
 * razor-sharp, menacing, and never blocks the player's sightline like a thick paddle.
 */
export function buildPlayerGreatsword(textures: ArenaTexturePack): PlayerBladeVisuals {
  const root = new THREE.Group();

  // Primary folded Damascus steel blade material (high metalness, low roughness)
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.steelAlbedo,
    bumpMap: textures.steelBump,
    bumpScale: 0.022,
    metalness: 0.94,
    roughness: 0.18,
  });

  // Dark obsidian fuller core material
  const obsidianMat = new THREE.MeshStandardMaterial({
    color: 0x141218,
    metalness: 0.58,
    roughness: 0.4,
  });

  // Burnished cathedral brass architectural guard material
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xc8a14d,
    metalness: 0.9,
    roughness: 0.24,
  });

  // Matte wrapped grip material for high roughness contrast (> 0.55 delta)
  const gripMat = new THREE.MeshStandardMaterial({
    color: 0x261d1d,
    metalness: 0.08,
    roughness: 0.86,
  });

  // Arterial crimson wrath vein running up the fuller channel
  const veinMat = new THREE.MeshStandardMaterial({
    color: 0xc91d2a,
    emissive: new THREE.Color(0xc91d2a),
    emissiveIntensity: 1.5,
    metalness: 0.3,
    roughness: 0.22,
  });

  // 1. Primary Greatsword Blade (sleek lethal taper engineered for first-person foreshortening)
  const bladeGeo = createBeveledBladeGeometry(0.092, 0.054, 2.05, 0.02, false);
  const bladeMesh = new THREE.Mesh(bladeGeo, steelMat);
  bladeMesh.position.set(0, 0.14, 0);
  root.add(bladeMesh);

  // 2. Sculpted Obsidian Spine Fuller
  const spineGeo = createBeveledBladeGeometry(0.036, 0.018, 1.55, 0.032, false);
  const spineMesh = new THREE.Mesh(spineGeo, obsidianMat);
  spineMesh.position.set(0, 0.14, 0);
  root.add(spineMesh);

  // 3. Emissive Crimson Wrath Vein Inlay
  const veinGeo = new THREE.BoxGeometry(0.018, 1.45, 0.044);
  const veinMesh = new THREE.Mesh(veinGeo, veinMat);
  veinMesh.position.set(0, 0.92, 0);
  root.add(veinMesh);

  // 4. Swept Modernist-Gothic Winged Crossguard (ExtrudeGeometry)
  const guardShape = new THREE.Shape();
  guardShape.moveTo(-0.32, 0.06);
  guardShape.lineTo(-0.14, -0.05);
  guardShape.lineTo(0, -0.08);
  guardShape.lineTo(0.14, -0.05);
  guardShape.lineTo(0.32, 0.06);
  guardShape.lineTo(0.22, 0.12);
  guardShape.lineTo(0.08, 0.04);
  guardShape.lineTo(-0.08, 0.04);
  guardShape.lineTo(-0.22, 0.12);
  guardShape.closePath();

  const guardGeo = new THREE.ExtrudeGeometry(guardShape, {
    depth: 0.065,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.011,
    bevelSegments: 2,
  });
  guardGeo.translate(0, 0, -0.0325);
  const guardMesh = new THREE.Mesh(guardGeo, brassMat);
  guardMesh.position.set(0, 0.12, 0);
  root.add(guardMesh);

  // 5. Center Crossguard Relic Medallion
  const coreGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.054, 0), veinMat);
  coreGem.scale.set(0.85, 1.35, 0.65);
  coreGem.position.set(0, 0.11, 0);
  root.add(coreGem);

  // 6. Lathed Ergonomic Hilt Grip
  const hiltProfile = [
    new THREE.Vector2(0.036, 0),
    new THREE.Vector2(0.03, -0.14),
    new THREE.Vector2(0.035, -0.26),
    new THREE.Vector2(0.026, -0.38),
    new THREE.Vector2(0.042, -0.44),
  ];
  const hiltGeo = new THREE.LatheGeometry(hiltProfile, 12);
  const hiltMesh = new THREE.Mesh(hiltGeo, gripMat);
  hiltMesh.position.set(0, 0.08, 0);
  root.add(hiltMesh);

  // 7. Faceted Brass Counterweight Pommel
  const pommelMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.064, 0), brassMat);
  pommelMesh.position.set(0, -0.4, 0);
  root.add(pommelMesh);

  // 8 & 9. Twin Floating Telekinetic Stabilizer Shards orbiting the fuller
  const shardGeo = new THREE.OctahedronGeometry(0.04, 0);
  const orbitRingA = new THREE.Mesh(shardGeo, brassMat);
  orbitRingA.scale.set(0.42, 2.2, 0.42);
  orbitRingA.position.set(-0.2, 0.56, 0);
  root.add(orbitRingA);

  const orbitRingB = new THREE.Mesh(shardGeo, veinMat);
  orbitRingB.scale.set(0.42, 2.2, 0.42);
  orbitRingB.position.set(0.2, 0.56, 0);
  root.add(orbitRingB);

  // 10. Sculpted Dual-Layer Kinetic Slash Arc (razor bone-white core + crimson blood edge)
  const slashRibbon = new THREE.Group();
  const outerShape = new THREE.Shape();
  outerShape.absarc(0, 0, 1.95, -Math.PI * 0.44, Math.PI * 0.44, false);
  outerShape.absarc(0, 0, 1.38, Math.PI * 0.44, -Math.PI * 0.44, true);
  outerShape.closePath();

  const slashOuterMat = new THREE.MeshBasicMaterial({
    color: 0xe02433,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const outerArcMesh = new THREE.Mesh(new THREE.ShapeGeometry(outerShape, 18), slashOuterMat);
  slashRibbon.add(outerArcMesh);

  const coreShape = new THREE.Shape();
  coreShape.absarc(0, 0, 1.92, -Math.PI * 0.36, Math.PI * 0.36, false);
  coreShape.absarc(0, 0, 1.76, Math.PI * 0.36, -Math.PI * 0.36, true);
  coreShape.closePath();

  const slashCoreMat = new THREE.MeshBasicMaterial({
    color: 0xf2ece1,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const coreArcMesh = new THREE.Mesh(new THREE.ShapeGeometry(coreShape, 18), slashCoreMat);
  coreArcMesh.position.z = 0.01;
  slashRibbon.add(coreArcMesh);

  // 11. Charged Skewer Thrust Tip Aura Spire (scales & glows fiercely when holding LMB)
  const chargeAuraMat = new THREE.MeshBasicMaterial({
    color: 0xf2ece1,
    transparent: true,
    opacity: 0,
    wireframe: true,
    depthWrite: false,
  });
  const chargeAura = new THREE.Mesh(new THREE.ConeGeometry(0.26, 2.3, 6, 1, true), chargeAuraMat);
  chargeAura.position.set(0, 1.25, 0);
  root.add(chargeAura);

  return {
    root,
    veinMat,
    orbitRingA,
    orbitRingB,
    slashRibbon,
    slashOuterMat,
    slashCoreMat,
    chargeAura,
    chargeAuraMat,
  };
}

/**
 * Constructs a distinct composite procedural 3D rival sentient sword mesh for
 * each tournament boss archetype, complete with floating gyroscopic halo rings,
 * optional Aegis shield plates, and grounded radial contact shadow.
 */
export function buildRivalSwordMesh(
  archetype: RivalArchetype,
  textures: ArenaTexturePack,
  variantIndex = 0
): RivalSwordVisuals {
  const root = new THREE.Group();
  const bladePivot = new THREE.Group();
  root.add(bladePivot);

  // Per-archetype signature material palettes (no generic neon cyan/magenta slop)
  const accentColors: Record<RivalArchetype, number> = {
    vespera_rapier: 0xd9385a, // Razor wine-crimson
    malakor_cleaver: 0xe85d1a, // Molten furnace ember
    twin_scythes: variantIndex === 0 ? 0xc29b48 : 0xc91d2a, // Burnished gold vs arterial crimson
    sovereign_eclipse: 0xe3b857, // Sovereign cathedral gold
  };

  const steelTints: Record<RivalArchetype, number> = {
    vespera_rapier: 0xd8dce8,
    malakor_cleaver: 0x454148,
    twin_scythes: variantIndex === 0 ? 0xe5dfd2 : 0x2f2c34,
    sovereign_eclipse: 0x1d1a22,
  };

  const steelMat = new THREE.MeshStandardMaterial({
    color: steelTints[archetype],
    map: textures.steelAlbedo,
    bumpMap: textures.steelBump,
    bumpScale: 0.025,
    metalness: 0.9,
    roughness: archetype === 'malakor_cleaver' ? 0.38 : 0.2,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColors[archetype],
    emissive: new THREE.Color(accentColors[archetype]),
    emissiveIntensity: 1.5,
    metalness: 0.45,
    roughness: 0.25,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x18161b,
    metalness: 0.35,
    roughness: 0.72,
  });

  if (archetype === 'vespera_rapier') {
    // Needle-thin aristocratic fencing estoc with twin gyroscopic basket rings
    const blade = new THREE.Mesh(
      createBeveledBladeGeometry(0.095, 0.032, 3.25, 0.038, false),
      steelMat
    );
    blade.position.y = 0.2;
    bladePivot.add(blade);

    const coreLine = new THREE.Mesh(new THREE.BoxGeometry(0.03, 2.5, 0.07), accentMat);
    coreLine.position.y = 1.55;
    bladePivot.add(coreLine);

    const basketA = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.038, 10, 24), darkTrimMat);
    basketA.rotation.x = Math.PI / 2;
    basketA.position.y = 0.22;
    bladePivot.add(basketA);

    const basketB = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.028, 10, 24), accentMat);
    basketB.rotation.y = Math.PI / 4;
    basketB.position.y = 0.22;
    bladePivot.add(basketB);

    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.85, 10), darkTrimMat);
    grip.position.y = -0.28;
    bladePivot.add(grip);

    const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), accentMat);
    pommel.position.y = -0.75;
    bladePivot.add(pommel);
  } else if (archetype === 'malakor_cleaver') {
    // Colossal notched iron executioner greatsword with furnace spine ribs
    const slab = new THREE.Mesh(
      createBeveledBladeGeometry(0.36, 0.31, 3.55, 0.08, true),
      steelMat
    );
    slab.position.y = 0.15;
    bladePivot.add(slab);

    // Molten ember vents inlaid along the massive blade spine
    for (let i = 0; i < 4; i++) {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.45, 0.14), accentMat);
      vent.position.set(0, 0.75 + i * 0.68, 0);
      bladePivot.add(vent);
    }

    const collar = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.26, 0.28), darkTrimMat);
    collar.position.y = 0.08;
    bladePivot.add(collar);

    const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.55, 6), accentMat);
    hornL.position.set(-0.56, 0.28, 0);
    hornL.rotation.z = 0.55;
    bladePivot.add(hornL);

    const hornR = hornL.clone();
    hornR.position.x = 0.56;
    hornR.rotation.z = -0.55;
    bladePivot.add(hornR);

    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.05, 8), darkTrimMat);
    handle.position.y = -0.55;
    bladePivot.add(handle);
  } else if (archetype === 'twin_scythes') {
    // Sweeping crescent war-scythe silhouette built with custom ExtrudeGeometry arc
    const scytheShape = new THREE.Shape();
    scytheShape.moveTo(0, 0);
    scytheShape.quadraticCurveTo(0.85, 1.15, 0.25, 2.75);
    scytheShape.quadraticCurveTo(0.05, 2.95, -0.45, 2.55);
    scytheShape.quadraticCurveTo(0.35, 1.65, -0.14, 0.2);
    scytheShape.closePath();

    const bladeGeo = new THREE.ExtrudeGeometry(scytheShape, {
      depth: 0.055,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.02,
      bevelSegments: 2,
    });
    bladeGeo.translate(0, 0, -0.0275);
    const crescent = new THREE.Mesh(bladeGeo, steelMat);
    crescent.position.y = 0.25;
    bladePivot.add(crescent);

    const spineEdge = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.04, 8, 20, Math.PI * 0.72), accentMat);
    spineEdge.position.set(-0.22, 1.55, 0);
    spineEdge.rotation.z = -0.65;
    bladePivot.add(spineEdge);

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 1.5, 10), darkTrimMat);
    shaft.position.y = -0.35;
    bladePivot.add(shaft);

    const finial = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.42, 6), accentMat);
    finial.rotation.x = Math.PI;
    finial.position.y = -1.25;
    bladePivot.add(finial);
  } else {
    // Sovereign Zero (Championship Boss): Monumental split-blade Eclipse Relic
    const bladeHalfGeo = createBeveledBladeGeometry(0.14, 0.09, 3.8, 0.055, false);
    const bladeLeft = new THREE.Mesh(bladeHalfGeo, steelMat);
    bladeLeft.position.set(-0.24, 0.25, 0);
    bladePivot.add(bladeLeft);

    const bladeRight = new THREE.Mesh(bladeHalfGeo, steelMat);
    bladeRight.position.set(0.24, 0.25, 0);
    bladePivot.add(bladeRight);

    // Suspended solar eclipse core trapped between the split obsidian blades
    const eclipseCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 1), accentMat);
    eclipseCore.position.set(0, 1.55, 0);
    bladePivot.add(eclipseCore);

    const bridge = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.24, 0.24), darkTrimMat);
    bridge.position.y = 0.22;
    bladePivot.add(bridge);

    const crownBar = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.09, 0.28), accentMat);
    crownBar.position.y = 0.22;
    bladePivot.add(crownBar);

    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 1.15, 10), darkTrimMat);
    hilt.position.y = -0.45;
    bladePivot.add(hilt);

    const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), accentMat);
    pommel.position.y = -1.12;
    bladePivot.add(pommel);
  }

  // Enable shadow casting across all rival sword sub-parts
  bladePivot.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = true;
    }
  });

  // Floating sentient aura halo orbiting behind the weapon hilt
  const haloGroup = new THREE.Group();
  haloGroup.position.y = 1.1;
  const haloRing = new THREE.Mesh(
    new THREE.TorusGeometry(archetype === 'sovereign_eclipse' ? 1.35 : 0.92, 0.03, 8, 32),
    accentMat
  );
  haloGroup.add(haloRing);

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const runeShard = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), accentMat);
    runeShard.scale.set(0.5, 1.6, 0.5);
    const r = archetype === 'sovereign_eclipse' ? 1.35 : 0.92;
    runeShard.position.set(Math.cos(a) * r, Math.sin(a) * r, 0);
    haloGroup.add(runeShard);
  }
  root.add(haloGroup);

  // Orbiting Aegis guard plates (visible whenever the boss raises its guard stance)
  const aegisGroup = new THREE.Group();
  aegisGroup.visible = false;
  const plateGeo = new THREE.BoxGeometry(0.65, 1.45, 0.08);
  const plateMat = new THREE.MeshStandardMaterial({
    color: 0xc29b48,
    emissive: new THREE.Color(0xc29b48),
    emissiveIntensity: 0.75,
    metalness: 0.85,
    roughness: 0.25,
    transparent: true,
    opacity: 0.88,
  });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const plate = new THREE.Mesh(plateGeo, plateMat);
    plate.position.set(Math.cos(a) * 1.45, 1.2, Math.sin(a) * 1.45);
    plate.lookAt(0, 1.2, 0);
    aegisGroup.add(plate);
  }
  root.add(aegisGroup);

  // Soft contact shadow disc projected on the arena floor directly beneath the levitating sword
  const shadowGeo = new THREE.CircleGeometry(1.45, 24);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.025;
  root.add(contactShadow);

  return {
    root,
    bladePivot,
    accentMat,
    steelMat,
    haloGroup,
    aegisGroup,
    contactShadow,
  };
}

/** Metadata stored per instanced stadium spectator so ArenaEngine can animate cheers. */
export interface CrowdSpectatorData {
  x: number;
  baseY: number;
  z: number;
  rotY: number;
  scaleX: number;
  scaleY: number;
  phase: number;
}

/** Handles returned by buildArenaEnvironment for real-time stadium life animation. */
export interface ArenaEnvironmentResult {
  arenaRadius: number;
  floatingMonoliths: THREE.Object3D[];
  crowdMesh: THREE.InstancedMesh;
  crowdHeadMesh: THREE.InstancedMesh;
  crowdData: CrowdSpectatorData[];
  banners: THREE.Mesh[];
  brazierFlames: THREE.Mesh[];
}

/**
 * Constructs the monumental, lifelike 3-Tier Gladiatorial Colosseum Stadium:
 * - Atmospheric moonlit night sky dome with stars, clouds & warm torchlit horizon
 * - 24-sided honed travertine-basalt fighting floor with roughness & bump relief
 * - Recessed iron drainage trench & carved 3m podium wall with bronze railings
 * - North & South arched iron portcullis fighters' gates (Portae) + suspended Sovereign crest
 * - 3-tier stepped stone Cavea seating bowl with radial vomitoria stairs & 320 cheering spectators
 * - 24-bay arched upper colonnade gallery with billowing crimson/gold heraldic banners
 * - 8 monumental iron floodlight braziers with flickering flames & volumetric light beams
 * Reason: Replaces the abstract dark slab in void with a real, lived-in stadium
 * while keeping draw calls lean through InstancedMesh batching.
 */
export function buildArenaEnvironment(
  scene: THREE.Scene,
  textures: ArenaTexturePack
): ArenaEnvironmentResult {
  const arenaRadius = 24.0;
  const floatingMonoliths: THREE.Object3D[] = [];
  const banners: THREE.Mesh[] = [];
  const brazierFlames: THREE.Mesh[] = [];

  // 0. Open-Air Moonlit Night Sky Dome (encloses entire stadium seamlessly)
  const skyDomeGeo = new THREE.SphereGeometry(145, 28, 18);
  const skyDomeMat = new THREE.MeshBasicMaterial({
    map: textures.skyDome,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyDomeMesh = new THREE.Mesh(skyDomeGeo, skyDomeMat);
  skyDomeMesh.position.y = 8;
  scene.add(skyDomeMesh);

  // Tile worn travertine-basalt stone maps across the arena fighting floor
  const floorColor = textures.stoneAlbedo.clone();
  floorColor.needsUpdate = true;
  floorColor.repeat.set(9, 9);

  const floorBump = textures.stoneBump.clone();
  floorBump.needsUpdate = true;
  floorBump.repeat.set(9, 9);

  const floorRough = textures.stoneRoughness.clone();
  floorRough.needsUpdate = true;
  floorRough.repeat.set(9, 9);

  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: floorColor,
    bumpMap: floorBump,
    bumpScale: 0.085,
    roughnessMap: floorRough,
    roughness: 0.84,
    metalness: 0.09,
  });

  // Coursed weathered limestone/basalt masonry for podium walls, seating tiers & upper arcade
  // Reason: Reduced repeat (10x1.5) and darkened tint eliminate noisy brick static across curved walls.
  const wallColor = textures.stadiumWallAlbedo.clone();
  wallColor.needsUpdate = true;
  wallColor.repeat.set(10, 1.5);

  const stadiumWallMat = new THREE.MeshStandardMaterial({
    color: 0xb2a9a0,
    map: wallColor,
    bumpMap: textures.stoneBump,
    bumpScale: 0.06,
    roughness: 0.88,
    metalness: 0.05,
  });

  const tierStoneMat = new THREE.MeshStandardMaterial({
    color: 0x3b3533,
    map: textures.stadiumWallAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.05,
    roughness: 0.92,
    metalness: 0.04,
  });

  const darkIronMat = new THREE.MeshStandardMaterial({
    color: 0x1a181e,
    roughness: 0.52,
    metalness: 0.78,
  });

  const brassTrimMat = new THREE.MeshStandardMaterial({
    color: 0x8a6d38,
    metalness: 0.78,
    roughness: 0.42,
  });

  const emberBedMat = new THREE.MeshStandardMaterial({
    color: 0x4a1208,
    emissive: new THREE.Color(0xc83a10),
    emissiveIntensity: 1.5,
    roughness: 0.85,
  });

  const warmFlameMat = new THREE.MeshBasicMaterial({
    color: 0xe87b28,
    transparent: true,
    opacity: 0.74,
    depthWrite: false,
    toneMapped: false,
  });

  const hotFlameCoreMat = new THREE.MeshBasicMaterial({
    color: 0xffd794,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    toneMapped: false,
  });

  // 1. Primary 24-Sided Honed Volcanic-Basalt Arena Fighting Pit (top flush at Y = 0)
  const floorGeo = new THREE.CylinderGeometry(arenaRadius + 0.8, arenaRadius + 2.0, 2.4, 24);
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.y = -1.2;
  floorMesh.receiveShadow = true;
  scene.add(floorMesh);

  // Recessed iron drainage trench ring circling the edge of the combat floor
  const trenchRing = new THREE.Mesh(
    new THREE.RingGeometry(arenaRadius - 1.15, arenaRadius - 0.15, 48),
    darkIronMat
  );
  trenchRing.rotation.x = -Math.PI / 2;
  trenchRing.position.y = 0.015;
  scene.add(trenchRing);

  // Subtle etched stone & weathered bronze dueling ring (low opacity so stone dominates cleanly)
  // Reason: High opacity red/white floor lines distracted from combat and title typography.
  const sigilGeo = new THREE.PlaneGeometry(34, 34);
  sigilGeo.rotateX(-Math.PI / 2);
  const sigilMat = new THREE.MeshBasicMaterial({
    map: textures.floorSigil,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const sigilMesh = new THREE.Mesh(sigilGeo, sigilMat);
  sigilMesh.position.y = 0.028;
  scene.add(sigilMesh);

  // 2. Gladiatorial Podium Wall (3.0m tall protective stone wall + coping + wrought-iron parapet)
  const podiumGeo = new THREE.CylinderGeometry(arenaRadius + 1.4, arenaRadius + 0.6, 3.0, 24, 1, true);
  const podiumMat = stadiumWallMat.clone();
  podiumMat.side = THREE.DoubleSide;
  const podiumWall = new THREE.Mesh(podiumGeo, podiumMat);
  podiumWall.position.y = 1.5;
  podiumWall.receiveShadow = true;
  scene.add(podiumWall);

  // Flat travertine coping cap atop the 3m podium wall
  const copingGeo = new THREE.RingGeometry(arenaRadius + 0.55, arenaRadius + 2.4, 32);
  copingGeo.rotateX(-Math.PI / 2);
  const copingMesh = new THREE.Mesh(copingGeo, tierStoneMat);
  copingMesh.position.y = 3.02;
  copingMesh.receiveShadow = true;
  scene.add(copingMesh);

  // Dark wrought-iron safety parapet rail encircling the front of the podium wall
  // Reason: Replaces bright yellow horizontal stripe with realistic dark forged ironwork.
  const ironRail = new THREE.Mesh(
    new THREE.TorusGeometry(arenaRadius + 0.8, 0.075, 8, 48),
    darkIronMat
  );
  ironRail.rotation.x = Math.PI / 2;
  ironRail.position.y = 3.42;
  scene.add(ironRail);

  // 3. North & South Monumental Fighters' Portcullis Tunnel Gates (Portae Triumphalis)
  const buildPortcullisGate = (zSign: 1 | -1, withImperialBox: boolean) => {
    const gateGroup = new THREE.Group();
    gateGroup.position.set(0, 0, zSign * (arenaRadius + 0.85));
    if (zSign > 0) gateGroup.rotation.y = Math.PI;

    // Dark recessed tunnel interior behind the iron bars
    const tunnelVoid = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 6.2, 2.2),
      new THREE.MeshBasicMaterial({ color: 0x060508 })
    );
    tunnelVoid.position.set(0, 3.1, -1.2);
    gateGroup.add(tunnelVoid);

    // Flanked travertine gate piers & massive carved stone arch lintel
    const pierGeo = new THREE.BoxGeometry(2.2, 8.8, 2.6);
    const leftPier = new THREE.Mesh(pierGeo, stadiumWallMat);
    leftPier.position.set(-4.4, 4.4, 0);
    gateGroup.add(leftPier);

    const rightPier = new THREE.Mesh(pierGeo, stadiumWallMat);
    rightPier.position.set(4.4, 4.4, 0);
    gateGroup.add(rightPier);

    const lintel = new THREE.Mesh(new THREE.BoxGeometry(11.6, 2.1, 3.0), stadiumWallMat);
    lintel.position.set(0, 8.6, 0.15);
    gateGroup.add(lintel);

    // Antique bronze cornice band across gate arch
    const lintelTrim = new THREE.Mesh(new THREE.BoxGeometry(11.8, 0.22, 3.15), brassTrimMat);
    lintelTrim.position.set(0, 7.55, 0.15);
    gateGroup.add(lintelTrim);

    // Wrought-iron vertical & horizontal portcullis grate bars
    for (let b = -3; b <= 3; b++) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 6.2, 6), darkIronMat);
      bar.position.set(b * 0.95, 3.1, 0.1);
      gateGroup.add(bar);
    }
    for (let h = 1; h <= 4; h++) {
      const cross = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.13, 0.16), darkIronMat);
      cross.position.set(0, h * 1.45, 0.1);
      gateGroup.add(cross);
    }

    // Dignified Roman-Gothic Stone Imperial Tribune crowning the North Gate
    // Reason: Replaces the cartoonish glowing pink torus ring & white wedge with grounded architecture.
    if (withImperialBox) {
      const tribunePlinth = new THREE.Mesh(new THREE.BoxGeometry(12.4, 1.1, 3.8), tierStoneMat);
      tribunePlinth.position.set(0, 10.2, -0.6);
      gateGroup.add(tribunePlinth);

      for (const cx of [-4.6, -1.7, 1.7, 4.6]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 4.8, 10), stadiumWallMat);
        col.position.set(cx, 13.1, -0.2);
        gateGroup.add(col);
      }

      const canopySlab = new THREE.Mesh(new THREE.BoxGeometry(13.2, 0.85, 4.4), stadiumWallMat);
      canopySlab.position.set(0, 15.85, -0.4);
      gateGroup.add(canopySlab);

      const canopyCrown = new THREE.Mesh(new THREE.BoxGeometry(13.6, 0.24, 4.6), brassTrimMat);
      canopyCrown.position.set(0, 16.35, -0.4);
      gateGroup.add(canopyCrown);
    }

    scene.add(gateGroup);
  };
  buildPortcullisGate(-1, true);
  buildPortcullisGate(1, false);

  // 4. 3-Tier Stepped Stadium Seating Bowl (Cavea: 12 rising concentric stone rows)
  const tierCount = 12;
  const tierStartR = arenaRadius + 2.2;
  const tierStepR = 1.68;
  const tierStartY = 3.0;
  const tierStepY = 1.15;

  for (let t = 0; t < tierCount; t++) {
    const isConcourseBreak = t === 4 || t === 8;
    const innerR = tierStartR + t * tierStepR;
    const outerR = innerR + (isConcourseBreak ? tierStepR * 1.35 : tierStepR + 0.15);
    const topY = tierStartY + t * tierStepY + (t >= 4 ? 0.8 : 0) + (t >= 8 ? 0.8 : 0);

    const treadGeo = new THREE.RingGeometry(innerR, outerR, 32);
    treadGeo.rotateX(-Math.PI / 2);
    const tread = new THREE.Mesh(treadGeo, isConcourseBreak ? stadiumWallMat : tierStoneMat);
    tread.position.y = topY;
    scene.add(tread);

    const riserH = isConcourseBreak ? tierStepY + 0.85 : tierStepY + 0.1;
    const riserGeo = new THREE.CylinderGeometry(innerR, innerR, riserH, 32, 1, true);
    const riserMat = isConcourseBreak ? stadiumWallMat.clone() : tierStoneMat.clone();
    riserMat.side = THREE.BackSide;
    const riser = new THREE.Mesh(riserGeo, riserMat);
    riser.position.y = topY - riserH * 0.5;
    scene.add(riser);

    // Subtle dark wrought-iron concourse railing (removes glaring yellow horizontal lines)
    if (isConcourseBreak) {
      const tierRail = new THREE.Mesh(
        new THREE.TorusGeometry(innerR + 0.15, 0.065, 6, 48),
        darkIronMat
      );
      tierRail.rotation.x = Math.PI / 2;
      tierRail.position.y = topY + 0.62;
      scene.add(tierRail);
    }
  }

  // 8 Radial Vomitoria Stone Stair Aisles climbing flush along the stadium bowl rake.
  // Reason: Setting rotation.order = 'YXZ' applies radial yaw first, then local pitch so
  // every staircase lies flush against the rising Cavea tiers all 360° around the stadium.
  const aisleGeo = new THREE.BoxGeometry(1.85, 0.55, 22.5);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const midR = tierStartR + 10.6;
    const aisle = new THREE.Mesh(aisleGeo, stadiumWallMat);
    aisle.position.set(Math.cos(a) * midR, 10.1, Math.sin(a) * midR);
    aisle.rotation.order = 'YXZ';
    aisle.rotation.y = -a + Math.PI / 2;
    aisle.rotation.x = -0.56;
    scene.add(aisle);
  }

  // 5. Living Atmospheric Nocturnal Spectator Crowd (520 hooded silhouettes nestled in shadow)
  // Reason: Replacing bright white sphere heads and bright cones with hooded dark wool silhouettes
  // eliminates the polka-dot bowling-pin visual noise while preserving a breathing colosseum crowd.
  const crowdBodyGeo = new THREE.CylinderGeometry(0.32, 0.37, 0.78, 7);
  const crowdBodyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.94,
    metalness: 0.02,
  });

  const crowdHeadGeo = new THREE.SphereGeometry(0.155, 7, 6);
  const crowdHeadMat = new THREE.MeshStandardMaterial({
    color: 0x221e24,
    roughness: 0.94,
    metalness: 0.02,
  });

  const crowdData: CrowdSpectatorData[] = [];
  const cloakPalette = [
    new THREE.Color(0x161419), // Deep night wool
    new THREE.Color(0x2c1318), // Shadowed oxblood cloak
    new THREE.Color(0x1e1c22), // Ash charcoal
    new THREE.Color(0x28211b), // Weathered umber linen
    new THREE.Color(0x151923), // Midnight slate
    new THREE.Color(0x221d1c), // Dark soot mantle
  ];

  let seed = 4219;
  const nextRand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let t = 0; t < tierCount; t++) {
    if (t === 4 || t === 8) continue;
    const r = tierStartR + t * tierStepR + 0.82;
    const y = tierStartY + t * tierStepY + (t >= 4 ? 0.8 : 0) + (t >= 8 ? 0.8 : 0) + 0.42;
    const seatsInRow = 44 + Math.floor(t * 3.2);

    for (let s = 0; s < seatsInRow; s++) {
      if (crowdData.length >= 520) break;
      const angle = (s / seatsInRow) * Math.PI * 2 + (nextRand() - 0.5) * 0.03;
      const nearNorthSouth = Math.abs(Math.cos(angle)) < 0.14;
      if (nearNorthSouth && t < 5) continue;
      const stairMod = ((angle - Math.PI / 8) % (Math.PI / 4) + Math.PI / 4) % (Math.PI / 4);
      if (stairMod < 0.07 || stairMod > Math.PI / 4 - 0.07) continue;
      if (nextRand() < 0.14) continue;

      crowdData.push({
        x: Math.cos(angle) * r,
        baseY: y,
        z: Math.sin(angle) * r,
        rotY: -angle + Math.PI / 2,
        scaleX: 0.88 + nextRand() * 0.26,
        scaleY: 0.86 + nextRand() * 0.28,
        phase: nextRand() * Math.PI * 2,
      });
    }
  }

  const crowdMesh = new THREE.InstancedMesh(crowdBodyGeo, crowdBodyMat, crowdData.length);
  const crowdHeadMesh = new THREE.InstancedMesh(crowdHeadGeo, crowdHeadMat, crowdData.length);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < crowdData.length; i++) {
    const c = crowdData[i];
    dummy.position.set(c.x, c.baseY, c.z);
    dummy.rotation.set(0, c.rotY, 0);
    dummy.scale.set(c.scaleX, c.scaleY, c.scaleX);
    dummy.updateMatrix();
    crowdMesh.setMatrixAt(i, dummy.matrix);
    crowdMesh.setColorAt(i, cloakPalette[i % cloakPalette.length]);

    dummy.position.set(c.x, c.baseY + 0.52 * c.scaleY, c.z);
    dummy.scale.setScalar(0.95 + (c.scaleY - 0.86) * 0.3);
    dummy.updateMatrix();
    crowdHeadMesh.setMatrixAt(i, dummy.matrix);
  }
  crowdMesh.instanceMatrix.needsUpdate = true;
  if (crowdMesh.instanceColor) crowdMesh.instanceColor.needsUpdate = true;
  crowdMesh.frustumCulled = false;
  scene.add(crowdMesh);

  crowdHeadMesh.instanceMatrix.needsUpdate = true;
  crowdHeadMesh.frustumCulled = false;
  scene.add(crowdHeadMesh);

  // 6. Upper Colosseum 24-Bay Arched Colonnade Crown & 8 Spaced Velvet Banners
  const crownR = tierStartR + tierCount * tierStepR + 0.6;
  const crownBaseY = 18.2;

  const outerShellGeo = new THREE.CylinderGeometry(crownR + 2.2, crownR + 1.6, 11.2, 32, 1, true);
  const outerShellMat = stadiumWallMat.clone();
  outerShellMat.side = THREE.BackSide;
  const outerShell = new THREE.Mesh(outerShellGeo, outerShellMat);
  outerShell.position.y = crownBaseY + 5.2;
  scene.add(outerShell);

  const upperEntablature = new THREE.Mesh(
    new THREE.TorusGeometry(crownR + 0.5, 0.95, 8, 48),
    stadiumWallMat
  );
  upperEntablature.rotation.x = Math.PI / 2;
  upperEntablature.position.y = crownBaseY + 10.6;
  scene.add(upperEntablature);

  const colCount = 24;
  const colGeo = new THREE.CylinderGeometry(0.72, 0.88, 10.6, 10);
  const colMesh = new THREE.InstancedMesh(colGeo, stadiumWallMat, colCount);
  for (let i = 0; i < colCount; i++) {
    const a = (i / colCount) * Math.PI * 2;
    dummy.position.set(Math.cos(a) * crownR, crownBaseY + 5.3, Math.sin(a) * crownR);
    dummy.rotation.set(0, -a, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    colMesh.setMatrixAt(i, dummy.matrix);
  }
  colMesh.instanceMatrix.needsUpdate = true;
  scene.add(colMesh);

  // 8 Spaced Woven Oxblood Velvet Banners (reduced from 12 for dignified architectural rhythm)
  const bannerGeo = new THREE.PlaneGeometry(3.0, 8.2, 1, 4);
  const bannerMat = new THREE.MeshStandardMaterial({
    map: textures.bannerAlbedo,
    roughness: 0.9,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });

  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    const bR = crownR - 0.85;
    const banner = new THREE.Mesh(bannerGeo, bannerMat);
    banner.position.set(Math.cos(a) * bR, crownBaseY + 5.1, Math.sin(a) * bR);
    banner.lookAt(0, crownBaseY + 5.1, 0);
    banner.userData = { baseAngle: a, phase: i * 0.72 };
    scene.add(banner);
    banners.push(banner);
  }

  // 7. 8 Forged Wrought-Iron Stadium Fire Cauldrons with Recessed Glowing Coals & Soft Flames
  // Reason: Replaces harsh giant opaque orange triangles with recessed coal beds + delicate layered tongues.
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xd8c9b8,
    transparent: true,
    opacity: 0.014,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const innerBrazierR = arenaRadius + 1.5;

    const podiumBrazier = new THREE.Group();
    podiumBrazier.position.set(Math.cos(a) * innerBrazierR, 3.05, Math.sin(a) * innerBrazierR);

    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.42, 0.72, 8), darkIronMat);
    bowl.position.y = 0.65;
    podiumBrazier.add(bowl);

    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.46, 0.6, 6), darkIronMat);
    stand.position.y = 0.3;
    podiumBrazier.add(stand);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.055, 6, 12), darkIronMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 1.0;
    podiumBrazier.add(rim);

    // Recessed smoldering ember coal mound inside the wrought-iron bowl
    const coalMound = new THREE.Mesh(new THREE.SphereGeometry(0.68, 8, 6), emberBedMat);
    coalMound.scale.set(1, 0.35, 1);
    coalMound.position.y = 0.96;
    podiumBrazier.add(coalMound);

    // Slim, translucent organic flame tongue (not a giant opaque orange pyramid)
    const flameOuter = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.95, 6), warmFlameMat);
    flameOuter.position.y = 1.38;
    flameOuter.userData = { baseY: 1.38, phase: i * 1.1 };
    podiumBrazier.add(flameOuter);
    brazierFlames.push(flameOuter);

    const flameCore = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.52, 5), hotFlameCoreMat);
    flameCore.position.y = 1.24;
    podiumBrazier.add(flameCore);

    scene.add(podiumBrazier);

    // Upper Colonnade Stadium Lantern + Ultra-Subtle Atmospheric Haze Beam
    const towerR = crownR - 0.6;
    const towerPos = new THREE.Vector3(Math.cos(a) * towerR, crownBaseY + 9.2, Math.sin(a) * towerR);
    const lampHousing = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.75, 1.0), darkIronMat);
    lampHousing.position.copy(towerPos);
    lampHousing.lookAt(0, 1.5, 0);
    scene.add(lampHousing);

    const beamLen = 26;
    const beamGeo = new THREE.ConeGeometry(3.8, beamLen, 10, 1, true);
    beamGeo.translate(0, -beamLen * 0.5, 0);
    beamGeo.rotateX(-Math.PI / 2);
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.copy(towerPos);
    beam.lookAt(Math.cos(a) * (arenaRadius - 2), 1.5, Math.sin(a) * (arenaRadius - 2));
    scene.add(beam);
  }

  // Note: Distant floating octahedron shards intentionally removed so the open moonlit night sky
  // above the Roman-Gothic Colosseum stays authentic and uncluttered.

  return {
    arenaRadius,
    floatingMonoliths,
    crowdMesh,
    crowdHeadMesh,
    crowdData,
    banners,
    brazierFlames,
  };
}

