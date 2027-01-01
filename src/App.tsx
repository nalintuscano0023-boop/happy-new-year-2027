import { useEffect, useRef, useState } from 'react';
import { FireworkEngine } from './scene/fireworkEngine';
import { ThreeHero2027Scene } from './scene/threeHero2027';
import { ThreeStarfieldScene } from './scene/threeStarfield';
import { TIMELINE, WISH_MESSAGES } from './scene/timeline';
import { createSceneBridge, detectQualityProfile } from './scene/types';

interface StageState {
  welcomeVisible: boolean;
  heroVisible: boolean;
  haloBurst: boolean;
  titleVisible: boolean;
  dividerVisible: boolean;
  signatureVisible: boolean;
  wishIndex: number;
  exitingIndex: number | null;
}

export default function App() {
  const starCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fireworksCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const heroCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rootRef = useRef<HTMLElement | null>(null);

  const [stage, setStage] = useState<StageState>({
    welcomeVisible: false,
    heroVisible: false,
    haloBurst: false,
    titleVisible: false,
    dividerVisible: false,
    signatureVisible: false,
    wishIndex: -1,
    exitingIndex: null,
  });

  useEffect(() => {
    const starCanvas = starCanvasRef.current;
    const fireworksCanvas = fireworksCanvasRef.current;
    const heroCanvas = heroCanvasRef.current;
    if (!starCanvas || !fireworksCanvas || !heroCanvas) return;

    const bridge = createSceneBridge();
    const initialW = window.innerWidth;
    const initialH = window.innerHeight;
    let quality = detectQualityProfile(initialW, initialH);

    let starScene: ThreeStarfieldScene | null = null;
    let fireworkEngine: FireworkEngine | null = null;
    let heroScene: ThreeHero2027Scene | null = null;

    try {
      starScene = new ThreeStarfieldScene(starCanvas, bridge, quality);
    } catch {
      starScene = null;
    }

    fireworkEngine = new FireworkEngine(fireworksCanvas, bridge, quality);

    try {
      heroScene = new ThreeHero2027Scene(heroCanvas, bridge, quality);
    } catch {
      heroScene = null;
    }

    const applyResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      quality = detectQualityProfile(w, h);
      starScene?.resize(w, h, quality.dpr);
      fireworkEngine?.resize(w, h, quality);
      heroScene?.resize(w, h, quality.dpr);

      // Sync HTML typography framing directly to the projected 3D "2027" bounds
      if (rootRef.current && heroScene) {
        const bounds = heroScene.getProjectedBounds();
        rootRef.current.style.setProperty('--year-h', `${Math.round(bounds.heightPx * 1.04)}px`);
        rootRef.current.style.setProperty('--year-center-y', `${bounds.centerYPercent.toFixed(2)}%`);
      }
    };

    applyResize();
    window.addEventListener('resize', applyResize);

    // Subtle discrete timeline choreography flags (no per-frame React renders)
    let triggeredWelcome = false;
    let triggeredHero = false;
    let triggeredTitle = false;
    let triggeredSignature = false;
    let triggeredMessages = false;
    let haloBurstOffTimer: number | null = null;
    let wishInterval: number | null = null;
    let clearExitTimer: number | null = null;

    const startWishRotation = () => {
      setStage((prev) => ({ ...prev, wishIndex: 0, exitingIndex: null }));
      let current = 0;
      wishInterval = window.setInterval(() => {
        const prevIdx = current;
        current = (current + 1) % WISH_MESSAGES.length;
        setStage((prev) => ({ ...prev, wishIndex: current, exitingIndex: prevIdx }));
        if (clearExitTimer !== null) window.clearTimeout(clearExitTimer);
        clearExitTimer = window.setTimeout(() => {
          setStage((prev) => (prev.exitingIndex === prevIdx ? { ...prev, exitingIndex: null } : prev));
        }, 1250);
      }, TIMELINE.MESSAGE_DURATION_MS);
    };

    let rafId = 0;
    let startTime = performance.now();
    let lastTime = startTime;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const elapsed = (now - startTime) / 1000;
      bridge.elapsed = elapsed;

      // Smooth automatic 3D parallax sway (zero user interaction required)
      bridge.parallaxX = Math.sin(elapsed * 0.21) * 0.65 + Math.sin(elapsed * 0.083) * 0.35;
      bridge.parallaxY = Math.cos(elapsed * 0.17) * 0.55 + Math.sin(elapsed * 0.061) * 0.25;

      // Discrete stage transitions synchronized exactly with the cinematic timeline
      if (!triggeredWelcome && elapsed >= TIMELINE.WELCOME_START) {
        triggeredWelcome = true;
        setStage((prev) => ({ ...prev, welcomeVisible: true }));
      }
      if (!triggeredHero && elapsed >= TIMELINE.HERO_BURST_TIME - 0.15) {
        triggeredHero = true;
        setStage((prev) => ({ ...prev, heroVisible: true, haloBurst: true }));
        haloBurstOffTimer = window.setTimeout(() => {
          setStage((prev) => ({ ...prev, haloBurst: false }));
        }, 1350);
      }
      if (!triggeredTitle && elapsed >= TIMELINE.HAPPY_NEW_YEAR_START) {
        triggeredTitle = true;
        setStage((prev) => ({ ...prev, titleVisible: true, dividerVisible: true }));
      }
      if (!triggeredSignature && elapsed >= TIMELINE.SIGNATURE_START) {
        triggeredSignature = true;
        setStage((prev) => ({ ...prev, signatureVisible: true }));
      }
      if (!triggeredMessages && elapsed >= TIMELINE.MESSAGES_START) {
        triggeredMessages = true;
        startWishRotation();
      }

      // Render synchronized multi-layer pipeline
      starScene?.render(elapsed);
      fireworkEngine?.update(dt, elapsed);
      fireworkEngine?.render(elapsed);
      heroScene?.render(elapsed);

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', applyResize);
      if (haloBurstOffTimer !== null) window.clearTimeout(haloBurstOffTimer);
      if (wishInterval !== null) window.clearInterval(wishInterval);
      if (clearExitTimer !== null) window.clearTimeout(clearExitTimer);
      starScene?.dispose();
      fireworkEngine?.dispose();
      heroScene?.dispose();
    };
  }, []);

  return (
    <main ref={rootRef} className="experience-root" aria-label="Happy New Year 2027 Cinematic Celebration">
      {/* Layer 0: Animated deep midnight gradient sky */}
      <div className="sky-aurora" aria-hidden="true" />

      {/* Layer 1: Subtle volumetric atmospheric rays */}
      <div className="atmospheric-rays" aria-hidden="true" />

      {/* Layer 2: Three.js twinkling starfield & bokeh dust */}
      <canvas ref={starCanvasRef} className="three-stars-canvas" aria-hidden="true" />

      {/* Layer 3: Illuminated clouds, fireworks, shooting stars, light bursts, golden confetti */}
      <canvas ref={fireworksCanvasRef} className="fireworks-canvas" aria-hidden="true" />

      {/* Radiant glowing halo behind 2027 */}
      <div
        className={`hero-halo${stage.heroVisible ? ' active' : ''}${stage.haloBurst ? ' burst' : ''}`}
        aria-hidden="true"
      />

      {/* Layer 4: Three.js 3D beveled metallic golden 2027 + coalescing particle vortex */}
      <canvas ref={heroCanvasRef} className="three-hero-canvas" aria-hidden="true" />

      {/* Subtle cinema edge vignette */}
      <div className="cinema-vignette" aria-hidden="true" />

      {/* Layer 5: Foreground luxury editorial typography & rotating wishes */}
      <div className="hero-overlay">
        <div className="hero-center-stage">
          <p className={`hero-welcome${stage.welcomeVisible ? ' visible' : ''}`}>WELCOME TO</p>

          <div className="year-spacer" aria-label="2027">
            <div className={`year-sparkle-glint${stage.heroVisible ? ' visible' : ''}`} aria-hidden="true" />
          </div>

          <div className="hero-lower-stack">
            <div className={`hero-title-wrap${stage.titleVisible ? ' visible' : ''}`}>
              <h1 className="hero-title">HAPPY NEW YEAR</h1>
            </div>

            <p className={`hero-paragraph${stage.titleVisible ? ' visible' : ''}`}>
              Welcome to 2027 — a fresh chapter filled with endless possibilities, beautiful memories, bigger dreams and new opportunities. May this year bring you happiness, success and countless reasons to smile.
            </p>

            <div className={`hero-divider${stage.dividerVisible ? ' visible' : ''}`} aria-hidden="true" />

            <div className="wish-stage" aria-live="polite">
              {WISH_MESSAGES.map((msg, idx) => {
                const isActive = idx === stage.wishIndex;
                const isExiting = idx === stage.exitingIndex;
                const cls = isActive ? ' active' : isExiting ? ' exiting' : '';
                return (
                  <p key={msg} className={`wish-text${cls}`}>
                    {msg}
                  </p>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Signature footer */}
      <footer className={`signature-footer${stage.signatureVisible ? ' visible' : ''}`}>
        <span className="signature-text">A Digital Experience by Nalin Tuscano</span>
      </footer>
    </main>
  );
}
