import type { FlashPulse, QualityProfile } from './types';

interface BuildingWindow {
  rx: number; // normalized 0..1 within building width
  ry: number; // normalized 0..1 within building height
  warm: boolean;
  alpha: number;
  flickerPhase: number;
  flickerSpeed: number;
  hasFlicker: boolean;
}

interface Building {
  /** Normalized x center [0, 1] */
  x: number;
  /** Normalized width relative to viewport width */
  w: number;
  /** Normalized height relative to viewport height */
  h: number;
  layer: 0 | 1; // 0 = far hazy, 1 = mid hero silhouette
  style: 'flat' | 'tapered' | 'spire' | 'stepped' | 'crown';
  spireH: number;
  hasBeacon: boolean;
  beaconPhase: number;
  windows: BuildingWindow[];
}

interface SkyLantern {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  depth: number; // 0 = far, 1 = closer
  swayPhase: number;
  swayFreq: number;
  flickerPhase: number;
  side: 'left' | 'right';
}

interface SearchBeam {
  originX: number; // normalized screen X
  baseAngle: number; // radians from straight up
  sweepAmp: number;
  sweepFreq: number;
  phase: number;
  spread: number;
  length: number;
  color: string;
  alpha: number;
}

interface WaterRipple {
  y: number; // 0..1 within water band
  x: number;
  len: number;
  speed: number;
  alpha: number;
  phase: number;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Cinematic waterfront scenery layer:
 * - Soft atmospheric horizon fog & sweeping luxury searchlight beams
 * - Multi-layered futuristic city skyline with glowing windows & beacons
 * - Real-time firework flash rim illumination across skyscrapers
 * - Reflective water surface with live rippled firework & city light reflections
 * - Gently rising golden sky lanterns framing the distant left & right skies
 */
export class CinematicSceneryLayer {
  private buildings: Building[] = [];
  private lanterns: SkyLantern[] = [];
  private beams: SearchBeam[] = [];
  private ripples: WaterRipple[] = [];
  private lanternGlow: HTMLCanvasElement;
  private width = 1;
  private height = 1;
  private horizonRatio = 0.805;

  constructor(quality: QualityProfile) {
    this.lanternGlow = this.createLanternGlowSprite();
    this.buildSkyline();
    this.buildBeams();
    this.buildLanterns(quality);
    this.buildRipples();
  }

  get horizonY(): number {
    return this.height * this.horizonRatio;
  }

  private createLanternGlowSprite(): HTMLCanvasElement {
    const size = 64;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      g.addColorStop(0, 'rgba(255, 240, 185, 0.95)');
      g.addColorStop(0.24, 'rgba(255, 194, 84, 0.48)');
      g.addColorStop(0.58, 'rgba(232, 134, 34, 0.14)');
      g.addColorStop(1, 'rgba(200, 96, 16, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    }
    return c;
  }

  private buildSkyline(): void {
    const rand = mulberry32(20270101);
    const list: Building[] = [];

    // Layer 0: Distant atmospheric haze towers across the entire horizon
    let x = -0.02;
    while (x < 1.04) {
      const w = 0.026 + rand() * 0.038;
      // Keep center horizon gracefully lower so foreground typography stays airy & calm
      const distFromCenter = Math.abs(x + w * 0.5 - 0.5);
      const centerDip = Math.min(1, distFromCenter / 0.34);
      const h = (0.042 + rand() * 0.072) * (0.48 + centerDip * 0.72);
      const styles: Building['style'][] = ['flat', 'stepped', 'tapered', 'crown'];
      list.push({
        x: x + w * 0.5,
        w,
        h,
        layer: 0,
        style: styles[Math.floor(rand() * styles.length)],
        spireH: rand() < 0.3 ? 0.015 + rand() * 0.032 : 0,
        hasBeacon: false,
        beaconPhase: rand() * Math.PI * 2,
        windows: [],
      });
      x += w * (0.72 + rand() * 0.35);
    }

    // Layer 1: Sculpted futuristic hero skyline with glowing windows & spires
    const heroClusters: { x: number; w: number; h: number; style: Building['style']; spireH: number; beacon?: boolean }[] = [
      // Left architectural district
      { x: 0.03, w: 0.048, h: 0.125, style: 'stepped', spireH: 0.022 },
      { x: 0.072, w: 0.034, h: 0.195, style: 'spire', spireH: 0.068, beacon: true },
      { x: 0.106, w: 0.042, h: 0.145, style: 'crown', spireH: 0.018 },
      { x: 0.145, w: 0.032, h: 0.108, style: 'tapered', spireH: 0.03 },
      { x: 0.182, w: 0.046, h: 0.168, style: 'tapered', spireH: 0.048, beacon: true },
      { x: 0.228, w: 0.038, h: 0.095, style: 'flat', spireH: 0 },
      { x: 0.268, w: 0.03, h: 0.122, style: 'stepped', spireH: 0.024 },
      { x: 0.305, w: 0.034, h: 0.072, style: 'flat', spireH: 0 },
      { x: 0.345, w: 0.028, h: 0.056, style: 'crown', spireH: 0.012 },

      // Low refined center waterfront promenade (keeps central text clean)
      { x: 0.395, w: 0.032, h: 0.044, style: 'flat', spireH: 0 },
      { x: 0.44, w: 0.026, h: 0.054, style: 'tapered', spireH: 0.014 },
      { x: 0.5, w: 0.034, h: 0.048, style: 'crown', spireH: 0.02 },
      { x: 0.558, w: 0.028, h: 0.052, style: 'stepped', spireH: 0.01 },
      { x: 0.605, w: 0.034, h: 0.042, style: 'flat', spireH: 0 },

      // Right architectural district
      { x: 0.655, w: 0.03, h: 0.064, style: 'tapered', spireH: 0.016 },
      { x: 0.692, w: 0.034, h: 0.088, style: 'flat', spireH: 0 },
      { x: 0.728, w: 0.036, h: 0.132, style: 'crown', spireH: 0.032 },
      { x: 0.768, w: 0.032, h: 0.102, style: 'flat', spireH: 0 },
      { x: 0.808, w: 0.044, h: 0.184, style: 'spire', spireH: 0.062, beacon: true },
      { x: 0.854, w: 0.038, h: 0.138, style: 'stepped', spireH: 0.026 },
      { x: 0.896, w: 0.042, h: 0.212, style: 'tapered', spireH: 0.072, beacon: true },
      { x: 0.942, w: 0.046, h: 0.15, style: 'crown', spireH: 0.028 },
      { x: 0.985, w: 0.044, h: 0.118, style: 'stepped', spireH: 0.02 },
    ];

    for (const c of heroClusters) {
      const windows: BuildingWindow[] = [];
      const cols = Math.max(3, Math.round(c.w * 170));
      const rows = Math.max(4, Math.round(c.h * 115));
      for (let r = 1; r < rows; r++) {
        const ry = r / rows;
        // Fewer lit windows near very bottom edge or peaked crown
        const skipProb = c.style === 'tapered' || c.style === 'spire' ? 0.45 + (1 - ry) * 0.22 : 0.46;
        for (let col = 1; col < cols; col++) {
          if (rand() < skipProb) continue;
          const rx = col / cols;
          // Taper margin check
          if ((c.style === 'tapered' || c.style === 'spire') && Math.abs(rx - 0.5) > 0.2 + ry * 0.3) continue;
          if (c.style === 'stepped' && ry < 0.22 && Math.abs(rx - 0.5) > 0.28) continue;

          windows.push({
            rx,
            ry,
            warm: rand() < 0.72,
            alpha: 0.24 + rand() * 0.52,
            flickerPhase: rand() * Math.PI * 2,
            flickerSpeed: 0.6 + rand() * 2.2,
            hasFlicker: rand() < 0.18,
          });
        }
      }

      list.push({
        x: c.x,
        w: c.w,
        h: c.h,
        layer: 1,
        style: c.style,
        spireH: c.spireH,
        hasBeacon: Boolean(c.beacon),
        beaconPhase: rand() * Math.PI * 2,
        windows,
      });
    }

    this.buildings = list;
  }

  private buildBeams(): void {
    this.beams = [
      {
        originX: 0.12,
        baseAngle: 0.28,
        sweepAmp: 0.22,
        sweepFreq: 0.16,
        phase: 0.4,
        spread: 0.085,
        length: 0.92,
        color: '255, 224, 146',
        alpha: 0.052,
      },
      {
        originX: 0.27,
        baseAngle: 0.18,
        sweepAmp: 0.18,
        sweepFreq: 0.12,
        phase: 2.1,
        spread: 0.068,
        length: 0.85,
        color: '132, 188, 255',
        alpha: 0.04,
      },
      {
        originX: 0.74,
        baseAngle: -0.2,
        sweepAmp: 0.2,
        sweepFreq: 0.135,
        phase: 1.2,
        spread: 0.072,
        length: 0.86,
        color: '188, 138, 255',
        alpha: 0.036,
      },
      {
        originX: 0.88,
        baseAngle: -0.26,
        sweepAmp: 0.24,
        sweepFreq: 0.15,
        phase: 3.4,
        spread: 0.088,
        length: 0.94,
        color: '255, 218, 132',
        alpha: 0.054,
      },
    ];
  }

  private buildLanterns(quality: QualityProfile): void {
    this.lanterns = [];
    const count = quality.tier === 'mobile' ? 10 : quality.tier === 'tablet' ? 16 : 22;
    for (let i = 0; i < count; i++) {
      const side: 'left' | 'right' = i % 2 === 0 ? 'left' : 'right';
      this.lanterns.push(this.createLantern(side, true));
    }
  }

  private createLantern(side: 'left' | 'right', randomY: boolean): SkyLantern {
    const depth = 0.28 + Math.random() * 0.72;
    // Keep floating lanterns strictly in the left/right sky wings outside central text
    const x = side === 'left' ? 0.03 + Math.random() * 0.26 : 0.71 + Math.random() * 0.26;
    const y = randomY ? 0.1 + Math.random() * 0.68 : 0.79 + Math.random() * 0.04;
    return {
      x,
      y,
      vx: (side === 'left' ? 1 : -1) * (0.001 + Math.random() * 0.0028) * (Math.random() < 0.45 ? -1 : 1),
      vy: -(0.0075 + Math.random() * 0.0115) * (0.6 + depth * 0.55),
      size: (3.2 + Math.random() * 4.4) * (0.55 + depth * 0.6),
      depth,
      swayPhase: Math.random() * Math.PI * 2,
      swayFreq: 0.45 + Math.random() * 0.65,
      flickerPhase: Math.random() * Math.PI * 2,
      side,
    };
  }

  private buildRipples(): void {
    this.ripples = [];
    const count = 48;
    for (let i = 0; i < count; i++) {
      const y = Math.pow(Math.random(), 0.75);
      this.ripples.push({
        y,
        x: Math.random(),
        len: 0.04 + Math.random() * 0.12 + y * 0.08,
        speed: (0.006 + Math.random() * 0.014) * (Math.random() < 0.5 ? 1 : -1),
        alpha: (0.05 + Math.random() * 0.12) * (1 - y * 0.35),
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  resize(width: number, height: number, quality: QualityProfile): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.horizonRatio = width / Math.max(1, height) < 0.75 ? 0.815 : 0.802;

    const targetLanterns = quality.tier === 'mobile' ? 10 : quality.tier === 'tablet' ? 16 : 22;
    while (this.lanterns.length < targetLanterns) {
      this.lanterns.push(this.createLantern(this.lanterns.length % 2 === 0 ? 'left' : 'right', true));
    }
    if (this.lanterns.length > targetLanterns) {
      this.lanterns.length = targetLanterns;
    }
  }

  update(dt: number, elapsed: number): void {
    for (let i = 0; i < this.lanterns.length; i++) {
      const l = this.lanterns[i];
      l.y += l.vy * dt;
      l.x += (l.vx + Math.sin(elapsed * l.swayFreq + l.swayPhase) * 0.0045) * dt;
      if (l.y < -0.05 || l.x < -0.04 || l.x > 1.04) {
        this.lanterns[i] = this.createLantern(l.side, false);
      }
    }

    for (let i = 0; i < this.ripples.length; i++) {
      const r = this.ripples[i];
      r.x += r.speed * dt;
      if (r.x > 1.15) r.x = -0.15;
      if (r.x < -0.15) r.x = 1.15;
    }
  }

  /** Draws subtle sweeping light beams and atmospheric horizon mist behind fireworks */
  renderBackdropAtmosphere(
    ctx: CanvasRenderingContext2D,
    elapsed: number,
    flashes: FlashPulse[],
  ): void {
    const w = this.width;
    const h = this.height;
    const hy = h * this.horizonRatio;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Subtle sweeping celebratory searchlight beams rising from behind the skyline
    for (let i = 0; i < this.beams.length; i++) {
      const b = this.beams[i];
      const ox = b.originX * w;
      const oy = hy + 6;
      const angle = b.baseAngle + Math.sin(elapsed * b.sweepFreq + b.phase) * b.sweepAmp;
      const len = h * b.length;
      const halfSpread = len * b.spread;

      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(angle);
      const grad = ctx.createLinearGradient(0, 0, 0, -len);
      grad.addColorStop(0, `rgba(${b.color}, ${b.alpha.toFixed(3)})`);
      grad.addColorStop(0.42, `rgba(${b.color}, ${(b.alpha * 0.45).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${b.color}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-4, 0);
      ctx.lineTo(-halfSpread, -len);
      ctx.lineTo(halfSpread, -len);
      ctx.lineTo(4, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Soft atmospheric horizon fog softly tinted by active fireworks
    let fogR = 38;
    let fogG = 56;
    let fogB = 108;
    let fogBoost = 0;
    for (let i = 0; i < flashes.length; i++) {
      const fl = flashes[i];
      if (fl.intensity <= 0.02) continue;
      const weight = Math.min(0.45, fl.intensity * 0.25);
      fogR += (fl.r - fogR) * weight;
      fogG += (fl.g - fogG) * weight;
      fogB += (fl.b - fogB) * weight;
      fogBoost += fl.intensity * 0.08;
    }

    const fogH = h * 0.26;
    const fogGrad = ctx.createLinearGradient(0, hy - fogH, 0, hy + 8);
    fogGrad.addColorStop(0, 'rgba(0,0,0,0)');
    fogGrad.addColorStop(0.55, `rgba(${Math.round(fogR)}, ${Math.round(fogG)}, ${Math.round(fogB)}, ${Math.min(0.22, 0.08 + fogBoost * 0.35).toFixed(3)})`);
    fogGrad.addColorStop(1, `rgba(${Math.round(fogR * 0.9)}, ${Math.round(fogG * 0.85)}, ${Math.round(fogB * 0.9)}, ${Math.min(0.32, 0.14 + fogBoost * 0.5).toFixed(3)})`);
    ctx.fillStyle = fogGrad;
    ctx.fillRect(0, hy - fogH, w, fogH + 8);
    ctx.restore();
  }

  /** Renders floating golden sky lanterns framing the left and right distant skies */
  renderLanterns(
    ctx: CanvasRenderingContext2D,
    elapsed: number,
    parallaxX: number,
    parallaxY: number,
  ): void {
    const w = this.width;
    const h = this.height;

    ctx.save();
    for (let i = 0; i < this.lanterns.length; i++) {
      const l = this.lanterns[i];
      const lx = (l.x + parallaxX * 0.022 * l.depth) * w;
      const ly = (l.y + parallaxY * 0.016 * l.depth) * h;
      const flicker = 0.82 + 0.18 * Math.sin(elapsed * 4.2 + l.flickerPhase);
      const glowR = l.size * 5.2;

      // Soft warm outer glow halo
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = (0.38 + l.depth * 0.34) * flicker;
      ctx.drawImage(this.lanternGlow, lx - glowR * 0.5, ly - glowR * 0.5, glowR, glowR);

      // Delicate glowing paper lantern body
      ctx.globalCompositeOperation = 'source-over';
      const bw = l.size * 0.88;
      const bh = l.size * 1.18;
      const tilt = Math.sin(elapsed * l.swayFreq + l.swayPhase) * 0.09;

      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(tilt);
      ctx.globalAlpha = (0.62 + l.depth * 0.32) * flicker;

      const bodyGrad = ctx.createLinearGradient(0, -bh * 0.5, 0, bh * 0.5);
      bodyGrad.addColorStop(0, 'rgba(255, 224, 148, 0.92)');
      bodyGrad.addColorStop(0.55, 'rgba(255, 174, 62, 0.9)');
      bodyGrad.addColorStop(1, 'rgba(214, 108, 22, 0.72)');
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.moveTo(-bw * 0.42, -bh * 0.45);
      ctx.quadraticCurveTo(-bw * 0.58, -bh * 0.05, -bw * 0.36, bh * 0.48);
      ctx.lineTo(bw * 0.36, bh * 0.48);
      ctx.quadraticCurveTo(bw * 0.58, -bh * 0.05, bw * 0.42, -bh * 0.45);
      ctx.closePath();
      ctx.fill();

      // Tiny bright flame core at base
      ctx.fillStyle = 'rgba(255, 250, 222, 0.96)';
      ctx.beginPath();
      ctx.arc(0, bh * 0.32, Math.max(0.8, l.size * 0.16), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  private traceBuildingPath(ctx: CanvasRenderingContext2D, b: Building, hy: number, ox: number): void {
    const w = this.width;
    const h = this.height;
    const bx = ox + b.x * w;
    const bw = b.w * w;
    const bh = b.h * h;
    const left = bx - bw * 0.5;
    const right = bx + bw * 0.5;
    const top = hy - bh;

    ctx.beginPath();
    ctx.moveTo(left, hy);

    if (b.style === 'tapered' || b.style === 'spire') {
      const topInset = bw * (b.style === 'spire' ? 0.36 : 0.24);
      ctx.lineTo(left + topInset * 0.3, top + bh * 0.35);
      ctx.lineTo(left + topInset, top);
      ctx.lineTo(right - topInset, top);
      ctx.lineTo(right - topInset * 0.3, top + bh * 0.35);
    } else if (b.style === 'stepped') {
      const s1 = bw * 0.18;
      const s2 = bw * 0.34;
      ctx.lineTo(left, top + bh * 0.28);
      ctx.lineTo(left + s1, top + bh * 0.28);
      ctx.lineTo(left + s1, top + bh * 0.12);
      ctx.lineTo(left + s2, top + bh * 0.12);
      ctx.lineTo(left + s2, top);
      ctx.lineTo(right - s2, top);
      ctx.lineTo(right - s2, top + bh * 0.12);
      ctx.lineTo(right - s1, top + bh * 0.12);
      ctx.lineTo(right - s1, top + bh * 0.28);
    } else if (b.style === 'crown') {
      ctx.lineTo(left, top + bh * 0.14);
      ctx.quadraticCurveTo(bx, top - bh * 0.08, right, top + bh * 0.14);
    } else {
      ctx.lineTo(left, top);
      ctx.lineTo(right, top);
    }

    ctx.lineTo(right, hy);
    ctx.closePath();
  }

  /** Renders futuristic skyline silhouettes + glowing windows + dynamic firework rim light + water reflections */
  renderSkylineAndWater(
    ctx: CanvasRenderingContext2D,
    trailCanvas: HTMLCanvasElement,
    flashes: FlashPulse[],
    elapsed: number,
    parallaxX: number,
  ): void {
    const w = this.width;
    const h = this.height;
    const hy = h * this.horizonRatio;
    const waterH = h - hy;

    // 1. Far misty skyline layer (cool slate-indigo silhouettes)
    const farShift = parallaxX * w * 0.006;
    ctx.save();
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i];
      if (b.layer !== 0) continue;
      this.traceBuildingPath(ctx, b, hy, farShift);
      ctx.fillStyle = 'rgba(11, 18, 42, 0.82)';
      ctx.fill();
      if (b.spireH > 0) {
        const bx = farShift + b.x * w;
        ctx.strokeStyle = 'rgba(42, 60, 110, 0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(bx, hy - b.h * h);
        ctx.lineTo(bx, hy - (b.h + b.spireH) * h);
        ctx.stroke();
      }
    }
    ctx.restore();

    // 2. Hero skyline silhouettes + glowing windows + dynamic firework facade lighting
    const nearShift = parallaxX * w * 0.012;
    ctx.save();
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i];
      if (b.layer !== 1) continue;

      const bx = nearShift + b.x * w;
      const bw = b.w * w;
      const bh = b.h * h;
      const top = hy - bh;

      // Compute nearest firework flash illuminating this tower
      let flashR = 0;
      let flashG = 0;
      let flashB = 0;
      let flashPower = 0;
      for (let f = 0; f < flashes.length; f++) {
        const fl = flashes[f];
        if (fl.intensity <= 0.02) continue;
        const dx = Math.abs(fl.x - b.x);
        const falloff = Math.max(0, 1 - dx / 0.48);
        const p = fl.intensity * falloff * falloff;
        if (p > 0.01) {
          flashR += fl.r * p;
          flashG += fl.g * p;
          flashB += fl.b * p;
          flashPower += p;
        }
      }

      // Base skyscraper body gradient catching sky tint
      const bodyGrad = ctx.createLinearGradient(0, top, 0, hy);
      if (flashPower > 0.04) {
        const norm = Math.min(1, flashPower);
        const rr = Math.min(160, Math.round(flashR / Math.max(0.1, flashPower)));
        const rg = Math.min(160, Math.round(flashG / Math.max(0.1, flashPower)));
        const rb = Math.min(180, Math.round(flashB / Math.max(0.1, flashPower)));
        bodyGrad.addColorStop(
          0,
          `rgba(${Math.round(6 + rr * norm * 0.34)}, ${Math.round(10 + rg * norm * 0.34)}, ${Math.round(24 + rb * norm * 0.36)}, 0.96)`,
        );
        bodyGrad.addColorStop(0.55, 'rgba(6, 10, 26, 0.97)');
        bodyGrad.addColorStop(1, 'rgba(3, 5, 14, 0.99)');
      } else {
        bodyGrad.addColorStop(0, 'rgba(9, 14, 34, 0.96)');
        bodyGrad.addColorStop(1, 'rgba(3, 5, 14, 0.99)');
      }

      this.traceBuildingPath(ctx, b, hy, nearShift);
      ctx.fillStyle = bodyGrad;
      ctx.fill();

      // Luminous firework rim highlight tracing the top & edges of illuminated towers
      if (flashPower > 0.06) {
        const edgeA = Math.min(0.65, flashPower * 0.42);
        const rr = Math.min(255, Math.round(flashR / flashPower));
        const rg = Math.min(255, Math.round(flashG / flashPower));
        const rb = Math.min(255, Math.round(flashB / flashPower));
        ctx.strokeStyle = `rgba(${rr}, ${rg}, ${rb}, ${edgeA.toFixed(3)})`;
        ctx.lineWidth = 1.1;
        ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(120, 148, 210, 0.14)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }

      // Futuristic antenna / spire
      if (b.spireH > 0) {
        const spireTop = hy - (b.h + b.spireH) * h;
        ctx.strokeStyle = flashPower > 0.08 ? 'rgba(255, 224, 152, 0.55)' : 'rgba(105, 130, 185, 0.38)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(bx, top);
        ctx.lineTo(bx, spireTop);
        ctx.stroke();

        // Soft pulsing aviation beacon at spire apex
        if (b.hasBeacon) {
          const pulse = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(elapsed * 2.1 + b.beaconPhase), 4);
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = `rgba(255, 198, 108, ${(pulse * 0.85).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(bx, spireTop, 1.8 + pulse * 1.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // Subtle glowing building windows
      const winW = Math.max(1.2, Math.min(2.6, bw * 0.055));
      const winH = Math.max(1.2, Math.min(2.2, bh * 0.018));
      for (let k = 0; k < b.windows.length; k++) {
        const win = b.windows[k];
        const flicker = win.hasFlicker
          ? 0.45 + 0.55 * Math.sin(elapsed * win.flickerSpeed + win.flickerPhase)
          : 1;
        const wx = bx - bw * 0.5 + win.rx * bw;
        const wy = top + win.ry * bh;
        ctx.fillStyle = win.warm
          ? `rgba(255, 218, 138, ${(win.alpha * flicker).toFixed(3)})`
          : `rgba(170, 212, 255, ${(win.alpha * 0.78 * flicker).toFixed(3)})`;
        ctx.fillRect(wx - winW * 0.5, wy - winH * 0.5, winW, winH);
      }
    }
    ctx.restore();

    // 3. Reflective dark midnight waterfront surface below the skyline
    ctx.save();
    const waterGrad = ctx.createLinearGradient(0, hy, 0, h);
    waterGrad.addColorStop(0, 'rgba(8, 16, 40, 0.86)');
    waterGrad.addColorStop(0.28, 'rgba(4, 9, 24, 0.92)');
    waterGrad.addColorStop(0.72, 'rgba(2, 5, 14, 0.96)');
    waterGrad.addColorStop(1, 'rgba(1, 2, 7, 0.98)');
    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, hy, w, waterH);

    // Clip to water band for rippled reflections
    ctx.beginPath();
    ctx.rect(0, hy, w, waterH);
    ctx.clip();

    // 3a. Live vertically-flipped firework trail reflections broken into shimmering wave strips
    ctx.globalCompositeOperation = 'lighter';
    const stripCount = this.width < 640 ? 14 : 22;
    const stripH = waterH / stripCount;
    for (let s = 0; s < stripCount; s++) {
      const yFrac = s / stripCount;
      const destY = hy + s * stripH;
      // Sample sky from horizon upward symmetrically into the water
      const srcY = Math.max(0, hy - (s + 1) * (hy / stripCount) * 0.82);
      const srcH = (hy / stripCount) * 0.82;
      const waveShift = Math.sin(elapsed * 2.1 + s * 0.85) * (2.5 + yFrac * 10);
      const stripAlpha = (1 - yFrac) * 0.24;

      ctx.save();
      ctx.globalAlpha = stripAlpha;
      ctx.translate(waveShift, destY + stripH);
      ctx.scale(1, -1);
      ctx.drawImage(
        trailCanvas,
        0,
        srcY * (trailCanvas.height / h),
        trailCanvas.width,
        Math.max(1, srcH * (trailCanvas.height / h)),
        -12,
        0,
        w + 24,
        stripH + 1,
      );
      ctx.restore();
    }

    // 3b. Soft glowing firework flash pools smeared across the water surface
    for (let i = 0; i < flashes.length; i++) {
      const fl = flashes[i];
      if (fl.intensity <= 0.02) continue;
      const fx = fl.x * w + Math.sin(elapsed * 2.6 + i) * 6;
      const fy = hy + Math.min(waterH * 0.72, Math.max(10, (this.horizonRatio - fl.y) * waterH * 0.85));
      const poolW = w * (0.09 + fl.radius * 0.22);
      const poolH = waterH * (0.28 + fl.radius * 0.35);

      ctx.save();
      ctx.translate(fx, fy);
      ctx.scale(1, poolH / Math.max(1, poolW));
      const g = ctx.createRadialGradient(0, 0, 2, 0, 0, poolW);
      const a = Math.min(0.26, fl.intensity * 0.2);
      g.addColorStop(0, `rgba(${fl.r}, ${fl.g}, ${fl.b}, ${a.toFixed(3)})`);
      g.addColorStop(0.55, `rgba(${fl.r}, ${fl.g}, ${fl.b}, ${(a * 0.35).toFixed(3)})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, poolW, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 3c. Mirrored golden shimmer columns from the glowing city towers
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i];
      if (b.layer !== 1 || b.windows.length < 4) continue;
      const bx = nearShift + b.x * w;
      const colW = b.w * w * 0.65;
      const colH = Math.min(waterH * 0.92, b.h * h * 0.78);
      const wave = Math.sin(elapsed * 1.6 + b.beaconPhase) * 3.5;

      const cg = ctx.createLinearGradient(0, hy, 0, hy + colH);
      cg.addColorStop(0, 'rgba(255, 212, 126, 0.14)');
      cg.addColorStop(0.45, 'rgba(255, 198, 96, 0.055)');
      cg.addColorStop(1, 'rgba(255, 190, 84, 0)');
      ctx.fillStyle = cg;
      ctx.fillRect(bx - colW * 0.5 + wave, hy, colW, colH);
    }

    // 3d. Gentle animated water ripple glints
    for (let i = 0; i < this.ripples.length; i++) {
      const r = this.ripples[i];
      const rx = r.x * w;
      const ry = hy + r.y * waterH;
      const rl = r.len * w * (0.85 + 0.15 * Math.sin(elapsed * 1.4 + r.phase));
      const shimmer = 0.55 + 0.45 * Math.sin(elapsed * 2.2 + r.phase);
      const rg = ctx.createLinearGradient(rx - rl * 0.5, ry, rx + rl * 0.5, ry);
      rg.addColorStop(0, 'rgba(255, 224, 152, 0)');
      rg.addColorStop(0.5, `rgba(255, 228, 168, ${(r.alpha * shimmer).toFixed(3)})`);
      rg.addColorStop(1, 'rgba(255, 224, 152, 0)');
      ctx.fillStyle = rg;
      ctx.fillRect(rx - rl * 0.5, ry, rl, 1.15);
    }

    ctx.restore();

    // Subtle crisp champagne-silver shoreline sheen where city meets water
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const shoreGrad = ctx.createLinearGradient(0, hy - 1, 0, hy + 3);
    shoreGrad.addColorStop(0, 'rgba(255, 228, 162, 0)');
    shoreGrad.addColorStop(0.5, 'rgba(255, 224, 148, 0.22)');
    shoreGrad.addColorStop(1, 'rgba(130, 178, 255, 0)');
    ctx.fillStyle = shoreGrad;
    ctx.fillRect(0, hy - 1, w, 4);
    ctx.restore();
  }
}
