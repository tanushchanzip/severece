import type { Metadata } from 'next';
import { Cormorant_Garamond, Plus_Jakarta_Sans, IBM_Plex_Mono } from 'next/font/google';
import './globals.css'; // Global Tailwind v4 styles and typography bindings

/**
 * Display humanist serif font chosen to anchor the brutalist-humanist aesthetic
 * for tournament headers, style rank insignias, and ceremonial boss names.
 */
const cormorant = Cormorant_Garamond({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-display',
  display: 'swap',
});

/**
 * Clean modernist geometric sans-serif font used for crisp HUD labels,
 * combat prompts, and modal controls without sacrificing readability.
 */
const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

/**
 * Monospace tabular font strictly reserved for real-time combat numerals
 * (vitality, wrath, combo counts, timers, and tournament scores) to prevent jitter.
 */
const ibmMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
});

/**
 * Synchronized page and OpenGraph metadata matching metadata.json so browser tabs
 * and social embeds accurately present SEVERANCE.
 */
export const metadata: Metadata = {
  title: 'SEVERANCE — First-Person Levitating Sword Tournament',
  description:
    'First-person levitating sword hack-and-slash tournament powered by Three.js and Rapier3D physics.',
  openGraph: {
    title: 'SEVERANCE — First-Person Levitating Sword Tournament',
    description:
      'First-person levitating sword hack-and-slash tournament powered by Three.js and Rapier3D physics.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'SEVERANCE — First-Person Levitating Sword Tournament',
    description:
      'First-person levitating sword hack-and-slash tournament powered by Three.js and Rapier3D physics.',
  },
};

/**
 * Root layout applying font CSS variables and locking the viewport to a full-bleed
 * obsidian canvas shell with zero scrollbars so the 3D arena fills the screen cleanly.
 */
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${cormorant.variable} ${jakarta.variable} ${ibmMono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="bg-[#0B0A0D] text-[#F2ECE1] font-sans antialiased overflow-hidden select-none"
      >
        {children}
      </body>
    </html>
  );
}
