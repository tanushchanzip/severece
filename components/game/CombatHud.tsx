'use client';

/**
 * File: /components/game/CombatHud.tsx
 * Reason: Ultra-clean, borderless humanist-modernist combat HUD inspired by minimalist
 * action-duel design (Sekiro / Elden Ring). Eliminates stacked dark panels, redundant
 * status text, wide multi-line skill cards, and permanent control strips so >= 92% of
 * the Colosseum arena remains completely unobstructed during live sword duels.
 */

import React from 'react';
import { Flame, Pause, Swords, Volume2, VolumeX, Zap } from 'lucide-react';
import { SPECIAL_ATTACKS, STYLE_RANKS } from '@/lib/game/combatRules';
import type { HudSnapshot, SpecialAttackId } from '@/lib/game/types';

export interface CombatHudProps {
  hud: HudSnapshot;
  onTriggerSpecial: (id: SpecialAttackId) => void;
  onToggleMute: () => void;
  onPause: () => void;
  onRestart: () => void;
}

/**
 * Compact Lucide icon mapping for the three Wrath special arts.
 * Reason: Keeps bottom ability dock whisper-clean via unmistakable silhouettes.
 */
function SpecialIcon({ id }: { id: SpecialAttackId }) {
  if (id === 'crimson_judgement') return <Flame className="w-4 h-4" />;
  if (id === 'phantom_guillotine') return <Swords className="w-4 h-4" />;
  return <Zap className="w-4 h-4" />;
}

/**
 * Minimalist full-bleed combat HUD layered transparently over the live 3D Colosseum.
 */
export default function CombatHud({
  hud,
  onTriggerSpecial,
  onToggleMute,
  onPause,
}: CombatHudProps) {
  const hpPct = Math.max(0, Math.min(100, (hud.playerHp / Math.max(1, hud.playerMaxHp)) * 100));
  const hpGhostPct = Math.max(
    hpPct,
    Math.min(100, (hud.playerGhostHp / Math.max(1, hud.playerMaxHp)) * 100)
  );
  const wrathPct = Math.max(0, Math.min(100, (hud.wrath / Math.max(1, hud.maxWrath)) * 100));
  const bossPct = Math.max(0, Math.min(100, (hud.bossHp / Math.max(1, hud.bossMaxHp)) * 100));
  const bossGhostPct = Math.max(
    bossPct,
    Math.min(100, (hud.bossGhostHp / Math.max(1, hud.bossMaxHp)) * 100)
  );

  const styleInfo =
    STYLE_RANKS.find((r) => r.letter === hud.styleLetter) || STYLE_RANKS[0];

  const criticalHp = hpPct <= 30;
  const edgeFlashOpacity = Math.min(0.6, hud.hurtFlash * 0.5 + (criticalHp ? 0.2 : 0));

  const reticleStroke =
    hud.reticleMode === 'parry' || hud.parryWindowActive
      ? '#E3B857'
      : hud.reticleMode === 'hit' || hud.reticleMode === 'telegraph'
        ? '#E02433'
        : '#F2ECE1';
  const reticleSpread =
    hud.reticleMode === 'hit' ? 5 : hud.reticleMode === 'telegraph' ? 3.5 : 0;

  return (
    <div
      className="fixed inset-0 z-10 pointer-events-none select-none overflow-hidden"
      data-testid="combat-hud"
    >
      {/* Solid perimeter inset flash on damage or Perfect Parry (zero gradients) */}
      {edgeFlashOpacity > 0.01 && (
        <div
          aria-hidden="true"
          className="fixed inset-0 pointer-events-none transition-opacity duration-100"
          style={{
            boxShadow: `inset 0 0 0 5px rgba(201, 29, 42, ${edgeFlashOpacity.toFixed(2)})`,
          }}
        />
      )}
      {hud.parryFlash > 0.02 && (
        <div
          aria-hidden="true"
          className="fixed inset-0 pointer-events-none"
          style={{
            boxShadow: `inset 0 0 0 4px rgba(227, 184, 87, ${(hud.parryFlash * 0.65).toFixed(2)})`,
          }}
        />
      )}

      {/* TOP PERIMETER: Borderless floating Vitality/Wrath (Left), Boss Bar (Center), Style & Icons (Right).
          Reason: Removing opaque black card enclosures lets the Colosseum architecture breathe cleanly. */}
      <div className="flex items-start justify-between gap-6 px-6 py-5">
        {/* TOP-LEFT: Clean floating Vitality & Wrath hairlines */}
        <div className="w-48 md:w-56">
          <div className="flex items-baseline justify-between mb-1">
            <span
              className="text-sm font-mono font-semibold tabular-nums text-[#F2ECE1]"
              style={{ textShadow: '0 1px 4px #0B0A0D' }}
              data-testid="hud-player-hp"
            >
              {hud.playerHp}
              <span className="text-[11px] text-[#D8CFC0]/70 font-normal">/{hud.playerMaxHp}</span>
            </span>
            <span
              className="text-[11px] font-mono tabular-nums text-[#E3B857]"
              style={{ textShadow: '0 1px 4px #0B0A0D' }}
              data-testid="hud-player-wrath"
            >
              {hud.wrath}%
            </span>
          </div>

          {/* Crisp crimson vitality track with trailing ghost damage bar */}
          <div className="relative h-2 w-full bg-[#0B0A0D]/75 border border-[#F2ECE1]/20 overflow-hidden mb-1.5">
            <div
              className="absolute inset-y-0 left-0 bg-[#F2ECE1]/70 transition-all duration-150"
              style={{ width: `${hpGhostPct}%` }}
            />
            <div
              className="absolute inset-y-0 left-0 bg-[#C91D2A] transition-all duration-75"
              style={{ width: `${hpPct}%` }}
            />
          </div>

          {/* Thin gold Wrath bar */}
          <div className="relative h-1 w-full bg-[#0B0A0D]/70 overflow-hidden">
            <div
              className="absolute inset-y-0 left-0 bg-[#C29B48] transition-all duration-100"
              style={{ width: `${wrathPct}%` }}
            />
          </div>

          {/* Only display kinetic state tag when actively triggered (Airborne / Parry / Guard) */}
          {(hud.parryWindowActive || hud.isAirborne || hud.isGuarding) && (
            <div
              className="mt-1.5 text-[10px] font-mono uppercase tracking-[0.2em]"
              style={{
                color: hud.parryWindowActive
                  ? '#E3B857'
                  : hud.isAirborne
                    ? '#E02433'
                    : '#F2ECE1',
                textShadow: '0 1px 4px #0B0A0D',
              }}
            >
              {hud.parryWindowActive
                ? 'Parry Window'
                : hud.isAirborne
                  ? 'Airborne · Attack to Dive'
                  : 'Guarding'}
            </div>
          )}
        </div>

        {/* TOP-CENTER: Borderless Boss Name + Single Thin Vitality Track */}
        <div className="flex-1 max-w-sm">
          <div className="flex items-baseline justify-between gap-2 mb-1">
            <div className="flex items-baseline gap-2 min-w-0">
              <span
                className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#C29B48] shrink-0"
                style={{ textShadow: '0 1px 4px #0B0A0D' }}
              >
                {hud.roundRoman}
              </span>
              <h2
                className="font-display text-2xl font-bold tracking-wide text-[#F2ECE1] truncate leading-none"
                style={{ textShadow: '0 2px 6px #0B0A0D' }}
                data-testid="hud-boss-name"
              >
                {hud.bossName}
              </h2>
            </div>

            <span
              className="text-xs font-mono tabular-nums text-[#F2ECE1]/85 shrink-0"
              style={{ textShadow: '0 1px 4px #0B0A0D' }}
              data-testid="hud-boss-hp"
            >
              {hud.bossHp}
            </span>
          </div>

          <div className="relative h-2 w-full bg-[#0B0A0D]/75 border border-[#F2ECE1]/20 overflow-hidden">
            <div
              className="absolute inset-y-0 left-0 bg-[#F2ECE1]/65 transition-all duration-150"
              style={{ width: `${bossGhostPct}%` }}
            />
            <div
              className="absolute inset-y-0 left-0 bg-[#C91D2A] transition-all duration-75"
              style={{ width: `${bossPct}%` }}
            />
          </div>

          {/* Only reveal boss tactical alert when staggered or actively telegraphing */}
          {(hud.bossStaggered || hud.bossTelegraphing) && (
            <div
              className="mt-1 text-center text-[10px] font-mono uppercase tracking-[0.22em] font-semibold"
              style={{
                color: hud.bossStaggered ? '#E3B857' : '#E02433',
                textShadow: '0 1px 4px #0B0A0D',
              }}
            >
              {hud.bossStaggered ? 'Staggered · Riposte' : 'Incoming · Parry'}
            </div>
          )}
        </div>

        {/* TOP-RIGHT: Quiet Style Letter, Score & Minimal Utility Icons */}
        <div className="flex items-start gap-4">
          <div className="text-right">
            <div className="flex items-baseline justify-end gap-1.5">
              <span
                className="font-display text-3xl font-bold leading-none"
                style={{
                  color: styleInfo.accentHex,
                  textShadow: '0 2px 6px #0B0A0D',
                }}
                data-testid="hud-style-rank"
              >
                {hud.styleLetter}
              </span>
              <span
                className="text-xs font-mono font-semibold tabular-nums text-[#F2ECE1]"
                style={{ textShadow: '0 1px 4px #0B0A0D' }}
                data-testid="hud-score"
              >
                {hud.score.toLocaleString()}
              </span>
            </div>
            {hud.comboCount > 1 && (
              <div
                className="text-[10px] font-mono uppercase tracking-[0.16em] text-[#D8CFC0]"
                style={{ textShadow: '0 1px 4px #0B0A0D' }}
              >
                {hud.comboCount} Hit
              </div>
            )}
          </div>

          {/* Quiet two-button utility pair (Restart stays cleanly inside the Pause modal) */}
          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              aria-label={hud.muted ? 'Unmute audio (M)' : 'Mute audio (M)'}
              title="Mute (M)"
              className="h-8 w-8 flex items-center justify-center bg-[#0B0A0D]/70 border border-[#F2ECE1]/18 text-[#F2ECE1] hover:border-[#C29B48] hover:text-[#C29B48] transition-colors cursor-pointer"
            >
              {hud.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              aria-label="Pause game (P)"
              title="Pause (P)"
              className="h-8 w-8 flex items-center justify-center bg-[#0B0A0D]/70 border border-[#F2ECE1]/18 text-[#F2ECE1] hover:border-[#C91D2A] hover:text-[#C91D2A] transition-colors cursor-pointer"
            >
              <Pause className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* BORDERLESS TRANSIENT ROUND TITLE OR SINGLE IMPACT CALLOUT.
          Reason: Renders only one clean typographic line (never two stacked boxes) so center
          sightlines stay completely open during combat. */}
      {(hud.roundTransitionText || hud.calloutText) && (
        <div className="fixed top-28 left-1/2 -translate-x-1/2 pointer-events-none text-center">
          {hud.roundTransitionText ? (
            <div
              className="font-display text-3xl font-bold tracking-[0.16em] text-[#F2ECE1] uppercase"
              style={{ textShadow: '0 2px 10px #0B0A0D' }}
            >
              {hud.roundTransitionText}
            </div>
          ) : (
            <div
              key={hud.calloutNonce}
              className="font-mono text-xs font-semibold tracking-[0.26em] uppercase"
              style={{
                color:
                  hud.calloutTone === 'brass'
                    ? '#E3B857'
                    : hud.calloutTone === 'crimson'
                      ? '#E02433'
                      : '#F2ECE1',
                textShadow: '0 2px 6px #0B0A0D',
              }}
            >
              {hud.calloutText}
            </div>
          )}
        </div>
      )}

      {/* WORLD-SPACE PROJECTED FLOATING DAMAGE NUMBERS (kept crisp & understated) */}
      {hud.damagePops.map((pop) => {
        const opacity = Math.max(0, Math.min(1, 1 - Math.pow(pop.ageRatio, 2.0)));
        const risePx = Math.round(pop.ageRatio * (pop.heavy ? 44 : 28));
        const color =
          pop.tone === 'crimson'
            ? '#E02433'
            : pop.tone === 'brass'
              ? '#E3B857'
              : '#F2ECE1';
        return (
          <div
            key={pop.id}
            aria-hidden="true"
            className={`fixed pointer-events-none -translate-x-1/2 -translate-y-1/2 font-display font-bold tracking-wider uppercase whitespace-nowrap ${
              pop.heavy ? 'text-xl md:text-2xl' : 'text-base md:text-lg'
            }`}
            style={{
              left: `${pop.xPct.toFixed(1)}%`,
              top: `${pop.yPct.toFixed(1)}%`,
              transform: `translate(-50%, calc(-50% - ${risePx}px))`,
              opacity,
              color,
              textShadow: '0 2px 0 #0B0A0D, 0 0 6px #0B0A0D',
            }}
          >
            {pop.label}
          </div>
        );
      })}

      {/* ARCHITECTURAL BRASS LOCK-ON RETICLE OVER LOCKED RIVAL BLADE */}
      {hud.lockOnActive && hud.lockOnScreenPos && (
        <div
          aria-hidden="true"
          data-testid="hud-lockon-brackets"
          className="fixed pointer-events-none -translate-x-1/2 -translate-y-1/2"
          style={{
            left: `${hud.lockOnScreenPos.xPct.toFixed(1)}%`,
            top: `${hud.lockOnScreenPos.yPct.toFixed(1)}%`,
          }}
        >
          <svg width="60" height="60" viewBox="0 0 60 60" className="overflow-visible">
            <path d="M 6 16 L 6 6 L 16 6" fill="none" stroke="#E3B857" strokeWidth="1.6" />
            <path d="M 44 6 L 54 6 L 54 16" fill="none" stroke="#E3B857" strokeWidth="1.6" />
            <path d="M 54 44 L 54 54 L 44 54" fill="none" stroke="#E3B857" strokeWidth="1.6" />
            <path d="M 16 54 L 6 54 L 6 44" fill="none" stroke="#E3B857" strokeWidth="1.6" />
          </svg>
        </div>
      )}

      {/* EXACT CENTER (50%, 50%) MINIMAL DIEGETIC BLADE RETICLE + SKEWER CHARGE RING */}
      <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none">
        <svg
          width="48"
          height="48"
          viewBox="0 0 48 48"
          aria-hidden="true"
          className="overflow-visible"
        >
          {hud.chargeRatio > 0.04 && (
            <circle
              cx="24"
              cy="24"
              r="19"
              fill="none"
              stroke={hud.chargeRatio >= 0.96 ? '#E02433' : '#E3B857'}
              strokeWidth="2.2"
              strokeDasharray={`${(2 * Math.PI * 19).toFixed(1)}`}
              strokeDashoffset={`${((1 - hud.chargeRatio) * 2 * Math.PI * 19).toFixed(1)}`}
              transform="rotate(-90 24 24)"
            />
          )}

          <polygon
            points={`24,${15 - reticleSpread} 26.5,24 24,${33 + reticleSpread} 21.5,24`}
            fill="none"
            stroke="#0B0A0D"
            strokeWidth="3"
          />
          <polygon
            points={`24,${15 - reticleSpread} 26.5,24 24,${33 + reticleSpread} 21.5,24`}
            fill="none"
            stroke={reticleStroke}
            strokeWidth="1.4"
          />
          <circle cx="24" cy="24" r="1.5" fill={reticleStroke} />
        </svg>
      </div>

      {/* COMPACT BOTTOM-CENTER WRATH ART DOCK (Zero multi-line text boxes, zero control-bar clutter).
          Reason: Cuts bottom HUD footprint by 75% into three crisp icon + keycap badges. */}
      <div className="fixed bottom-5 left-1/2 -translate-x-1/2 pointer-events-auto flex items-center gap-2.5">
        {hud.specials.map((slot) => {
          const spec = SPECIAL_ATTACKS[slot.id];
          const onCd = slot.cooldownRemaining > 0.05;
          const cdPct = onCd
            ? Math.min(100, (slot.cooldownRemaining / Math.max(0.1, slot.cooldownTotal)) * 100)
            : 0;

          return (
            <button
              key={slot.id}
              type="button"
              tabIndex={-1}
              disabled={!slot.ready}
              onClick={(e) => {
                e.currentTarget.blur();
                onTriggerSpecial(slot.id);
              }}
              aria-label={`${spec.name} (${spec.keyLabel}) — ${spec.wrathCost} Wrath`}
              title={`${spec.name} (${spec.roleClue}) — ${spec.wrathCost}W`}
              className={`relative w-14 h-14 flex flex-col items-center justify-center border transition-colors overflow-hidden ${
                slot.ready
                  ? 'bg-[#0B0A0D]/80 border-[#C29B48]/80 hover:border-[#E02433] text-[#F2ECE1] cursor-pointer'
                  : 'bg-[#0B0A0D]/55 border-[#F2ECE1]/14 text-[#9A948A] cursor-not-allowed'
              }`}
            >
              {onCd && (
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 bg-[#1C1921]/85 pointer-events-none"
                  style={{ height: `${cdPct}%` }}
                />
              )}
              <span className="relative z-10 text-[10px] font-mono text-[#C29B48] leading-none mb-1">
                {spec.keyLabel}
              </span>
              <span className={`relative z-10 ${slot.ready ? 'text-[#F2ECE1]' : 'text-[#9A948A]'}`}>
                <SpecialIcon id={slot.id} />
              </span>
              <span className="relative z-10 text-[9px] font-mono tabular-nums mt-0.5 text-[#D8CFC0]/80">
                {onCd ? `${slot.cooldownRemaining.toFixed(0)}s` : `${spec.wrathCost}W`}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
