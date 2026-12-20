'use client';

/**
 * File: /components/game/TitleOverlay.tsx
 * Reason: Complete anti-slop redesign of the Title Screen replacing the generic
 * translucent dark SaaS card box, multi-line lore copy, and unreadable micro-headers
 * with pure borderless Humanist-Modernist cinema-poster typography set directly over
 * the calm moonlit left negative space of the live 3D Colosseum & Vowbreaker showcase.
 * Zero CSS gradients, zero backdrop-blur, zero pills, zero emojis.
 */

import React from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Volume2, VolumeX } from 'lucide-react';

export interface TitleOverlayProps {
  bestScore: number;
  muted: boolean;
  onStart: () => void;
  onToggleMute: () => void;
}

/**
 * Pure borderless editorial Title Screen overlay anchoring a bespoke monumental SVG
 * blade-bisected serif wordmark and crisp architectural CTA over the left negative space
 * so Vowbreaker commands the right third against the darkened Colosseum stonework.
 */
export default function TitleOverlay({
  bestScore,
  muted,
  onStart,
  onToggleMute,
}: TitleOverlayProps) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between px-8 py-8 md:px-16 md:py-12"
    >
      {/* Top Row: Calm open moonlit sky on the left; single discreet audio icon toggle far right.
          Reason: Removes the previously unreadable gray micro-tagline cluttering the upper-left. */}
      <div className="flex items-start justify-end">
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleMute();
          }}
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          className="pointer-events-auto h-10 w-10 flex items-center justify-center bg-[#09080B]/70 border border-[#F2ECE1]/18 text-[#F2ECE1] hover:border-[#C91D2A] hover:text-[#C91D2A] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#C91D2A]"
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      </div>

      {/* Left-Third Pure Borderless Monumental Typography Lockup (ZERO SaaS card container).
          Reason: Setting sculpted humanist serif lettering directly against the shadowed
          moonlit Colosseum eliminates the generic floating-box AI-slop aesthetic entirely. */}
      <div className="max-w-xl pointer-events-auto my-auto pl-1 md:pl-2">
        {/* Bespoke inline SVG architectural title crest: humanist Cormorant letterforms bisected
            by a razor modernist steel axis and arterial crimson cut mark, with dark paint-order
            outline for effortless legibility over live 3D stonework. */}
        <div className="mb-4">
          <svg
            viewBox="0 0 560 132"
            className="w-full max-w-[520px] h-auto overflow-visible"
            role="img"
            aria-label="SEVERANCE"
          >
            {/* Subtle Swiss-modernist upper registration tick, label & trailing hairline */}
            {/* Reason: Trailing hairline starts at x=228 so it frames the kicker cleanly without crossing text. */}
            <line x1="2" y1="8" x2="2" y2="20" stroke="#C91D2A" strokeWidth="1.8" />
            <text
              x="14"
              y="18"
              fill="#C7BFA9"
              fontFamily="var(--font-mono), monospace"
              fontSize="10.5"
              letterSpacing="3.2"
              style={{ paintOrder: 'stroke fill', stroke: '#09080B', strokeWidth: 3 }}
            >
              I · IV — ARENA OF STEEL
            </text>
            <line x1="242" y1="14" x2="430" y2="14" stroke="#F2ECE1" strokeOpacity="0.24" strokeWidth="1" />

            {/* Primary monumental humanist display wordmark */}
            <text
              x="0"
              y="92"
              fill="#F2ECE1"
              fontFamily="var(--font-display), Georgia, serif"
              fontSize="74"
              fontWeight="600"
              letterSpacing="6.5"
              style={{ paintOrder: 'stroke fill', stroke: '#09080B', strokeWidth: 6, strokeLinejoin: 'round' }}
            >
              SEVERANCE
            </text>

            {/* Precision modernist horizontal blade incision underneath the wordmark */}
            <polygon points="2,110 294,110 318,113.5 2,113.5" fill="#C91D2A" />
            <line x1="330" y1="112" x2="532" y2="112" stroke="#C29B48" strokeOpacity="0.55" strokeWidth="1" />
            {/* Minimal sword crossguard finial anchoring the left axis */}
            <rect x="0" y="106" width="3" height="12" fill="#F2ECE1" />
          </svg>
        </div>

        {/* Restrained single-line humanist premise — calm, poised, zero multi-line SaaS paragraph */}
        <p className="text-base md:text-lg text-[#E6DFD3] font-display italic tracking-wide mb-9 [text-shadow:0_2px_14px_rgba(0,0,0,0.95)]">
          Wield yourself. Shatter four sentient blades.
        </p>

        {/* Single focused primary action trigger + quiet unboxed key/record metadata */}
        <div className="flex flex-wrap items-center gap-6">
          <button
            type="button"
            data-start="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onStart();
            }}
            className="group inline-flex items-center gap-4 px-8 py-3.5 bg-[#C91D2A] text-[#F2ECE1] text-sm font-sans font-semibold tracking-[0.16em] uppercase hover:bg-[#DC2634] active:scale-[0.99] transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F2ECE1]"
          >
            <span>Enter Arena</span>
            <ArrowRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-1" />
          </button>

          <div className="flex items-center gap-3 text-xs font-mono text-[#CFC6B8] tracking-[0.14em] uppercase tabular-nums [text-shadow:0_1px_10px_rgba(0,0,0,0.95)]">
            <span>Enter</span>
            {bestScore > 0 && (
              <>
                <span aria-hidden="true" className="text-[#F2ECE1]/30">
                  /
                </span>
                <span className="text-[#D4AF5A]">Record {bestScore.toLocaleString()}</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Safe Margin: Single crisp borderless control line with strong contrast shadow.
          Reason: High-contrast bone tint + text shadow ensures 100% legibility against dark stone. */}
      <div className="text-[11px] font-mono text-[#C8BFB0] tracking-[0.06em] [text-shadow:0_1px_10px_rgba(0,0,0,0.95)]">
        WASD Move · LMB Slash / Hold Impale · RMB Parry · Space Levitate · Shift Dash · Tab Lock · Q / E / F Arts
      </div>
    </motion.div>
  );
}
