import { CinematicCloudLayer } from './cloudLayer';
import { CinematicSceneryLayer } from './sceneryLayer';
import { TIMELINE, clamp01, easeOutCubic } from './timeline';
import {
  PALETTE,
  type QualityProfile,
  type RgbColor,
  type SceneBridge,
} from './types';

type ShellPattern =
  | 'willow'
  | 'brocade'
  | 'chrysanthemum'
  | 'peony'
  | 'palm'
  | 'crossette'
  | 'ring'
  | 'doubleRing'
  | 'glitter';

interface Rocket {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetY: number;
  color: RgbColor;
  accent: RgbColor;
  pattern: ShellPattern;
  depth: number; // 0.35 = distant, 1.0 = hero
  power: number;
  age: number;
  wobblePhase: number;
  wobbleAmp: number;
  sparkTimer: number;
  trailX: number[];
  trailY: number[];
}

interface FireParticle {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  gravity: number;
  drag: number;
  r: number;
  g: number;
  b: number;
  r2: number;
  g2: number;
  b2: number;
  alpha: number;
  strobeFreq: number;
  strobePhase: number;
  depth: number;
  ember: boolean;
  crackle: boolean;
  crackled: boolean;
  trailWidth: number;
  glowScale: number;
}

interface ShootingStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  length: number;
  color: RgbColor;
}

interface ConfettiPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  aspect: number;
  rotZ: number;
  rotZSpeed: number;
  tilt: number;
  tiltSpeed: number;
  swayPhase: number;
  swayFreq: number;
  depth: number;
  r: number;
  g: number;
  b: number;
}

interface SparkleMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
  freq: number;
  alpha: number;
  depth: number;
  color: RgbColor;
}

interface ShockwaveBurst {
  x: number;
  y: number;
  age: number;
  duration: number;
  power: number;
}

interface WaterfallSpark {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  phase: number;
  side: 'left' | 'right';
  isChampagne: boolean;
}

interface ColorTheme {
  primary: RgbColor;
  accent: RgbColor;
  name: string;
}

const COLOR_THEMES: ColorTheme[] = [
  { primary: PALETTE.goldBright, accent: PALETTE.champagne, name: 'molten-gold' },
  { primary: PALETTE.goldRich, accent: PALETTE.silver, name: 'gold-silver' },
  { primary: PALETTE.champagne, accent: PALETTE.goldBright, name: 'champagne' },
  { primary: PALETTE.electricBlue, accent: PALETTE.silver, name: 'electric-blue' },
  { primary: PALETTE.electricPurple, accent: PALETTE.champagne, name: 'royal-purple' },
  { primary: PALETTE.goldBright, accent: PALETTE.electricBlue, name: 'gold-sapphire' },
  { primary: PALETTE.silver, accent: PALETTE.electricPurple, name: 'platinum-violet' },
  { primary: PALETTE.goldRich, accent: PALETTE.electricPurple, name: 'imperial-gold' },
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pickTheme(biasGold = 0.52): ColorTheme {
  if (Math.random() < biasGold) {
    const idx = Math.floor(Math.random() * 3);
    return COLOR_THEMES[idx];
  }
  return COLOR_THEMES[Math.floor(Math.random() * COLOR_THEMES.length)];
}

/**
 * Cinema-grade HTML5 Canvas 2D VFX engine:
 * - Illuminated drifting midnight clouds
 * - Persistent motion-blur long-exposure firework ribbon buffer
 * - 9 authentic shell patterns with realistic drag, willow droop, strobe & crossettes
 * - Distant depth shells + hero rockets + choreographed grand finale barrages
 * - Shooting stars, soft lens flares, golden shockwave burst & anamorphic rays
 * - Tumbling 3D-glinting metallic golden confetti + ambient sparkles
 */
export class FireworkEngine {
  private mainCanvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private trailCanvas: HTMLCanvasElement;
  private trailCtx: CanvasRenderingContext2D;
  private cloudLayer: CinematicCloudLayer;
  private sceneryLayer: CinematicSceneryLayer;
  private bridge: SceneBridge;
  private quality: QualityProfile;

  private width = 1;
  private height = 1;
  private dpr = 1;

  private rockets: Rocket[] = [];
  private particles: FireParticle[] = [];
  private waterfallSparks: WaterfallSpark[] = [];
  private waterfallEmitTimer = 0;
  private shootingStars: ShootingStar[] = [];
  private confetti: ConfettiPiece[] = [];
  private sparkles: SparkleMote[] = [];
  private shockwaves: ShockwaveBurst[] = [];

  private nextDistantTimer = 0.15;
  private nextHeroTimer = 2.05;
  private nextShootingStarTimer = 1.6;
  private nextFinaleTime: number = TIMELINE.FINALE_FIRST_AT;
  private finaleActiveUntil = 0;
  private finaleStepTimer = 0;
  private openingBurstDone = false;
  private midIntroBurstDone = false;
  private heroRevealSalvoDone = false;

  private glowWhite: HTMLCanvasElement;
  private glowGold: HTMLCanvasElement;
  private glowBlue: HTMLCanvasElement;
  private glowPurple: HTMLCanvasElement;
  private raySprite: HTMLCanvasElement;

  constructor(
    canvas: HTMLCanvasElement,
    bridge: SceneBridge,
    quality: QualityProfile,
  ) {
    this.mainCanvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) {
      throw new Error('Could not initialize 2D context for fireworks.');
    }
    this.ctx = ctx;

    this.trailCanvas = document.createElement('canvas');
    const tCtx = this.trailCanvas.getContext('2d', { alpha: true });
    if (!tCtx) {
      throw new Error('Could not initialize offscreen trail buffer.');
    }
    this.trailCtx = tCtx;

    this.bridge = bridge;
    this.quality = quality;
    this.cloudLayer = new CinematicCloudLayer(quality.cloudCount);
    this.sceneryLayer = new CinematicSceneryLayer(quality);

    this.glowWhite = this.createGlowSprite(255, 252, 240);
    this.glowGold = this.createGlowSprite(255, 208, 92);
    this.glowBlue = this.createGlowSprite(110, 190, 255);
    this.glowPurple = this.createGlowSprite(196, 128, 255);
    this.raySprite = this.createGodRaySprite();

    this.bridge.onGrandBurst = (power) => {
      this.spawnGoldenLightBurst(0.5, 0.45, power);
    };

    this.seedSparkles();
    this.seedConfetti();

    // Immediately launch two gentle distant bursts so frame 1 is alive
    this.spawnInstantBurst(0.24, 0.34, 'peony', PALETTE.champagne, PALETTE.goldBright, 0.42, 0.55);
    this.spawnInstantBurst(0.77, 0.29, 'chrysanthemum', PALETTE.electricBlue, PALETTE.silver, 0.38, 0.5);
  }

  private createGlowSprite(r: number, g: number, b: number): HTMLCanvasElement {
    const size = 96;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      grad.addColorStop(0, `rgba(255, 255, 255, 1)`);
      grad.addColorStop(0.16, `rgba(${r}, ${g}, ${b}, 0.85)`);
      grad.addColorStop(0.42, `rgba(${r}, ${g}, ${b}, 0.28)`);
      grad.addColorStop(0.72, `rgba(${r}, ${g}, ${b}, 0.06)`);
      grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    return c;
  }

  private createGodRaySprite(): HTMLCanvasElement {
    const size = 512;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    if (ctx) {
      const cx = size / 2;
      const cy = size / 2;
      const rayCount = 24;
      for (let i = 0; i < rayCount; i++) {
        const angle = (i / rayCount) * Math.PI * 2;
        const spread = 0.025 + (i % 3) * 0.018;
        const len = size * (i % 2 === 0 ? 0.5 : 0.38);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(angle);
        const grad = ctx.createLinearGradient(0, 0, len, 0);
        grad.addColorStop(0, 'rgba(255, 244, 204, 0.42)');
        grad.addColorStop(0.32, 'rgba(255, 212, 108, 0.14)');
        grad.addColorStop(1, 'rgba(255, 190, 66, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(len, -len * spread);
        ctx.lineTo(len, len * spread);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
    return c;
  }

  private getGlowSprite(r: number, g: number, b: number): HTMLCanvasElement {
    if (b > r + 35) return this.glowBlue;
    if (b > g + 35 && r > g + 15) return this.glowPurple;
    if (r > b + 35) return this.glowGold;
    return this.glowWhite;
  }

  private seedSparkles(): void {
    this.sparkles = [];
    const count = this.quality.tier === 'mobile' ? 42 : this.quality.tier === 'tablet' ? 68 : 96;
    for (let i = 0; i < count; i++) {
      this.sparkles.push({
        x: Math.random(),
        y: Math.random(),
        vx: rand(-0.004, 0.004),
        vy: rand(-0.012, -0.003),
        size: rand(0.9, 2.5),
        phase: Math.random() * Math.PI * 2,
        freq: rand(1.1, 3.2),
        alpha: rand(0.28, 0.82),
        depth: rand(0.3, 1.0),
        color: Math.random() < 0.72 ? PALETTE.goldBright : PALETTE.champagne,
      });
    }
  }

  private seedConfetti(): void {
    this.confetti = [];
    const count = this.quality.confettiCount;
    for (let i = 0; i < count; i++) {
      this.confetti.push(this.createConfettiPiece(true));
    }
  }

  private createConfettiPiece(randomY = false): ConfettiPiece {
    const depth = rand(0.35, 1.0);
    const paletteRoll = Math.random();
    const color =
      paletteRoll < 0.56
        ? PALETTE.goldBright
        : paletteRoll < 0.82
          ? PALETTE.champagne
          : paletteRoll < 0.94
            ? PALETTE.goldRich
            : PALETTE.silver;

    return {
      x: Math.random(),
      y: randomY ? Math.random() : rand(-0.18, -0.02),
      vx: rand(-0.012, 0.012),
      vy: rand(0.026, 0.058) * (0.6 + depth * 0.65),
      size: rand(3.5, 7.2) * (0.6 + depth * 0.55),
      aspect: rand(1.6, 2.7),
      rotZ: Math.random() * Math.PI * 2,
      rotZSpeed: rand(-1.9, 1.9),
      tilt: Math.random() * Math.PI * 2,
      tiltSpeed: rand(2.2, 5.1),
      swayPhase: Math.random() * Math.PI * 2,
      swayFreq: rand(0.7, 1.6),
      depth,
      r: color.r,
      g: color.g,
      b: color.b,
    };
  }

  resize(width: number, height: number, quality: QualityProfile): void {
    this.quality = quality;
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.dpr = quality.dpr;

    this.mainCanvas.width = Math.round(this.width * this.dpr);
    this.mainCanvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Trail buffer at slightly lower DPR if mobile for silky fill rate
    const trailDpr = quality.tier === 'mobile' ? Math.min(this.dpr, 1.25) : this.dpr;
    this.trailCanvas.width = Math.round(this.width * trailDpr);
    this.trailCanvas.height = Math.round(this.height * trailDpr);
    this.trailCtx.setTransform(trailDpr, 0, 0, trailDpr, 0, 0);

    this.cloudLayer.resize(this.width, this.height, quality.cloudCount);
    this.sceneryLayer.resize(this.width, this.height, quality);

    while (this.confetti.length < quality.confettiCount) {
      this.confetti.push(this.createConfettiPiece(true));
    }
    if (this.confetti.length > quality.confettiCount) {
      this.confetti.length = quality.confettiCount;
    }
  }

  private pickPattern(isHero: boolean): ShellPattern {
    const r = Math.random();
    if (!isHero) {
      if (r < 0.35) return 'peony';
      if (r < 0.65) return 'chrysanthemum';
      if (r < 0.85) return 'willow';
      return 'glitter';
    }
    if (r < 0.22) return 'willow';
    if (r < 0.38) return 'brocade';
    if (r < 0.54) return 'chrysanthemum';
    if (r < 0.66) return 'peony';
    if (r < 0.76) return 'palm';
    if (r < 0.85) return 'doubleRing';
    if (r < 0.92) return 'ring';
    if (r < 0.97) return 'crossette';
    return 'glitter';
  }

  private launchRocket(opts: {
    startX?: number;
    targetX?: number;
    targetY?: number;
    pattern?: ShellPattern;
    theme?: ColorTheme;
    depth?: number;
    power?: number;
  } = {}): void {
    const depth = opts.depth ?? rand(0.65, 1.0);
    const isHero = depth > 0.62;
    const theme = opts.theme ?? pickTheme(isHero ? 0.54 : 0.48);
    const pattern = opts.pattern ?? this.pickPattern(isHero);
    const power = (opts.power ?? rand(0.88, 1.24)) * (0.55 + depth * 0.45) * this.quality.burstScale;

    // Keep explosions framed around the top, left, and right wings so central typography stays clean
    const startX = (opts.startX ?? rand(0.06, 0.94)) * this.width;
    const startY = this.sceneryLayer.horizonY + 14;
    let targetNx = opts.targetX ?? clamp01(startX / this.width + rand(-0.06, 0.06));
    let targetNy = opts.targetY ?? rand(isHero ? 0.1 : 0.14, isHero ? 0.34 : 0.42);
    if (!opts.targetX && targetNx > 0.28 && targetNx < 0.72) {
      // If landing in central column, place high in the upper sky band above WELCOME TO
      targetNy = rand(0.08, 0.2);
    }
    const targetX = targetNx * this.width;
    const targetY = targetNy * this.height;

    const gravity = 285;
    const riseDist = Math.max(80, startY - targetY);
    const vy = -Math.sqrt(2 * gravity * riseDist * rand(1.03, 1.09));
    const approxTime = Math.abs(vy) / gravity * 0.88;
    const vx = (targetX - startX) / Math.max(0.55, approxTime);

    this.rockets.push({
      x: startX,
      y: startY,
      vx,
      vy,
      targetY,
      color: theme.primary,
      accent: theme.accent,
      pattern,
      depth,
      power,
      age: 0,
      wobblePhase: Math.random() * Math.PI * 2,
      wobbleAmp: rand(10, 26),
      sparkTimer: 0,
      trailX: [startX],
      trailY: [startY],
    });
  }

  private spawnInstantBurst(
    nx: number,
    ny: number,
    pattern: ShellPattern,
    primary: RgbColor,
    accent: RgbColor,
    depth: number,
    power: number,
  ): void {
    this.explodeShell(nx * this.width, ny * this.height, primary, accent, pattern, depth, power * this.quality.burstScale);
  }

  private pushParticle(p: FireParticle): void {
    if (this.particles.length >= this.quality.maxFireworkParticles) {
      // Recycle oldest fading ember slot rather than growing unbounded
      if (p.ember) return;
      const dropIdx = Math.floor(Math.random() * 140);
      if (dropIdx < this.particles.length) {
        this.particles.splice(dropIdx, 1);
      }
    }
    this.particles.push(p);
  }

  private explodeShell(
    x: number,
    y: number,
    primary: RgbColor,
    accent: RgbColor,
    pattern: ShellPattern,
    depth: number,
    power: number,
  ): void {
    const scaleUnit = Math.min(this.width, this.height) * 0.24 * power;
    const nx = x / this.width;
    const ny = y / this.height;

    // Publish luminous flash to clouds & Three.js 2027 rim light
    this.bridge.pushFlash(
      nx,
      ny,
      primary.r,
      primary.g,
      primary.b,
      clamp01(0.45 + depth * 0.45) * (pattern === 'brocade' || pattern === 'willow' ? 1.15 : 0.9),
      0.34 + depth * 0.24,
      pattern === 'willow' ? 1.6 : 1.05,
    );

    const baseCount = Math.round(
      (depth < 0.55 ? 42 : pattern === 'brocade' ? 128 : pattern === 'willow' ? 112 : pattern === 'palm' ? 74 : 96) *
        (0.75 + this.quality.burstScale * 0.35),
    );

    // Hot white-gold flash core sparkles
    const coreCount = depth < 0.55 ? 6 : 14;
    for (let i = 0; i < coreCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = rand(18, 92) * power;
      this.pushParticle({
        x,
        y,
        prevX: x,
        prevY: y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0,
        maxLife: rand(0.18, 0.38),
        size: rand(2.2, 4.0) * (0.55 + depth * 0.45),
        gravity: 30,
        drag: 0.9,
        r: PALETTE.whiteHot.r,
        g: PALETTE.whiteHot.g,
        b: PALETTE.whiteHot.b,
        r2: primary.r,
        g2: primary.g,
        b2: primary.b,
        alpha: 1,
        strobeFreq: 0,
        strobePhase: 0,
        depth,
        ember: true,
        crackle: false,
        crackled: false,
        trailWidth: 1.5,
        glowScale: 5.5,
      });
    }

    if (pattern === 'ring' || pattern === 'doubleRing') {
      const tilt = rand(-0.62, 0.62);
      const yaw = rand(0, Math.PI);
      const ringStars = Math.round(baseCount * 0.62);
      const rings = pattern === 'doubleRing' ? 2 : 1;

      for (let rg = 0; rg < rings; rg++) {
        const ringColor = rg === 0 ? primary : accent;
        const speedMul = rg === 0 ? 1.18 : 0.72;
        for (let i = 0; i < ringStars; i++) {
          const theta = (i / ringStars) * Math.PI * 2 + rand(-0.03, 0.03);
          const rx = Math.cos(theta);
          const ry = Math.sin(theta) * (0.48 + Math.sin(yaw) * 0.25);
          const vx = (rx * Math.cos(tilt) - ry * Math.sin(tilt)) * scaleUnit * speedMul;
          const vy = (rx * Math.sin(tilt) + ry * Math.cos(tilt)) * scaleUnit * speedMul;

          this.pushParticle({
            x,
            y,
            prevX: x,
            prevY: y,
            vx,
            vy,
            life: 0,
            maxLife: rand(1.45, 2.25),
            size: rand(1.9, 3.1) * (0.6 + depth * 0.4),
            gravity: 78,
            drag: 0.962,
            r: PALETTE.whiteHot.r,
            g: PALETTE.whiteHot.g,
            b: PALETTE.whiteHot.b,
            r2: ringColor.r,
            g2: ringColor.g,
            b2: ringColor.b,
            alpha: 1,
            strobeFreq: rg === 1 ? rand(10, 18) : 0,
            strobePhase: Math.random() * Math.PI * 2,
            depth,
            ember: false,
            crackle: false,
            crackled: false,
            trailWidth: 1.9 * depth,
            glowScale: 4.5,
          });
        }
      }
      return;
    }

    for (let i = 0; i < baseCount; i++) {
      // Spherical distribution for authentic 3D shell expansion
      const angle = Math.random() * Math.PI * 2;
      const shellPhi = Math.acos(1 - 2 * Math.random());
      const radialFactor =
        pattern === 'willow'
          ? rand(0.55, 1.12)
          : pattern === 'palm'
            ? rand(0.85, 1.15)
            : pattern === 'brocade'
              ? i % 3 === 0
                ? rand(0.52, 0.7)
                : rand(0.9, 1.18)
              : Math.pow(Math.sin(shellPhi), 0.35) * rand(0.75, 1.08);

      let speed = scaleUnit * radialFactor;
      if (pattern === 'willow') speed *= 0.98;
      if (pattern === 'brocade') speed *= 1.12;
      if (pattern === 'palm') speed *= 1.05;
      if (pattern === 'crossette') speed *= 1.02;

      const isAccent =
        pattern === 'brocade' ? i % 3 === 0 : i % 5 === 0 || (pattern === 'glitter' && i % 2 === 0);
      const targetColor = isAccent ? accent : primary;

      const isWillow = pattern === 'willow' || pattern === 'brocade';
      const maxLife =
        pattern === 'willow'
          ? rand(2.3, 3.6)
          : pattern === 'brocade'
            ? rand(1.9, 2.95)
            : pattern === 'glitter'
              ? rand(2.0, 3.1)
              : pattern === 'palm'
                ? rand(1.6, 2.3)
                : pattern === 'crossette'
                  ? rand(1.2, 1.75)
                  : rand(1.25, 2.05);

      this.pushParticle({
        x,
        y,
        prevX: x,
        prevY: y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (pattern === 'palm' ? 28 : 0),
        life: 0,
        maxLife,
        size:
          pattern === 'palm'
            ? rand(2.6, 4.0) * depth
            : isWillow
              ? rand(1.8, 3.1) * (0.65 + depth * 0.35)
              : rand(1.5, 2.8) * (0.65 + depth * 0.35),
        gravity: isWillow ? 116 : pattern === 'palm' ? 140 : pattern === 'glitter' ? 56 : 86,
        drag: isWillow ? 0.952 : pattern === 'chrysanthemum' ? 0.966 : pattern === 'palm' ? 0.946 : 0.958,
        r: pattern === 'peony' || pattern === 'chrysanthemum' ? PALETTE.whiteHot.r : targetColor.r,
        g: pattern === 'peony' || pattern === 'chrysanthemum' ? PALETTE.whiteHot.g : targetColor.g,
        b: pattern === 'peony' || pattern === 'chrysanthemum' ? PALETTE.whiteHot.b : targetColor.b,
        r2: targetColor.r,
        g2: targetColor.g,
        b2: targetColor.b,
        alpha: 0.72 + depth * 0.28,
        strobeFreq:
          pattern === 'glitter'
            ? rand(12, 24)
            : pattern === 'brocade' && isAccent
              ? rand(10, 18)
              : pattern === 'willow' && Math.random() < 0.28
                ? rand(8, 16)
                : 0,
        strobePhase: Math.random() * Math.PI * 2,
        depth,
        ember: false,
        crackle: pattern === 'crossette' && i % 4 === 0,
        crackled: false,
        trailWidth: (pattern === 'palm' ? 3.1 : isWillow ? 2.1 : 1.75) * (0.55 + depth * 0.45),
        glowScale: pattern === 'palm' ? 5.2 : isWillow ? 4.4 : 3.9,
      });
    }
  }

  private spawnGrandFinaleWave(): void {
    const style = Math.random();
    if (style < 0.5) {
      // Symmetrical royal gold wing fan
      const wings = [
        { tx: 0.16, ty: 0.34, p: 'willow' as ShellPattern, delay: 0 },
        { tx: 0.84, ty: 0.34, p: 'willow' as ShellPattern, delay: 0 },
        { tx: 0.32, ty: 0.24, p: 'brocade' as ShellPattern, delay: 0 },
        { tx: 0.68, ty: 0.24, p: 'brocade' as ShellPattern, delay: 0 },
        { tx: 0.5, ty: 0.18, p: 'doubleRing' as ShellPattern, delay: 0 },
      ];
      for (const w of wings) {
        const theme = Math.random() < 0.68
          ? COLOR_THEMES[Math.floor(Math.random() * 3)]
          : COLOR_THEMES[Math.floor(Math.random() * COLOR_THEMES.length)];
        this.launchRocket({
          startX: w.tx + rand(-0.04, 0.04),
          targetX: w.tx,
          targetY: w.ty,
          pattern: w.p,
          theme,
          depth: rand(0.85, 1.0),
          power: rand(1.12, 1.38),
        });
      }
    } else {
      // Rapid sweeping sky barrage
      const count = 3 + Math.floor(Math.random() * 2);
      for (let i = 0; i < count; i++) {
        this.launchRocket({
          startX: rand(0.1, 0.9),
          targetX: rand(0.12, 0.88),
          targetY: rand(0.14, 0.42),
          pattern: i === 0 ? 'brocade' : this.pickPattern(true),
          theme: pickTheme(0.6),
          depth: rand(0.8, 1.0),
          power: rand(1.05, 1.32),
        });
      }
    }
  }

  private spawnGoldenLightBurst(nx: number, ny: number, power = 1): void {
    const x = nx * this.width;
    const y = ny * this.height;
    this.shockwaves.push({
      x,
      y,
      age: 0,
      duration: 2.35,
      power,
    });

    this.bridge.pushFlash(nx, ny, PALETTE.goldBright.r, PALETTE.goldBright.g, PALETTE.goldBright.b, 1.25 * power, 0.72, 1.9);

    const sparkCount = Math.round(110 * this.quality.burstScale * power);
    for (let i = 0; i < sparkCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const speed = rand(120, Math.min(this.width, this.height) * 0.72) * power;
      const col = i % 3 === 0 ? PALETTE.whiteHot : i % 2 === 0 ? PALETTE.champagne : PALETTE.goldBright;
      this.pushParticle({
        x,
        y,
        prevX: x,
        prevY: y,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed * 0.82,
        life: 0,
        maxLife: rand(0.95, 2.35),
        size: rand(1.8, 3.8),
        gravity: 68,
        drag: 0.942,
        r: PALETTE.whiteHot.r,
        g: PALETTE.whiteHot.g,
        b: PALETTE.whiteHot.b,
        r2: col.r,
        g2: col.g,
        b2: col.b,
        alpha: 1,
        strobeFreq: rand(8, 20),
        strobePhase: Math.random() * Math.PI * 2,
        depth: 1,
        ember: false,
        crackle: false,
        crackled: false,
        trailWidth: 2.2,
        glowScale: 5.4,
      });
    }
  }

  private spawnWaterfallBurst(side: 'left' | 'right'): void {
    const isMobile = this.quality.tier === 'mobile';
    const spawnCount = isMobile ? 1 : 2;
    for (let i = 0; i < spawnCount; i++) {
      const originX = side === 'left' ? rand(0.0, 0.145) : rand(0.855, 1.0);
      const px = originX * this.width;
      const py = rand(-0.02, 0.025) * this.height;
      const driftDir = side === 'left' ? 1 : -1;
      this.waterfallSparks.push({
        x: px,
        y: py,
        prevX: px,
        prevY: py,
        vx: driftDir * rand(4, 24) + rand(-8, 8),
        vy: rand(22, 62),
        life: 0,
        maxLife: rand(2.6, 5.2),
        size: rand(1.1, 2.35),
        phase: Math.random() * Math.PI * 2,
        side,
        isChampagne: Math.random() < 0.42,
      });
    }
    const cap = isMobile ? 95 : this.quality.tier === 'tablet' ? 150 : 210;
    if (this.waterfallSparks.length > cap) {
      this.waterfallSparks.splice(0, this.waterfallSparks.length - cap);
    }
  }

  private spawnShootingStar(): void {
    const startFromLeft = Math.random() < 0.6;
    const x = startFromLeft ? rand(-0.04, 0.55) * this.width : rand(0.45, 1.04) * this.width;
    const y = rand(0.02, 0.28) * this.height;
    const speed = rand(560, 920);
    const angle = startFromLeft ? rand(0.32, 0.62) : Math.PI - rand(0.32, 0.62);
    this.shootingStars.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 0,
      maxLife: rand(0.65, 1.15),
      length: rand(120, 220),
      color: Math.random() < 0.55 ? PALETTE.champagne : PALETTE.silver,
    });
  }

  private updateTimelineChoreography(t: number, dt: number): void {
    // 0-2s: Gentle distant fireworks
    this.nextDistantTimer -= dt;
    if (this.nextDistantTimer <= 0) {
      const distantRate = t < TIMELINE.DISTANT_ONLY_END ? rand(0.75, 1.25) : rand(2.2, 4.0);
      this.nextDistantTimer = distantRate * this.quality.launchIntervalScale;
      this.launchRocket({
        targetY: rand(0.18, 0.52),
        depth: rand(0.36, 0.52),
        power: rand(0.62, 0.88),
        theme: pickTheme(0.55),
      });
    }

    // 2.0s opening salvo: iconic twin launch rising up left & right
    if (t >= 2.0 && !this.openingBurstDone) {
      this.openingBurstDone = true;
      this.launchRocket({
        startX: 0.2,
        targetX: 0.22,
        targetY: 0.26,
        pattern: 'willow',
        theme: COLOR_THEMES[0],
        depth: 0.95,
        power: 1.18,
      });
      this.launchRocket({
        startX: 0.8,
        targetX: 0.78,
        targetY: 0.26,
        pattern: 'brocade',
        theme: COLOR_THEMES[1],
        depth: 0.95,
        power: 1.18,
      });
    }

    // 2.9s secondary cross-sky accents (electric blue & royal purple)
    if (t >= 2.9 && !this.midIntroBurstDone) {
      this.midIntroBurstDone = true;
      this.launchRocket({
        startX: 0.36,
        targetX: 0.34,
        targetY: 0.21,
        pattern: 'doubleRing',
        theme: COLOR_THEMES[3],
        depth: 0.9,
        power: 1.08,
      });
      this.launchRocket({
        startX: 0.64,
        targetX: 0.66,
        targetY: 0.22,
        pattern: 'chrysanthemum',
        theme: COLOR_THEMES[4],
        depth: 0.9,
        power: 1.08,
      });
    }

    // 6.05s hero golden light burst + celebratory flank willows!
    if (t >= TIMELINE.HERO_BURST_TIME && !this.heroRevealSalvoDone) {
      this.heroRevealSalvoDone = true;
      this.bridge.triggerHeroBurst(1.15);
      this.spawnInstantBurst(0.18, 0.28, 'willow', PALETTE.goldBright, PALETTE.champagne, 0.96, 1.18);
      this.spawnInstantBurst(0.82, 0.28, 'willow', PALETTE.goldBright, PALETTE.champagne, 0.96, 1.18);
      this.spawnInstantBurst(0.32, 0.19, 'brocade', PALETTE.champagne, PALETTE.silver, 0.88, 1.02);
      this.spawnInstantBurst(0.68, 0.19, 'brocade', PALETTE.electricBlue, PALETTE.silver, 0.88, 1.02);
    }

    // 2s+ continuous hero firework cadence (never stops!)
    if (t >= TIMELINE.LAUNCH_RAMP_START) {
      this.nextHeroTimer -= dt;
      if (this.nextHeroTimer <= 0) {
        const isFinale = t < this.finaleActiveUntil;
        const baseInterval = isFinale
          ? rand(0.34, 0.62)
          : t < 8
            ? rand(0.75, 1.25)
            : rand(0.62, 1.28);
        this.nextHeroTimer = baseInterval * this.quality.launchIntervalScale;

        // Keep hero bursts framing top, left, and right sky so central text stays crisp & readable
        let targetX: number;
        let targetY: number;
        const zone = Math.random();
        if (zone < 0.4) {
          targetX = rand(0.06, 0.27);
          targetY = rand(0.12, 0.38);
        } else if (zone < 0.8) {
          targetX = rand(0.73, 0.94);
          targetY = rand(0.12, 0.38);
        } else {
          targetX = rand(0.28, 0.72);
          targetY = rand(0.08, 0.18);
        }

        this.launchRocket({
          startX: clamp01(targetX + rand(-0.05, 0.05)),
          targetX,
          targetY,
          depth: rand(0.72, 1.0),
          power: isFinale ? rand(1.02, 1.32) : rand(0.84, 1.16),
          theme: pickTheme(isFinale ? 0.64 : 0.52),
        });

        // Occasional paired symmetry launch flanking both sides
        if (!isFinale && t > 8.0 && targetX < 0.3 && Math.random() < 0.32) {
          this.launchRocket({
            startX: clamp01(1 - targetX + rand(-0.04, 0.04)),
            targetX: 1 - targetX,
            targetY: rand(0.12, 0.36),
            depth: rand(0.72, 0.98),
            power: rand(0.86, 1.14),
            theme: pickTheme(0.58),
          });
        }
      }
    }

    // Grand Finale barrages every 20-26 seconds
    if (t >= this.nextFinaleTime) {
      this.finaleActiveUntil = t + 5.2;
      this.nextFinaleTime = t + rand(TIMELINE.FINALE_INTERVAL_MIN, TIMELINE.FINALE_INTERVAL_MAX);
      this.finaleStepTimer = 0;
      this.spawnGrandFinaleWave();
      this.spawnGoldenLightBurst(0.5, 0.46, 0.72);
      this.bridge.heroBurst = Math.max(this.bridge.heroBurst, 0.68);
    }

    if (t < this.finaleActiveUntil) {
      this.finaleStepTimer += dt;
      if (this.finaleStepTimer >= 2.2) {
        this.finaleStepTimer = 0;
        this.spawnGrandFinaleWave();
      }
    }

    // Shooting stars
    this.nextShootingStarTimer -= dt;
    if (this.nextShootingStarTimer <= 0) {
      this.nextShootingStarTimer = rand(3.4, 7.2);
      this.spawnShootingStar();
    }
  }

  update(dt: number, elapsed: number): void {
    const clampedDt = Math.min(dt, 0.05);
    this.updateTimelineChoreography(elapsed, clampedDt);
    this.cloudLayer.update(clampedDt);
    this.sceneryLayer.update(clampedDt, elapsed);

    // Emit gentle golden sparkler waterfall cascades from both upper corners
    this.waterfallEmitTimer += clampedDt;
    const emitStep = this.quality.tier === 'mobile' ? 0.095 : 0.055;
    if (this.waterfallEmitTimer >= emitStep) {
      this.waterfallEmitTimer = 0;
      this.spawnWaterfallBurst('left');
      this.spawnWaterfallBurst('right');
    }

    for (let i = this.waterfallSparks.length - 1; i >= 0; i--) {
      const ws = this.waterfallSparks[i];
      ws.life += clampedDt;
      if (ws.life >= ws.maxLife || ws.y > this.sceneryLayer.horizonY + 8) {
        this.waterfallSparks.splice(i, 1);
        continue;
      }
      ws.prevX = ws.x;
      ws.prevY = ws.y;
      ws.vx *= Math.pow(0.975, clampedDt * 60);
      ws.vy += 28 * clampedDt;
      const sway = Math.sin(elapsed * 1.45 + ws.phase) * 14 * clampedDt;
      ws.x += ws.vx * clampedDt + sway;
      ws.y += ws.vy * clampedDt;
    }

    // Update sky flashes
    for (let i = this.bridge.flashes.length - 1; i >= 0; i--) {
      const fl = this.bridge.flashes[i];
      fl.life += clampedDt;
      const p = fl.life / fl.maxLife;
      if (p >= 1) {
        this.bridge.flashes.splice(i, 1);
      } else {
        fl.intensity *= Math.pow(0.08, clampedDt / fl.maxLife);
      }
    }

    // Decay global hero burst pulse
    this.bridge.heroBurst *= Math.pow(0.18, clampedDt);
    if (this.bridge.heroBurst < 0.004) this.bridge.heroBurst = 0;

    // Update ascending rockets
    const rocketGravity = 285;
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.age += clampedDt;
      r.vy += rocketGravity * clampedDt;
      const wobble = Math.sin(r.age * 16 + r.wobblePhase) * r.wobbleAmp * clampedDt;
      r.x += r.vx * clampedDt + wobble;
      r.y += r.vy * clampedDt;

      r.trailX.push(r.x);
      r.trailY.push(r.y);
      if (r.trailX.length > 10) {
        r.trailX.shift();
        r.trailY.shift();
      }

      // Emit glowing gold ember sparks from rocket tail
      r.sparkTimer += clampedDt;
      if (r.sparkTimer >= 0.018) {
        r.sparkTimer = 0;
        this.pushParticle({
          x: r.x + rand(-1.5, 1.5),
          y: r.y + rand(0, 3),
          prevX: r.x,
          prevY: r.y,
          vx: -r.vx * 0.14 + rand(-18, 18),
          vy: rand(16, 48),
          life: 0,
          maxLife: rand(0.26, 0.55),
          size: rand(1.1, 2.2) * (0.55 + r.depth * 0.45),
          gravity: 50,
          drag: 0.94,
          r: PALETTE.whiteHot.r,
          g: PALETTE.whiteHot.g,
          b: PALETTE.whiteHot.b,
          r2: PALETTE.goldRich.r,
          g2: PALETTE.goldRich.g,
          b2: PALETTE.goldRich.b,
          alpha: 0.72 * r.depth,
          strobeFreq: 0,
          strobePhase: 0,
          depth: r.depth,
          ember: true,
          crackle: false,
          crackled: false,
          trailWidth: 1.1,
          glowScale: 3.1,
        });
      }

      if (r.y <= r.targetY || r.vy >= -20) {
        this.explodeShell(r.x, r.y, r.color, r.accent, r.pattern, r.depth, r.power);
        this.rockets.splice(i, 1);
      }
    }

    // Update explosion particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += clampedDt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.prevX = p.x;
      p.prevY = p.y;
      const dragFactor = Math.pow(p.drag, clampedDt * 60);
      p.vx *= dragFactor;
      p.vy *= dragFactor;
      p.vy += p.gravity * clampedDt;
      p.x += p.vx * clampedDt;
      p.y += p.vy * clampedDt;

      // Crossette mid-air crackling sub-bursts
      if (p.crackle && !p.crackled && p.life > p.maxLife * 0.56) {
        p.crackled = true;
        for (let k = 0; k < 5; k++) {
          const ang = (k / 5) * Math.PI * 2 + rand(-0.2, 0.2);
          const spd = rand(45, 95);
          this.pushParticle({
            x: p.x,
            y: p.y,
            prevX: p.x,
            prevY: p.y,
            vx: Math.cos(ang) * spd + p.vx * 0.25,
            vy: Math.sin(ang) * spd + p.vy * 0.25,
            life: 0,
            maxLife: rand(0.42, 0.72),
            size: rand(1.4, 2.2),
            gravity: 75,
            drag: 0.94,
            r: PALETTE.whiteHot.r,
            g: PALETTE.whiteHot.g,
            b: PALETTE.whiteHot.b,
            r2: p.r2,
            g2: p.g2,
            b2: p.b2,
            alpha: 0.95,
            strobeFreq: 16,
            strobePhase: Math.random() * Math.PI * 2,
            depth: p.depth,
            ember: true,
            crackle: false,
            crackled: false,
            trailWidth: 1.4,
            glowScale: 3.6,
          });
        }
      }
    }

    // Update shockwave light bursts
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.age += clampedDt;
      if (s.age >= s.duration) {
        this.shockwaves.splice(i, 1);
      }
    }

    // Update shooting stars
    for (let i = this.shootingStars.length - 1; i >= 0; i--) {
      const ss = this.shootingStars[i];
      ss.life += clampedDt;
      ss.x += ss.vx * clampedDt;
      ss.y += ss.vy * clampedDt;
      if (ss.life >= ss.maxLife) {
        this.shootingStars.splice(i, 1);
      }
    }

    // Update ambient golden sparkles
    for (let i = 0; i < this.sparkles.length; i++) {
      const sp = this.sparkles[i];
      sp.x += (sp.vx + Math.sin(elapsed * 0.45 + sp.phase) * 0.0025) * clampedDt;
      sp.y += sp.vy * clampedDt;
      if (sp.y < -0.04) {
        sp.y = 1.04;
        sp.x = Math.random();
      }
      if (sp.x < -0.04) sp.x = 1.04;
      if (sp.x > 1.04) sp.x = -0.04;
    }

    // Update falling golden confetti (fades in around the hero reveal burst!)
    const confettiActive = elapsed >= TIMELINE.CONFETTI_START - 0.5;
    if (confettiActive) {
      for (let i = 0; i < this.confetti.length; i++) {
        const c = this.confetti[i];
        c.rotZ += c.rotZSpeed * clampedDt;
        c.tilt += c.tiltSpeed * clampedDt;
        const sway = Math.sin(elapsed * c.swayFreq + c.swayPhase) * 0.024 * c.depth;
        c.x += (c.vx + sway) * clampedDt;
        c.y += c.vy * clampedDt;
        if (c.y > 1.08) {
          this.confetti[i] = this.createConfettiPiece(false);
        }
        if (c.x < -0.06) c.x = 1.06;
        if (c.x > 1.06) c.x = -0.06;
      }
    }
  }

  render(elapsed: number): void {
    const ctx = this.ctx;
    const tCtx = this.trailCtx;
    const w = this.width;
    const h = this.height;
    const px = this.bridge.parallaxX;
    const py = this.bridge.parallaxY;

    // 1. Fade previous trail frame softly (silky long-exposure ribbons, zero smudge residue)
    tCtx.save();
    tCtx.globalCompositeOperation = 'destination-out';
    tCtx.fillStyle = 'rgba(0, 0, 0, 0.16)';
    tCtx.fillRect(0, 0, w, h);
    tCtx.restore();

    // 2. Draw firework ribbons & glowing rocket tails onto persistent trail buffer
    tCtx.save();
    tCtx.globalCompositeOperation = 'lighter';
    tCtx.lineCap = 'round';

    for (let i = 0; i < this.rockets.length; i++) {
      const r = this.rockets[i];
      if (r.trailX.length >= 2) {
        tCtx.strokeStyle = `rgba(255, 228, 152, ${(0.55 * r.depth).toFixed(3)})`;
        tCtx.lineWidth = Math.max(1.2, 2.3 * r.depth);
        tCtx.beginPath();
        tCtx.moveTo(r.trailX[0], r.trailY[0]);
        for (let k = 1; k < r.trailX.length; k++) {
          tCtx.lineTo(r.trailX[k], r.trailY[k]);
        }
        tCtx.stroke();
      }
    }

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const progress = p.life / p.maxLife;
      const fade = Math.pow(1 - progress, p.ember ? 1.35 : 1.15);
      const strobe =
        p.strobeFreq > 0 ? 0.35 + 0.65 * Math.pow(Math.max(0, Math.sin(p.life * p.strobeFreq + p.strobePhase)), 2) : 1;
      const a = p.alpha * fade * strobe;
      if (a <= 0.02) continue;

      const colorT = Math.min(1, progress * 3.1);
      const cr = Math.round(lerp(p.r, p.r2, colorT));
      const cg = Math.round(lerp(p.g, p.g2, colorT));
      const cb = Math.round(lerp(p.b, p.b2, colorT));

      tCtx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, ${(a * (p.ember ? 0.55 : 0.78)).toFixed(3)})`;
      tCtx.lineWidth = Math.max(0.75, p.trailWidth * (1 - progress * 0.45));
      tCtx.beginPath();
      tCtx.moveTo(p.prevX, p.prevY);
      tCtx.lineTo(p.x, p.y);
      tCtx.stroke();
    }

    // Golden sparkler waterfall trails from upper corners
    for (let i = 0; i < this.waterfallSparks.length; i++) {
      const ws = this.waterfallSparks[i];
      const p = ws.life / ws.maxLife;
      const fade = Math.sin(Math.min(1, p * 4) * Math.PI * 0.5) * Math.pow(1 - p, 1.35);
      const twinkle = 0.55 + 0.45 * Math.sin(elapsed * 9.5 + ws.phase * 5);
      const a = fade * twinkle * 0.56;
      if (a <= 0.015) continue;
      tCtx.strokeStyle = ws.isChampagne
        ? `rgba(255, 240, 198, ${a.toFixed(3)})`
        : `rgba(255, 206, 92, ${a.toFixed(3)})`;
      tCtx.lineWidth = Math.max(0.75, ws.size * 0.85 * (1 - p * 0.35));
      tCtx.beginPath();
      tCtx.moveTo(ws.prevX, ws.prevY);
      tCtx.lineTo(ws.x, ws.y);
      tCtx.stroke();
    }
    tCtx.restore();

    // 3. Clear main canvas (transparent so deep sky + Three.js stars shine cleanly behind!)
    ctx.clearRect(0, 0, w, h);

    // 4. Illuminated slow-moving cinematic clouds
    this.cloudLayer.render(ctx, this.bridge.flashes, elapsed, px, py);

    // 4b. Subtle sweeping sky light beams & atmospheric horizon fog
    this.sceneryLayer.renderBackdropAtmosphere(ctx, elapsed, this.bridge.flashes);

    // 4c. Soft champagne glow cradling both upper sparkler waterfall corners
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const cornerR = Math.min(w, h) * 0.34;
    const leftCornerGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, cornerR);
    leftCornerGrad.addColorStop(0, 'rgba(255, 224, 140, 0.16)');
    leftCornerGrad.addColorStop(0.5, 'rgba(232, 174, 62, 0.055)');
    leftCornerGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = leftCornerGrad;
    ctx.fillRect(0, 0, cornerR, cornerR);

    const rightCornerGrad = ctx.createRadialGradient(w, 0, 0, w, 0, cornerR);
    rightCornerGrad.addColorStop(0, 'rgba(255, 224, 140, 0.16)');
    rightCornerGrad.addColorStop(0.5, 'rgba(232, 174, 62, 0.055)');
    rightCornerGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rightCornerGrad;
    ctx.fillRect(w - cornerR, 0, cornerR, cornerR);
    ctx.restore();

    // 4d. Slowly rising golden sky lanterns framing distant left & right skies
    this.sceneryLayer.renderLanterns(ctx, elapsed, px, py);

    // 5. Composite persistent firework ribbon trails with additive blend
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(this.trailCanvas, 0, 0, w, h);

    // Glowing spark heads on the cascading corner waterfalls
    for (let i = 0; i < this.waterfallSparks.length; i++) {
      const ws = this.waterfallSparks[i];
      const p = ws.life / ws.maxLife;
      const fade = Math.sin(Math.min(1, p * 4) * Math.PI * 0.5) * Math.pow(1 - p, 1.3);
      const twinkle = 0.4 + 0.6 * Math.pow(Math.max(0, Math.sin(elapsed * 8.2 + ws.phase * 7)), 2);
      const a = fade * twinkle * 0.78;
      if (a <= 0.03) continue;
      const sz = ws.size * 5.2 * (1 - p * 0.25);
      ctx.globalAlpha = a;
      ctx.drawImage(ws.isChampagne ? this.glowWhite : this.glowGold, ws.x - sz * 0.5, ws.y - sz * 0.5, sz, sz);
    }

    // 6. Shooting stars
    for (let i = 0; i < this.shootingStars.length; i++) {
      const ss = this.shootingStars[i];
      const p = ss.life / ss.maxLife;
      const alpha = Math.sin(p * Math.PI) * 0.92;
      const speed = Math.hypot(ss.vx, ss.vy) || 1;
      const tx = ss.x - (ss.vx / speed) * ss.length;
      const ty = ss.y - (ss.vy / speed) * ss.length;

      const grad = ctx.createLinearGradient(ss.x, ss.y, tx, ty);
      grad.addColorStop(0, `rgba(255, 255, 255, ${alpha.toFixed(3)})`);
      grad.addColorStop(0.28, `rgba(${ss.color.r}, ${ss.color.g}, ${ss.color.b}, ${(alpha * 0.68).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255,255,255,0)');

      ctx.strokeStyle = grad;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(ss.x, ss.y);
      ctx.lineTo(tx, ty);
      ctx.stroke();

      const headSize = 16;
      ctx.globalAlpha = alpha;
      ctx.drawImage(this.glowWhite, ss.x - headSize * 0.5, ss.y - headSize * 0.5, headSize, headSize);
    }

    // 7. Crisp additive glow heads for rockets & active firework stars
    for (let i = 0; i < this.rockets.length; i++) {
      const r = this.rockets[i];
      const gs = 26 * (0.65 + r.depth * 0.45);
      ctx.globalAlpha = 0.95 * r.depth;
      ctx.drawImage(this.glowGold, r.x - gs * 0.5, r.y - gs * 0.5, gs, gs);
      ctx.drawImage(this.glowWhite, r.x - gs * 0.25, r.y - gs * 0.25, gs * 0.5, gs * 0.5);
    }

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const progress = p.life / p.maxLife;
      const fade = Math.pow(1 - progress, p.ember ? 1.6 : 1.25);
      const strobe =
        p.strobeFreq > 0 ? 0.22 + 0.78 * Math.pow(Math.max(0, Math.sin(p.life * p.strobeFreq + p.strobePhase)), 3) : 1;
      const a = p.alpha * fade * strobe;
      if (a <= 0.035) continue;

      const sprite = this.getGlowSprite(p.r2, p.g2, p.b2);
      const sz = p.size * p.glowScale * (1 - progress * 0.3);
      ctx.globalAlpha = Math.min(1, a * 0.92);
      ctx.drawImage(sprite, p.x - sz * 0.5, p.y - sz * 0.5, sz, sz);
    }

    // 8. Soft lens flare glints at peak of bright bursts
    for (let i = 0; i < this.bridge.flashes.length; i++) {
      const fl = this.bridge.flashes[i];
      if (fl.life > 0.22) continue;
      const peak = Math.pow(1 - fl.life / 0.22, 2) * fl.intensity * 0.7;
      if (peak < 0.05) continue;
      const fx = fl.x * w;
      const fy = fl.y * h;
      const flareW = Math.min(w, h) * (0.28 + peak * 0.24);
      const grad = ctx.createLinearGradient(fx - flareW, fy, fx + flareW, fy);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.5, `rgba(${fl.r}, ${fl.g}, ${fl.b}, ${(peak * 0.55).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.globalAlpha = 1;
      ctx.fillStyle = grad;
      ctx.fillRect(fx - flareW, fy - 1.5, flareW * 2, 3);
    }

    // 9. Spectacular Hero Golden Light Burst & Shockwaves
    for (let i = 0; i < this.shockwaves.length; i++) {
      const s = this.shockwaves[i];
      const p = s.age / s.duration;
      const ease = easeOutCubic(p);
      const diag = Math.hypot(w, h);
      const fade = Math.pow(1 - p, 1.55) * s.power;

      // Rotating volumetric golden light rays
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.age * 0.14);
      const raySize = diag * (0.48 + ease * 0.65);
      ctx.globalAlpha = Math.min(0.95, fade * 0.9);
      ctx.drawImage(this.raySprite, -raySize * 0.5, -raySize * 0.5, raySize, raySize);
      ctx.restore();

      // Central golden bloom explosion
      const coreR = diag * (0.14 + ease * 0.36);
      const coreGrad = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, coreR);
      coreGrad.addColorStop(0, `rgba(255, 250, 224, ${(Math.min(1, fade * 0.85)).toFixed(3)})`);
      coreGrad.addColorStop(0.28, `rgba(255, 214, 106, ${(Math.min(0.7, fade * 0.52)).toFixed(3)})`);
      coreGrad.addColorStop(0.65, `rgba(220, 152, 42, ${(fade * 0.18).toFixed(3)})`);
      coreGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 1;
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(s.x, s.y, coreR, 0, Math.PI * 2);
      ctx.fill();

      // Expanding crisp golden shockwave ring
      const ringR = diag * (0.04 + ease * 0.56);
      ctx.strokeStyle = `rgba(255, 232, 162, ${(fade * 0.72).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.5, (1 - ease) * 14 * s.power);
      ctx.beginPath();
      ctx.arc(s.x, s.y, ringR, 0, Math.PI * 2);
      ctx.stroke();

      // Anamorphic horizontal luxury lens flare streak
      const anamW = w * (0.45 + ease * 0.75);
      const anamH = Math.max(4, (1 - p) * 26 * s.power);
      const anamGrad = ctx.createLinearGradient(s.x - anamW * 0.5, s.y, s.x + anamW * 0.5, s.y);
      anamGrad.addColorStop(0, 'rgba(255,220,120,0)');
      anamGrad.addColorStop(0.35, `rgba(255,220,120,${(fade * 0.36).toFixed(3)})`);
      anamGrad.addColorStop(0.5, `rgba(255,252,238,${(fade * 0.85).toFixed(3)})`);
      anamGrad.addColorStop(0.65, `rgba(255,220,120,${(fade * 0.36).toFixed(3)})`);
      anamGrad.addColorStop(1, 'rgba(255,220,120,0)');
      ctx.fillStyle = anamGrad;
      ctx.fillRect(s.x - anamW * 0.5, s.y - anamH * 0.5, anamW, anamH);
    }

    // 10. Floating slow-motion golden sparkles
    for (let i = 0; i < this.sparkles.length; i++) {
      const sp = this.sparkles[i];
      const twinkle = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(elapsed * sp.freq + sp.phase), 3);
      const sx = (sp.x + px * 0.03 * sp.depth) * w;
      const sy = (sp.y + py * 0.025 * sp.depth) * h;
      const sz = sp.size * (3.2 + twinkle * 2.4);
      ctx.globalAlpha = sp.alpha * twinkle;
      ctx.drawImage(this.glowGold, sx - sz * 0.5, sy - sz * 0.5, sz, sz);
    }

    ctx.restore();

    // 10b. Futuristic city skyline illuminated by fireworks + live rippled water reflections
    this.sceneryLayer.renderSkylineAndWater(
      ctx,
      this.trailCanvas,
      this.bridge.flashes,
      elapsed,
      px,
    );

    // 11. Tumbling metallic golden confetti (normal + glint highlight)
    const confettiOpacity = clamp01((elapsed - (TIMELINE.CONFETTI_START - 0.3)) / 1.8);
    if (confettiOpacity > 0.01) {
      ctx.save();
      for (let i = 0; i < this.confetti.length; i++) {
        const c = this.confetti[i];
        const cx = (c.x + px * 0.045 * c.depth) * w;
        const cy = (c.y + py * 0.03 * c.depth) * h;
        const flip = Math.cos(c.tilt);
        const absFlip = Math.abs(flip);
        const glint = absFlip < 0.26 ? (1 - absFlip / 0.26) : 0;

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(c.rotZ);
        ctx.globalAlpha = confettiOpacity * (0.45 + c.depth * 0.5);

        const rw = c.size * c.aspect;
        const rh = Math.max(1.2, c.size * Math.max(0.14, absFlip));

        const r = Math.round(lerp(c.r, 255, glint * 0.85));
        const g = Math.round(lerp(c.g, 252, glint * 0.85));
        const b = Math.round(lerp(c.b, 232, glint * 0.85));

        ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
        ctx.fillRect(-rw * 0.5, -rh * 0.5, rw, rh);
        ctx.restore();
      }
      ctx.restore();
    }
  }

  dispose(): void {
    this.rockets.length = 0;
    this.particles.length = 0;
    this.waterfallSparks.length = 0;
    this.shootingStars.length = 0;
    this.confetti.length = 0;
    this.sparkles.length = 0;
    this.shockwaves.length = 0;
  }
}
