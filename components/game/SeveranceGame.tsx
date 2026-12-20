'use client';

/**
 * File: /components/game/SeveranceGame.tsx
 * Reason: Mount the isolated Three.js + Rapier3D ArenaEngine once inside a sibling
 * ref container decoupled from React HUD re-renders, wire ?autostart=1 support,
 * and orchestrate the Title, Playing HUD, Pause, and Victory/Defeat game shell.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { ArenaEngine } from '@/lib/game/arenaEngine';
import {
  PLAYER_MAX_HP,
  PLAYER_MAX_WRATH,
  SPECIAL_ATTACK_ORDER,
  SPECIAL_ATTACKS,
  TOURNAMENT_ROUNDS,
} from '@/lib/game/combatRules';
import type { EndRunSnapshot, GamePhase, HudSnapshot, SpecialAttackId } from '@/lib/game/types';
import TitleOverlay from './TitleOverlay';
import CombatHud from './CombatHud';
import StatusModal from './StatusModal';

/** Initial baseline HUD snapshot rendered before the first engine tick emits.
 *  Reason: Includes the upgraded kinetic combat fields (chargeRatio, comboStep,
 *  isAirborne, lockOnActive, lockOnScreenPos, damagePops) so React's initial
 *  render stays strictly aligned with the overhauled ArenaEngine contract. */
const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  outcome: null,
  playerHp: PLAYER_MAX_HP,
  playerMaxHp: PLAYER_MAX_HP,
  playerGhostHp: PLAYER_MAX_HP,
  wrath: 50,
  maxWrath: PLAYER_MAX_WRATH,
  dashReadyRatio: 1,
  isGuarding: false,
  parryWindowActive: false,
  chargeRatio: 0,
  comboStep: 1,
  isAirborne: false,
  lockOnActive: false,
  lockOnScreenPos: null,
  damagePops: [],
  roundIndex: 0,
  totalRounds: TOURNAMENT_ROUNDS.length,
  roundRoman: TOURNAMENT_ROUNDS[0].romanNumeral,
  bossName: TOURNAMENT_ROUNDS[0].bossName,
  bossSubtitle: TOURNAMENT_ROUNDS[0].bossSubtitle,
  bossHp: TOURNAMENT_ROUNDS[0].rivals[0].maxHp,
  bossMaxHp: TOURNAMENT_ROUNDS[0].rivals[0].maxHp,
  bossGhostHp: TOURNAMENT_ROUNDS[0].rivals[0].maxHp,
  bossTelegraphing: false,
  bossStaggered: false,
  styleLetter: 'D',
  styleTitle: 'Dull',
  styleProgress: 0,
  comboCount: 0,
  score: 0,
  bestScore: 0,
  elapsedSec: 0,
  calloutText: '',
  calloutTone: 'crimson',
  calloutNonce: 0,
  reticleMode: 'idle',
  pointerLocked: false,
  hurtFlash: 0,
  parryFlash: 0,
  specials: SPECIAL_ATTACK_ORDER.map((id) => ({
    id,
    cooldownRemaining: 0,
    cooldownTotal: SPECIAL_ATTACKS[id].cooldownSec,
    canAfford: 50 >= SPECIAL_ATTACKS[id].wrathCost,
    ready: 50 >= SPECIAL_ATTACKS[id].wrathCost,
  })),
  physicsSlams: 0,
  perfectParries: 0,
  damageTakenTotal: 0,
  muted: false,
  roundTransitionText: '',
};

/**
 * Full-viewport Game Shell host component.
 * Uses an empty sibling <div ref={canvasMountRef} /> so HUD state changes never
 * remount the WebGL context or disturb physics bodies.
 */
export default function SeveranceGame() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ArenaEngine | null>(null);

  const [phase, setPhase] = useState<GamePhase>('title');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [endSnapshot, setEndSnapshot] = useState<EndRunSnapshot | null>(null);

  // Store state setters in stable refs so ArenaEngine mounts strictly once in useEffect(..., []).
  const callbacksRef = useRef({
    onHudUpdate: (snap: HudSnapshot) => setHud(snap),
    onRunEnded: (snap: EndRunSnapshot) => setEndSnapshot(snap),
    onPhaseChange: (nextPhase: GamePhase) => setPhase(nextPhase),
  });

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    // Support ?autostart=1 query parameter to launch straight into Round I gameplay.
    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';

    const engine = new ArenaEngine(
      mount,
      {
        onHudUpdate: (s) => callbacksRef.current.onHudUpdate(s),
        onRunEnded: (s) => callbacksRef.current.onRunEnded(s),
        onPhaseChange: (p) => callbacksRef.current.onPhaseChange(p),
      },
      autostart
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  /** Starts or restarts the four-round blade tournament cleanly. */
  const handleStartOrRestart = useCallback(() => {
    setEndSnapshot(null);
    engineRef.current?.startNewRun();
  }, []);

  /** Suspends active combat simulation and reveals the Pause modal. */
  const handlePause = useCallback(() => {
    engineRef.current?.pauseGame();
  }, []);

  /** Resumes suspended combat cleanly. */
  const handleResume = useCallback(() => {
    engineRef.current?.resumeGame();
  }, []);

  /** Exits back to the live-world Title showcase. */
  const handleReturnToTitle = useCallback(() => {
    setEndSnapshot(null);
    engineRef.current?.returnToTitle();
  }, []);

  /** Toggles procedural Web Audio mute state. */
  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  /** Allows clicking any HUD Special Attack slot directly in addition to Q/E/F keys. */
  const handleTriggerSpecial = useCallback((id: SpecialAttackId) => {
    engineRef.current?.triggerSpecialByUi(id);
  }, []);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0B0A0D]">
      {/* Isolated empty mount container for WebGLRenderer canvas (never receives React children) */}
      <div
        ref={canvasMountRef}
        className="fixed inset-0 w-full h-full z-0"
        aria-label="SEVERANCE 3D Arena Viewport"
      />

      {/* Active HUD rendered whenever player is in combat or viewing pause/end-state over arena */}
      {phase === 'playing' && (
        <CombatHud
          hud={hud}
          onTriggerSpecial={handleTriggerSpecial}
          onToggleMute={handleToggleMute}
          onPause={handlePause}
          onRestart={handleStartOrRestart}
        />
      )}

      {/* Animated Title Screen and Pause / Victory / Defeat modal transitions */}
      <AnimatePresence>
        {phase === 'title' && (
          <TitleOverlay
            key="title-overlay"
            bestScore={hud.bestScore}
            muted={hud.muted}
            onStart={handleStartOrRestart}
            onToggleMute={handleToggleMute}
          />
        )}

        {(phase === 'paused' || phase === 'gameover') && (
          <StatusModal
            key={`status-${phase}`}
            phase={phase}
            endSnapshot={endSnapshot}
            liveScore={hud.score}
            liveRound={hud.roundIndex + 1}
            liveTotalRounds={hud.totalRounds}
            liveParries={hud.perfectParries}
            onResume={handleResume}
            onRestart={handleStartOrRestart}
            onReturnToTitle={handleReturnToTitle}
          />
        )}
      </AnimatePresence>
    </main>
  );
}
