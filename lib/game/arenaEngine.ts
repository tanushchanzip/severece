/**
 * File: /lib/game/arenaEngine.ts
 * Reason: Overhauled Three.js + Rapier3D combat engine engineered for visceral
 * first-person levitating sword feel: forward-pitched Damascus blade with spring
 * mouse-sway inertia, camera-plane 3D slash arcs, 6-layer hitstop/tremor/cross-flare
 * impact feedback, 3D-projected floating damage pops, 4-hit combo + Charged Impale
 * Skewer + Aerial Helm-Breaker Dive Slam + Projectile Deflection + Target Lock-On,
 * dynamic 132 BPM industrial soundtrack sync, and interactive Rapier3D monolith destruction.
 */

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import RAPIER from '@dimforge/rapier3d-compat';
import { SoundEngine } from './audio';
import {
  PLAYER_MAX_HP,
  PLAYER_MAX_WRATH,
  PERFECT_PARRY_WINDOW_SEC,
  SPECIAL_ATTACKS,
  SPECIAL_ATTACK_ORDER,
  TOURNAMENT_ROUNDS,
  calculateChargedThrustDamage,
  calculateDiveSlamDamage,
  calculateSlashDamage,
  canTriggerSpecial,
  computeStyleRank,
  computeStyledScore,
  decideRivalNextAction,
  decayStylePoints,
  evaluateBladeClash,
  evaluateParryResult,
  resolveRoundCompletion,
  styleRankOrder,
  tryAcquireAttackToken,
} from './combatRules';
import { createArenaTexturePack, type ArenaTexturePack } from './textures';
import {
  buildArenaEnvironment,
  buildPlayerGreatsword,
  buildRivalSwordMesh,
  type CrowdSpectatorData,
  type PlayerBladeVisuals,
  type RivalSwordVisuals,
} from './swordModels';
import type {
  EndRunSnapshot,
  FloatingDamagePop,
  GamePhase,
  HudSnapshot,
  RivalArchetype,
  RivalSpawnConfig,
  RunOutcome,
  SpecialAttackId,
  StyleRankLetter,
} from './types';

// Pre-allocated scratch math helpers at module scope for zero GC inside the render loop.
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quatA = new THREE.Quaternion();
const _mat4 = new THREE.Matrix4();
const _scaleVec = new THREE.Vector3();
const _colorScratch = new THREE.Color();

const BEST_SCORE_STORAGE_KEY = 'severance_best_score_v1';
const BASE_HOVER_Y = 2.05;

/** Interactive physics prop synchronized 1-to-1 between Rapier RigidBody and Three.js Mesh. */
interface PhysicsProp {
  body: RAPIER.RigidBody;
  mesh: THREE.Mesh;
  kind: 'pillar_block' | 'cinder_urn';
  radius: number;
  lastImpactAt: number;
  launchedByPlayerUntil: number;
}

/** Rival sentient sword combat actor driven by reactive archetype-specific AI policies. */
interface RivalActor {
  id: number;
  config: RivalSpawnConfig;
  visuals: RivalSwordVisuals;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  hp: number;
  maxHp: number;
  state:
    | 'approach'
    | 'orbit'
    | 'evade_blink'
    | 'telegraph'
    | 'attack'
    | 'recover'
    | 'aegis_guard'
    | 'staggered'
    | 'ko';
  stateTimer: number;
  attackKind: 'lunge' | 'slam' | 'volley' | 'skysword' | 'anti_air';
  hasAttackToken: boolean;
  hasDealtHitThisSwing: boolean;
  orbitDir: number;
  hitFlashTimer: number;
  hitRecoilTimer: number;
  koTimer: number;
  telegraphRing: THREE.Mesh;
  telegraphLine: THREE.Mesh;
  targetPoint: THREE.Vector3;
  bobPhase: number;
  /** Tracks consecutive hits taken so intelligent duelists evade/counter combo spam. */
  consecutiveHitsTaken: number;
  hitComboResetTimer: number;
  /** True once rival crosses <= 52% HP and awakens Phase 2 Enraged multi-hit combos. */
  enragedTriggered: boolean;
  /** Remaining follow-up strikes inside an enraged multi-hit flurry chain. */
  comboHitsRemaining: number;
  /** True during the first half of a feint lunge before snapping to the player's flank. */
  feintPending: boolean;
}

/** Active projectile or special-art 3D wave/blade flying through the arena. */
interface ActiveProjectile {
  mesh: THREE.Object3D;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  radius: number;
  damage: number;
  fromPlayer: boolean;
  breaksGuard: boolean;
  physicsImpulse: number;
  ttl: number;
  hitRivalIds: Set<number>;
  spinSpeed: number;
}

/** Timed vertical sky-sword hazard (used by Player's Phantom Guillotine and Sovereign Zero). */
interface ActiveSkyDrop {
  group: THREE.Group;
  ringMesh: THREE.Mesh;
  bladeMesh: THREE.Mesh;
  targetPos: THREE.Vector3;
  fromPlayer: boolean;
  delayRemaining: number;
  totalDelay: number;
  detonated: boolean;
  aftermathTimer: number;
  radius: number;
  damage: number;
}

/** Expanding flat floor shockwave ring mesh for seismic impacts and parries. */
interface ShockwaveEffect {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
}

/** Crisp 3D starburst cross-flare rendered right at exact blade-on-blade contact points. */
interface ImpactCrossEffect {
  group: THREE.Group;
  matA: THREE.MeshBasicMaterial;
  matB: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
  scaleMax: number;
}

/** World-space damage popup projected to screen coordinates inside emitHudSnapshot. */
interface WorldDamagePop {
  id: number;
  worldPos: THREE.Vector3;
  label: string;
  tone: 'bone' | 'crimson' | 'brass';
  heavy: boolean;
  age: number;
  maxAge: number;
}

/** Pooled particle slot inside the fixed-size InstancedMesh ring buffer. */
interface PooledParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  age: number;
  maxAge: number;
  r: number;
  g: number;
  b: number;
}

export interface ArenaEngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onRunEnded: (snapshot: EndRunSnapshot) => void;
  onPhaseChange: (phase: GamePhase) => void;
}

/**
 * Probes WebGL2 renderer string to detect software rasterizers (SwiftShader/llvmpipe)
 * so rendering cost and frame pacing adapt cleanly without altering scene logic.
 */
function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

/**
 * Core Three.js + Rapier3D simulation engine for SEVERANCE.
 */
export class ArenaEngine {
  private container: HTMLElement;
  private callbacks: ArenaEngineCallbacks;
  private sound = new SoundEngine();

  private isSoftwareGl = false;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private textures!: ArenaTexturePack;
  private resizeObserver: ResizeObserver | null = null;

  private arenaRadius = 24.0;
  private floatingMonoliths: THREE.Object3D[] = [];
  // Live Colosseum stadium animation handles (cheering spectators, banners, flickering braziers)
  private crowdMesh: THREE.InstancedMesh | null = null;
  private crowdHeadMesh: THREE.InstancedMesh | null = null;
  private crowdData: CrowdSpectatorData[] = [];
  private stadiumBanners: THREE.Mesh[] = [];
  private brazierFlames: THREE.Mesh[] = [];
  private crowdExcitement = 0.15;
  private crowdDummy = new THREE.Object3D();

  // Rapier physics state
  private rapierReady = false;
  private world: RAPIER.World | null = null;
  private physicsProps: PhysicsProp[] = [];
  private propBlockGeo!: THREE.BufferGeometry;
  private propBlockMat!: THREE.MeshStandardMaterial;
  private urnGeo!: THREE.CylinderGeometry;
  private urnMat!: THREE.MeshStandardMaterial;

  // Player first-person sword rig & showcase centerpiece
  private playerBlade!: PlayerBladeVisuals;
  private titleBlade!: PlayerBladeVisuals;
  private bladeAnchor = new THREE.Group();

  // Zero-GC pooled spark/shard particle buffer
  private readonly particleCount = 260;
  private particleMesh!: THREE.InstancedMesh;
  private particles: PooledParticle[] = [];
  private particleCursor = 0;

  // Active world entities & VFX pools
  private rivals: RivalActor[] = [];
  private nextRivalId = 1;
  private activeAttackTokens = 0;
  private projectiles: ActiveProjectile[] = [];
  private skyDrops: ActiveSkyDrop[] = [];
  private shockwaves: ShockwaveEffect[] = [];
  private impactCrosses: ImpactCrossEffect[] = [];
  private worldDamagePops: WorldDamagePop[] = [];
  private nextPopId = 1;

  // Simulation lifecycle & pacing
  private disposed = false;
  private frameId = 0;
  private lastPerfTime = 0;
  private elapsedTitleTime = 0;
  private elapsedRunSec = 0;
  private hitstopTimer = 0;
  private hitstopFovKick = 0;
  private defeatDelayTimer = 0;
  private roundBannerTimer = 0;
  private roundTransitionText = '';
  private hudEmitAccum = 0;

  // Core game state
  private phase: GamePhase = 'title';
  private outcome: RunOutcome = null;
  private roundIndex = 0;
  private playerHp = PLAYER_MAX_HP;
  private playerGhostHp = PLAYER_MAX_HP;
  private bossGhostHp = 1;
  private wrath = 45;
  private stylePoints = 0;
  private highestStyle: StyleRankLetter = 'D';
  private comboCount = 0;
  private timeSinceLastHit = 10;
  private score = 0;
  private bestScore = 0;
  private physicsSlams = 0;
  private perfectParries = 0;
  private damageTakenTotal = 0;

  // HUD callout & flash feedback
  private calloutText = '';
  private calloutTone: 'crimson' | 'brass' | 'bone' = 'crimson';
  private calloutTimer = 0;
  private calloutNonce = 0;
  private reticleMode: 'idle' | 'hit' | 'parry' | 'telegraph' = 'idle';
  private reticleFlashTimer = 0;
  private hurtFlash = 0;
  private parryFlash = 0;

  // First-person levitating sword kinematics & spring sway inertia
  private playerPos = new THREE.Vector3(0, BASE_HOVER_Y, 11.5);
  private playerVel = new THREE.Vector3();
  private yaw = 0;
  private pitch = -0.04;
  private cameraTrauma = 0;
  private baseFov = 76;
  private currentFov = 76;
  private hoverTravelDist = 0;
  private strafeTilt = 0;
  private swayX = 0;
  private swayY = 0;
  private swayVelX = 0;
  private swayVelY = 0;
  private airSurgesRemaining = 2;
  private diveSlamActive = false;
  private diveStartHeight = BASE_HOVER_Y;

  // Target Lock-On (Tab / C) for effortless high-speed melee tracking
  private lockOnRivalId: number | null = null;

  // 4-Hit Slash Combo & Charged Impale Skewer Thrust state
  private slashTimer = 0;
  private slashDuration = 0.28;
  private comboStep: 1 | 2 | 3 | 4 = 1;
  private comboResetTimer = 0;
  private slashDealtHit = false;
  private slashBufferTimer = 0;

  private attackHoldActive = false;
  private attackHoldSec = 0;
  private impaleActiveTimer = 0;
  private impaleChargePower = 0;
  private impaleHitRivalIds = new Set<number>();

  // Guard / Parry / Deflect state
  private isGuarding = false;
  private guardHeldSec = 0;
  private guardVisualBlend = 0;

  // Phantom Blink-Dash (Shift) state
  private dashCooldown = 0;
  private readonly dashCooldownMax = 0.95;
  private dashActiveTimer = 0;
  private dashDir = new THREE.Vector3();
  private dashBufferTimer = 0;
  private invulnTimer = 0;

  // Special attacks cooldowns & Thousand Severances queued volley
  private specialCooldowns: Record<SpecialAttackId, number> = {
    crimson_judgement: 0,
    phantom_guillotine: 0,
    thousand_severances: 0,
  };
  private barrageRemaining = 0;
  private barrageIntervalTimer = 0;

  // Unified input hub
  private keysHeld = new Set<string>();
  private mouseLeftHeld = false;
  private mouseRightHeld = false;
  private pointerLocked = false;
  private pointerNormX = 0;
  private pointerNormY = 0;

  // Bound event listeners stored for clean removal on dispose()
  private handleKeyDownBound: (e: KeyboardEvent) => void;
  private handleKeyUpBound: (e: KeyboardEvent) => void;
  private handleMouseDownBound: (e: MouseEvent) => void;
  private handleMouseUpBound: (e: MouseEvent) => void;
  private handleMouseMoveBound: (e: MouseEvent) => void;
  private handleContextMenuBound: (e: MouseEvent) => void;
  private handlePointerLockChangeBound: () => void;
  private handleWindowBlurBound: () => void;
  private handleVisibilityChangeBound: () => void;
  private handleContextLostBound: (e: Event) => void;
  private handleContextRestoredBound: () => void;

  constructor(container: HTMLElement, callbacks: ArenaEngineCallbacks, autostart: boolean) {
    this.container = container;
    this.callbacks = callbacks;

    if (typeof window !== 'undefined') {
      const saved = Number(window.localStorage.getItem(BEST_SCORE_STORAGE_KEY) || '0');
      if (Number.isFinite(saved) && saved > 0) {
        this.bestScore = Math.floor(saved);
      }
    }

    this.handleKeyDownBound = this.onKeyDown.bind(this);
    this.handleKeyUpBound = this.onKeyUp.bind(this);
    this.handleMouseDownBound = this.onMouseDown.bind(this);
    this.handleMouseUpBound = this.onMouseUp.bind(this);
    this.handleMouseMoveBound = this.onMouseMove.bind(this);
    this.handleContextMenuBound = (e) => e.preventDefault();
    this.handlePointerLockChangeBound = this.onPointerLockChange.bind(this);
    this.handleWindowBlurBound = this.clearHeldInputs.bind(this);
    this.handleVisibilityChangeBound = () => {
      if (document.hidden) this.clearHeldInputs();
    };
    this.handleContextLostBound = (e) => e.preventDefault();
    this.handleContextRestoredBound = () => this.handleResize();

    this.initScene();
    this.attachEvents();
    void this.initRapierPhysics().then(() => {
      if (this.disposed) return;
      this.rebuildArenaPhysicsProps();
    });

    if (autostart) {
      this.startNewRun();
    } else {
      this.setPhase('title');
      this.emitHudSnapshot(true);
    }

    this.lastPerfTime = performance.now();
    this.tick();
  }

  /**
   * Builds the Three.js renderer, RoomEnvironment reflections, warm/cool lighting rig,
   * Ossuary Sanctum geometry, forward-pitched first-person blade rig, and pooled particles.
   */
  private initScene(): void {
    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.94;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'severance-canvas');
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    // Deep moonlit night-basalt haze gives authentic depth separation between foreground steel & distant stands.
    const fogColor = 0x0c0b10;
    this.scene.background = new THREE.Color(fogColor);
    this.scene.fog = new THREE.FogExp2(fogColor, 0.0115);

    this.camera = new THREE.PerspectiveCamera(this.baseFov, width / height, 0.08, 220);
    // Dramatic low-angle heroic framing showcasing full Vowbreaker greatsword on the right third
    // while leaving calm moonlit shadow negative space across the left for borderless typography.
    this.camera.position.set(-0.9, 2.55, 6.2);
    this.camera.lookAt(0.55, 2.35, 0);
    this.scene.add(this.camera);

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.42;
    pmremGenerator.dispose();

    // Cool silver-moonlight primary directional key carving sharp architectural shadows
    // Reason: Calibrated chiaroscuro lighting replaces the previously washed-out overexposed pink floor.
    const keyLight = new THREE.DirectionalLight(0xd4dff5, 1.55);
    keyLight.position.set(16, 30, 18);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 4;
    keyLight.shadow.camera.far = 85;
    keyLight.shadow.camera.left = -28;
    keyLight.shadow.camera.right = 28;
    keyLight.shadow.camera.top = 28;
    keyLight.shadow.camera.bottom = -28;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    // Subtle twilight sky-to-stone hemisphere fill preserving deep moody shadows
    const hemiFill = new THREE.HemisphereLight(0x4c5d80, 0x1a1312, 0.52);
    this.scene.add(hemiFill);

    // Warm torchlight rim from behind the North Colosseum tiers sculpting silhouettes
    const rimLight = new THREE.DirectionalLight(0xea8640, 1.05);
    rimLight.position.set(-18, 14, -24);
    this.scene.add(rimLight);

    const crimsonRim = new THREE.DirectionalLight(0xb82430, 0.55);
    crimsonRim.position.set(18, 8, -14);
    this.scene.add(crimsonRim);

    // Focused warm hero pool illuminating the Damascus steel bevels of Vowbreaker & center ring
    const sanctumAccent = new THREE.PointLight(0xffcb8c, 16, 22, 1.7);
    sanctumAccent.position.set(2.4, 4.2, 3.6);
    this.scene.add(sanctumAccent);

    this.textures = createArenaTexturePack(this.renderer.capabilities.getMaxAnisotropy());

    const env = buildArenaEnvironment(this.scene, this.textures);
    this.arenaRadius = env.arenaRadius;
    this.floatingMonoliths = env.floatingMonoliths;
    this.crowdMesh = env.crowdMesh;
    this.crowdHeadMesh = env.crowdHeadMesh;
    this.crowdData = env.crowdData;
    this.stadiumBanners = env.banners;
    this.brazierFlames = env.brazierFlames;

    // Sculpted 12-sided dark weathered travertine column drums
    this.propBlockGeo = new THREE.CylinderGeometry(0.84, 0.88, 1.35, 12);
    this.propBlockMat = new THREE.MeshStandardMaterial({
      color: 0xa89f96,
      map: this.textures.stadiumWallAlbedo,
      bumpMap: this.textures.stoneBump,
      bumpScale: 0.08,
      roughnessMap: this.textures.stoneRoughness,
      roughness: 0.88,
      metalness: 0.06,
    });

    // Dark forged cast-iron war-braziers (replaces distracting bright gold floor buckets)
    this.urnGeo = new THREE.CylinderGeometry(0.56, 0.42, 1.24, 8);
    this.urnMat = new THREE.MeshStandardMaterial({
      color: 0x262329,
      emissive: new THREE.Color(0x4a0e12),
      emissiveIntensity: 0.35,
      metalness: 0.72,
      roughness: 0.58,
    });

    // Attach first-person greatsword to bladeAnchor and kinetic slash arc cleanly to camera plane!
    this.playerBlade = buildPlayerGreatsword(this.textures);
    this.bladeAnchor.add(this.playerBlade.root);
    this.camera.add(this.bladeAnchor);
    this.playerBlade.slashRibbon.position.set(0, -0.06, -1.72);
    this.camera.add(this.playerBlade.slashRibbon);
    this.resetPlayerBladePose();

    // Heroic Title showcase greatsword staged prominently in the right third (pommel to tip visible)
    this.titleBlade = buildPlayerGreatsword(this.textures);
    this.titleBlade.root.scale.setScalar(1.85);
    this.titleBlade.root.position.set(1.95, 2.15, 0.45);
    this.scene.add(this.titleBlade.root);

    // Pre-allocate zero-GC InstancedMesh particle ring buffer
    const pGeo = new THREE.OctahedronGeometry(0.13, 0);
    const pMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
    });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, this.particleCount);
    this.particleMesh.frustumCulled = false;
    this.particles = [];
    _mat4.makeScale(0, 0, 0);
    for (let i = 0; i < this.particleCount; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        size: 0,
        age: 0,
        maxAge: 1,
        r: 1,
        g: 1,
        b: 1,
      });
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, _colorScratch.setRGB(1, 1, 1));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.particleMesh);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  /** Initializes Rapier3D physics world and octagonal perimeter curb colliders. */
  private async initRapierPhysics(): Promise<void> {
    try {
      await RAPIER.init();
      if (this.disposed) return;

      this.world = new RAPIER.World({ x: 0, y: -22, z: 0 });

      const floorDesc = RAPIER.ColliderDesc.cuboid(26, 0.5, 26)
        .setTranslation(0, -0.5, 0)
        .setFriction(0.8)
        .setRestitution(0.25);
      this.world.createCollider(floorDesc);

      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2 + Math.PI / 8;
        const curbR = this.arenaRadius - 0.65;
        const halfLen = curbR * Math.sin(Math.PI / 8);
        const wallRot = -angle + Math.PI / 2;
        const halfY = wallRot * 0.5;
        const wallDesc = RAPIER.ColliderDesc.cuboid(halfLen, 2.2, 0.6)
          .setTranslation(Math.cos(angle) * curbR, 1.1, Math.sin(angle) * curbR)
          .setRotation({ x: 0, y: Math.sin(halfY), z: 0, w: Math.cos(halfY) })
          .setRestitution(0.45);
        this.world.createCollider(wallDesc);
      }

      this.rapierReady = true;
    } catch (err) {
      console.error('Rapier3D initialization failed:', err);
    }
  }

  /** Rebuilds stacked Rapier basalt monolith pillars and sculpted explosive cinder urns. */
  private rebuildArenaPhysicsProps(): void {
    if (!this.rapierReady || !this.world) return;

    for (const prop of this.physicsProps) {
      this.scene.remove(prop.mesh);
      this.world.removeRigidBody(prop.body);
    }
    this.physicsProps = [];

    const pillarSpots: [number, number][] = [
      [-9.5, -5.5],
      [9.5, -5.5],
      [-10.2, 6.2],
      [10.2, 6.2],
    ];

    for (const [px, pz] of pillarSpots) {
      for (let tier = 0; tier < 4; tier++) {
        const y = 0.68 + tier * 1.36;
        const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(px, y, pz)
          .setLinearDamping(0.32)
          .setAngularDamping(0.38);
        const body = this.world.createRigidBody(bodyDesc);
        const colDesc = RAPIER.ColliderDesc.cuboid(0.77, 0.67, 0.77)
          .setDensity(2.0)
          .setFriction(0.72)
          .setRestitution(0.2);
        this.world.createCollider(colDesc, body);

        const mesh = new THREE.Mesh(this.propBlockGeo, this.propBlockMat);
        mesh.position.set(px, y, pz);
        mesh.castShadow = !this.isSoftwareGl;
        mesh.receiveShadow = true;
        this.scene.add(mesh);

        this.physicsProps.push({
          body,
          mesh,
          kind: 'pillar_block',
          radius: 1.05,
          lastImpactAt: 0,
          launchedByPlayerUntil: 0,
        });
      }
    }

    const ironBandGeo = new THREE.CylinderGeometry(0.61, 0.57, 0.24, 8);
    const ironBandMat = new THREE.MeshStandardMaterial({
      color: 0x1a1720,
      metalness: 0.7,
      roughness: 0.45,
    });
    const emberGeo = new THREE.OctahedronGeometry(0.32, 0);
    const emberMat = new THREE.MeshStandardMaterial({
      color: 0xe85d1a,
      emissive: new THREE.Color(0xe85d1a),
      emissiveIntensity: 1.85,
      roughness: 0.3,
    });

    // 4 Grounded cast-iron war-braziers flanking the arena perimeter cleanly near the columns
    // Reason: Reduced from 8 scattered golden buckets to 4 dark iron braziers so the fighting pit stays spacious.
    const urnSpots: [number, number][] = [
      [-12.6, -7.2],
      [12.6, -7.2],
      [-12.8, 7.6],
      [12.8, 7.6],
    ];
    for (const [ux, uz] of urnSpots) {
      const uy = 0.64;

      const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(ux, uy, uz)
        .setLinearDamping(0.22)
        .setAngularDamping(0.28);
      const body = this.world.createRigidBody(bodyDesc);
      const colDesc = RAPIER.ColliderDesc.cylinder(0.62, 0.54)
        .setDensity(1.3)
        .setFriction(0.52)
        .setRestitution(0.48);
      this.world.createCollider(colDesc, body);

      const mesh = new THREE.Mesh(this.urnGeo, this.urnMat);
      mesh.position.set(ux, uy, uz);
      mesh.castShadow = !this.isSoftwareGl;
      mesh.receiveShadow = true;

      const ironBand = new THREE.Mesh(ironBandGeo, ironBandMat);
      ironBand.position.y = 0.24;
      mesh.add(ironBand);

      const emberCore = new THREE.Mesh(emberGeo, emberMat);
      emberCore.scale.set(0.85, 0.65, 0.85);
      emberCore.position.y = 0.62;
      mesh.add(emberCore);

      this.scene.add(mesh);
      this.physicsProps.push({
        body,
        mesh,
        kind: 'cinder_urn',
        radius: 0.88,
        lastImpactAt: 0,
        launchedByPlayerUntil: 0,
      });
    }
  }

  /** Attaches keyboard, pointer, resize, and WebGL context recovery listeners. */
  private attachEvents(): void {
    window.addEventListener('keydown', this.handleKeyDownBound);
    window.addEventListener('keyup', this.handleKeyUpBound);
    window.addEventListener('mouseup', this.handleMouseUpBound);
    window.addEventListener('mousemove', this.handleMouseMoveBound);
    window.addEventListener('blur', this.handleWindowBlurBound);
    document.addEventListener('visibilitychange', this.handleVisibilityChangeBound);
    document.addEventListener('pointerlockchange', this.handlePointerLockChangeBound);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('mousedown', this.handleMouseDownBound);
    canvas.addEventListener('contextmenu', this.handleContextMenuBound);
    canvas.addEventListener('webglcontextlost', this.handleContextLostBound);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestoredBound);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  private clearHeldInputs(): void {
    this.keysHeld.clear();
    this.mouseLeftHeld = false;
    this.mouseRightHeld = false;
    this.isGuarding = false;
    this.guardHeldSec = 0;
    this.attackHoldActive = false;
    this.attackHoldSec = 0;
  }

  private setPhase(nextPhase: GamePhase): void {
    this.phase = nextPhase;
    if (typeof document !== 'undefined') {
      document.body.dataset.state = nextPhase;
    }

    this.titleBlade.root.visible = nextPhase === 'title';
    this.bladeAnchor.visible = nextPhase !== 'title';
    this.playerBlade.slashRibbon.visible = nextPhase === 'playing';

    if (nextPhase !== 'playing') {
      this.clearHeldInputs();
      this.sound.setAmbientActive(false);
      if (typeof document !== 'undefined' && document.pointerLockElement) {
        try {
          document.exitPointerLock?.();
        } catch {
          // Ignore pointer lock exit errors in restricted iframes.
        }
      }
    } else {
      this.sound.setAmbientActive(true);
    }

    this.callbacks.onPhaseChange(nextPhase);
  }

  /** Launches or resets a full 4-round tournament run immediately. */
  public startNewRun(): void {
    this.sound.unlock();
    this.clearHeldInputs();

    this.outcome = null;
    this.roundIndex = 0;
    this.elapsedRunSec = 0;
    this.playerHp = PLAYER_MAX_HP;
    this.playerGhostHp = PLAYER_MAX_HP;
    this.wrath = 50;
    this.stylePoints = 0;
    this.highestStyle = 'D';
    this.comboCount = 0;
    this.timeSinceLastHit = 10;
    this.score = 0;
    this.physicsSlams = 0;
    this.perfectParries = 0;
    this.damageTakenTotal = 0;
    this.hitstopTimer = 0;
    this.hitstopFovKick = 0;
    this.defeatDelayTimer = 0;
    this.hurtFlash = 0;
    this.parryFlash = 0;
    this.calloutText = '';
    this.calloutTimer = 0;
    this.lockOnRivalId = null;

    this.playerPos.set(0, BASE_HOVER_Y, 11.5);
    this.playerVel.set(0, 0, 0);
    this.yaw = 0;
    this.pitch = -0.04;
    this.cameraTrauma = 0;
    this.currentFov = this.baseFov;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
    this.swayX = 0;
    this.swayY = 0;
    this.swayVelX = 0;
    this.swayVelY = 0;
    this.airSurgesRemaining = 2;
    this.diveSlamActive = false;

    this.slashTimer = 0;
    this.comboStep = 1;
    this.comboResetTimer = 0;
    this.slashBufferTimer = 0;
    this.impaleActiveTimer = 0;
    this.dashCooldown = 0;
    this.dashActiveTimer = 0;
    this.dashBufferTimer = 0;
    this.invulnTimer = 0;
    this.barrageRemaining = 0;
    this.specialCooldowns.crimson_judgement = 0;
    this.specialCooldowns.phantom_guillotine = 0;
    this.specialCooldowns.thousand_severances = 0;

    this.clearTransientCombatObjects();
    this.rebuildArenaPhysicsProps();
    this.spawnTournamentRound(0);

    // Enable soft lock-on to Round I rival optional (off by default, player toggles with Tab/C)
    this.camera.position.copy(this.playerPos);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    this.resetPlayerBladePose();
    this.sound.setMusicIntensity(0);

    this.setPhase('playing');
    this.emitHudSnapshot(true);
  }

  public pauseGame(): void {
    if (this.phase !== 'playing') return;
    this.setPhase('paused');
    this.emitHudSnapshot(true);
  }

  public resumeGame(): void {
    if (this.phase !== 'paused') return;
    this.sound.unlock();
    this.lastPerfTime = performance.now();
    this.setPhase('playing');
    this.emitHudSnapshot(true);
  }

  public returnToTitle(): void {
    this.clearTransientCombatObjects();
    this.clearRivals();
    this.outcome = null;
    this.camera.position.set(-0.9, 2.55, 6.2);
    this.camera.lookAt(0.55, 2.35, 0);
    this.setPhase('title');
    this.emitHudSnapshot(true);
  }

  public toggleMute(): void {
    this.sound.unlock();
    this.sound.setMuted(!this.sound.isMuted());
    this.emitHudSnapshot(true);
  }

  public triggerSpecialByUi(id: SpecialAttackId): void {
    if (this.phase !== 'playing') return;
    this.sound.unlock();
    this.tryCastSpecial(id);
  }

  private clearTransientCombatObjects(): void {
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    this.projectiles = [];

    for (const d of this.skyDrops) this.scene.remove(d.group);
    this.skyDrops = [];

    for (const s of this.shockwaves) {
      this.scene.remove(s.mesh);
      s.mesh.geometry.dispose();
      s.mat.dispose();
    }
    this.shockwaves = [];

    for (const c of this.impactCrosses) {
      this.scene.remove(c.group);
      c.matA.dispose();
      c.matB.dispose();
    }
    this.impactCrosses = [];
    this.worldDamagePops = [];
  }

  private clearRivals(): void {
    for (const r of this.rivals) {
      this.scene.remove(r.visuals.root);
      this.scene.remove(r.telegraphRing);
      this.scene.remove(r.telegraphLine);
    }
    this.rivals = [];
    this.activeAttackTokens = 0;
    this.lockOnRivalId = null;
  }

  private spawnTournamentRound(index: number): void {
    this.clearRivals();
    this.clearTransientCombatObjects();

    const roundCfg = TOURNAMENT_ROUNDS[index];
    if (!roundCfg) return;

    this.roundIndex = index;
    this.roundTransitionText = `Round ${roundCfg.romanNumeral} — ${roundCfg.bossName}`;
    this.roundBannerTimer = 1.5;

    roundCfg.rivals.forEach((spawnCfg, idx) => {
      const visuals = buildRivalSwordMesh(spawnCfg.archetype, this.textures, idx);
      const pos = new THREE.Vector3(...spawnCfg.spawnOffset);
      visuals.root.position.copy(pos);
      this.scene.add(visuals.root);

      const ringGeo = new THREE.RingGeometry(1.1, 1.55, 28);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xe02433,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const telegraphRing = new THREE.Mesh(ringGeo, ringMat);
      telegraphRing.visible = false;
      telegraphRing.position.y = 0.06;
      this.scene.add(telegraphRing);

      const lineGeo = new THREE.PlaneGeometry(0.28, 16);
      lineGeo.rotateX(-Math.PI / 2);
      const lineMat = new THREE.MeshBasicMaterial({
        color: 0xe02433,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const telegraphLine = new THREE.Mesh(lineGeo, lineMat);
      telegraphLine.visible = false;
      telegraphLine.position.y = 0.08;
      this.scene.add(telegraphLine);

      this.rivals.push({
        id: this.nextRivalId++,
        config: spawnCfg,
        visuals,
        position: pos,
        velocity: new THREE.Vector3(),
        hp: spawnCfg.maxHp,
        maxHp: spawnCfg.maxHp,
        state: 'approach',
        stateTimer: 1.15 + idx * 0.45,
        attackKind: 'lunge',
        hasAttackToken: false,
        hasDealtHitThisSwing: false,
        orbitDir: idx % 2 === 0 ? 1 : -1,
        hitFlashTimer: 0,
        hitRecoilTimer: 0,
        koTimer: 0,
        telegraphRing,
        telegraphLine,
        targetPoint: new THREE.Vector3(),
        bobPhase: idx * 2.1,
        consecutiveHitsTaken: 0,
        hitComboResetTimer: 0,
        enragedTriggered: false,
        comboHitsRemaining: 0,
        feintPending: false,
      });
    });

    const totalMax = roundCfg.rivals.reduce((sum, r) => sum + r.maxHp, 0);
    this.bossGhostHp = totalMax;
  }

  /**
   * Sets the first-person sentient sword into an aggressive forward-pitched levitating
   * stance pointing straight into depth toward the target reticle.
   * Reason: Pitching the blade forward (-0.98 rad) sells the fantasy that YOU ARE THE
   * FLYING SWORD slicing forward into the arena rather than holding a vertical broomstick.
   */
  private resetPlayerBladePose(): void {
    this.bladeAnchor.position.set(0.72, -0.58, -0.96);
    this.bladeAnchor.rotation.set(-0.98, 0.24, 0.18);
  }

  private triggerCallout(text: string, tone: 'crimson' | 'brass' | 'bone'): void {
    this.calloutText = text;
    this.calloutTone = tone;
    this.calloutTimer = 1.35;
    this.calloutNonce += 1;
  }

  /** Spawns a 3D world-space damage number projected onto the HUD right over the cut! */
  private spawnDamagePop(
    worldPos: THREE.Vector3,
    label: string,
    tone: 'bone' | 'crimson' | 'brass',
    heavy: boolean
  ): void {
    this.worldDamagePops.push({
      id: this.nextPopId++,
      worldPos: worldPos.clone().add(
        new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.65 + Math.random() * 0.45, (Math.random() - 0.5) * 0.8)
      ),
      label,
      tone,
      heavy,
      age: 0,
      maxAge: heavy ? 0.82 : 0.62,
    });
    if (this.worldDamagePops.length > 10) {
      this.worldDamagePops.shift();
    }
  }

  /**
   * Spawns a razor-sharp 3D crossed starburst flash right at the exact 3D steel
   * collision point so every hit visibly bites and flashes on contact!
   */
  private spawnImpactCross(pos: THREE.Vector3, colorHex: number, scaleMax = 2.4): void {
    const group = new THREE.Group();
    group.position.copy(pos);
    group.lookAt(this.camera.position);

    const matA = new THREE.MeshBasicMaterial({
      color: 0xf2ece1,
      transparent: true,
      opacity: 0.96,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const matB = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const barA = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 0.14), matA);
    barA.rotation.z = Math.PI * 0.22 + (Math.random() - 0.5) * 0.4;
    group.add(barA);

    const barB = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 0.11), matB);
    barB.rotation.z = barA.rotation.z + Math.PI * 0.5;
    group.add(barB);

    this.scene.add(group);
    this.impactCrosses.push({
      group,
      matA,
      matB,
      age: 0,
      maxAge: 0.18,
      scaleMax,
    });
  }

  /** Spawns directional pooled metallic/crimson/stone sparks biased along an impact tangent. */
  private spawnParticleBurst(
    origin: THREE.Vector3,
    count: number,
    hexColor: number,
    speedMin: number,
    speedMax: number,
    sizeScale = 1,
    biasDir?: THREE.Vector3
  ): void {
    _colorScratch.setHex(hexColor);
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.particleCount;

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const spd = speedMin + Math.random() * (speedMax - speedMin);

      p.active = true;
      p.x = origin.x + (Math.random() - 0.5) * 0.3;
      p.y = origin.y + (Math.random() - 0.5) * 0.3;
      p.z = origin.z + (Math.random() - 0.5) * 0.3;
      p.vx = Math.sin(phi) * Math.cos(theta) * spd + (biasDir ? biasDir.x * spd * 0.65 : 0);
      p.vy = Math.abs(Math.cos(phi)) * spd * 0.8 + 2.4 + (biasDir ? biasDir.y * spd * 0.4 : 0);
      p.vz = Math.sin(phi) * Math.sin(theta) * spd + (biasDir ? biasDir.z * spd * 0.65 : 0);
      p.size = (0.55 + Math.random() * 0.85) * sizeScale;
      p.age = 0;
      p.maxAge = 0.24 + Math.random() * 0.34;
      p.r = _colorScratch.r;
      p.g = _colorScratch.g;
      p.b = _colorScratch.b;
    }
  }

  private spawnShockwave(
    pos: THREE.Vector3,
    colorHex: number,
    startScale: number,
    endScale: number,
    duration = 0.38
  ): void {
    const geo = new THREE.RingGeometry(0.75, 1.0, 32);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x, Math.max(0.08, pos.y * 0.12 + 0.08), pos.z);
    mesh.scale.setScalar(startScale);
    this.scene.add(mesh);

    this.shockwaves.push({
      mesh,
      mat,
      age: 0,
      maxAge: duration,
      startScale,
      endScale,
    });
  }

  // ==================== INPUT HANDLERS ====================

  private onPointerLockChange(): void {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHudSnapshot(true);
  }

  private onKeyDown(e: KeyboardEvent): void {
    const code = e.code;

    if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
      e.preventDefault();
    }

    if (code === 'KeyM' && !e.repeat) {
      this.toggleMute();
      return;
    }

    if (this.phase === 'title') {
      if ((code === 'Enter' || code === 'Space') && !e.repeat) {
        this.startNewRun();
      }
      return;
    }

    if ((code === 'KeyP' || code === 'Escape') && !e.repeat) {
      if (this.phase === 'playing') this.pauseGame();
      else if (this.phase === 'paused') this.resumeGame();
      return;
    }

    if (code === 'KeyR' && !e.repeat && (this.phase === 'playing' || this.phase === 'paused')) {
      this.startNewRun();
      return;
    }

    if (this.phase !== 'playing') return;

    this.sound.unlock();
    const isFreshPress = !this.keysHeld.has(code);
    this.keysHeld.add(code);
    if (!isFreshPress) return;

    if (code === 'KeyJ') {
      this.beginAttackPress();
    } else if (code === 'KeyK') {
      this.beginGuard();
    } else if (code === 'Space') {
      this.executeLevitationSurge();
    } else if (code === 'ShiftLeft' || code === 'ShiftRight') {
      this.dashBufferTimer = 0.14;
    } else if (code === 'Tab' || code === 'KeyC') {
      this.toggleTargetLockOn();
    } else if (code === 'KeyQ' || code === 'Digit1') {
      this.tryCastSpecial('crimson_judgement');
    } else if (code === 'KeyE' || code === 'Digit2') {
      this.tryCastSpecial('phantom_guillotine');
    } else if (code === 'KeyF' || code === 'Digit3') {
      this.tryCastSpecial('thousand_severances');
    }
  }

  private onKeyUp(e: KeyboardEvent): void {
    this.keysHeld.delete(e.code);
    if (e.code === 'KeyJ') {
      this.releaseAttackPress();
    } else if (e.code === 'KeyK' && !this.mouseRightHeld) {
      this.isGuarding = false;
      this.guardHeldSec = 0;
    }
  }

  private onMouseDown(e: MouseEvent): void {
    if (this.phase !== 'playing') return;
    this.sound.unlock();

    if (!this.pointerLocked && document.pointerLockElement !== this.renderer.domElement) {
      try {
        this.renderer.domElement.requestPointerLock?.();
      } catch {
        // Ignore sandbox pointer-lock restriction; drag/lock-on/arrow turning still works.
      }
    }

    if (e.button === 0) {
      this.mouseLeftHeld = true;
      this.beginAttackPress();
    } else if (e.button === 2) {
      this.mouseRightHeld = true;
      this.beginGuard();
    } else if (e.button === 1) {
      e.preventDefault();
      this.toggleTargetLockOn();
    }
  }

  private onMouseUp(e: MouseEvent): void {
    if (e.button === 0) {
      this.mouseLeftHeld = false;
      this.releaseAttackPress();
    } else if (e.button === 2) {
      this.mouseRightHeld = false;
      if (!this.keysHeld.has('KeyK')) {
        this.isGuarding = false;
        this.guardHeldSec = 0;
      }
    }
  }

  private onMouseMove(e: MouseEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.pointerNormX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNormY = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    }

    if (this.phase !== 'playing') return;

    if (this.pointerLocked || this.mouseLeftHeld || this.mouseRightHeld) {
      const sensitivity = 0.0024;
      const dx = e.movementX * sensitivity;
      const dy = e.movementY * sensitivity;
      this.yaw -= dx;
      this.pitch = THREE.MathUtils.clamp(this.pitch - dy, -0.85, 0.78);

      // Inject physical mouse-turn velocity into the floating blade's spring sway inertia!
      this.swayVelX = THREE.MathUtils.clamp(this.swayVelX - dx * 24, -4.5, 4.5);
      this.swayVelY = THREE.MathUtils.clamp(this.swayVelY + dy * 22, -4.5, 4.5);
    }
  }

  /** Initiates either an immediate Helm-Breaker Dive Slam (if high airborne) or tap/hold attack. */
  private beginAttackPress(): void {
    if (this.playerPos.y > BASE_HOVER_Y + 1.55 && !this.diveSlamActive) {
      this.executeHelmBreakerDive();
      return;
    }
    this.attackHoldActive = true;
    this.attackHoldSec = 0;
    // Also queue a crisp tap slash immediately if not already mid-swing so taps feel zero-latency!
    this.slashBufferTimer = 0.14;
  }

  /** Releases attack hold; if held >= 0.25s, unleashes the Charged Impale Skewer Thrust! */
  private releaseAttackPress(): void {
    if (!this.attackHoldActive) return;
    const held = this.attackHoldSec;
    this.attackHoldActive = false;
    this.attackHoldSec = 0;

    if (held >= 0.25) {
      const chargeRatio = Math.min(1, (held - 0.25) / 0.55 + 0.35);
      this.executeChargedImpaleThrust(chargeRatio);
    }
  }

  /**
   * Raises steel guard immediately, canceling any active slash recovery frames!
   * Reason: Sekiro-style Parry Cancel makes defensive reactions crisp and instantaneous
   * even mid-combo instead of locking the player into sluggish swing animations.
   */
  private beginGuard(): void {
    if (!this.isGuarding) {
      this.isGuarding = true;
      this.guardHeldSec = 0;
      this.attackHoldActive = false;
      this.attackHoldSec = 0;
      this.slashBufferTimer = 0;
      if (this.slashTimer > 0 && this.slashDealtHit) {
        this.slashTimer = 0;
      }
    }
  }

  /** Toggles smooth camera Target Lock-On onto the nearest living rival blade. */
  private toggleTargetLockOn(): void {
    if (this.lockOnRivalId !== null) {
      this.lockOnRivalId = null;
      this.triggerCallout('LOCK RELEASED', 'bone');
      this.emitHudSnapshot(true);
      return;
    }

    let nearest: RivalActor | null = null;
    let nearestDist = Infinity;
    for (const r of this.rivals) {
      if (r.state === 'ko') continue;
      const d = r.position.distanceTo(this.playerPos);
      if (d < nearestDist) {
        nearestDist = d;
        nearest = r;
      }
    }

    if (nearest) {
      this.lockOnRivalId = nearest.id;
      this.triggerCallout(`LOCKED · ${nearest.config.displayName.toUpperCase()}`, 'brass');
      this.emitHudSnapshot(true);
    }
  }

  // ==================== KINETIC LEVITATING SWORD MOVESET ====================

  /** Launches vertical telekinetic levitation surge (up to 2 mid-air boosts!). */
  private executeLevitationSurge(): void {
    if (this.airSurgesRemaining <= 0) return;
    this.airSurgesRemaining -= 1;
    this.diveSlamActive = false;
    this.playerVel.y = this.airSurgesRemaining === 1 ? 13.8 : 11.6;
    this.sound.playDash();
    this.spawnParticleBurst(
      this.playerPos.clone().add(new THREE.Vector3(0, -0.9, 0)),
      10,
      0xc29b48,
      3,
      9,
      0.75
    );
  }

  /** Initiates an aerial Helm-Breaker Dive Slam plummeting straight into the Sanctum stone! */
  private executeHelmBreakerDive(): void {
    this.diveSlamActive = true;
    this.diveStartHeight = this.playerPos.y;
    this.playerVel.y = -32;
    this.invulnTimer = 0.38;
    this.sound.playSlash(4);
    this.triggerCallout('HELM-BREAKER DIVE', 'crimson');
  }

  /** Detonates the aerial Helm-Breaker shockwave when slamming back to levitation floor level. */
  private detonateHelmBreakerImpact(): void {
    this.diveSlamActive = false;
    const { info: styleInfo } = computeStyleRank(this.stylePoints);
    const slam = calculateDiveSlamDamage({
      altitudeMeters: this.diveStartHeight,
      styleMultiplier: styleInfo.multiplier,
    });

    this.sound.playDiveSlam();
    this.hitstopTimer = 0.08;
    this.hitstopFovKick = -5;
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.65);
    const groundPt = new THREE.Vector3(this.playerPos.x, 0.1, this.playerPos.z);
    this.spawnShockwave(groundPt, 0xe02433, 0.8, 8.8, 0.44);
    this.spawnParticleBurst(groundPt, 32, 0xe02433, 7, 19, 1.25);
    this.applyRadialPhysicsForce(groundPt, 10.5, 52, 14);

    for (const rival of this.rivals) {
      if (rival.state === 'ko') continue;
      const dist = Math.hypot(rival.position.x - groundPt.x, rival.position.z - groundPt.z);
      if (dist <= 7.8) {
        _vecA.subVectors(rival.position, groundPt).setY(0);
        if (_vecA.lengthSq() < 0.01) _vecA.set(0, 0, -1);
        _vecA.normalize();
        this.applyDamageToRival(rival, slam.damage, _vecA, 15, true, true, `SLAM ${slam.damage}`, 'crimson');
        this.wrath = Math.min(PLAYER_MAX_WRATH, this.wrath + slam.wrathGain);
        this.addStyleAndCombo(slam.styleGain, slam.damage * 5);
      }
    }
  }

  /**
   * Executes the next directional cleave in the 4-hit combo chain with soft lunge magnetism
   * pulling the levitating blade cleanly into melee clash distance.
   */
  private executePlayerSlash(): void {
    this.isGuarding = false;
    this.guardHeldSec = 0;

    if (this.comboResetTimer > 0) {
      this.comboStep = this.comboStep === 1 ? 2 : this.comboStep === 2 ? 3 : this.comboStep === 3 ? 4 : 1;
    } else {
      this.comboStep = 1;
    }

    this.slashDuration = this.comboStep === 4 ? 0.36 : this.comboStep === 3 ? 0.31 : 0.25;
    this.slashTimer = this.slashDuration;
    this.comboResetTimer = 0.95;
    this.slashDealtHit = false;

    this.sound.playSlash(this.comboStep);

    // Melee lunge magnetism: glide cleanly toward a nearby forward rival so strikes connect crisply
    this.getCameraPlanarForward(_forward);
    const magnetTarget = this.findMagnetRival(8.0);
    if (magnetTarget) {
      _vecA.subVectors(magnetTarget.position, this.playerPos).setY(0);
      const dist = _vecA.length();
      if (dist > 2.35 && dist < 8.0) {
        _vecA.normalize();
        const boost = Math.min(18, (dist - 1.9) * 3.8);
        this.playerVel.x = _vecA.x * boost;
        this.playerVel.z = _vecA.z * boost;
        return;
      }
    }

    this.playerVel.addScaledVector(_forward, this.comboStep === 4 ? 8.5 : 5.2);
  }

  /** Unleashes the Charged Impale Skewer Thrust rocketing straight through rivals and stone pillars! */
  private executeChargedImpaleThrust(chargeRatio: number): void {
    this.impaleActiveTimer = 0.24;
    this.impaleChargePower = chargeRatio;
    this.impaleHitRivalIds.clear();
    this.invulnTimer = 0.28;
    this.currentFov = Math.min(90, this.baseFov + 12);
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.35);

    this.getCameraPlanarForward(_forward);
    const magnet = this.findMagnetRival(13.5);
    if (magnet) {
      _vecA.subVectors(magnet.position, this.playerPos).setY(0).normalize();
      this.dashDir.copy(_vecA);
    } else {
      this.dashDir.copy(_forward);
    }

    this.sound.playImpaleRelease();
    this.triggerCallout(chargeRatio > 0.85 ? 'APEX IMPALE SKEWER' : 'IMPALE THRUST', 'crimson');
    this.spawnParticleBurst(this.playerPos, 16, 0xf2ece1, 5, 14, 0.9, this.dashDir);
  }

  /** Finds the closest living rival inside the player's forward attack cone for melee magnetism. */
  private findMagnetRival(maxDist: number): RivalActor | null {
    this.getCameraPlanarForward(_forward);
    let best: RivalActor | null = null;
    let bestDist = maxDist;
    for (const r of this.rivals) {
      if (r.state === 'ko') continue;
      _vecA.subVectors(r.position, this.playerPos);
      const d = Math.hypot(_vecA.x, _vecA.z);
      if (d > bestDist) continue;
      _vecA.y = 0;
      if (_vecA.lengthSq() > 0.001) _vecA.normalize();
      if (_vecA.dot(_forward) > 0.45 || r.id === this.lockOnRivalId) {
        bestDist = d;
        best = r;
      }
    }
    return best;
  }

  /**
   * Resolves active cleave frames against rivals and Rapier stone props with directional
   * tangent sparks, exact 3D contact cross-flares, and floating damage numbers.
   */
  private resolveActiveSlashArc(): void {
    this.getCameraPlanarForward(_forward);
    _right.crossVectors(_forward, _up).normalize();
    const isCyclone = this.comboStep === 3;
    const isFinisher = this.comboStep === 4;
    const reach = isFinisher ? 6.4 : isCyclone ? 6.0 : 5.4;
    const minDot = isCyclone ? -1.0 : 0.05; // Step 3 Cyclone hits 360° around your blade!
    const { info: styleInfo } = computeStyleRank(this.stylePoints);

    // Cut tangent vector drives realistic directional spark sprays along the actual blade sweep
    const sparkTangent = _vecC
      .copy(_right)
      .multiplyScalar(this.comboStep === 1 ? -1 : this.comboStep === 2 ? 1 : 0.6)
      .addScaledVector(_up, this.comboStep === 2 ? 0.6 : -0.35)
      .normalize();

    for (const rival of this.rivals) {
      if (rival.state === 'ko' || rival.state === 'evade_blink') continue;
      _vecA.subVectors(rival.position, this.playerPos);
      const dist = _vecA.length();
      if (dist > reach) continue;

      _vecA.y = 0;
      if (_vecA.lengthSq() > 0.0001) _vecA.normalize();
      if (_vecA.dot(_forward) < minDot && dist > 2.4) continue;

      // LIVE STEEL-ON-STEEL BLADE CLASH: Slashing directly into an enemy's active melee
      // strike deflects their attack with explosive mutual sparks, Wrath, and recoil stagger!
      if (rival.state === 'attack' && !rival.hasDealtHitThisSwing && rival.attackKind === 'lunge') {
        rival.hasDealtHitThisSwing = true;
        const clash = evaluateBladeClash(this.comboStep, styleInfo.multiplier);
        const clashPt = rival.position.clone().lerp(this.playerPos, 0.42);
        this.sound.playBladeClash();
        this.exciteStadiumCrowd(0.75);
        this.wrath = Math.min(PLAYER_MAX_WRATH, this.wrath + clash.wrathGain);
        this.addStyleAndCombo(clash.styleBonus, 320);
        this.hitstopTimer = Math.max(this.hitstopTimer, clash.hitstopSec);
        this.hitstopFovKick = -5.2;
        this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.48);
        this.spawnImpactCross(clashPt, 0xe3b857, 3.6);
        this.spawnShockwave(clashPt, 0xe3b857, 0.5, 5.8, 0.34);
        this.spawnParticleBurst(clashPt, 34, 0xf2ece1, 8, 22, 1.2, sparkTangent);
        this.triggerCallout('STEEL CLASH!', 'brass');
        this.applyDamageToRival(
          rival,
          clash.chipDamageToRival,
          _forward,
          16,
          true,
          true,
          `CLASH ${clash.chipDamageToRival}!`,
          'brass',
          sparkTangent
        );
        rival.stateTimer = clash.enemyStaggerSec;
        continue;
      }

      const isGuarding = rival.state === 'aegis_guard';
      const isStaggered = rival.state === 'staggered';
      const result = calculateSlashDamage({
        comboStep: this.comboStep,
        styleMultiplier: styleInfo.multiplier,
        targetStaggered: isStaggered,
        targetGuarding: isGuarding,
      });

      // Automatic close-range Execution Riposte thrust on staggered rivals for extra juice!
      const isExecutionRiposte = isStaggered && dist < 4.8;
      const finalDmg = isExecutionRiposte ? Math.round(result.damage * 1.25) : result.damage;
      const heavy = isFinisher || isStaggered || result.guardBroken;
      const label = result.guardBroken
        ? `SHATTER ${finalDmg}`
        : isExecutionRiposte
          ? `RIPOSTE ${finalDmg}!`
          : isStaggered
            ? `CRIT ${finalDmg}!`
            : `${finalDmg}`;

      this.applyDamageToRival(
        rival,
        finalDmg,
        _forward,
        isFinisher || isExecutionRiposte ? 16 : isCyclone ? 11 : 7.5,
        result.guardBroken,
        heavy,
        label,
        result.guardBroken ? 'brass' : heavy ? 'crimson' : 'bone',
        sparkTangent
      );

      this.wrath = Math.min(PLAYER_MAX_WRATH, this.wrath + result.wrathGain + (isExecutionRiposte ? 10 : 0));
      this.addStyleAndCombo(result.styleGain + (isExecutionRiposte ? 24 : 0), finalDmg * 4);
      this.sound.playSteelHit(heavy, isGuarding && !result.guardBroken);

      if (result.guardBroken) {
        rival.state = 'staggered';
        rival.stateTimer = 1.75;
        rival.visuals.aegisGroup.visible = false;
        this.exciteStadiumCrowd(0.65);
        this.triggerCallout('AEGIS SHATTERED', 'brass');
      } else if (isExecutionRiposte) {
        this.exciteStadiumCrowd(0.8);
        this.triggerCallout('EXECUTION RIPOSTE!', 'crimson');
      } else if (isStaggered) {
        this.triggerCallout('CRITICAL RIPOSTE', 'crimson');
      }
    }

    // Launch nearby Rapier monolith blocks and cinder urns violently along your cut!
    if (this.rapierReady) {
      const nowSec = this.elapsedRunSec;
      for (const prop of this.physicsProps) {
        const t = prop.body.translation();
        _vecB.set(t.x, t.y, t.z);
        _vecA.subVectors(_vecB, this.playerPos);
        const dist = _vecA.length();
        if (dist > reach + 1.0) continue;

        _vecA.y = 0;
        if (_vecA.lengthSq() > 0.0001) _vecA.normalize();
        if (!isCyclone && _vecA.dot(_forward) < 0.1 && dist > 2.2) continue;

        const force = isFinisher ? 48 : isCyclone ? 38 : 29;
        const launchDir = isCyclone ? _vecA : _forward;
        prop.body.wakeUp();
        prop.body.applyImpulse(
          {
            x: launchDir.x * force,
            y: force * 0.3,
            z: launchDir.z * force,
          },
          true
        );
        prop.body.applyTorqueImpulse(
          {
            x: (Math.random() - 0.5) * 18,
            y: (Math.random() - 0.5) * 18,
            z: (Math.random() - 0.5) * 18,
          },
          true
        );
        prop.launchedByPlayerUntil = nowSec + 2.6;
        this.spawnImpactCross(_vecB, prop.kind === 'cinder_urn' ? 0xe85d1a : 0xf2ece1, 1.55);
        this.spawnParticleBurst(
          _vecB,
          12,
          prop.kind === 'cinder_urn' ? 0xe85d1a : 0xd8d2c5,
          5,
          13,
          0.9,
          launchDir
        );
        this.sound.playPhysicsImpact(0.75);
      }
    }
  }

  /**
   * Executes an omnidirectional Phantom Blink-Dash (works on ground and mid-air),
   * canceling active swing recovery frames so evasion feels instant and responsive.
   */
  private executePhantomDash(): void {
    this.dashCooldown = this.dashCooldownMax;
    this.dashActiveTimer = 0.2;
    this.invulnTimer = 0.28;
    // Dash-cancel active slash recovery frames cleanly
    if (this.slashTimer > 0 && this.slashDealtHit) {
      this.slashTimer = 0;
    }

    this.getDesiredMoveVector(_vecA);
    if (_vecA.lengthSq() < 0.01) {
      this.getCameraPlanarForward(_vecA);
    }
    this.dashDir.copy(_vecA).normalize();
    this.currentFov = Math.min(89, this.baseFov + 12);
    this.sound.playDash();
    this.spawnParticleBurst(this.playerPos, 12, 0xc91d2a, 4, 11, 0.75);
  }

  /** Unleashes one of the three Wrath-powered special sword arts. */
  private tryCastSpecial(id: SpecialAttackId): void {
    if (!canTriggerSpecial(this.wrath, this.specialCooldowns[id], id)) return;

    const spec = SPECIAL_ATTACKS[id];
    this.wrath = Math.max(0, this.wrath - spec.wrathCost);
    this.specialCooldowns[id] = spec.cooldownSec;
    this.sound.playSpecial(id);
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.48);
    this.currentFov = Math.min(90, this.baseFov + 11);

    this.getCameraPlanarForward(_forward);

    if (id === 'crimson_judgement') {
      // Twin-crossed blazing crescent rift wave that cleaves guards and blasts monoliths
      const arcGroup = new THREE.Group();
      const ringGeo = new THREE.RingGeometry(1.15, 2.55, 24, 1, -Math.PI * 0.44, Math.PI * 0.88);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xe02433,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.94,
      });
      const arcH = new THREE.Mesh(ringGeo, ringMat);
      arcH.rotation.x = Math.PI * 0.5;
      arcGroup.add(arcH);

      const arcV = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({
          color: 0xf2ece1,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.85,
        })
      );
      arcV.rotation.y = Math.PI * 0.5;
      arcGroup.add(arcV);

      const spawnPos = this.playerPos.clone().addScaledVector(_forward, 2.0);
      spawnPos.y = Math.max(1.85, this.playerPos.y - 0.15);
      arcGroup.position.copy(spawnPos);
      arcGroup.lookAt(spawnPos.clone().add(_forward));
      this.scene.add(arcGroup);

      this.projectiles.push({
        mesh: arcGroup,
        position: spawnPos,
        velocity: _forward.clone().multiplyScalar(36),
        radius: 2.8,
        damage: spec.baseDamage,
        fromPlayer: true,
        breaksGuard: true,
        physicsImpulse: spec.physicsImpulse,
        ttl: 1.4,
        hitRivalIds: new Set<number>(),
        spinSpeed: 0,
      });

      this.slashDuration = 0.34;
      this.slashTimer = 0.34;
      this.comboStep = 4;
      this.slashDealtHit = true;
      this.triggerCallout('CRIMSON JUDGEMENT', 'crimson');
      this.addStyleAndCombo(38, 180);
    } else if (id === 'phantom_guillotine') {
      const targetPos = this.findBestTargetPoint(9.5);
      targetPos.y = 0;

      this.applyRadialPhysicsForce(targetPos, 12.0, -28, 7);
      for (const r of this.rivals) {
        if (r.state === 'ko') continue;
        if (r.position.distanceTo(targetPos) < 11.5) {
          _vecA.subVectors(targetPos, r.position).setY(0).normalize();
          r.velocity.addScaledVector(_vecA, 15);
        }
      }

      this.spawnSkyDrop(targetPos, true, 0.4, 7.2, spec.baseDamage);
      this.triggerCallout('PHANTOM GUILLOTINE', 'brass');
      this.addStyleAndCombo(44, 240);
    } else {
      this.barrageRemaining = 8;
      this.barrageIntervalTimer = 0;
      this.triggerCallout('THOUSAND SEVERANCES', 'bone');
      this.addStyleAndCombo(36, 200);
    }

    this.emitHudSnapshot(true);
  }

  private fireBarrageDagger(index: number): void {
    const spec = SPECIAL_ATTACKS.thousand_severances;
    this.getCameraPlanarForward(_forward);
    _right.crossVectors(_forward, _up).normalize();

    const fanAngle = ((index - 3.5) / 3.5) * 1.15;
    const spawnPos = this.playerPos
      .clone()
      .addScaledVector(_forward, 1.45)
      .addScaledVector(_right, Math.sin(fanAngle) * 1.35);
    spawnPos.y += Math.cos(fanAngle) * 0.65 - 0.15;

    const targetPos = this.findBestTargetPoint(16);
    targetPos.y = Math.max(1.6, targetPos.y);
    const dir = targetPos.sub(spawnPos).normalize();

    const daggerGroup = new THREE.Group();
    const blade = new THREE.Mesh(
      new THREE.ConeGeometry(0.12, 1.55, 4),
      new THREE.MeshBasicMaterial({ color: index % 2 === 0 ? 0xf2ece1 : 0xe02433 })
    );
    blade.rotation.x = Math.PI / 2;
    daggerGroup.add(blade);
    daggerGroup.position.copy(spawnPos);
    daggerGroup.lookAt(spawnPos.clone().add(dir));
    this.scene.add(daggerGroup);

    this.projectiles.push({
      mesh: daggerGroup,
      position: spawnPos,
      velocity: dir.multiplyScalar(46),
      radius: 1.0,
      damage: spec.baseDamage,
      fromPlayer: true,
      breaksGuard: false,
      physicsImpulse: spec.physicsImpulse,
      ttl: 1.2,
      hitRivalIds: new Set<number>(),
      spinSpeed: 14,
    });
  }

  private spawnSkyDrop(
    targetPos: THREE.Vector3,
    fromPlayer: boolean,
    delaySec: number,
    radius: number,
    damage: number
  ): void {
    const group = new THREE.Group();
    const accentHex = fromPlayer ? 0xe02433 : 0xe3b857;

    const ringGeo = new THREE.RingGeometry(radius * 0.82, radius, 36);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.set(targetPos.x, 0.06, targetPos.z);
    group.add(ringMesh);

    const bladeGeo = new THREE.ConeGeometry(fromPlayer ? 1.2 : 0.65, fromPlayer ? 9.0 : 5.5, 4);
    bladeGeo.rotateX(Math.PI);
    const bladeMat = new THREE.MeshStandardMaterial({
      color: fromPlayer ? 0x1a1720 : 0x26212c,
      emissive: new THREE.Color(accentHex),
      emissiveIntensity: 1.9,
      metalness: 0.85,
      roughness: 0.2,
    });
    const bladeMesh = new THREE.Mesh(bladeGeo, bladeMat);
    bladeMesh.position.set(targetPos.x, 18, targetPos.z);
    group.add(bladeMesh);

    this.scene.add(group);
    this.skyDrops.push({
      group,
      ringMesh,
      bladeMesh,
      targetPos: targetPos.clone(),
      fromPlayer,
      delayRemaining: delaySec,
      totalDelay: delaySec,
      detonated: false,
      aftermathTimer: 0.48,
      radius,
      damage,
    });
  }

  private applyRadialPhysicsForce(
    center: THREE.Vector3,
    radius: number,
    radialForce: number,
    upwardForce: number
  ): void {
    if (!this.rapierReady) return;
    const nowSec = this.elapsedRunSec;
    for (const prop of this.physicsProps) {
      const t = prop.body.translation();
      _vecA.set(t.x - center.x, 0, t.z - center.z);
      const dist = _vecA.length();
      if (dist > radius || dist < 0.01) continue;

      const falloff = 1 - dist / radius;
      _vecA.normalize();
      prop.body.wakeUp();
      prop.body.applyImpulse(
        {
          x: _vecA.x * radialForce * falloff,
          y: upwardForce * falloff,
          z: _vecA.z * radialForce * falloff,
        },
        true
      );
      prop.body.applyTorqueImpulse(
        {
          x: (Math.random() - 0.5) * 22 * falloff,
          y: (Math.random() - 0.5) * 22 * falloff,
          z: (Math.random() - 0.5) * 22 * falloff,
        },
        true
      );
      if (radialForce > 0) prop.launchedByPlayerUntil = nowSec + 2.6;
    }
  }

  private findBestTargetPoint(fallbackDist: number): THREE.Vector3 {
    if (this.lockOnRivalId !== null) {
      const locked = this.rivals.find((r) => r.id === this.lockOnRivalId && r.state !== 'ko');
      if (locked) return locked.position.clone();
    }

    this.getCameraPlanarForward(_forward);
    let bestRival: RivalActor | null = null;
    let bestScore = -Infinity;

    for (const r of this.rivals) {
      if (r.state === 'ko') continue;
      _vecA.subVectors(r.position, this.playerPos);
      const dist = _vecA.length();
      _vecA.y = 0;
      if (_vecA.lengthSq() > 0.001) _vecA.normalize();
      const align = _vecA.dot(_forward);
      const score = align * 14 - dist * 0.45;
      if (score > bestScore) {
        bestScore = score;
        bestRival = r;
      }
    }

    if (bestRival) return bestRival.position.clone();
    return this.playerPos.clone().addScaledVector(_forward, fallbackDist);
  }

  // ==================== 6-LAYER IMPACT DAMAGE & PROGRESSION ====================

  /**
   * Applies damage with full 6-layer hit feel:
   * (1) Hitstop freeze + inward FOV bite crunch, (2) Contact-point 3D cross-flare,
   * (3) Directional tangent sparks, (4) White hit-flash & enemy recoil stagger,
   * (5) Floating 3D-projected damage popup, (6) Dramatic KO shatter sequence.
   */
  private applyDamageToRival(
    rival: RivalActor,
    amount: number,
    knockDir: THREE.Vector3,
    knockStrength: number,
    forceStagger: boolean,
    heavyHit: boolean,
    popLabel?: string,
    popTone: 'bone' | 'crimson' | 'brass' = 'bone',
    sparkTangent?: THREE.Vector3
  ): void {
    if (rival.state === 'ko') return;

    rival.hp = Math.max(0, rival.hp - amount);
    rival.hitFlashTimer = 0.095;
    rival.hitRecoilTimer = 0.22;
    rival.consecutiveHitsTaken += 1;
    rival.hitComboResetTimer = 2.1;
    rival.velocity.addScaledVector(knockDir, knockStrength);
    this.reticleMode = 'hit';
    this.reticleFlashTimer = 0.16;

    // Exact 3D steel contact point slightly toward the camera from the rival's fuller
    const contactPt = rival.position
      .clone()
      .lerp(this.playerPos, 0.22);

    this.spawnImpactCross(contactPt, heavyHit ? 0xe02433 : 0xe3b857, heavyHit ? 2.9 : 1.9);
    this.spawnDamagePop(contactPt, popLabel || `${amount}`, popTone, heavyHit);

    if (heavyHit) {
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.078);
      this.hitstopFovKick = -4.5;
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.44);
    } else {
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.045);
      this.hitstopFovKick = -2.4;
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.22);
    }

    this.spawnParticleBurst(
      contactPt,
      heavyHit ? 28 : 16,
      heavyHit ? 0xe02433 : 0xf2ece1,
      6,
      17,
      heavyHit ? 1.2 : 0.88,
      sparkTangent
    );

    // Phase 2 Enraged Awakening when rival drops below 52% HP: bursts golden-crimson aura,
    // sounds the war horn, excites the Colosseum crowd, and unlocks multi-hit flurries!
    if (rival.hp > 0 && rival.hp / rival.maxHp <= 0.52 && !rival.enragedTriggered) {
      rival.enragedTriggered = true;
      rival.consecutiveHitsTaken = 0;
      rival.visuals.accentMat.emissiveIntensity = 2.4;
      this.sound.playPhaseAwakening();
      this.exciteStadiumCrowd(0.85);
      this.spawnShockwave(rival.position, 0xe02433, 0.7, 7.6, 0.44);
      this.spawnParticleBurst(rival.position, 28, 0xe3b857, 6, 18, 1.25);
      this.triggerCallout(`${rival.config.displayName.toUpperCase()} AWAKENED`, 'crimson');
      this.spawnDamagePop(rival.position, 'ENRAGED!', 'crimson', true);
    }

    if (forceStagger && rival.hp > 0) {
      if (rival.hasAttackToken) {
        rival.hasAttackToken = false;
        this.activeAttackTokens = Math.max(0, this.activeAttackTokens - 1);
      }
      rival.state = 'staggered';
      rival.stateTimer = 1.45;
      rival.comboHitsRemaining = 0;
      rival.feintPending = false;
      rival.telegraphRing.visible = false;
      rival.telegraphLine.visible = false;
      rival.visuals.aegisGroup.visible = false;
    }

    if (rival.hp <= 0) {
      if (rival.hasAttackToken) {
        rival.hasAttackToken = false;
        this.activeAttackTokens = Math.max(0, this.activeAttackTokens - 1);
      }
      if (this.lockOnRivalId === rival.id) this.lockOnRivalId = null;
      rival.state = 'ko';
      rival.koTimer = 0.58;
      rival.telegraphRing.visible = false;
      rival.telegraphLine.visible = false;
      rival.visuals.aegisGroup.visible = false;
      this.hitstopTimer = 0.11;
      this.hitstopFovKick = -6.0;
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.62);
      this.spawnImpactCross(rival.position, 0xe02433, 4.4);
      this.spawnParticleBurst(rival.position, 38, 0xe02433, 7, 21, 1.4);
      this.spawnShockwave(rival.position, 0xe02433, 0.8, 8.2, 0.48);
      this.addStyleAndCombo(60, 700);
      this.exciteStadiumCrowd(1.0);
      this.triggerCallout(`${rival.config.displayName.toUpperCase()} SEVERED`, 'crimson');
      this.sound.playVictoryChord();
    }
  }

  /** Evaluates incoming strikes against Phantom Dash i-frames, Perfect Parry, and Steel Guard. */
  private resolveIncomingHitOnPlayer(
    attacker: RivalActor | null,
    rawDamage: number,
    incomingProjectile?: ActiveProjectile
  ): boolean {
    if (this.phase !== 'playing' || this.defeatDelayTimer > 0) return false;

    if (this.invulnTimer > 0) {
      this.addStyleAndCombo(30, 140);
      this.triggerCallout('PHANTOM EVADE', 'bone');
      return false;
    }

    const evalResult = evaluateParryResult(this.isGuarding, this.guardHeldSec, rawDamage);
    this.wrath = Math.min(PLAYER_MAX_WRATH, this.wrath + evalResult.wrathGained);
    this.hitstopTimer = Math.max(this.hitstopTimer, evalResult.hitstopSec);

    if (evalResult.outcome === 'perfect_parry') {
      this.perfectParries += 1;
      this.parryFlash = 1.0;
      this.hitstopFovKick = -5.5;
      this.reticleMode = 'parry';
      this.reticleFlashTimer = 0.4;
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.45);
      this.sound.playPerfectParry();
      this.exciteStadiumCrowd(0.85);
      this.addStyleAndCombo(evalResult.styleBonus, 380);

      const clashPt = this.playerPos
        .clone()
        .addScaledVector(this.getCameraPlanarForward(_forward), 1.85);
      this.spawnImpactCross(clashPt, 0xe3b857, 3.2);
      this.spawnParticleBurst(clashPt, 32, 0xe3b857, 7, 19, 1.2);
      this.spawnShockwave(this.playerPos, 0xe3b857, 0.6, 6.2, 0.35);

      // Deflect enemy crescent projectiles straight back at them at 1.85x velocity!
      if (incomingProjectile) {
        incomingProjectile.fromPlayer = true;
        incomingProjectile.breaksGuard = true;
        incomingProjectile.damage = Math.round(rawDamage * 2.4);
        incomingProjectile.ttl = 2.0;
        incomingProjectile.hitRivalIds.clear();
        const aimDir = this.findBestTargetPoint(16).sub(incomingProjectile.position).normalize();
        incomingProjectile.velocity.copy(aimDir).multiplyScalar(42);
        this.triggerCallout('BLADE DEFLECT!', 'brass');
        this.spawnDamagePop(clashPt, 'DEFLECT!', 'brass', true);
        return true; // Signals projectile was deflected instead of destroyed
      }

      this.triggerCallout('PERFECT PARRY', 'brass');
      this.spawnDamagePop(clashPt, 'PARRY!', 'brass', true);

      if (attacker && attacker.state !== 'ko') {
        if (attacker.hasAttackToken) {
          attacker.hasAttackToken = false;
          this.activeAttackTokens = Math.max(0, this.activeAttackTokens - 1);
        }
        attacker.state = 'staggered';
        attacker.stateTimer = evalResult.enemyStaggerSec;
        attacker.telegraphRing.visible = false;
        attacker.telegraphLine.visible = false;
        attacker.visuals.aegisGroup.visible = false;
        _vecA.subVectors(attacker.position, this.playerPos).setY(0).normalize();
        attacker.velocity.addScaledVector(_vecA, 15);
      }
      return false;
    }

    if (evalResult.outcome === 'standard_block') {
      this.playerHp = Math.max(0, this.playerHp - evalResult.damageTaken);
      this.damageTakenTotal += evalResult.damageTaken;
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.22);
      this.sound.playSteelHit(false, true);
      this.triggerCallout('STEEL GUARD', 'bone');
    } else {
      this.playerHp = Math.max(0, this.playerHp - evalResult.damageTaken);
      this.damageTakenTotal += evalResult.damageTaken;
      this.hurtFlash = 1.0;
      this.comboCount = 0;
      this.stylePoints = Math.max(0, this.stylePoints + evalResult.styleBonus);
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.56);
      this.sound.playPlayerHurt();
    }

    if (this.playerHp <= 0 && this.defeatDelayTimer <= 0) {
      this.defeatDelayTimer = 0.55;
      this.sound.playDefeatToll();
      this.triggerCallout('BLADE SHATTERED', 'crimson');
    }

    this.emitHudSnapshot(true);
    return false;
  }

  private addStyleAndCombo(styleDelta: number, baseScore: number): void {
    this.comboCount += 1;
    this.timeSinceLastHit = 0;
    this.stylePoints = Math.min(620, this.stylePoints + styleDelta);

    const { info } = computeStyleRank(this.stylePoints);
    const rankIdx = styleRankOrder(info.letter);
    if (rankIdx > styleRankOrder(this.highestStyle)) {
      this.highestStyle = info.letter;
    }

    // Drive dynamic 132 BPM combat soundtrack layers directly from Style Rank!
    this.sound.setMusicIntensity(rankIdx >= 4 ? 2 : rankIdx >= 2 ? 1 : 0);

    const awarded = computeStyledScore(baseScore, this.stylePoints);
    this.score += awarded;
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(BEST_SCORE_STORAGE_KEY, String(this.bestScore));
      }
    }
  }

  private finishRun(outcome: 'victory' | 'defeat'): void {
    this.outcome = outcome;
    const roundCfg = TOURNAMENT_ROUNDS[this.roundIndex] || TOURNAMENT_ROUNDS[0];
    const bossMax = roundCfg.rivals.reduce((s, r) => s + r.maxHp, 0);
    const bossRem = this.rivals.reduce((s, r) => s + Math.max(0, r.hp), 0);

    const endSnap: EndRunSnapshot = {
      outcome,
      score: this.score,
      bestScore: this.bestScore,
      roundReached: this.roundIndex + 1,
      totalRounds: TOURNAMENT_ROUNDS.length,
      bossName: roundCfg.bossName,
      bossHpRemainingPct: bossMax > 0 ? Math.round((bossRem / bossMax) * 100) : 0,
      elapsedSec: this.elapsedRunSec,
      perfectParries: this.perfectParries,
      physicsSlams: this.physicsSlams,
      highestStyle: this.highestStyle,
      damageTakenTotal: this.damageTakenTotal,
    };

    this.setPhase('gameover');
    this.callbacks.onRunEnded(endSnap);
    this.emitHudSnapshot(true);
  }

  // ==================== MAIN SIMULATION & RENDER LOOP ====================

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastPerfTime) / 1000;
    this.lastPerfTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.updateAmbientWorld(dt);

    if (this.phase === 'title') {
      this.updateTitleCamera(dt);
    } else if (this.phase === 'playing') {
      this.updateGameplay(dt);
    }

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();

    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }

    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };

    this.frameId = window.setTimeout(poll, 5);
  }

  /** Spikes Colosseum crowd cheering wave + filtered stadium roar audio on big combat moments. */
  private exciteStadiumCrowd(level: number): void {
    this.crowdExcitement = Math.min(1, Math.max(this.crowdExcitement, level));
    this.sound.playCrowdRoar(level);
  }

  private updateAmbientWorld(dt: number): void {
    this.elapsedTitleTime += dt;
    const t = this.elapsedTitleTime;
    this.crowdExcitement = Math.max(0.12, this.crowdExcitement - dt * 0.36);

    for (const m of this.floatingMonoliths) {
      const data = m.userData as { baseAngle: number; radius: number; baseY: number; speed: number };
      const a = data.baseAngle + t * data.speed;
      m.position.x = Math.cos(a) * data.radius;
      m.position.z = Math.sin(a) * data.radius;
      m.position.y = data.baseY + Math.sin(t * 0.9 + data.baseAngle) * 0.9;
      m.rotation.y += dt * 0.25;
    }

    // Flicker all 8 wrought-iron stadium fire braziers organically (intensifying with crowd hype)
    for (const flame of this.brazierFlames) {
      const data = flame.userData as { baseY: number; phase: number };
      const flicker =
        1 +
        Math.sin(t * 11.5 + data.phase) * 0.14 +
        Math.cos(t * 19.2 + data.phase * 1.7) * 0.08 +
        this.crowdExcitement * 0.28;
      flame.scale.set(0.92 + flicker * 0.1, flicker, 0.92 + flicker * 0.1);
      flame.rotation.y = t * 2.2 + data.phase;
    }

    // Gently billow hanging crimson & brass heraldic stadium banners in the evening breeze
    for (const banner of this.stadiumBanners) {
      const data = banner.userData as { phase: number };
      banner.rotation.x = Math.sin(t * 1.65 + data.phase) * 0.045;
    }

    // Animate 520 two-part instanced Colosseum spectators (cloaked torso + head) cheering in waves!
    if (this.crowdMesh && this.crowdHeadMesh && this.crowdData.length > 0) {
      const cheerAmp = 0.05 + this.crowdExcitement * 0.42;
      const cheerFreq = 2.6 + this.crowdExcitement * 7.2;
      for (let i = 0; i < this.crowdData.length; i++) {
        const c = this.crowdData[i];
        const hop = Math.abs(Math.sin(t * cheerFreq + c.phase)) * cheerAmp;
        const bodyScaleY = c.scaleY + hop * 0.12;
        this.crowdDummy.position.set(c.x, c.baseY + hop, c.z);
        this.crowdDummy.rotation.set(0, c.rotY, Math.sin(t * 2.4 + c.phase) * 0.05);
        this.crowdDummy.scale.set(c.scaleX, bodyScaleY, c.scaleX);
        this.crowdDummy.updateMatrix();
        this.crowdMesh.setMatrixAt(i, this.crowdDummy.matrix);

        this.crowdDummy.position.set(c.x, c.baseY + hop + 0.62 * bodyScaleY, c.z);
        this.crowdDummy.rotation.set(0, c.rotY, 0);
        this.crowdDummy.scale.setScalar(0.95 + (c.scaleY - 0.86) * 0.35);
        this.crowdDummy.updateMatrix();
        this.crowdHeadMesh.setMatrixAt(i, this.crowdDummy.matrix);
      }
      this.crowdMesh.instanceMatrix.needsUpdate = true;
      this.crowdHeadMesh.instanceMatrix.needsUpdate = true;
    }

    this.updateParticles(dt);
    this.updateShockwaves(dt);
    this.updateImpactCrosses(dt);
  }

  private updateTitleCamera(dt: number): void {
    const t = this.elapsedTitleTime;
    // Heroic pommel-to-tip levitation choreography for Vowbreaker on the right third
    // Reason: Calibrated 6.2m camera distance frames the full blade cleanly with Colosseum grandeur
    // while keeping calm dark negative space across the left third for borderless editorial type.
    this.titleBlade.root.position.set(1.95, 2.15 + Math.sin(t * 1.45) * 0.14, 0.45);
    this.titleBlade.root.rotation.y = -0.42 + Math.sin(t * 0.42) * 0.24 + this.pointerNormX * 0.28;
    this.titleBlade.root.rotation.z = -0.16 + Math.cos(t * 0.85) * 0.03;
    this.titleBlade.orbitRingA.position.y = 0.56 + Math.sin(t * 2.6) * 0.11;
    this.titleBlade.orbitRingB.position.y = 0.56 + Math.cos(t * 2.6) * 0.11;

    const camAngle = Math.sin(t * 0.16) * 0.16;
    const targetX = -0.9 + Math.sin(camAngle) * 1.0 + this.pointerNormX * 0.35;
    const targetY = 2.55 - this.pointerNormY * 0.2;
    const targetZ = 6.2 + Math.cos(camAngle) * 0.35;

    const damp = 1 - Math.exp(-4.5 * dt);
    this.camera.position.x += (targetX - this.camera.position.x) * damp;
    this.camera.position.y += (targetY - this.camera.position.y) * damp;
    this.camera.position.z += (targetZ - this.camera.position.z) * damp;
    this.camera.lookAt(0.55, 2.35, 0);
  }

  private updateGameplay(dt: number): void {
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.8);
    this.parryFlash = Math.max(0, this.parryFlash - dt * 3.4);
    this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 2.2);

    // Advance floating damage pops in real time
    for (let i = this.worldDamagePops.length - 1; i >= 0; i--) {
      const pop = this.worldDamagePops[i];
      pop.age += dt;
      pop.worldPos.y += dt * 1.55;
      if (pop.age >= pop.maxAge) {
        this.worldDamagePops.splice(i, 1);
      }
    }

    if (this.calloutTimer > 0) {
      this.calloutTimer = Math.max(0, this.calloutTimer - dt);
      if (this.calloutTimer <= 0) this.calloutText = '';
    }
    if (this.roundBannerTimer > 0) {
      this.roundBannerTimer = Math.max(0, this.roundBannerTimer - dt);
      if (this.roundBannerTimer <= 0) this.roundTransitionText = '';
    }
    if (this.reticleFlashTimer > 0) {
      this.reticleFlashTimer = Math.max(0, this.reticleFlashTimer - dt);
      if (this.reticleFlashTimer <= 0) this.reticleMode = 'idle';
    }

    if (this.defeatDelayTimer > 0) {
      this.defeatDelayTimer -= dt;
      this.updateCameraRig(dt);
      if (this.defeatDelayTimer <= 0) this.finishRun('defeat');
      return;
    }

    // Sim-level hitstop freezes physics/actors while vibrating colliding steel & snapping FOV!
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      // Vibrate blade fiercely while frozen in metal-on-metal contact!
      const jitter = 0.036;
      this.bladeAnchor.position.x += (Math.random() - 0.5) * jitter;
      this.bladeAnchor.position.y += (Math.random() - 0.5) * jitter;
      if (this.hitstopTimer <= 0) {
        // Elastic FOV pop outward as steel tears free from hitstop!
        this.currentFov = Math.min(86, this.baseFov + 5.5);
        this.hitstopFovKick = 0;
      }
      this.updateCameraRig(dt);
      this.updateHudThrottle(dt);
      return;
    }

    this.elapsedRunSec += dt;
    this.timeSinceLastHit += dt;
    this.stylePoints = decayStylePoints(this.stylePoints, dt, this.timeSinceLastHit);
    if (this.timeSinceLastHit > 4.2) this.comboCount = 0;

    // Keep dynamic music intensity synced even as style decays
    const styleIdx = styleRankOrder(computeStyleRank(this.stylePoints).info.letter);
    this.sound.setMusicIntensity(styleIdx >= 4 ? 2 : styleIdx >= 2 ? 1 : 0);

    const ghostDamp = 1 - Math.exp(-3.4 * dt);
    this.playerGhostHp += (this.playerHp - this.playerGhostHp) * ghostDamp;

    this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    this.comboResetTimer = Math.max(0, this.comboResetTimer - dt);
    this.slashBufferTimer = Math.max(0, this.slashBufferTimer - dt);
    this.dashBufferTimer = Math.max(0, this.dashBufferTimer - dt);

    if (this.attackHoldActive) {
      this.attackHoldSec += dt;
    }

    for (const id of SPECIAL_ATTACK_ORDER) {
      this.specialCooldowns[id] = Math.max(0, this.specialCooldowns[id] - dt);
    }

    if (this.isGuarding) {
      this.guardHeldSec += dt;
    }

    if (this.dashBufferTimer > 0 && this.dashCooldown <= 0) {
      this.dashBufferTimer = 0;
      this.executePhantomDash();
    }
    if (this.slashBufferTimer > 0 && this.slashTimer <= 0.04 && this.impaleActiveTimer <= 0) {
      this.slashBufferTimer = 0;
      this.executePlayerSlash();
    }

    if (this.barrageRemaining > 0) {
      this.barrageIntervalTimer -= dt;
      if (this.barrageIntervalTimer <= 0) {
        this.fireBarrageDagger(8 - this.barrageRemaining);
        this.barrageRemaining -= 1;
        this.barrageIntervalTimer = 0.06;
      }
    }

    this.updateTargetLockOn(dt);
    this.updatePlayerMovement(dt);
    this.updatePlayerSwordAnimation(dt);
    this.stepRapierPhysics(dt);
    this.updateRivals(dt);
    this.updateProjectiles(dt);
    this.updateSkyDrops(dt);
    this.updateCameraRig(dt);
    this.checkRoundProgression();
    this.updateHudThrottle(dt);
  }

  /** Smoothly steers yaw and pitch toward the locked rival sword when Target Lock-On is active. */
  private updateTargetLockOn(dt: number): void {
    if (this.lockOnRivalId === null) return;
    const target = this.rivals.find((r) => r.id === this.lockOnRivalId && r.state !== 'ko');
    if (!target) {
      this.lockOnRivalId = null;
      return;
    }

    _vecA.subVectors(target.position, this.playerPos);
    const desiredYaw = Math.atan2(-_vecA.x, -_vecA.z);
    const planar = Math.max(0.1, Math.hypot(_vecA.x, _vecA.z));
    const desiredPitch = THREE.MathUtils.clamp(Math.atan2(_vecA.y, planar), -0.65, 0.55);

    // Shortest-angle delta interpolation prevents 360° camera flips
    let diffYaw = desiredYaw - this.yaw;
    while (diffYaw > Math.PI) diffYaw -= Math.PI * 2;
    while (diffYaw < -Math.PI) diffYaw += Math.PI * 2;

    const damp = 1 - Math.exp(-10.5 * dt);
    this.yaw += diffYaw * damp;
    this.pitch += (desiredPitch - this.pitch) * damp;
  }

  private getDesiredMoveVector(out: THREE.Vector3): THREE.Vector3 {
    this.getCameraPlanarForward(_forward);
    _right.crossVectors(_forward, _up).normalize();

    let moveFwd = 0;
    let moveRight = 0;
    if (this.keysHeld.has('KeyW') || this.keysHeld.has('ArrowUp')) moveFwd += 1;
    if (this.keysHeld.has('KeyS') || this.keysHeld.has('ArrowDown')) moveFwd -= 1;
    if (this.keysHeld.has('KeyD')) moveRight += 1;
    if (this.keysHeld.has('KeyA')) moveRight -= 1;

    out.set(0, 0, 0);
    out.addScaledVector(_forward, moveFwd);
    out.addScaledVector(_right, moveRight);
    if (out.lengthSq() > 0.001) out.normalize();
    return out;
  }

  private getCameraPlanarForward(out: THREE.Vector3): THREE.Vector3 {
    out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();
    return out;
  }

  /**
   * Updates omnidirectional levitation glide, vertical double-jump hover, Helm-Breaker Dive,
   * Charged Impale Lunge piercing collision, and Phantom Dash.
   */
  private updatePlayerMovement(dt: number): void {
    const turnSpeed = 2.45;
    if (this.keysHeld.has('ArrowLeft')) this.yaw += turnSpeed * dt;
    if (this.keysHeld.has('ArrowRight')) this.yaw -= turnSpeed * dt;

    this.getDesiredMoveVector(_vecA);
    const targetSpeed = this.isGuarding ? 6.8 : 12.6;

    if (this.impaleActiveTimer > 0) {
      // Piercing Charged Impale Skewer railgun surge
      this.impaleActiveTimer -= dt;
      this.playerVel.x = this.dashDir.x * 38;
      this.playerVel.z = this.dashDir.z * 38;
      this.playerVel.y = 0;
      this.applyRadialPhysicsForce(this.playerPos, 3.8, 48, 9);

      const { info: styleInfo } = computeStyleRank(this.stylePoints);
      for (const rival of this.rivals) {
        if (rival.state === 'ko' || this.impaleHitRivalIds.has(rival.id)) continue;
        const d = Math.hypot(
          rival.position.x - this.playerPos.x,
          rival.position.z - this.playerPos.z
        );
        if (d < 3.4) {
          this.impaleHitRivalIds.add(rival.id);
          const dmgRes = calculateChargedThrustDamage({
            chargeRatio: this.impaleChargePower,
            styleMultiplier: styleInfo.multiplier,
            targetStaggered: rival.state === 'staggered',
          });
          this.applyDamageToRival(
            rival,
            dmgRes.damage,
            this.dashDir,
            18,
            dmgRes.guardBroken,
            true,
            `IMPALE ${dmgRes.damage}!`,
            'crimson',
            this.dashDir
          );
          this.sound.playSteelHit(true, false);
          this.wrath = Math.min(PLAYER_MAX_WRATH, this.wrath + dmgRes.wrathGain);
          this.addStyleAndCombo(dmgRes.styleGain, dmgRes.damage * 5);
        }
      }
    } else if (this.dashActiveTimer > 0) {
      this.dashActiveTimer -= dt;
      this.playerVel.x = this.dashDir.x * 31;
      this.playerVel.z = this.dashDir.z * 31;
      this.playerVel.y *= 0.85;
      this.applyRadialPhysicsForce(this.playerPos, 3.4, 24, 6);
    } else {
      const accel = 1 - Math.exp(-13.5 * dt);
      this.playerVel.x += (_vecA.x * targetSpeed - this.playerVel.x) * accel;
      this.playerVel.z += (_vecA.z * targetSpeed - this.playerVel.z) * accel;
    }

    // Vertical levitation gravity (holding Space engages gentle hover-glide descent!)
    if (this.playerPos.y > BASE_HOVER_Y || this.playerVel.y > 0 || this.diveSlamActive) {
      const holdingHover = this.keysHeld.has('Space') && this.playerVel.y < 0 && !this.diveSlamActive;
      const grav = this.diveSlamActive ? -52 : holdingHover ? -7.5 : -25;
      this.playerVel.y += grav * dt;
      this.playerPos.y += this.playerVel.y * dt;

      if (this.playerPos.y <= BASE_HOVER_Y) {
        this.playerPos.y = BASE_HOVER_Y;
        this.playerVel.y = 0;
        this.airSurgesRemaining = 2;
        if (this.diveSlamActive) {
          this.detonateHelmBreakerImpact();
        }
      }
    }

    this.playerPos.x += this.playerVel.x * dt;
    this.playerPos.z += this.playerVel.z * dt;

    const speedHoriz = Math.hypot(this.playerVel.x, this.playerVel.z);
    this.hoverTravelDist += speedHoriz * dt;

    _right.crossVectors(this.getCameraPlanarForward(_forward), _up).normalize();
    const lateralDot = this.playerVel.dot(_right);
    const targetTilt = THREE.MathUtils.clamp(-lateralDot * 0.0075, -0.085, 0.085);
    this.strafeTilt += (targetTilt - this.strafeTilt) * (1 - Math.exp(-11 * dt));

    const maxR = this.arenaRadius - 2.15;
    const curR = Math.hypot(this.playerPos.x, this.playerPos.z);
    if (curR > maxR) {
      const scale = maxR / curR;
      this.playerPos.x *= scale;
      this.playerPos.z *= scale;
    }
  }

  /**
   * Animates the first-person levitating greatsword with second-order spring inertia,
   * 4 distinct directional slash sweeps, camera-plane kinetic cut ribbons, Skewer Charge
   * pull-back tension, and diagonal Parry crossguard positioning.
   */
  private updatePlayerSwordAnimation(dt: number): void {
    const t = this.elapsedRunSec;
    const guardTarget = this.isGuarding ? 1 : 0;
    this.guardVisualBlend += (guardTarget - this.guardVisualBlend) * (1 - Math.exp(-19 * dt));

    // Update second-order spring sway so mouse whips and strafing bend the levitating steel naturally
    const stiffness = 145;
    const damping = 16;
    this.swayVelX += (-stiffness * this.swayX - damping * this.swayVelX) * dt;
    this.swayVelY += (-stiffness * this.swayY - damping * this.swayVelY) * dt;
    this.swayX = THREE.MathUtils.clamp(this.swayX + this.swayVelX * dt, -0.22, 0.22);
    this.swayY = THREE.MathUtils.clamp(this.swayY + this.swayVelY * dt, -0.18, 0.18);

    this.playerBlade.orbitRingA.position.y = 0.56 + Math.sin(t * 5.0) * 0.11;
    this.playerBlade.orbitRingB.position.y = 0.56 + Math.cos(t * 5.0) * 0.11;

    const chargeRatio =
      this.attackHoldActive && this.attackHoldSec > 0.14
        ? Math.min(1, (this.attackHoldSec - 0.14) / 0.65)
        : 0;
    const parryPrime = this.isGuarding && this.guardHeldSec <= PERFECT_PARRY_WINDOW_SEC;

    if (parryPrime) {
      this.playerBlade.veinMat.emissive.setHex(0xe3b857);
      this.playerBlade.veinMat.emissiveIntensity = 3.2;
    } else if (chargeRatio > 0.1) {
      this.playerBlade.veinMat.emissive.setHex(0xf2ece1);
      this.playerBlade.veinMat.emissiveIntensity = 2.0 + chargeRatio * 2.5;
    } else {
      this.playerBlade.veinMat.emissive.setHex(0xc91d2a);
      this.playerBlade.veinMat.emissiveIntensity = 1.0 + (this.wrath / PLAYER_MAX_WRATH) * 2.0;
    }

    // Charge aura spire flare when priming Impale Skewer Thrust
    this.playerBlade.chargeAuraMat.opacity = chargeRatio * 0.72;
    this.playerBlade.chargeAura.rotation.y += dt * (4 + chargeRatio * 18);
    this.playerBlade.chargeAura.scale.setScalar(0.6 + chargeRatio * 0.65);

    // Sleek forward-pitched levitating neutral stance (tucked slightly lower-right for open center sightline)
    let px = 0.72 + Math.sin(this.hoverTravelDist * 0.6) * 0.03 + this.swayX * 0.45;
    let py = -0.58 + Math.sin(t * 2.8) * 0.032 + this.swayY * 0.35;
    let pz = -0.96;
    let rx = -0.98 + this.swayY * 0.5;
    let ry = 0.24 - this.swayX * 0.7;
    let rz = 0.18 + this.strafeTilt * 2.4;

    let arcOuterAlpha = 0;
    let arcCoreAlpha = 0;

    if (this.impaleActiveTimer > 0) {
      // Piercing horizontal railgun blade thrust dead-center through the reticle!
      px = 0.0;
      py = -0.22;
      pz = -1.68;
      rx = -Math.PI * 0.5;
      ry = 0;
      rz = t * 24;
    } else if (this.diveSlamActive) {
      // Point blade straight down vertically while plummeting in Helm-Breaker Dive
      px = 0.0;
      py = -0.45;
      pz = -1.18;
      rx = -2.25;
      ry = 0;
      rz = 0;
    } else if (this.slashTimer > 0) {
      this.slashTimer = Math.max(0, this.slashTimer - dt);
      const progress = 1 - this.slashTimer / this.slashDuration;

      if (!this.slashDealtHit && progress >= 0.25) {
        this.slashDealtHit = true;
        this.resolveActiveSlashArc();
      }

      if (progress < 0.22) {
        // Snappy coiled windup
        const u = progress / 0.22;
        if (this.comboStep === 1) {
          px += u * 0.42;
          py += u * 0.36;
          rz -= u * 0.65;
        } else if (this.comboStep === 2) {
          px -= u * 1.12;
          py -= u * 0.14;
          rz += u * 1.2;
        } else if (this.comboStep === 3) {
          px += u * 0.52;
          py -= u * 0.08;
          rz -= u * 1.35;
        } else {
          // Reason: Keep overhead windup framed cleanly toward upper-right so the blade
          // feels heavy without blocking the center reticle with the hilt.
          px -= u * 0.26;
          py += u * 0.28;
          rx += u * 0.65;
        }
      } else if (progress < 0.64) {
        // Blazing kinetic cleave sweep + oriented camera-plane 3D slash crescent!
        const u = (progress - 0.22) / 0.42;
        const ease = 1 - Math.pow(1 - u, 3);
        const arcEnv = Math.sin(u * Math.PI);
        arcOuterAlpha = arcEnv * 0.88;
        arcCoreAlpha = arcEnv * 0.95;

        if (this.comboStep === 1) {
          // Diagonal down-left rend
          px = THREE.MathUtils.lerp(1.02, -0.95, ease);
          py = THREE.MathUtils.lerp(-0.18, -0.78, ease);
          pz = -1.28 - arcEnv * 0.24;
          rx = -1.18;
          ry = THREE.MathUtils.lerp(-0.35, 1.35, ease);
          rz = THREE.MathUtils.lerp(-0.45, 1.85, ease);
          this.playerBlade.slashRibbon.rotation.set(0.25, 0.15, THREE.MathUtils.lerp(-0.6, 1.2, ease));
        } else if (this.comboStep === 2) {
          // Reverse upward cross-rip
          px = THREE.MathUtils.lerp(-0.92, 0.98, ease);
          py = THREE.MathUtils.lerp(-0.78, -0.1, ease);
          pz = -1.28 - arcEnv * 0.24;
          rx = -1.12;
          ry = THREE.MathUtils.lerp(1.3, -0.5, ease);
          rz = THREE.MathUtils.lerp(1.85, -0.75, ease);
          this.playerBlade.slashRibbon.rotation.set(-0.22, -0.15, THREE.MathUtils.lerp(2.4, 0.6, ease));
        } else if (this.comboStep === 3) {
          // Wide horizontal 360° cyclone spin-cleave
          px = THREE.MathUtils.lerp(1.15, -1.15, ease);
          py = -0.36;
          pz = -1.36 - arcEnv * 0.28;
          rx = -1.48;
          ry = THREE.MathUtils.lerp(-1.1, 1.4, ease);
          rz = Math.PI * 0.5;
          this.playerBlade.slashRibbon.rotation.set(0.62, 0, THREE.MathUtils.lerp(-1.4, 1.6, ease));
        } else {
          // Overhead vertical Execution Guillotine chop.
          // Reason: Oblique 0.34 rad yaw keeps the crescent smear clearly readable instead
          // of turning nearly edge-on as a thin vertical white line in first-person view.
          px = THREE.MathUtils.lerp(0.32, -0.12, ease);
          py = THREE.MathUtils.lerp(-0.08, -0.96, ease);
          pz = -1.38 - arcEnv * 0.34;
          rx = THREE.MathUtils.lerp(-0.12, -2.05, ease);
          ry = 0.08;
          rz = 0.06;
          this.playerBlade.slashRibbon.rotation.set(0.18, 0.34, THREE.MathUtils.lerp(1.05, -0.85, ease));
        }
      } else {
        // Elastic recovery glide back to neutral stance
        const u = (progress - 0.64) / 0.36;
        px = THREE.MathUtils.lerp(this.bladeAnchor.position.x, px, u);
        py = THREE.MathUtils.lerp(this.bladeAnchor.position.y, py, u);
        pz = THREE.MathUtils.lerp(this.bladeAnchor.position.z, pz, u);
      }
    } else if (chargeRatio > 0.05) {
      // Draw blade back horizontally trembling with pent-up skewer kinetic force!
      const tremble = (Math.random() - 0.5) * 0.024 * chargeRatio;
      px = THREE.MathUtils.lerp(px, 0.36, chargeRatio) + tremble;
      py = THREE.MathUtils.lerp(py, -0.32, chargeRatio) + tremble;
      pz = THREE.MathUtils.lerp(pz, -0.58, chargeRatio);
      rx = THREE.MathUtils.lerp(rx, -Math.PI * 0.5, chargeRatio);
      ry = THREE.MathUtils.lerp(ry, 0.05, chargeRatio);
      rz = THREE.MathUtils.lerp(rz, 0.0, chargeRatio);
    } else if (this.guardVisualBlend > 0.01) {
      // Diagonal steel crossguard ward raised firmly across center-left sightline
      const g = this.guardVisualBlend;
      px = THREE.MathUtils.lerp(px, -0.08, g);
      py = THREE.MathUtils.lerp(py, -0.36, g);
      pz = THREE.MathUtils.lerp(pz, -0.88, g);
      rx = THREE.MathUtils.lerp(rx, -0.18, g);
      ry = THREE.MathUtils.lerp(ry, 0.52, g);
      rz = THREE.MathUtils.lerp(rz, 1.08, g);
    }

    this.bladeAnchor.position.set(px, py, pz);
    this.bladeAnchor.rotation.set(rx, ry, rz);
    this.playerBlade.slashOuterMat.opacity = arcOuterAlpha;
    this.playerBlade.slashCoreMat.opacity = arcCoreAlpha;
  }

  /** Steps Rapier3D physics and triggers Kinetic Slam bonus damage on fast debris collisions. */
  private stepRapierPhysics(dt: number): void {
    if (!this.rapierReady || !this.world) return;

    this.world.timestep = Math.min(dt, 1 / 30);
    this.world.step();

    const nowSec = this.elapsedRunSec;
    for (const prop of this.physicsProps) {
      const t = prop.body.translation();
      const r = prop.body.rotation();
      prop.mesh.position.set(t.x, t.y, t.z);
      prop.mesh.quaternion.set(r.x, r.y, r.z, r.w);

      const lv = prop.body.linvel();
      const speedSq = lv.x * lv.x + lv.y * lv.y + lv.z * lv.z;
      if (speedSq > 24 && nowSec - prop.lastImpactAt > 0.42) {
        _vecB.set(t.x, t.y, t.z);
        for (const rival of this.rivals) {
          if (rival.state === 'ko') continue;
          if (_vecB.distanceTo(rival.position) < prop.radius + 1.55) {
            prop.lastImpactAt = nowSec;
            const bonusDmg = prop.kind === 'cinder_urn' ? 48 : 38;
            _vecC.set(lv.x, 0, lv.z).normalize();
            this.applyDamageToRival(
              rival,
              bonusDmg,
              _vecC,
              14,
              true,
              true,
              `CRUSH ${bonusDmg}!`,
              'brass',
              _vecC
            );
            this.physicsSlams += 1;
            this.wrath = Math.min(PLAYER_MAX_WRATH, this.wrath + 20);
            this.addStyleAndCombo(52, 320);
            this.triggerCallout(
              prop.kind === 'cinder_urn' ? 'CINDER DETONATION' : 'MONOLITH CRUSH',
              'brass'
            );
            this.sound.playPhysicsImpact(1.0);
            this.spawnShockwave(_vecB, 0xe85d1a, 0.5, 4.6, 0.36);
            prop.body.applyImpulse({ x: -lv.x * 0.5, y: 6.5, z: -lv.z * 0.5 }, true);
            break;
          }
        }
      }
    }
  }

  private updateRivals(dt: number): void {
    const roundCfg = TOURNAMENT_ROUNDS[this.roundIndex];
    const maxTokens = roundCfg ? roundCfg.maxAttackTokens : 1;
    let anyTelegraphing = false;

    for (const rival of this.rivals) {
      rival.bobPhase += dt * 3.1;
      rival.visuals.haloGroup.rotation.z += dt * (rival.state === 'telegraph' ? 5.6 : 1.15);

      if (rival.hitFlashTimer > 0) {
        rival.hitFlashTimer = Math.max(0, rival.hitFlashTimer - dt);
        const flashOn = rival.hitFlashTimer > 0;
        rival.visuals.steelMat.emissive.setHex(flashOn ? 0xffffff : 0x000000);
        rival.visuals.steelMat.emissiveIntensity = flashOn ? 1.65 : 0;
      }

      if (rival.hitRecoilTimer > 0) {
        rival.hitRecoilTimer = Math.max(0, rival.hitRecoilTimer - dt);
        // Dramatic recoil tilt + rattle sells raw impact mass when you carve into a rival blade!
        rival.visuals.bladePivot.rotation.x = -0.45 * (rival.hitRecoilTimer / 0.22);
        rival.visuals.bladePivot.rotation.z =
          Math.sin(rival.hitRecoilTimer * 55) * 0.35;
      }

      if (rival.state === 'ko') {
        rival.koTimer -= dt;
        rival.position.y += dt * 2.8;
        rival.visuals.root.position.copy(rival.position);
        rival.visuals.bladePivot.rotation.z += dt * 16;
        rival.visuals.bladePivot.rotation.x += dt * 10;
        const shrink = Math.max(0.01, rival.koTimer / 0.58);
        rival.visuals.root.scale.setScalar(shrink);
        if (rival.koTimer <= 0) rival.visuals.root.visible = false;
        continue;
      }

      rival.position.addScaledVector(rival.velocity, dt);
      rival.velocity.multiplyScalar(Math.exp(-7.2 * dt));

      _vecA.subVectors(this.playerPos, rival.position);
      const planarDist = Math.hypot(_vecA.x, _vecA.z);
      _vecB.set(_vecA.x, 0, _vecA.z);
      if (_vecB.lengthSq() > 0.001) _vecB.normalize();

      if (rival.hitComboResetTimer > 0) {
        rival.hitComboResetTimer -= dt;
        if (rival.hitComboResetTimer <= 0) rival.consecutiveHitsTaken = 0;
      }

      rival.stateTimer -= dt;

      // Immediate survival break: if player lands 3+ consecutive hits on a non-staggered rival,
      // intelligent duelists snap into an evasive blink or counter-guard mid-pressure!
      if (
        rival.consecutiveHitsTaken >= 3 &&
        (rival.state === 'approach' || rival.state === 'orbit' || rival.state === 'recover')
      ) {
        this.executeRivalTacticalDecision(rival, _vecB, planarDist, maxTokens);
      }

      if (rival.state === 'staggered') {
        rival.visuals.bladePivot.rotation.z = Math.sin(rival.bobPhase * 6.5) * 0.58;
        rival.visuals.bladePivot.rotation.x = -0.38;
        if (rival.stateTimer <= 0) {
          rival.state = 'orbit';
          rival.stateTimer = 0.72;
          rival.consecutiveHitsTaken = 0;
        }
      } else if (rival.state === 'evade_blink') {
        // High-speed evasive blink sidestep with glowing afterimage sparks!
        rival.visuals.bladePivot.rotation.z = rival.orbitDir * 0.68;
        if (rival.stateTimer <= 0) {
          // Smart counter-attack right after blinking to the player's flank!
          const tok = tryAcquireAttackToken(this.activeAttackTokens, maxTokens);
          if (tok.granted) {
            this.activeAttackTokens = tok.nextCount;
            rival.hasAttackToken = true;
            this.beginRivalAttackAction(rival, 'lunge', rival.enragedTriggered ? 2 : 1, false);
          } else {
            rival.state = 'orbit';
            rival.stateTimer = 0.6;
          }
        }
      } else if (rival.state === 'aegis_guard') {
        rival.visuals.aegisGroup.visible = true;
        rival.visuals.aegisGroup.rotation.y += dt * 4.2;
        rival.visuals.bladePivot.rotation.set(0, 0, 0);
        if (planarDist > 5.2) {
          rival.position.addScaledVector(_vecB, rival.config.moveSpeed * 0.4 * dt);
        }
        if (rival.stateTimer <= 0) {
          rival.visuals.aegisGroup.visible = false;
          // Counter-strike right out of Aegis Guard if player stayed close!
          const tok = tryAcquireAttackToken(this.activeAttackTokens, maxTokens);
          if (tok.granted && planarDist < 8.5) {
            this.activeAttackTokens = tok.nextCount;
            rival.hasAttackToken = true;
            this.beginRivalAttackAction(
              rival,
              rival.config.archetype === 'malakor_cleaver' ? 'slam' : 'lunge',
              1,
              false
            );
          } else {
            rival.state = 'orbit';
            rival.stateTimer = 0.65;
          }
        }
      } else if (rival.state === 'approach' || rival.state === 'orbit') {
        this.stepRivalMovementPolicy(rival, _vecB, planarDist, dt);

        if (rival.stateTimer <= 0) {
          this.executeRivalTacticalDecision(rival, _vecB, planarDist, maxTokens);
        }
      } else if (rival.state === 'telegraph') {
        anyTelegraphing = true;
        this.updateRivalTelegraphVisuals(rival, _vecB);

        // FEINT LUNGE: Halfway through telegraph, snap-blink sideways to player's flank before striking!
        if (rival.feintPending && rival.stateTimer <= 0.26) {
          rival.feintPending = false;
          _right.set(-_vecB.z, 0, _vecB.x);
          this.spawnParticleBurst(rival.position, 14, 0xc91d2a, 4, 12, 0.85);
          rival.position.addScaledVector(_right, rival.orbitDir * 4.8);
          rival.orbitDir *= -1;
          rival.stateTimer = 0.32; // Crisp readable window after flank blink to parry!
          this.sound.playDash();
          this.spawnDamagePop(rival.position, 'FEINT!', 'brass', false);
        }

        if (rival.stateTimer <= 0) this.launchRivalAttack(rival);
      } else if (rival.state === 'attack') {
        this.stepRivalActiveAttack(rival);
      } else if (rival.state === 'recover') {
        rival.visuals.bladePivot.rotation.x *= Math.exp(-6 * dt);
        rival.visuals.bladePivot.rotation.z *= Math.exp(-6 * dt);
        if (rival.stateTimer <= 0) {
          rival.state = 'orbit';
          rival.stateTimer = (rival.enragedTriggered ? 0.62 : 0.88) / rival.config.aggression;
          rival.orbitDir = Math.random() < 0.5 ? 1 : -1;
        }
      }

      const rDist = Math.hypot(rival.position.x, rival.position.z);
      const maxRivalR = this.arenaRadius - 2.3;
      if (rDist > maxRivalR) {
        rival.position.x = (rival.position.x / rDist) * maxRivalR;
        rival.position.z = (rival.position.z / rDist) * maxRivalR;
      }

      const hoverY =
        (rival.config.archetype === 'sovereign_eclipse' ? 2.85 : 2.35) +
        Math.sin(rival.bobPhase) * 0.24;
      rival.position.y += (hoverY - rival.position.y) * (1 - Math.exp(-7 * dt));

      rival.visuals.root.position.copy(rival.position);
      rival.visuals.root.lookAt(this.playerPos.x, rival.position.y, this.playerPos.z);
      rival.visuals.contactShadow.position.y = -rival.position.y + 0.03;
    }

    if (anyTelegraphing && this.reticleFlashTimer <= 0) {
      this.reticleMode = 'telegraph';
    } else if (!anyTelegraphing && this.reticleMode === 'telegraph') {
      this.reticleMode = 'idle';
    }
  }

  /**
   * Invokes the pure unit-tested decideRivalNextAction() planner so rival swords adapt
   * intelligently to player combo spam, continuous guard turtling, airborne levitation,
   * multi-rival attack tokens, and Phase 2 Enraged multi-hit flurries.
   */
  private executeRivalTacticalDecision(
    rival: RivalActor,
    dirToPlayer: THREE.Vector3,
    planarDist: number,
    maxTokens: number
  ): void {
    const canAcquireToken = this.activeAttackTokens < maxTokens;
    const decision = decideRivalNextAction({
      archetype: rival.config.archetype,
      hpRatio: rival.hp / Math.max(1, rival.maxHp),
      distanceToPlayer: planarDist,
      playerIsAttacking: this.slashTimer > 0.04 || this.impaleActiveTimer > 0,
      playerIsGuarding: this.isGuarding && this.guardHeldSec > 0.28,
      playerIsAirborne: this.playerPos.y > BASE_HOVER_Y + 1.4,
      consecutiveHitsTaken: rival.consecutiveHitsTaken,
      canAcquireToken,
      rngRoll: Math.random(),
    });

    rival.consecutiveHitsTaken = 0;

    if (decision.action === 'evade_blink') {
      rival.state = 'evade_blink';
      rival.stateTimer = 0.26;
      rival.orbitDir = Math.random() < 0.5 ? 1 : -1;
      _right.set(-dirToPlayer.z, 0, dirToPlayer.x);
      rival.velocity
        .copy(_right)
        .multiplyScalar(rival.orbitDir * 24)
        .addScaledVector(dirToPlayer, -10);
      this.sound.playDash();
      this.spawnParticleBurst(rival.position, 14, 0xf2ece1, 4, 12, 0.8);
      this.spawnDamagePop(rival.position, 'EVADE', 'bone', false);
      return;
    }

    if (decision.action === 'aegis_counter') {
      rival.state = 'aegis_guard';
      rival.stateTimer = 1.95;
      rival.visuals.aegisGroup.visible = true;
      this.sound.playSteelHit(false, true);
      this.spawnDamagePop(rival.position, 'AEGIS WARD', 'brass', false);
      return;
    }

    if (decision.action === 'reposition') {
      rival.state = 'orbit';
      rival.stateTimer = 0.58;
      rival.orbitDir *= -1;
      return;
    }

    // Acquire attack token cleanly before initiating offensive telegraph
    const tok = tryAcquireAttackToken(this.activeAttackTokens, maxTokens);
    if (!tok.granted) {
      rival.state = 'orbit';
      rival.stateTimer = 0.55;
      rival.orbitDir *= -1;
      return;
    }
    this.activeAttackTokens = tok.nextCount;
    rival.hasAttackToken = true;

    if (decision.action === 'feint_lunge') {
      this.beginRivalAttackAction(rival, 'lunge', decision.comboHits, true);
    } else if (decision.action === 'flurry') {
      this.beginRivalAttackAction(rival, 'lunge', decision.comboHits, false);
    } else if (decision.action === 'anti_air') {
      this.beginRivalAttackAction(rival, 'anti_air', decision.comboHits, false);
    } else {
      this.beginRivalAttackAction(rival, decision.action, decision.comboHits, false);
    }
  }

  /** Transitions a rival cleanly into its telegraphed strike posture with combo chain metadata. */
  private beginRivalAttackAction(
    rival: RivalActor,
    kind: RivalActor['attackKind'],
    comboHits: number,
    isFeint: boolean
  ): void {
    rival.state = 'telegraph';
    rival.attackKind = kind;
    rival.comboHitsRemaining = Math.max(1, comboHits);
    rival.feintPending = isFeint;
    rival.hasDealtHitThisSwing = false;
    rival.targetPoint.copy(this.playerPos);
    this.sound.playTelegraph();

    const speedFactor = rival.enragedTriggered ? 0.88 : 1.0;
    if (kind === 'slam' || kind === 'skysword') {
      rival.stateTimer = (kind === 'slam' ? 0.64 : 0.58) * speedFactor;
      rival.telegraphRing.visible = true;
      rival.telegraphLine.visible = false;
    } else {
      rival.stateTimer = (isFeint ? 0.56 : 0.48) * speedFactor;
      rival.telegraphLine.visible = true;
      rival.telegraphRing.visible = false;
    }
  }

  private stepRivalMovementPolicy(
    rival: RivalActor,
    dirToPlayer: THREE.Vector3,
    planarDist: number,
    dt: number
  ): void {
    const arch: RivalArchetype = rival.config.archetype;
    _right.set(-dirToPlayer.z, 0, dirToPlayer.x);

    let desiredDist = 7.2;
    let orbitWeight = 0.82;

    if (arch === 'vespera_rapier') {
      desiredDist = 6.8;
      orbitWeight = 1.25;
    } else if (arch === 'malakor_cleaver') {
      desiredDist = 4.4;
      orbitWeight = 0.34;
    } else if (arch === 'twin_scythes') {
      // Coordinated flanking: one scythe kites at range while the twin presses close from opposite side!
      const isKiter = rival.id % 2 === 0;
      desiredDist = isKiter ? 11.4 : 5.4;
      orbitWeight = isKiter ? 1.0 : 0.92;
    } else {
      desiredDist = 7.6;
      orbitWeight = 0.78;
    }

    const enragedBoost = rival.enragedTriggered ? 1.18 : 1.0;
    const radialError = planarDist - desiredDist;
    const radialSpeed = THREE.MathUtils.clamp(radialError * 1.45, -1, 1);

    rival.position.addScaledVector(dirToPlayer, radialSpeed * rival.config.moveSpeed * enragedBoost * dt);
    rival.position.addScaledVector(_right, rival.orbitDir * orbitWeight * rival.config.moveSpeed * enragedBoost * dt);

    if (rival.hitRecoilTimer <= 0) {
      rival.visuals.bladePivot.rotation.z +=
        (-rival.orbitDir * 0.26 - rival.visuals.bladePivot.rotation.z) * (1 - Math.exp(-8 * dt));
      rival.visuals.bladePivot.rotation.x +=
        (0.16 - rival.visuals.bladePivot.rotation.x) * (1 - Math.exp(-8 * dt));
    }
  }

  private updateRivalTelegraphVisuals(rival: RivalActor, dirToPlayer: THREE.Vector3): void {
    rival.targetPoint.copy(this.playerPos);
    rival.visuals.accentMat.emissiveIntensity = rival.enragedTriggered ? 4.2 : 3.4;

    if (rival.attackKind === 'lunge' || rival.attackKind === 'volley' || rival.attackKind === 'anti_air') {
      rival.visuals.bladePivot.rotation.x = Math.PI * 0.44;
      rival.visuals.bladePivot.rotation.z = 0;

      rival.telegraphLine.position.set(
        rival.position.x + dirToPlayer.x * 7.5,
        0.07,
        rival.position.z + dirToPlayer.z * 7.5
      );
      rival.telegraphLine.rotation.y = Math.atan2(dirToPlayer.x, dirToPlayer.z);
    } else {
      rival.visuals.bladePivot.rotation.x = -0.35;
      rival.telegraphRing.position.set(rival.position.x, 0.06, rival.position.z);
      const pulse = 2.6 + (1 - Math.max(0, rival.stateTimer) / 0.68) * 3.8;
      rival.telegraphRing.scale.setScalar(pulse);
    }
  }

  private launchRivalAttack(rival: RivalActor): void {
    rival.state = 'attack';
    rival.telegraphRing.visible = false;
    rival.telegraphLine.visible = false;
    rival.visuals.accentMat.emissiveIntensity = rival.enragedTriggered ? 2.4 : 1.5;
    rival.comboHitsRemaining = Math.max(0, rival.comboHitsRemaining - 1);

    _vecA.subVectors(rival.targetPoint, rival.position).setY(0);
    if (_vecA.lengthSq() > 0.001) _vecA.normalize();

    if (rival.attackKind === 'lunge') {
      rival.stateTimer = 0.31;
      const lungeSpeed =
        (rival.config.archetype === 'vespera_rapier' ? 32 : 26) *
        (rival.enragedTriggered ? 1.12 : 1.0);
      rival.velocity.copy(_vecA).multiplyScalar(lungeSpeed);
      this.sound.playSlash(4);
    } else if (rival.attackKind === 'slam') {
      rival.stateTimer = 0.32;
      rival.visuals.bladePivot.rotation.x = Math.PI * 0.55;
      this.sound.playPhysicsImpact(0.95);
      this.spawnShockwave(rival.position, 0xe85d1a, 0.9, 8.2, 0.42);
      this.spawnParticleBurst(rival.position, 24, 0xe85d1a, 5, 15, 1.1);
      this.applyRadialPhysicsForce(rival.position, 9.5, 36, 10);

      // Levitating high above ground shockwaves cleanly evades ground slams!
      const distToPlayer = Math.hypot(
        this.playerPos.x - rival.position.x,
        this.playerPos.z - rival.position.z
      );
      if (distToPlayer < 7.2 && this.playerPos.y < BASE_HOVER_Y + 1.4) {
        this.resolveIncomingHitOnPlayer(rival, rival.config.attackDamage);
      }
      rival.hasDealtHitThisSwing = true;
    } else if (rival.attackKind === 'volley' || rival.attackKind === 'anti_air') {
      rival.stateTimer = 0.25;
      this.sound.playSlash(2);

      // Aim directly in full 3D at the player's current altitude (intercepts hovering players!)
      const aim3D = new THREE.Vector3().subVectors(this.playerPos, rival.position).normalize();
      const spreadCount = rival.attackKind === 'anti_air' || rival.enragedTriggered ? 2 : 1;

      for (let s = 0; s < spreadCount; s++) {
        const disc = new THREE.Mesh(
          new THREE.TorusGeometry(0.88, 0.14, 8, 20, Math.PI * 1.15),
          new THREE.MeshBasicMaterial({
            color: rival.attackKind === 'anti_air' ? 0xe02433 : rival.id % 2 === 0 ? 0xe3b857 : 0xe02433,
          })
        );
        disc.rotation.x = Math.PI / 2;
        const dir = aim3D.clone();
        if (spreadCount === 2) {
          dir.applyAxisAngle(_up, s === 0 ? -0.14 : 0.14).normalize();
        }
        const origin = rival.position.clone().addScaledVector(dir, 1.25);
        disc.position.copy(origin);
        this.scene.add(disc);

        this.projectiles.push({
          mesh: disc,
          position: origin,
          velocity: dir.multiplyScalar(rival.attackKind === 'anti_air' ? 26 : 22.5),
          radius: 1.25,
          damage: rival.config.attackDamage,
          fromPlayer: false,
          breaksGuard: false,
          physicsImpulse: 22,
          ttl: 2.2,
          hitRivalIds: new Set<number>(),
          spinSpeed: 15,
        });
      }
      rival.hasDealtHitThisSwing = true;
    } else {
      rival.stateTimer = 0.36;
      this.sound.playTelegraph();
      const count = rival.enragedTriggered ? 4 : 3;
      for (let i = 0; i < count; i++) {
        const offsetAngle = (i / count) * Math.PI * 2 + Math.random() * 0.5;
        const dist = i === 0 ? 0.5 : 4.2;
        const dropPos = new THREE.Vector3(
          this.playerPos.x + Math.cos(offsetAngle) * dist,
          0,
          this.playerPos.z + Math.sin(offsetAngle) * dist
        );
        this.spawnSkyDrop(dropPos, false, 0.66 + i * 0.13, 3.2, rival.config.attackDamage);
      }
      rival.hasDealtHitThisSwing = true;
    }
  }

  private stepRivalActiveAttack(rival: RivalActor): void {
    if (rival.attackKind === 'lunge' && !rival.hasDealtHitThisSwing) {
      rival.visuals.bladePivot.rotation.x = Math.PI * 0.5;
      const dist = Math.hypot(
        this.playerPos.x - rival.position.x,
        this.playerPos.z - rival.position.z
      );
      if (dist < 3.45 && Math.abs(this.playerPos.y - rival.position.y) < 2.2) {
        rival.hasDealtHitThisSwing = true;
        this.resolveIncomingHitOnPlayer(rival, rival.config.attackDamage);
      }
    }

    if (rival.stateTimer <= 0) {
      // Phase 2 Enraged Flurry: chain cleanly into the next rapid follow-up strike if not staggered!
      if (rival.comboHitsRemaining > 0 && rival.state === 'attack') {
        rival.state = 'telegraph';
        rival.stateTimer = 0.3; // Crisp rhythmic parry cadence (ting -> ting -> TING!)
        rival.hasDealtHitThisSwing = false;
        rival.targetPoint.copy(this.playerPos);
        rival.telegraphLine.visible = rival.attackKind !== 'slam';
        rival.telegraphRing.visible = rival.attackKind === 'slam';
        this.sound.playTelegraph();
        return;
      }

      if (rival.hasAttackToken) {
        rival.hasAttackToken = false;
        this.activeAttackTokens = Math.max(0, this.activeAttackTokens - 1);
      }
      rival.state = 'recover';
      rival.stateTimer = rival.enragedTriggered ? 0.44 : 0.56;
    }
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.ttl -= dt;
      p.position.addScaledVector(p.velocity, dt);
      p.mesh.position.copy(p.position);
      if (p.spinSpeed !== 0) p.mesh.rotation.z += p.spinSpeed * dt;

      let remove = p.ttl <= 0 || Math.hypot(p.position.x, p.position.z) > this.arenaRadius + 6;

      if (!remove && this.rapierReady) {
        const nowSec = this.elapsedRunSec;
        for (const prop of this.physicsProps) {
          const t = prop.body.translation();
          const d = Math.hypot(t.x - p.position.x, t.z - p.position.z);
          if (d < p.radius + prop.radius) {
            _vecA.copy(p.velocity).normalize();
            prop.body.wakeUp();
            prop.body.applyImpulse(
              {
                x: _vecA.x * p.physicsImpulse,
                y: p.physicsImpulse * 0.25,
                z: _vecA.z * p.physicsImpulse,
              },
              true
            );
            if (p.fromPlayer) prop.launchedByPlayerUntil = nowSec + 2.5;
          }
        }
      }

      if (!remove && p.fromPlayer) {
        for (const rival of this.rivals) {
          if (rival.state === 'ko' || p.hitRivalIds.has(rival.id)) continue;
          const dist = Math.hypot(
            rival.position.x - p.position.x,
            rival.position.z - p.position.z
          );
          if (dist < p.radius + 1.45) {
            p.hitRivalIds.add(rival.id);
            _vecA.copy(p.velocity).setY(0).normalize();
            const brokeGuard = p.breaksGuard && rival.state === 'aegis_guard';
            this.applyDamageToRival(
              rival,
              p.damage,
              _vecA,
              p.breaksGuard ? 15 : 6,
              brokeGuard,
              p.breaksGuard,
              p.breaksGuard ? `RIFT ${p.damage}!` : `${p.damage}`,
              p.breaksGuard ? 'crimson' : 'bone',
              _vecA
            );
            this.sound.playSteelHit(p.breaksGuard, false);
            if (brokeGuard) this.triggerCallout('GUARD CLEAVED', 'crimson');
            if (!p.breaksGuard) {
              remove = true;
              break;
            }
          }
        }
      } else if (!remove && !p.fromPlayer) {
        const dist = Math.hypot(
          this.playerPos.x - p.position.x,
          this.playerPos.z - p.position.z
        );
        if (dist < p.radius + 1.05 && Math.abs(this.playerPos.y - p.position.y) < 1.8) {
          // If Perfect Parried, deflect projectile straight back at sender!
          const deflected = this.resolveIncomingHitOnPlayer(null, p.damage, p);
          if (!deflected) remove = true;
        }
      }

      if (remove) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  private updateSkyDrops(dt: number): void {
    for (let i = this.skyDrops.length - 1; i >= 0; i--) {
      const drop = this.skyDrops[i];
      if (!drop.detonated) {
        drop.delayRemaining -= dt;
        const progress = 1 - Math.max(0, drop.delayRemaining) / drop.totalDelay;
        const fallEase =
          progress < 0.65 ? progress * 0.18 : 0.12 + ((progress - 0.65) / 0.35) * 0.88;
        drop.bladeMesh.position.y = THREE.MathUtils.lerp(18, 2.2, fallEase);
        drop.ringMesh.rotation.z += dt * 4;

        if (drop.delayRemaining <= 0) {
          drop.detonated = true;
          drop.bladeMesh.position.y = 2.0;
          this.sound.playDiveSlam();
          this.cameraTrauma = Math.min(1, this.cameraTrauma + (drop.fromPlayer ? 0.68 : 0.42));
          this.spawnShockwave(
            drop.targetPos,
            drop.fromPlayer ? 0xe02433 : 0xe3b857,
            0.8,
            drop.radius * 1.45,
            0.46
          );
          this.spawnParticleBurst(
            drop.targetPos,
            32,
            drop.fromPlayer ? 0xe02433 : 0xe3b857,
            7,
            19,
            1.35
          );
          this.applyRadialPhysicsForce(drop.targetPos, drop.radius + 3.5, 62, 17);

          if (drop.fromPlayer) {
            for (const rival of this.rivals) {
              if (rival.state === 'ko') continue;
              const d = Math.hypot(
                rival.position.x - drop.targetPos.x,
                rival.position.z - drop.targetPos.z
              );
              if (d <= drop.radius + 1.3) {
                _vecA.subVectors(rival.position, drop.targetPos).setY(0);
                if (_vecA.lengthSq() < 0.01) _vecA.set(0, 0, -1);
                _vecA.normalize();
                this.applyDamageToRival(
                  rival,
                  drop.damage,
                  _vecA,
                  18,
                  true,
                  true,
                  `GUILLOTINE ${drop.damage}!`,
                  'brass',
                  _vecA
                );
              }
            }
          } else {
            const d = Math.hypot(
              this.playerPos.x - drop.targetPos.x,
              this.playerPos.z - drop.targetPos.z
            );
            if (d <= drop.radius + 0.6) {
              this.resolveIncomingHitOnPlayer(null, drop.damage);
            }
          }
        }
      } else {
        drop.aftermathTimer -= dt;
        const fade = Math.max(0, drop.aftermathTimer / 0.48);
        drop.bladeMesh.scale.set(fade, 1, fade);
        drop.ringMesh.scale.setScalar(1 + (1 - fade) * 0.4);
        if (drop.aftermathTimer <= 0) {
          this.scene.remove(drop.group);
          this.skyDrops.splice(i, 1);
        }
      }
    }
  }

  private updateParticles(dt: number): void {
    let anyChanged = false;
    for (let i = 0; i < this.particleCount; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyChanged = true;

      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }

      p.vy -= 25 * dt;
      p.x += p.vx * dt;
      p.y = Math.max(0.08, p.y + p.vy * dt);
      p.z += p.vz * dt;

      const lifeRatio = 1 - p.age / p.maxAge;
      const s = p.size * lifeRatio;
      _vecA.set(p.x, p.y, p.z);
      _quatA.setFromAxisAngle(_up, p.age * 12);
      _scaleVec.set(s * 0.6, s * 2.4, s * 0.6); // Elongated razor spark streaks!
      _mat4.compose(_vecA, _quatA, _scaleVec);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, _colorScratch.setRGB(p.r, p.g, p.b));
    }

    if (anyChanged) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private updateShockwaves(dt: number): void {
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.age += dt;
      if (s.age >= s.maxAge) {
        this.scene.remove(s.mesh);
        s.mesh.geometry.dispose();
        s.mat.dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const t = s.age / s.maxAge;
      const ease = 1 - Math.pow(1 - t, 3);
      s.mesh.scale.setScalar(THREE.MathUtils.lerp(s.startScale, s.endScale, ease));
      s.mat.opacity = (1 - t) * 0.85;
    }
  }

  private updateImpactCrosses(dt: number): void {
    for (let i = this.impactCrosses.length - 1; i >= 0; i--) {
      const c = this.impactCrosses[i];
      c.age += dt;
      if (c.age >= c.maxAge) {
        this.scene.remove(c.group);
        c.matA.dispose();
        c.matB.dispose();
        this.impactCrosses.splice(i, 1);
        continue;
      }
      const t = c.age / c.maxAge;
      const ease = 1 - Math.pow(1 - t, 3);
      c.group.lookAt(this.camera.position);
      c.group.scale.setScalar(0.35 + ease * c.scaleMax);
      c.matA.opacity = (1 - t) * 0.96;
      c.matB.opacity = (1 - t) * 0.92;
    }
  }

  private updateCameraRig(dt: number): void {
    const targetFov = this.baseFov + this.hitstopFovKick;
    const fovDamp = 1 - Math.exp(-11.0 * dt);
    this.currentFov += (targetFov - this.currentFov) * fovDamp;
    if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    const bobY =
      this.playerPos.y <= BASE_HOVER_Y + 0.05
        ? Math.sin(this.hoverTravelDist * 0.9) * 0.05 + Math.sin(this.elapsedRunSec * 2.6) * 0.035
        : 0;
    const shakeAmt = this.cameraTrauma * this.cameraTrauma;
    const shakeX = (Math.random() - 0.5) * 0.16 * shakeAmt;
    const shakeY = (Math.random() - 0.5) * 0.16 * shakeAmt;
    const shakeRoll = (Math.random() - 0.5) * 0.085 * shakeAmt;

    this.camera.position.set(
      this.playerPos.x + shakeX,
      this.playerPos.y + bobY + shakeY,
      this.playerPos.z
    );
    this.camera.rotation.set(
      this.pitch + shakeY * 0.3,
      this.yaw + shakeX * 0.3,
      this.strafeTilt + shakeRoll,
      'YXZ'
    );
  }

  private checkRoundProgression(): void {
    if (this.rivals.length === 0) return;
    const allDone = this.rivals.every((r) => r.state === 'ko' && r.koTimer <= 0);
    if (!allDone) return;

    const next = resolveRoundCompletion(this.roundIndex, this.playerHp, PLAYER_MAX_HP);
    if (next.tournamentWon) {
      this.finishRun('victory');
      return;
    }

    this.playerHp = next.restoredHp;
    this.playerGhostHp = next.restoredHp;
    this.wrath = Math.min(PLAYER_MAX_WRATH, this.wrath + 35);
    this.rebuildArenaPhysicsProps();
    this.spawnTournamentRound(next.nextRoundIndex);
    this.triggerCallout('NEXT CHALLENGER ASCENDS', 'brass');
    this.emitHudSnapshot(true);
  }

  private updateHudThrottle(dt: number): void {
    const bossCurrentHp = this.rivals.reduce((sum, r) => sum + Math.max(0, r.hp), 0);
    this.bossGhostHp += (bossCurrentHp - this.bossGhostHp) * (1 - Math.exp(-3.4 * dt));

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.068) {
      this.hudEmitAccum = 0;
      this.emitHudSnapshot(false);
    }
  }

  /** Projects a 3D world point cleanly to viewport percentage coordinates with frustum z-guard. */
  private projectToViewportPct(worldPos: THREE.Vector3): { xPct: number; yPct: number } | null {
    _projVec.copy(worldPos).project(this.camera);
    if (_projVec.z < -1 || _projVec.z > 1) return null;
    const xPct = (_projVec.x * 0.5 + 0.5) * 100;
    const yPct = (-_projVec.y * 0.5 + 0.5) * 100;
    if (xPct < 2 || xPct > 98 || yPct < 4 || yPct > 96) return null;
    return { xPct, yPct };
  }

  private emitHudSnapshot(force: boolean): void {
    if (force) this.hudEmitAccum = 0;
    const roundCfg = TOURNAMENT_ROUNDS[this.roundIndex] || TOURNAMENT_ROUNDS[0];
    const bossHp = this.rivals.reduce((sum, r) => sum + Math.max(0, r.hp), 0);
    const bossMaxHp = roundCfg.rivals.reduce((sum, r) => sum + r.maxHp, 0);
    const { info: styleInfo, progressToNext } = computeStyleRank(this.stylePoints);

    // Project active floating damage pops & optional lock-on reticle bracket to screen space
    const damagePops: FloatingDamagePop[] = [];
    if (this.phase === 'playing') {
      for (const pop of this.worldDamagePops) {
        const pt = this.projectToViewportPct(pop.worldPos);
        if (!pt) continue;
        damagePops.push({
          id: pop.id,
          xPct: pt.xPct,
          yPct: pt.yPct,
          label: pop.label,
          tone: pop.tone,
          heavy: pop.heavy,
          ageRatio: Math.min(1, pop.age / pop.maxAge),
        });
      }
    }

    let lockOnScreenPos: { xPct: number; yPct: number } | null = null;
    if (this.phase === 'playing' && this.lockOnRivalId !== null) {
      const locked = this.rivals.find((r) => r.id === this.lockOnRivalId && r.state !== 'ko');
      if (locked) {
        lockOnScreenPos = this.projectToViewportPct(locked.position);
      }
    }

    const chargeRatio =
      this.attackHoldActive && this.attackHoldSec > 0.14
        ? Math.min(1, (this.attackHoldSec - 0.14) / 0.65)
        : 0;

    const snapshot: HudSnapshot = {
      phase: this.phase,
      outcome: this.outcome,
      playerHp: Math.round(this.playerHp),
      playerMaxHp: PLAYER_MAX_HP,
      playerGhostHp: Math.round(this.playerGhostHp),
      wrath: Math.round(this.wrath),
      maxWrath: PLAYER_MAX_WRATH,
      dashReadyRatio: 1 - this.dashCooldown / this.dashCooldownMax,
      isGuarding: this.isGuarding,
      parryWindowActive: this.isGuarding && this.guardHeldSec <= PERFECT_PARRY_WINDOW_SEC,
      chargeRatio,
      comboStep: this.comboStep,
      isAirborne: this.playerPos.y > BASE_HOVER_Y + 1.55,
      lockOnActive: this.lockOnRivalId !== null,
      lockOnScreenPos,
      damagePops,
      roundIndex: this.roundIndex,
      totalRounds: TOURNAMENT_ROUNDS.length,
      roundRoman: roundCfg.romanNumeral,
      bossName: roundCfg.bossName,
      bossSubtitle: roundCfg.bossSubtitle,
      bossHp: Math.round(bossHp),
      bossMaxHp: Math.round(bossMaxHp),
      bossGhostHp: Math.round(this.bossGhostHp),
      bossTelegraphing: this.rivals.some((r) => r.state === 'telegraph'),
      bossStaggered: this.rivals.some((r) => r.state === 'staggered'),
      styleLetter: styleInfo.letter,
      styleTitle: styleInfo.title,
      styleProgress: progressToNext,
      comboCount: this.comboCount,
      score: Math.round(this.score),
      bestScore: Math.round(this.bestScore),
      elapsedSec: this.elapsedRunSec,
      calloutText: this.calloutText,
      calloutTone: this.calloutTone,
      calloutNonce: this.calloutNonce,
      reticleMode: this.reticleMode,
      pointerLocked: this.pointerLocked,
      hurtFlash: this.hurtFlash,
      parryFlash: this.parryFlash,
      specials: SPECIAL_ATTACK_ORDER.map((id) => {
        const spec = SPECIAL_ATTACKS[id];
        const cd = this.specialCooldowns[id];
        return {
          id,
          cooldownRemaining: cd,
          cooldownTotal: spec.cooldownSec,
          canAfford: this.wrath >= spec.wrathCost,
          ready: canTriggerSpecial(this.wrath, cd, id),
        };
      }),
      physicsSlams: this.physicsSlams,
      perfectParries: this.perfectParries,
      damageTakenTotal: this.damageTakenTotal,
      muted: this.sound.isMuted(),
      roundTransitionText: this.roundTransitionText,
    };

    this.callbacks.onHudUpdate(snapshot);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('keydown', this.handleKeyDownBound);
    window.removeEventListener('keyup', this.handleKeyUpBound);
    window.removeEventListener('mouseup', this.handleMouseUpBound);
    window.removeEventListener('mousemove', this.handleMouseMoveBound);
    window.removeEventListener('blur', this.handleWindowBlurBound);
    document.removeEventListener('visibilitychange', this.handleVisibilityChangeBound);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChangeBound);

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('mousedown', this.handleMouseDownBound);
    canvas.removeEventListener('contextmenu', this.handleContextMenuBound);
    canvas.removeEventListener('webglcontextlost', this.handleContextLostBound);
    canvas.removeEventListener('webglcontextrestored', this.handleContextRestoredBound);

    this.resizeObserver?.disconnect();
    this.sound.dispose();
    this.textures.dispose();

    if (this.world) {
      this.world.free();
      this.world = null;
    }

    this.renderer.dispose();
    if (canvas.parentElement) {
      canvas.parentElement.removeChild(canvas);
    }
  }
}
