/**
 * Exact cinematic timeline choreography:
 *   0.0 - 2.0s : Dark midnight sky, floating stars, distant horizon fireworks
 *   2.0 - 4.0s : Hero fireworks launch and explode across the sky with glowing trails
 *   4.0 - 6.0s : Golden particles gather together to reveal the massive 3D 2027
 *   6.0 - 8.0s : Spectacular golden light burst reveals HAPPY NEW YEAR
 *   8.0s+      : Continuous fireworks, sparkles, falling confetti, rotating wishes
 */
export const TIMELINE = {
  DISTANT_ONLY_END: 2.0,
  LAUNCH_RAMP_START: 2.0,
  LAUNCH_RAMP_END: 4.0,
  PARTICLE_GATHER_START: 4.0,
  PARTICLE_GATHER_END: 6.0,
  SOLID_REVEAL_START: 5.55,
  SOLID_REVEAL_END: 6.55,
  HERO_BURST_TIME: 6.05,
  WELCOME_START: 4.35,
  HAPPY_NEW_YEAR_START: 6.18,
  MESSAGES_START: 8.15,
  SIGNATURE_START: 6.8,
  CONFETTI_START: 6.1,
  /** Each wish stays visible comfortably and smoothly crossfades */
  MESSAGE_DURATION_MS: 5200,
  /** Grand finale barrage cadence after 8s */
  FINALE_FIRST_AT: 17.5,
  FINALE_INTERVAL_MIN: 20.0,
  FINALE_INTERVAL_MAX: 26.0,
} as const;

export const WISH_MESSAGES: readonly string[] = [
  'A New Year. A New Beginning.',
  '365 Days of Endless Possibilities.',
  'New Dreams. New Adventures.',
  'Dream Bigger. Shine Brighter.',
  'May 2027 Bring You Happiness and Success.',
  "Here's to Beautiful Memories.",
  "Let's Make 2027 Unforgettable!",
];

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

export function easeInOutCubic(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

export function easeOutExpo(t: number): number {
  const c = clamp01(t);
  return c === 1 ? 1 : 1 - Math.pow(2, -10 * c);
}
