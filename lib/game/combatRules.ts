/**
 * File: /lib/game/combatRules.ts
 * Reason: Encapsulate all deterministic combat math, style grading, parry timing,
 * special-attack gating, attack-token crowd control, and tournament progression
 * into pure functions that are unit-tested independently of WebGL and Rapier.
 */

import type {
  ParryEvaluation,
  SpecialAttackId,
  SpecialAttackSpec,
  StyleRankInfo,
  StyleRankLetter,
  TournamentRoundConfig,
} from './types';

/** Maximum player vitality at the start of a tournament run. */
export const PLAYER_MAX_HP = 120;

/** Maximum Wrath gauge capacity fueling the three special sword arts. */
export const PLAYER_MAX_WRATH = 100;

/** Duration (seconds) from guard initiation during which incoming strikes trigger a Perfect Parry. */
export const PERFECT_PARRY_WINDOW_SEC = 0.24;

/** Maximum simultaneous attack tokens across multi-rival rounds to keep combat readable. */
export const DEFAULT_MAX_ATTACK_TOKENS = 2;

/**
 * Ordered list of Style Rank tiers reflecting escalating kinetic mastery.
 * Palette intentionally adheres to obsidian/bone/brass/crimson humanist-modernist hues.
 */
export const STYLE_RANKS: readonly StyleRankInfo[] = [
  { letter: 'D', title: 'Dull', minPoints: 0, multiplier: 1.0, accentHex: '#9A948A' },
  { letter: 'C', title: 'Cruel', minPoints: 40, multiplier: 1.25, accentHex: '#D8CFC0' },
  { letter: 'B', title: 'Brutal', minPoints: 95, multiplier: 1.5, accentHex: '#C29B48' },
  { letter: 'A', title: 'Anathema', minPoints: 165, multiplier: 1.85, accentHex: '#D95338' },
  { letter: 'S', title: 'Sovereign', minPoints: 255, multiplier: 2.25, accentHex: '#C91D2A' },
  { letter: 'SS', title: 'Severance', minPoints: 360, multiplier: 2.75, accentHex: '#E02433' },
  { letter: 'SSS', title: 'Heretic', minPoints: 490, multiplier: 3.5, accentHex: '#F2ECE1' },
];

/**
 * Specification registry for the player's three signature special attacks.
 * Reason: Concise single-line roleClue labels keep tactical affordances immediately
 * readable on HUD buttons without ellipsis clipping.
 */
export const SPECIAL_ATTACKS: Record<SpecialAttackId, SpecialAttackSpec> = {
  crimson_judgement: {
    id: 'crimson_judgement',
    keyLabel: 'Q',
    name: 'Crimson Judgement',
    roleClue: 'Rift Wave · Guard Break',
    wrathCost: 30,
    cooldownSec: 4.0,
    baseDamage: 48,
    physicsImpulse: 44,
    breaksGuard: true,
  },
  phantom_guillotine: {
    id: 'phantom_guillotine',
    keyLabel: 'E',
    name: 'Phantom Guillotine',
    roleClue: 'Gravity Slam · Crushes Pillars',
    wrathCost: 50,
    cooldownSec: 7.5,
    baseDamage: 82,
    physicsImpulse: 68,
    breaksGuard: true,
  },
  thousand_severances: {
    id: 'thousand_severances',
    keyLabel: 'F',
    name: 'Thousand Severances',
    roleClue: '8-Blade Storm · Rapid Juggle',
    wrathCost: 40,
    cooldownSec: 6.0,
    baseDamage: 14, // Applied per phantom dagger (8 daggers = 112 potential damage)
    physicsImpulse: 22,
    breaksGuard: false,
  },
};

/** Ordered array for deterministic HUD rendering of the special bar. */
export const SPECIAL_ATTACK_ORDER: readonly SpecialAttackId[] = [
  'crimson_judgement',
  'phantom_guillotine',
  'thousand_severances',
];

/**
 * Four-round First-Person Sentient Sword Tournament roster.
 * Ramps challenge across three knobs: rival HP/speed, multi-actor aggression, and attack diversity.
 */
export const TOURNAMENT_ROUNDS: readonly TournamentRoundConfig[] = [
  {
    roundNumber: 1,
    romanNumeral: 'I',
    arenaTitle: 'Opening Trial',
    bossName: 'Vespera',
    bossSubtitle: 'The Phantom Rapier · Blink Duelist',
    maxAttackTokens: 1,
    rivals: [
      {
        archetype: 'vespera_rapier',
        displayName: 'Vespera',
        epithet: 'The Phantom Rapier',
        maxHp: 210,
        moveSpeed: 9.2,
        attackDamage: 16,
        aggression: 0.72,
        spawnOffset: [0, 2.3, -11.5],
      },
    ],
  },
  {
    roundNumber: 2,
    romanNumeral: 'II',
    arenaTitle: 'Sanctum Execution',
    bossName: 'Malakor',
    bossSubtitle: 'The Pyre Cleaver · Seismic Charger',
    maxAttackTokens: 1,
    rivals: [
      {
        archetype: 'malakor_cleaver',
        displayName: 'Malakor',
        epithet: 'The Pyre Cleaver',
        maxHp: 310,
        moveSpeed: 7.4,
        attackDamage: 24,
        aggression: 0.85,
        spawnOffset: [0, 2.6, -12.5],
      },
    ],
  },
  {
    roundNumber: 3,
    romanNumeral: 'III',
    arenaTitle: 'Semifinal Conclave',
    bossName: 'Aurelia & Nyx',
    bossSubtitle: 'The Twin Shatter-Scythes · Crossfire Duo',
    maxAttackTokens: 2,
    rivals: [
      {
        archetype: 'twin_scythes',
        displayName: 'Aurelia',
        epithet: 'Gilded Crescent',
        maxHp: 195,
        moveSpeed: 8.6,
        attackDamage: 17,
        aggression: 0.88,
        spawnOffset: [-5.5, 2.4, -11.5],
      },
      {
        archetype: 'twin_scythes',
        displayName: 'Nyx',
        epithet: 'Obsidian Crescent',
        maxHp: 195,
        moveSpeed: 9.0,
        attackDamage: 17,
        aggression: 0.92,
        spawnOffset: [5.5, 2.4, -11.5],
      },
    ],
  },
  {
    roundNumber: 4,
    romanNumeral: 'IV',
    arenaTitle: 'Grand Ascendancy Final',
    bossName: 'Sovereign Zero',
    bossSubtitle: 'The Eclipse Relic · Aegis & Sky-Swords',
    maxAttackTokens: 2,
    rivals: [
      {
        archetype: 'sovereign_eclipse',
        displayName: 'Sovereign Zero',
        epithet: 'The Eclipse Relic',
        maxHp: 460,
        moveSpeed: 8.8,
        attackDamage: 26,
        aggression: 1.0,
        spawnOffset: [0, 3.0, -13.5],
      },
    ],
  },
];

/**
 * Resolves the active StyleRankInfo and normalized progress (0..1) toward the next tier
 * given raw style points.
 */
export function computeStyleRank(stylePoints: number): {
  info: StyleRankInfo;
  progressToNext: number;
} {
  const clamped = Math.max(0, stylePoints);
  let activeIndex = 0;

  for (let i = STYLE_RANKS.length - 1; i >= 0; i--) {
    if (clamped >= STYLE_RANKS[i].minPoints) {
      activeIndex = i;
      break;
    }
  }

  const info = STYLE_RANKS[activeIndex];
  const next = STYLE_RANKS[activeIndex + 1];

  if (!next) {
    return { info, progressToNext: 1 };
  }

  const span = Math.max(1, next.minPoints - info.minPoints);
  const progressToNext = Math.min(1, Math.max(0, (clamped - info.minPoints) / span));
  return { info, progressToNext };
}

/**
 * Returns the numeric ordering index (0..6) of a StyleRankLetter so end-of-run
 * snapshots can accurately track the highest grade achieved.
 */
export function styleRankOrder(letter: StyleRankLetter): number {
  const idx = STYLE_RANKS.findIndex((r) => r.letter === letter);
  return idx >= 0 ? idx : 0;
}

/**
 * Decays style points smoothly when the player stops chaining hits, rewarding
 * relentless hack-and-slash aggression without instantly wiping the meter.
 */
export function decayStylePoints(
  currentPoints: number,
  dt: number,
  timeSinceLastHitSec: number
): number {
  if (currentPoints <= 0) return 0;
  // Grace period of 2.6 seconds after any successful clash or slash before decay begins.
  if (timeSinceLastHitSec < 2.6) return currentPoints;

  const { info } = computeStyleRank(currentPoints);
  // Higher ranks demand sharper aggression and decay slightly faster when idle.
  const decayRate = 14 + styleRankOrder(info.letter) * 5.5;
  return Math.max(0, currentPoints - decayRate * Math.max(0, dt));
}

/**
 * Evaluates an incoming enemy attack against the player's current guard state.
 * - Guarding within PERFECT_PARRY_WINDOW_SEC triggers a zero-damage Perfect Parry
 *   that refunds heavy Wrath, induces crisp hitstop, and staggers the attacker.
 * - Holding guard beyond the perfect window mitigates 72% damage as a Standard Block.
 * - Unguarded hits deal full damage and penalize style flow.
 */
export function evaluateParryResult(
  isGuarding: boolean,
  guardHeldSec: number,
  incomingDamage: number
): ParryEvaluation {
  const safeDamage = Math.max(0, incomingDamage);

  if (isGuarding && guardHeldSec >= 0 && guardHeldSec <= PERFECT_PARRY_WINDOW_SEC) {
    return {
      outcome: 'perfect_parry',
      damageTaken: 0,
      wrathGained: 34,
      hitstopSec: 0.085,
      enemyStaggerSec: 1.75,
      styleBonus: 65,
    };
  }

  if (isGuarding) {
    return {
      outcome: 'standard_block',
      damageTaken: Math.max(1, Math.round(safeDamage * 0.28)),
      wrathGained: 10,
      hitstopSec: 0.035,
      enemyStaggerSec: 0.25,
      styleBonus: 12,
    };
  }

  return {
    outcome: 'hit',
    damageTaken: Math.round(safeDamage),
    wrathGained: 8,
    hitstopSec: 0.045,
    enemyStaggerSec: 0,
    styleBonus: -55,
  };
}

/**
 * Computes melee slash damage across the upgraded 4-hit directional sword combo chain
 * (1: Rend, 2: Reverse Rip, 3: 360 Cyclone Cleave, 4: Overhead Execution Guillotine),
 * accounting for staggered riposte criticals, active enemy Aegis guards, and style rank.
 * Reason: Expanding to 4 escalating strikes makes chaining attacks rhythmic and rewarding.
 */
export function calculateSlashDamage(params: {
  comboStep: 1 | 2 | 3 | 4;
  styleMultiplier: number;
  targetStaggered: boolean;
  targetGuarding: boolean;
}): {
  damage: number;
  wrathGain: number;
  styleGain: number;
  guardBroken: boolean;
} {
  const baseByStep: Record<1 | 2 | 3 | 4, number> = {
    1: 20, // Crisp diagonal opening rend
    2: 24, // Fast reverse cross-rip
    3: 30, // Wide 360° cyclone spin-cleave
    4: 48, // Brutal overhead execution guillotine finisher
  };

  let raw = baseByStep[params.comboStep];
  let guardBroken = false;

  if (params.targetGuarding) {
    // Steps 3 (Cyclone) and 4 (Execution) shatter enemy Aegis guards; light cuts glance off.
    if (params.comboStep >= 3) {
      raw = Math.round(raw * 0.88);
      guardBroken = true;
    } else {
      return {
        damage: Math.max(5, Math.round(raw * 0.25)),
        wrathGain: 7,
        styleGain: 10,
        guardBroken: false,
      };
    }
  }

  if (params.targetStaggered) {
    // Riposte critical bonus rewards parrying or physics pillar slams.
    raw = Math.round(raw * 1.55);
  }

  // Style multiplier amplifies damage (+16% max) while heavily boosting tournament score.
  const damage = Math.round(raw * (1 + (params.styleMultiplier - 1) * 0.16));
  const wrathGain = params.comboStep === 4 ? 18 : params.comboStep === 3 ? 14 : 11;
  const styleGain =
    (params.comboStep === 4 ? 36 : params.comboStep === 3 ? 26 : 18) +
    (params.targetStaggered ? 22 : 0);

  return { damage, wrathGain, styleGain, guardBroken };
}

/**
 * Computes damage and guard-break properties for a Charged Impale Skewer Thrust
 * (hold & release Left Click / J) scaled smoothly by hold charge ratio (0.35..1.0).
 * Reason: Rewards deliberate hold-and-release aggression with armor-piercing thrust bursts.
 */
export function calculateChargedThrustDamage(params: {
  chargeRatio: number;
  styleMultiplier: number;
  targetStaggered: boolean;
}): {
  damage: number;
  wrathGain: number;
  styleGain: number;
  guardBroken: boolean;
} {
  const clamped = Math.min(1, Math.max(0.35, params.chargeRatio));
  let raw = Math.round(34 + clamped * 44); // 49 -> 78 base damage
  if (params.targetStaggered) {
    raw = Math.round(raw * 1.45);
  }
  const damage = Math.round(raw * (1 + (params.styleMultiplier - 1) * 0.15));
  return {
    damage,
    wrathGain: Math.round(16 + clamped * 12),
    styleGain: Math.round(34 + clamped * 24),
    guardBroken: clamped >= 0.55,
  };
}

/**
 * Computes damage for an aerial Helm-Breaker Dive Slam triggered by attacking while
 * levitating high above the arena floor, scaling slightly with drop altitude.
 * Reason: Gives vertical levitation genuine offensive utility beyond dodging shockwaves.
 */
export function calculateDiveSlamDamage(params: {
  altitudeMeters: number;
  styleMultiplier: number;
}): {
  damage: number;
  wrathGain: number;
  styleGain: number;
} {
  const heightBonus = Math.min(1.5, Math.max(0, (params.altitudeMeters - 2.5) * 0.25));
  const raw = Math.round(42 * (1 + heightBonus * 0.4));
  const damage = Math.round(raw * (1 + (params.styleMultiplier - 1) * 0.14));
  return {
    damage,
    wrathGain: 22,
    styleGain: 44,
  };
}

/**
 * Pure check determining whether a player special art can legally be unleashed right now.
 */
export function canTriggerSpecial(
  currentWrath: number,
  cooldownRemainingSec: number,
  specialId: SpecialAttackId
): boolean {
  const spec = SPECIAL_ATTACKS[specialId];
  return currentWrath >= spec.wrathCost && cooldownRemainingSec <= 0.001;
}

/**
 * Computes score awarded for an action scaled by active style rank multiplier.
 */
export function computeStyledScore(basePoints: number, stylePoints: number): number {
  const { info } = computeStyleRank(stylePoints);
  return Math.round(Math.max(0, basePoints) * info.multiplier);
}

/**
 * Attack token allocator ensuring multi-enemy waves (e.g., Twin Shatter-Scythes)
 * coordinate attacks fairly instead of overlapping unavoidable instant hits.
 */
export function tryAcquireAttackToken(
  activeTokenCount: number,
  maxTokens: number
): { granted: boolean; nextCount: number } {
  if (activeTokenCount < maxTokens) {
    return { granted: true, nextCount: activeTokenCount + 1 };
  }
  return { granted: false, nextCount: activeTokenCount };
}

/**
 * Computes next tournament state when all rivals in the current round are defeated.
 * Restores a portion of player vitality between bouts to sustain tournament pacing.
 */
export function resolveRoundCompletion(
  currentRoundIndex: number,
  playerHp: number,
  playerMaxHp: number = PLAYER_MAX_HP
): {
  tournamentWon: boolean;
  nextRoundIndex: number;
  restoredHp: number;
} {
  const nextRoundIndex = currentRoundIndex + 1;
  if (nextRoundIndex >= TOURNAMENT_ROUNDS.length) {
    return {
      tournamentWon: true,
      nextRoundIndex: currentRoundIndex,
      restoredHp: playerHp,
    };
  }

  // Restore 40% of max vitality between tournament bouts without exceeding max HP.
  const healAmount = Math.round(playerMaxHp * 0.4);
  const restoredHp = Math.min(playerMaxHp, Math.max(1, playerHp) + healAmount);

  return {
    tournamentWon: false,
    nextRoundIndex,
    restoredHp,
  };
}

/**
 * Tactical decision outcomes returned by the pure enemy AI planner.
 * Reason: Decouples smart rival sword behavior (evasive blinks, feint lunges,
 * multi-hit Phase 2 flurries, anti-air intercepts, and counter-guards) from Three.js
 * so every AI reaction is deterministic and unit-tested.
 */
export type RivalTacticalAction =
  | 'lunge'
  | 'feint_lunge'
  | 'flurry'
  | 'slam'
  | 'volley'
  | 'skysword'
  | 'evade_blink'
  | 'aegis_counter'
  | 'anti_air'
  | 'reposition';

/** Input state evaluated by the rival AI planner when choosing its next combat move. */
export interface RivalDecisionInput {
  archetype: import('./types').RivalArchetype;
  hpRatio: number;
  distanceToPlayer: number;
  playerIsAttacking: boolean;
  playerIsGuarding: boolean;
  playerIsAirborne: boolean;
  consecutiveHitsTaken: number;
  canAcquireToken: boolean;
  rngRoll: number;
}

/**
 * Pure tactical AI planner driving intelligent, lifelike rival sword duelists.
 * Reason: Replaces passive countdown timers with responsive fencing behavior:
 * - Breaks player spam via evasive blink-sidesteps or deflecting Aegis counter-guards.
 * - Punishes passive turtling with guard-shattering slams or flank feints.
 * - Intercepts airborne players with anti-air volleys/sky-swords so levitation stays thrilling.
 * - Unlocks multi-hit chained flurries during Phase 2 Enraged awakening (HP <= 50%).
 */
export function decideRivalNextAction(input: RivalDecisionInput): {
  action: RivalTacticalAction;
  comboHits: number;
  enraged: boolean;
} {
  const enraged = input.hpRatio <= 0.52;
  const roll = Math.min(0.999, Math.max(0, input.rngRoll));

  // 1. Defensive survival reaction when caught in a player combo chain (>= 3 hits)
  if (input.consecutiveHitsTaken >= 3) {
    if (input.archetype === 'sovereign_eclipse' || input.archetype === 'malakor_cleaver') {
      return { action: 'aegis_counter', comboHits: 1, enraged };
    }
    return { action: 'evade_blink', comboHits: 1, enraged };
  }

  // 2. If another rival currently holds all attack tokens, flank/reposition instead of overlapping
  if (!input.canAcquireToken) {
    if (input.distanceToPlayer < 4.5 && roll < 0.45) {
      return { action: 'evade_blink', comboHits: 1, enraged };
    }
    return { action: 'reposition', comboHits: 1, enraged };
  }

  // 3. Anti-air response whenever the player levitates high above ground shockwaves
  if (input.playerIsAirborne) {
    if (input.archetype === 'sovereign_eclipse') {
      return { action: 'skysword', comboHits: enraged ? 2 : 1, enraged };
    }
    return { action: 'anti_air', comboHits: enraged ? 2 : 1, enraged };
  }

  // 4. Counter-play against continuous player guard turtling
  if (input.playerIsGuarding) {
    if (input.archetype === 'malakor_cleaver') {
      return { action: 'slam', comboHits: enraged ? 2 : 1, enraged };
    }
    if (input.archetype === 'vespera_rapier' || input.archetype === 'twin_scythes') {
      return { action: 'feint_lunge', comboHits: enraged ? 2 : 1, enraged };
    }
    return { action: roll < 0.5 ? 'skysword' : 'feint_lunge', comboHits: enraged ? 2 : 1, enraged };
  }

  // 5. Archetype-specific dueling repertoire with Phase 2 enraged multi-hit combos
  if (input.archetype === 'vespera_rapier') {
    if (input.playerIsAttacking && input.distanceToPlayer < 5.0 && roll < 0.42) {
      return { action: 'evade_blink', comboHits: 1, enraged };
    }
    if (enraged && roll < 0.52) {
      return { action: 'flurry', comboHits: 3, enraged };
    }
    if (roll < 0.38) {
      return { action: 'feint_lunge', comboHits: enraged ? 2 : 1, enraged };
    }
    return { action: 'lunge', comboHits: enraged ? 2 : 1, enraged };
  }

  if (input.archetype === 'malakor_cleaver') {
    if (input.distanceToPlayer < 6.5 && roll < 0.62) {
      return { action: 'slam', comboHits: enraged ? 2 : 1, enraged };
    }
    if (enraged && roll < 0.5) {
      return { action: 'flurry', comboHits: 2, enraged };
    }
    return { action: 'lunge', comboHits: 1, enraged };
  }

  if (input.archetype === 'twin_scythes') {
    if (input.distanceToPlayer > 8.2) {
      return { action: 'volley', comboHits: enraged ? 2 : 1, enraged };
    }
    if (roll < 0.4) {
      return { action: 'feint_lunge', comboHits: enraged ? 2 : 1, enraged };
    }
    return { action: enraged ? 'flurry' : 'lunge', comboHits: enraged ? 2 : 1, enraged };
  }

  // Sovereign Zero (Final Boss): blends all sword arts + triple eclipse flurry in Phase 2
  if (enraged && roll < 0.36) {
    return { action: 'flurry', comboHits: 3, enraged };
  }
  if (roll < 0.32) {
    return { action: 'skysword', comboHits: 1, enraged };
  }
  if (roll < 0.58) {
    return { action: 'feint_lunge', comboHits: enraged ? 2 : 1, enraged };
  }
  if (roll < 0.8) {
    return { action: 'slam', comboHits: 1, enraged };
  }
  return { action: 'aegis_counter', comboHits: 1, enraged };
}

/**
 * Evaluates a live steel-on-steel Blade Clash when the player's active slash collides
 * directly with an enemy's active melee strike.
 * Reason: Rewards aggressive sword-dueling timing with zero damage taken, electric
 * mutual recoil, bonus Wrath/Style, and an opening to counter-slash.
 */
export function evaluateBladeClash(
  playerComboStep: 1 | 2 | 3 | 4,
  styleMultiplier: number
): {
  chipDamageToRival: number;
  wrathGain: number;
  styleBonus: number;
  hitstopSec: number;
  enemyStaggerSec: number;
} {
  const baseChip = playerComboStep >= 3 ? 18 : 11;
  return {
    chipDamageToRival: Math.round(baseChip * (1 + (styleMultiplier - 1) * 0.15)),
    wrathGain: 24,
    styleBonus: 48,
    hitstopSec: 0.08,
    enemyStaggerSec: playerComboStep >= 3 ? 1.15 : 0.7,
  };
}

