/**
 * File: /lib/game/types.ts
 * Reason: Centralize all shared domain types, enums, and state contracts between
 * pure combat rules, the Three.js/Rapier3D simulation engine, and React HUD overlays
 * so each layer stays strictly typed and decoupled.
 */

/** High-level game shell state mirrored to document.body.dataset.state. */
export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

/** Final run resolution shown when game phase transitions to 'gameover'. */
export type RunOutcome = 'victory' | 'defeat' | null;

/** Identifiers for the player's three Wrath-powered special sword arts. */
export type SpecialAttackId =
  | 'crimson_judgement'
  | 'phantom_guillotine'
  | 'thousand_severances';

/** Distinct rival sentient sword archetypes encountered across the tournament. */
export type RivalArchetype =
  | 'vespera_rapier'
  | 'malakor_cleaver'
  | 'twin_scythes'
  | 'sovereign_eclipse';

/** Unapologetically edgy humanist-modernist combat style grades. */
export type StyleRankLetter = 'D' | 'C' | 'B' | 'A' | 'S' | 'SS' | 'SSS';

/** Metadata describing a style grade tier and its score multiplier. */
export interface StyleRankInfo {
  letter: StyleRankLetter;
  title: string;
  minPoints: number;
  multiplier: number;
  accentHex: string;
}

/** Configuration specification for one of the player's special attacks. */
export interface SpecialAttackSpec {
  id: SpecialAttackId;
  keyLabel: string;
  name: string;
  roleClue: string;
  wrathCost: number;
  cooldownSec: number;
  baseDamage: number;
  physicsImpulse: number;
  breaksGuard: boolean;
}

/** Single rival sword spawn entry within a tournament round. */
export interface RivalSpawnConfig {
  archetype: RivalArchetype;
  displayName: string;
  epithet: string;
  maxHp: number;
  moveSpeed: number;
  attackDamage: number;
  aggression: number;
  spawnOffset: [number, number, number];
}

/** Full tournament round definition controlling difficulty ramp and rival composition. */
export interface TournamentRoundConfig {
  roundNumber: number;
  romanNumeral: string;
  arenaTitle: string;
  bossName: string;
  bossSubtitle: string;
  maxAttackTokens: number;
  rivals: RivalSpawnConfig[];
}

/** Result of evaluating a player's guard timing against an incoming enemy strike. */
export interface ParryEvaluation {
  outcome: 'perfect_parry' | 'standard_block' | 'hit';
  damageTaken: number;
  wrathGained: number;
  hitstopSec: number;
  enemyStaggerSec: number;
  styleBonus: number;
}

/** Live cooldown and availability snapshot for each special attack shown on the HUD. */
export interface SpecialSlotHudState {
  id: SpecialAttackId;
  cooldownRemaining: number;
  cooldownTotal: number;
  canAfford: boolean;
  ready: boolean;
}

/**
 * Screen-space projected damage/impact popup anchored directly over the exact 3D
 * blade contact point so every strike delivers unmistakable visual hit confirmation.
 */
export interface FloatingDamagePop {
  id: number;
  xPct: number;
  yPct: number;
  label: string;
  tone: 'bone' | 'crimson' | 'brass';
  heavy: boolean;
  ageRatio: number;
}

/**
 * Throttled HUD snapshot emitted by ArenaEngine to React (<= 15Hz or on discrete
 * state changes) so React never reconciles on every 60Hz animation frame.
 */
export interface HudSnapshot {
  phase: GamePhase;
  outcome: RunOutcome;
  playerHp: number;
  playerMaxHp: number;
  playerGhostHp: number;
  wrath: number;
  maxWrath: number;
  dashReadyRatio: number;
  isGuarding: boolean;
  parryWindowActive: boolean;
  /** 0..1 normalized hold-charge progress for the Charged Impale Skewer Thrust. */
  chargeRatio: number;
  /** Current step (1..4) in the active directional hack-and-slash combo chain. */
  comboStep: 1 | 2 | 3 | 4;
  /** True while levitating high above the arena floor (enables Helm-Breaker Dive Slam). */
  isAirborne: boolean;
  /** True when camera target lock-on (Tab / C) is actively tracking a rival blade. */
  lockOnActive: boolean;
  /** Projected viewport percentage coordinates of the locked rival blade for reticle brackets. */
  lockOnScreenPos: { xPct: number; yPct: number } | null;
  /** Active world-to-screen floating damage numbers & impact callouts. */
  damagePops: FloatingDamagePop[];
  roundIndex: number;
  totalRounds: number;
  roundRoman: string;
  bossName: string;
  bossSubtitle: string;
  bossHp: number;
  bossMaxHp: number;
  bossGhostHp: number;
  bossTelegraphing: boolean;
  bossStaggered: boolean;
  styleLetter: StyleRankLetter;
  styleTitle: string;
  styleProgress: number;
  comboCount: number;
  score: number;
  bestScore: number;
  elapsedSec: number;
  calloutText: string;
  calloutTone: 'crimson' | 'brass' | 'bone';
  calloutNonce: number;
  reticleMode: 'idle' | 'hit' | 'parry' | 'telegraph';
  pointerLocked: boolean;
  hurtFlash: number;
  parryFlash: number;
  specials: SpecialSlotHudState[];
  physicsSlams: number;
  perfectParries: number;
  damageTakenTotal: number;
  muted: boolean;
  roundTransitionText: string;
}

/**
 * Immutable snapshot frozen at victory or defeat so end-of-run modals always
 * display exact metrics even after background state resets.
 */
export interface EndRunSnapshot {
  outcome: 'victory' | 'defeat';
  score: number;
  bestScore: number;
  roundReached: number;
  totalRounds: number;
  bossName: string;
  bossHpRemainingPct: number;
  elapsedSec: number;
  perfectParries: number;
  physicsSlams: number;
  highestStyle: StyleRankLetter;
  damageTakenTotal: number;
}
