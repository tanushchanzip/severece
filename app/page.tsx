/**
 * File: /app/page.tsx
 * Reason: Server Component entry point rendering the full-viewport SEVERANCE
 * first-person levitating sword tournament experience without any extraneous
 * website chrome so the 3D arena commands 100% of the viewport.
 */

import SeveranceGame from '@/components/game/SeveranceGame';

/**
 * Root home page mounting the interactive client Game Shell.
 */
export default function HomePage() {
  return <SeveranceGame />;
}
