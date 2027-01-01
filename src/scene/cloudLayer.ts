import type { FlashPulse } from './types';

interface CloudPuff {
  x: number;
  y: number;
  rx: number;
  ry: number;
  speed: number;
  alpha: number;
  depth: number; // 0 = far, 1 = near
  seed: number;
  spriteIndex: number;
}

/**
 * Generates soft organic cloud textures on offscreen canvases and dynamically
 * illuminates them with active firework flash pulses for true atmospheric depth.
 */
export class CinematicCloudLayer {
  private sprites: HTMLCanvasElement[] = [];
  private puffs: CloudPuff[] = [];
  private width = 1;
  private height = 1;

  constructor(count: number) {
    this.buildSprites();
    this.seedPuffs(count);
  }

  private buildSprites(): void {
    const sizes = [256, 256, 256];
    for (let s = 0; s < sizes.length; s++) {
      const size = sizes[s];
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      const lobes = 6 + s * 2;
      for (let i = 0; i < lobes; i++) {
        const angle = (i / lobes) * Math.PI * 2 + s * 1.1;
        const dist = (0.06 + ((i * 37) % 100) / 420) * size;
        const cx = size * 0.5 + Math.cos(angle) * dist * 1.15;
        const cy = size * 0.5 + Math.sin(angle) * dist * 0.6;
        const rad = size * (0.22 + ((i * 53) % 100) / 480);

        const grad = ctx.createRadialGradient(cx, cy, rad * 0.05, cx, cy, rad);
        grad.addColorStop(0, 'rgba(130, 152, 204, 0.24)');
        grad.addColorStop(0.45, 'rgba(56, 74, 128, 0.14)');
        grad.addColorStop(0.8, 'rgba(20, 30, 62, 0.05)');
        grad.addColorStop(1, 'rgba(8, 12, 28, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      this.sprites.push(canvas);
    }
  }

  private seedPuffs(count: number): void {
    this.puffs = [];
    for (let i = 0; i < count; i++) {
      const depth = (i / Math.max(1, count - 1)) * 0.9 + 0.1;
      const bandY = i % 3 === 0 ? 0.18 + Math.random() * 0.24 : 0.42 + Math.random() * 0.46;
      this.puffs.push({
        x: Math.random() * 1.4 - 0.2,
        y: bandY,
        rx: (0.22 + Math.random() * 0.26) * (0.7 + depth * 0.5),
        ry: (0.12 + Math.random() * 0.16) * (0.7 + depth * 0.4),
        speed: (0.0035 + Math.random() * 0.005) * (0.45 + depth * 0.7),
        alpha: 0.22 + depth * 0.22,
        depth,
        seed: Math.random() * Math.PI * 2,
        spriteIndex: i % this.sprites.length,
      });
    }
  }

  resize(width: number, height: number, count: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    if (this.puffs.length !== count) {
      this.seedPuffs(count);
    }
  }

  update(dt: number): void {
    for (let i = 0; i < this.puffs.length; i++) {
      const p = this.puffs[i];
      p.x += p.speed * dt;
      if (p.x > 1.35) {
        p.x = -0.35;
      }
    }
  }

  render(
    ctx: CanvasRenderingContext2D,
    flashes: FlashPulse[],
    elapsed: number,
    parallaxX: number,
    parallaxY: number,
  ): void {
    const w = this.width;
    const h = this.height;
    const diag = Math.hypot(w, h);

    // Subtle atmospheric base haze clouds
    ctx.save();
    for (let i = 0; i < this.puffs.length; i++) {
      const p = this.puffs[i];
      const sprite = this.sprites[p.spriteIndex];
      if (!sprite) continue;

      const px = (p.x + parallaxX * 0.018 * p.depth) * w;
      const py = (p.y + Math.sin(elapsed * 0.08 + p.seed) * 0.012 + parallaxY * 0.014 * p.depth) * h;
      const drawW = p.rx * diag;
      const drawH = p.ry * diag;

      ctx.globalAlpha = p.alpha;
      ctx.drawImage(sprite, px - drawW * 0.5, py - drawH * 0.5, drawW, drawH);
    }

    // Dynamic firework illumination glowing through the clouds
    if (flashes.length > 0) {
      ctx.globalCompositeOperation = 'lighter';
      for (let f = 0; f < flashes.length; f++) {
        const fl = flashes[f];
        if (fl.intensity <= 0.01) continue;

        const fx = fl.x * w;
        const fy = fl.y * h;
        const radius = fl.radius * diag * 1.15;
        const grad = ctx.createRadialGradient(fx, fy, radius * 0.03, fx, fy, radius);
        const a = Math.min(0.32, fl.intensity * 0.28);
        grad.addColorStop(0, `rgba(${fl.r}, ${fl.g}, ${fl.b}, ${a.toFixed(3)})`);
        grad.addColorStop(0.38, `rgba(${fl.r}, ${fl.g}, ${fl.b}, ${(a * 0.42).toFixed(3)})`);
        grad.addColorStop(0.75, `rgba(${Math.round(fl.r * 0.5)}, ${Math.round(fl.g * 0.5)}, ${Math.round(fl.b * 0.65)}, ${(a * 0.1).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(0,0,0,0)');

        ctx.globalAlpha = 1;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(fx, fy, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}
