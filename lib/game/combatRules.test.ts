/**
 * File: /lib/game/combatRules.test.ts
 * Reason: Fast, deterministic node:test verification suite covering core combat
 * rules, parry timing windows, combo damage scaling, special attack gating,
 * attack-token crowd limits, and tournament victory progression before browser runs.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLAYER_MAX_HP,
  PERFECT_PARRY_WINDOW_SEC,
  SPECIAL_ATTACKS,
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
  tryAcquireAttackToken,
} from './combatRules';

test('computeStyleRank progresses cleanly from Dull (D) to Heretic (SSS)', () => {
  const dRank = computeStyleRank(0);
  assert.equal(dRank.info.letter, 'D');
  assert.equal(dRank.progressToNext, 0);

  const sRank = computeStyleRank(260);
  assert.equal(sRank.info.letter, 'S');
  assert.ok(sRank.progressToNext > 0 && sRank.progressToNext < 1);

  const sssRank = computeStyleRank(650);
  assert.equal(sssRank.info.letter, 'SSS');
  assert.equal(sssRank.progressToNext, 1);
});

test('decayStylePoints respects combat grace period then decays smoothly', () => {
  // No decay while actively hitting within the 2.6s grace window
  assert.equal(decayStylePoints(180, 0.5, 1.2), 180);

  // Decays after idle timeout without dropping below zero
  const decayed = decayStylePoints(180, 1.0, 3.5);
  assert.ok(decayed < 180 && decayed > 0);
  assert.equal(decayStylePoints(5, 2.0, 5.0), 0);
});

test('evaluateParryResult distinguishes Perfect Parry, Standard Block, and Unguarded Hit', () => {
  const perfect = evaluateParryResult(true, PERFECT_PARRY_WINDOW_SEC - 0.05, 25);
  assert.equal(perfect.outcome, 'perfect_parry');
  assert.equal(perfect.damageTaken, 0);
  assert.ok(perfect.enemyStaggerSec >= 1.5);
  assert.ok(perfect.wrathGained >= 30);

  const blocked = evaluateParryResult(true, PERFECT_PARRY_WINDOW_SEC + 0.3, 25);
  assert.equal(blocked.outcome, 'standard_block');
  assert.ok(blocked.damageTaken > 0 && blocked.damageTaken < 25);

  const hit = evaluateParryResult(false, 0, 25);
  assert.equal(hit.outcome, 'hit');
  assert.equal(hit.damageTaken, 25);
  assert.ok(hit.styleBonus < 0);
});

test('calculateSlashDamage rewards staggered ripostes and breaks guards on steps 3 and 4', () => {
  const lightGlance = calculateSlashDamage({
    comboStep: 1,
    styleMultiplier: 1.0,
    targetStaggered: false,
    targetGuarding: true,
  });
  assert.equal(lightGlance.guardBroken, false);
  assert.ok(lightGlance.damage < 10);

  const finisherGuardBreak = calculateSlashDamage({
    comboStep: 4,
    styleMultiplier: 1.5,
    targetStaggered: false,
    targetGuarding: true,
  });
  assert.equal(finisherGuardBreak.guardBroken, true);
  assert.ok(finisherGuardBreak.damage > 35);

  const staggeredRiposte = calculateSlashDamage({
    comboStep: 4,
    styleMultiplier: 2.25,
    targetStaggered: true,
    targetGuarding: false,
  });
  assert.ok(staggeredRiposte.damage > finisherGuardBreak.damage);
});

test('calculateChargedThrustDamage scales with hold charge and shatters guards at >= 55% charge', () => {
  const partial = calculateChargedThrustDamage({
    chargeRatio: 0.4,
    styleMultiplier: 1.0,
    targetStaggered: false,
  });
  assert.equal(partial.guardBroken, false);

  const full = calculateChargedThrustDamage({
    chargeRatio: 1.0,
    styleMultiplier: 1.85,
    targetStaggered: true,
  });
  assert.equal(full.guardBroken, true);
  assert.ok(full.damage > partial.damage * 1.8);
});

test('calculateDiveSlamDamage scales with levitation drop altitude', () => {
  const lowDrop = calculateDiveSlamDamage({ altitudeMeters: 3.0, styleMultiplier: 1.0 });
  const highDrop = calculateDiveSlamDamage({ altitudeMeters: 7.5, styleMultiplier: 1.5 });
  assert.ok(highDrop.damage > lowDrop.damage);
});

test('canTriggerSpecial enforces wrath cost and cooldown readiness', () => {
  const guillotineCost = SPECIAL_ATTACKS.phantom_guillotine.wrathCost;
  assert.equal(canTriggerSpecial(guillotineCost, 0, 'phantom_guillotine'), true);
  assert.equal(canTriggerSpecial(guillotineCost - 1, 0, 'phantom_guillotine'), false);
  assert.equal(canTriggerSpecial(100, 1.2, 'phantom_guillotine'), false);
});

test('tryAcquireAttackToken enforces crowd concurrency cap', () => {
  const first = tryAcquireAttackToken(0, 2);
  assert.deepEqual(first, { granted: true, nextCount: 1 });

  const second = tryAcquireAttackToken(1, 2);
  assert.deepEqual(second, { granted: true, nextCount: 2 });

  const denied = tryAcquireAttackToken(2, 2);
  assert.deepEqual(denied, { granted: false, nextCount: 2 });
});

test('resolveRoundCompletion heals between bouts and detects final tournament victory', () => {
  const afterRound1 = resolveRoundCompletion(0, 50, PLAYER_MAX_HP);
  assert.equal(afterRound1.tournamentWon, false);
  assert.equal(afterRound1.nextRoundIndex, 1);
  assert.ok(afterRound1.restoredHp > 50 && afterRound1.restoredHp <= PLAYER_MAX_HP);

  const finalIdx = TOURNAMENT_ROUNDS.length - 1;
  const afterFinal = resolveRoundCompletion(finalIdx, 80, PLAYER_MAX_HP);
  assert.equal(afterFinal.tournamentWon, true);
});

test('computeStyledScore scales base points with active style multiplier', () => {
  const baseScore = computeStyledScore(100, 0);
  const hereticScore = computeStyledScore(100, 520);
  assert.equal(baseScore, 100);
  assert.equal(hereticScore, 350);
});

test('decideRivalNextAction reacts intelligently to spam, guard turtling, airborne players, and Phase 2 enrage', () => {
  // Fast duelist breaks out of 3-hit spam with evasive blink
  const evade = decideRivalNextAction({
    archetype: 'vespera_rapier',
    hpRatio: 0.8,
    distanceToPlayer: 3.5,
    playerIsAttacking: true,
    playerIsGuarding: false,
    playerIsAirborne: false,
    consecutiveHitsTaken: 3,
    canAcquireToken: true,
    rngRoll: 0.2,
  });
  assert.equal(evade.action, 'evade_blink');
  assert.equal(evade.enraged, false);

  // Heavy boss counters spam with Aegis Guard
  const counterGuard = decideRivalNextAction({
    archetype: 'sovereign_eclipse',
    hpRatio: 0.7,
    distanceToPlayer: 4.0,
    playerIsAttacking: true,
    playerIsGuarding: false,
    playerIsAirborne: false,
    consecutiveHitsTaken: 3,
    canAcquireToken: true,
    rngRoll: 0.5,
  });
  assert.equal(counterGuard.action, 'aegis_counter');

  // Guard turtling provokes feint flank or guard-break slam
  const antiTurtle = decideRivalNextAction({
    archetype: 'malakor_cleaver',
    hpRatio: 0.9,
    distanceToPlayer: 6.0,
    playerIsAttacking: false,
    playerIsGuarding: true,
    playerIsAirborne: false,
    consecutiveHitsTaken: 0,
    canAcquireToken: true,
    rngRoll: 0.4,
  });
  assert.equal(antiTurtle.action, 'slam');

  // Airborne player triggers anti-air intercept
  const antiAir = decideRivalNextAction({
    archetype: 'vespera_rapier',
    hpRatio: 0.9,
    distanceToPlayer: 7.0,
    playerIsAttacking: false,
    playerIsGuarding: false,
    playerIsAirborne: true,
    consecutiveHitsTaken: 0,
    canAcquireToken: true,
    rngRoll: 0.3,
  });
  assert.equal(antiAir.action, 'anti_air');

  // Phase 2 Enraged Vespera unlocks 3-hit flurry combos
  const enragedFlurry = decideRivalNextAction({
    archetype: 'vespera_rapier',
    hpRatio: 0.4,
    distanceToPlayer: 6.5,
    playerIsAttacking: false,
    playerIsGuarding: false,
    playerIsAirborne: false,
    consecutiveHitsTaken: 0,
    canAcquireToken: true,
    rngRoll: 0.25,
  });
  assert.equal(enragedFlurry.enraged, true);
  assert.equal(enragedFlurry.action, 'flurry');
  assert.equal(enragedFlurry.comboHits, 3);
});

test('evaluateBladeClash rewards aggressive simultaneous sword clashes with Wrath and enemy recoil', () => {
  const lightClash = evaluateBladeClash(1, 1.0);
  const heavyClash = evaluateBladeClash(4, 2.25);
  assert.ok(lightClash.wrathGain >= 20 && lightClash.enemyStaggerSec > 0.5);
  assert.ok(heavyClash.chipDamageToRival > lightClash.chipDamageToRival);
  assert.ok(heavyClash.enemyStaggerSec > lightClash.enemyStaggerSec);
});
