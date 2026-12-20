'use client';

/**
 * File: /components/game/StatusModal.tsx
 * Reason: Provide a single focused humanist-modernist modal card for Pause,
 * Tournament Victory, and Shattered Defeat states displaying frozen tabular-nums
 * run statistics and clear plain-language CTAs (Resume, Restart, Play Again, Title).
 */

import React from 'react';
import { motion } from 'motion/react';
import { Play, RotateCcw, Skull, Trophy } from 'lucide-react';
import type { EndRunSnapshot, GamePhase } from '@/lib/game/types';

export interface StatusModalProps {
  phase: GamePhase;
  endSnapshot: EndRunSnapshot | null;
  liveScore: number;
  liveRound: number;
  liveTotalRounds: number;
  liveParries: number;
  onResume: () => void;
  onRestart: () => void;
  onReturnToTitle: () => void;
}

/** Formats elapsed seconds cleanly into MM:SS tabular duration string. */
function formatElapsed(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Renders either the Pause menu or the Outcome-Matched Victory / Defeat modal.
 */
export default function StatusModal({
  phase,
  endSnapshot,
  liveScore,
  liveRound,
  liveTotalRounds,
  liveParries,
  onResume,
  onRestart,
  onReturnToTitle,
}: StatusModalProps) {
  if (phase !== 'paused' && phase !== 'gameover') return null;

  const isPause = phase === 'paused';
  const isVictory = phase === 'gameover' && endSnapshot?.outcome === 'victory';

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#0B0A0D]/78 p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="status-modal-heading"
    >
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-md bg-[#110F14] border border-[#F2ECE1]/20 p-7"
      >
        {/* Top structural crimson/brass accent rule (horizontal, never a thick left border) */}
        <div
          className="h-0.5 w-full mb-5"
          style={{
            backgroundColor: isPause ? '#C29B48' : isVictory ? '#C29B48' : '#C91D2A',
          }}
        />

        <div className="flex items-center justify-between gap-3 mb-2">
          <h2
            id="status-modal-heading"
            className="font-display text-4xl font-bold tracking-wide text-[#F2ECE1]"
          >
            {isPause ? 'Tournament Paused' : isVictory ? 'Ascendancy Claimed' : 'Blade Shattered'}
          </h2>
          {!isPause && (
            <span className={isVictory ? 'text-[#C29B48]' : 'text-[#C91D2A]'}>
              {isVictory ? <Trophy className="w-7 h-7" /> : <Skull className="w-7 h-7" />}
            </span>
          )}
        </div>

        <p className="text-sm text-[#9A948A] mb-6 leading-relaxed">
          {isPause
            ? 'Simulation suspended. Resume your duel or reset the Ossuary Sanctum from Round I.'
            : isVictory
              ? 'All four rival sentient blades lie severed across the Sanctum stonework.'
              : `Overwhelmed in Round ${endSnapshot?.roundReached ?? 1} against ${endSnapshot?.bossName ?? 'your rival'}. Time your Steel Guard to trigger Perfect Parries.`}
        </p>

        {/* Three tabular-nums mastery / progress stat tiles */}
        {isPause ? (
          <div className="grid grid-cols-3 gap-3 mb-7 border-y border-[#F2ECE1]/12 py-4">
            <div>
              <div className="text-[11px] font-mono uppercase text-[#9A948A]">Round</div>
              <div className="text-lg font-mono font-semibold tabular-nums text-[#F2ECE1]">
                {liveRound}/{liveTotalRounds}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-mono uppercase text-[#9A948A]">Score</div>
              <div className="text-lg font-mono font-semibold tabular-nums text-[#F2ECE1]">
                {liveScore.toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-mono uppercase text-[#9A948A]">Parries</div>
              <div className="text-lg font-mono font-semibold tabular-nums text-[#C29B48]">
                {liveParries}
              </div>
            </div>
          </div>
        ) : (
          endSnapshot && (
            <div className="grid grid-cols-3 gap-3 mb-7 border-y border-[#F2ECE1]/12 py-4">
              <div>
                <div className="text-[11px] font-mono uppercase text-[#9A948A]">
                  {isVictory ? 'Clear Time' : 'Round Reached'}
                </div>
                <div className="text-lg font-mono font-semibold tabular-nums text-[#F2ECE1]">
                  {isVictory
                    ? formatElapsed(endSnapshot.elapsedSec)
                    : `${endSnapshot.roundReached}/${endSnapshot.totalRounds}`}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-mono uppercase text-[#9A948A]">Score / Best</div>
                <div className="text-lg font-mono font-semibold tabular-nums text-[#F2ECE1]">
                  {endSnapshot.score.toLocaleString()}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-[#C29B48]">
                  Best {endSnapshot.bestScore.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-mono uppercase text-[#9A948A]">
                  {isVictory ? 'Peak Style' : 'Boss HP Left'}
                </div>
                <div className="text-lg font-mono font-semibold tabular-nums text-[#C29B48]">
                  {isVictory
                    ? `${endSnapshot.highestStyle} · ${endSnapshot.perfectParries}P`
                    : `${endSnapshot.bossHpRemainingPct}%`}
                </div>
              </div>
            </div>
          )
        )}

        {/* Primary and secondary plain-language action buttons */}
        <div className="flex flex-wrap items-center gap-3">
          {isPause ? (
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onResume();
              }}
              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 bg-[#C91D2A] text-[#F2ECE1] text-xs font-semibold uppercase tracking-[0.14em] hover:bg-[#E02433] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Resume</span>
            </button>
          ) : (
            <button
              type="button"
              data-start="true"
              onClick={(e) => {
                e.currentTarget.blur();
                onRestart();
              }}
              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 bg-[#C91D2A] text-[#F2ECE1] text-xs font-semibold uppercase tracking-[0.14em] hover:bg-[#E02433] transition-colors whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{isVictory ? 'Play Again' : 'Try Again'}</span>
            </button>
          )}

          {isPause && (
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onRestart();
              }}
              className="px-4 py-3 bg-[#1B1820] border border-[#F2ECE1]/20 text-[#F2ECE1] text-xs font-semibold uppercase tracking-[0.12em] hover:border-[#C29B48] transition-colors whitespace-nowrap cursor-pointer"
            >
              Restart
            </button>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onReturnToTitle();
            }}
            className="px-4 py-3 bg-transparent border border-[#F2ECE1]/20 text-[#D8CFC0] text-xs font-semibold uppercase tracking-[0.12em] hover:border-[#F2ECE1] hover:text-[#F2ECE1] transition-colors whitespace-nowrap cursor-pointer"
          >
            Title
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
