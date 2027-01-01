export interface FlashPulse {
  /** Normalized screen X in [0, 1] */
  x: number;
  /** Normalized screen Y in [0, 1] (0 = top, 1 = bottom) */
  y: number;
  /** RGB values in [0, 255] */
  r: number;
  g: number;
  b: number;
  /** Current intensity in [0, 1+] */
  intensity: number;
  /** Decay speed */
  life: number;
  maxLife: number;
  /** Radius scale normalized to viewport diagonal */
  radius: number;
}

export interface BurstEvent {
  x: number;
  y: number;
  r: number;
  g: number;
  b: number;
  intensity: number;
}

export interface SceneBridge {
  /** Active sky flashes produced by fireworks and golden bursts (mutated in place for zero GC) */
  flashes: FlashPulse[];
  /** Current normalized elapsed time since launch (seconds) */
  elapsed: number;
  /** Global ambient golden burst pulse in [0, 1], peaking around 6.0-8.0s and finale crests */
  heroBurst: number;
  /** Parallax drift in [-1, 1] generated automatically by slow cinematic camera sway */
  parallaxX: number;
  parallaxY: number;
  /** Trigger an instantaneous hero golden light burst */
  triggerHeroBurst: (power?: number) => void;
  /** Callback registered by Canvas engine so timeline/finale triggers stay in sync */
  onGrandBurst?: (power: number) => void;
  /** Callback registered by Canvas engine for pushing flashes directly */
  pushFlash: (x: number, y: number, r: number, g: number, b: number, intensity: number, radius?: number, maxLife?: number) => void;
}

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export const PALETTE = {
  goldBright: { r: 255, g: 224, b: 122 } as RgbColor,
  goldRich: { r: 245, g: 185, b: 66 } as RgbColor,
  goldDeep: { r: 201, g: 138, b: 30 } as RgbColor,
  champagne: { r: 255, g: 241, b: 201 } as RgbColor,
  champagneWarm: { r: 232, g: 201, b: 135 } as RgbColor,
  silver: { r: 236, g: 243, b: 255 } as RgbColor,
  platinum: { r: 178, g: 198, b: 230 } as RgbColor,
  electricBlue: { r: 94, g: 181, b: 255 } as RgbColor,
  sapphire: { r: 54, g: 128, b: 255 } as RgbColor,
  electricPurple: { r: 186, g: 112, b: 255 } as RgbColor,
  royalViolet: { r: 140, g: 76, b: 255 } as RgbColor,
  whiteHot: { r: 255, g: 252, b: 240 } as RgbColor,
} as const;

export interface QualityProfile {
  tier: 'mobile' | 'tablet' | 'desktop';
  dpr: number;
  starCount: number;
  dustCount: number;
  heroParticleCount: number;
  maxFireworkParticles: number;
  confettiCount: number;
  cloudCount: number;
  burstScale: number;
  launchIntervalScale: number;
}

export function detectQualityProfile(width: number, height: number): QualityProfile {
  const area = width * height;
  const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;

  if (width < 640 || area < 420000) {
    return {
      tier: 'mobile',
      dpr: Math.min(rawDpr, 1.75),
      starCount: 1600,
      dustCount: 120,
      heroParticleCount: 1800,
      maxFireworkParticles: 2400,
      confettiCount: 48,
      cloudCount: 10,
      burstScale: 0.72,
      launchIntervalScale: 1.2,
    };
  }

  if (width < 1100 || area < 950000) {
    return {
      tier: 'tablet',
      dpr: Math.min(rawDpr, 2),
      starCount: 2800,
      dustCount: 210,
      heroParticleCount: 2800,
      maxFireworkParticles: 3800,
      confettiCount: 78,
      cloudCount: 14,
      burstScale: 0.88,
      launchIntervalScale: 1.0,
    };
  }

  return {
    tier: 'desktop',
    dpr: Math.min(rawDpr, 2),
    starCount: 4400,
    dustCount: 320,
    heroParticleCount: 4200,
    maxFireworkParticles: 5600,
    confettiCount: 115,
    cloudCount: 18,
    burstScale: 1.0,
    launchIntervalScale: 0.9,
  };
}

export function createSceneBridge(): SceneBridge {
  const bridge: SceneBridge = {
    flashes: [],
    elapsed: 0,
    heroBurst: 0,
    parallaxX: 0,
    parallaxY: 0,
    triggerHeroBurst(power = 1) {
      bridge.heroBurst = Math.max(bridge.heroBurst, power);
      bridge.onGrandBurst?.(power);
    },
    pushFlash(x, y, r, g, b, intensity, radius = 0.42, maxLife = 1.1) {
      if (bridge.flashes.length > 14) {
        bridge.flashes.shift();
      }
      bridge.flashes.push({
        x,
        y,
        r,
        g,
        b,
        intensity,
        life: 0,
        maxLife,
        radius,
      });
    },
  };
  return bridge;
}
