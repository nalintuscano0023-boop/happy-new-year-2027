import * as THREE from 'three';
import type { QualityProfile, SceneBridge } from './types';

const STAR_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;
  attribute vec3 aColor;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform vec2 uParallax;

  varying vec3 vColor;
  varying float vTwinkle;

  void main() {
    vec3 pos = position;
    float depthFactor = clamp((pos.z + 60.0) / 60.0, 0.15, 1.0);
    pos.x += uParallax.x * 2.8 * depthFactor;
    pos.y += uParallax.y * 1.9 * depthFactor;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    float twinkle = 0.45 + 0.55 * sin(uTime * aSpeed + aPhase);
    float sparkle = pow(max(0.0, sin(uTime * (aSpeed * 0.47) + aPhase * 1.7)), 8.0) * 0.55;
    vTwinkle = clamp(twinkle + sparkle, 0.12, 1.25);
    vColor = aColor;

    gl_PointSize = aSize * uPixelRatio * (180.0 / max(12.0, -mvPosition.z)) * (0.85 + 0.3 * twinkle);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const STAR_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vTwinkle;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;

    float core = smoothstep(0.5, 0.0, d);
    float sharp = pow(core, 3.2);
    float halo = pow(core, 1.4) * 0.35;
    float alpha = (sharp + halo) * vTwinkle;

    vec3 finalCol = mix(vColor, vec3(1.0, 0.99, 0.95), sharp * 0.72);
    gl_FragColor = vec4(finalCol, alpha);
  }
`;

const DUST_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;
  attribute vec3 aColor;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform vec2 uParallax;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec3 pos = position;
    pos.y += mod(uTime * aSpeed + aPhase * 6.0, 46.0) - 23.0;
    pos.x += sin(uTime * 0.25 + aPhase * 4.0) * 1.4 + uParallax.x * 4.2;
    pos.y += uParallax.y * 2.8;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    float distFade = smoothstep(-58.0, -14.0, mvPosition.z) * smoothstep(-3.0, -10.0, mvPosition.z);
    float shimmer = 0.4 + 0.6 * sin(uTime * 1.6 + aPhase * 9.0);
    vAlpha = distFade * shimmer * 0.68;
    vColor = aColor;

    gl_PointSize = aSize * uPixelRatio * (120.0 / max(10.0, -mvPosition.z));
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const DUST_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    float glow = pow(smoothstep(0.5, 0.0, d), 2.1);
    gl_FragColor = vec4(vColor, glow * vAlpha);
  }
`;

/**
 * Three.js deep-space starfield and warm floating golden bokeh dust motes
 * with smooth automatic 3D parallax camera motion.
 */
export class ThreeStarfieldScene {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private starMaterial: THREE.ShaderMaterial;
  private dustMaterial: THREE.ShaderMaterial;
  private starPoints: THREE.Points;
  private dustPoints: THREE.Points;
  private bridge: SceneBridge;

  constructor(canvas: HTMLCanvasElement, bridge: SceneBridge, quality: QualityProfile) {
    this.bridge = bridge;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(quality.dpr, 1.75));
    this.renderer.setClearColor(0x000000, 0);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, 1, 0.5, 160);
    this.camera.position.set(0, 0, 12);

    // Build thousands of multi-layer twinkling stars
    const starCount = quality.starCount;
    const starPos = new Float32Array(starCount * 3);
    const starSizes = new Float32Array(starCount);
    const starPhases = new Float32Array(starCount);
    const starSpeeds = new Float32Array(starCount);
    const starColors = new Float32Array(starCount * 3);

    const starPalette = [
      new THREE.Color('#ffffff'),
      new THREE.Color('#dce8ff'),
      new THREE.Color('#fff2d2'),
      new THREE.Color('#b6d4ff'),
      new THREE.Color('#e4ccff'),
      new THREE.Color('#ffd87a'),
    ];

    for (let i = 0; i < starCount; i++) {
      const r = 10 + Math.random() * 58;
      const spreadX = 95;
      const spreadY = 62;
      starPos[i * 3] = (Math.random() - 0.5) * spreadX;
      starPos[i * 3 + 1] = (Math.random() - 0.5) * spreadY;
      starPos[i * 3 + 2] = -r;

      const isBright = Math.random() < 0.08;
      starSizes[i] = isBright ? 1.55 + Math.random() * 1.45 : 0.45 + Math.random() * 1.05;
      starPhases[i] = Math.random() * Math.PI * 2;
      starSpeeds[i] = 0.7 + Math.random() * 2.6;

      const c = starPalette[Math.floor(Math.random() * starPalette.length)];
      starColors[i * 3] = c.r;
      starColors[i * 3 + 1] = c.g;
      starColors[i * 3 + 2] = c.b;
    }

    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute('aSize', new THREE.BufferAttribute(starSizes, 1));
    starGeo.setAttribute('aPhase', new THREE.BufferAttribute(starPhases, 1));
    starGeo.setAttribute('aSpeed', new THREE.BufferAttribute(starSpeeds, 1));
    starGeo.setAttribute('aColor', new THREE.BufferAttribute(starColors, 3));

    this.starMaterial = new THREE.ShaderMaterial({
      vertexShader: STAR_VERT,
      fragmentShader: STAR_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(quality.dpr, 1.75) },
        uParallax: { value: new THREE.Vector2(0, 0) },
      },
    });

    this.starPoints = new THREE.Points(starGeo, this.starMaterial);
    this.scene.add(this.starPoints);

    // Floating warm golden bokeh dust motes
    const dustCount = quality.dustCount;
    const dustPos = new Float32Array(dustCount * 3);
    const dustSizes = new Float32Array(dustCount);
    const dustPhases = new Float32Array(dustCount);
    const dustSpeeds = new Float32Array(dustCount);
    const dustColors = new Float32Array(dustCount * 3);

    const dustPalette = [
      new THREE.Color('#ffd97a'),
      new THREE.Color('#fff1cc'),
      new THREE.Color('#f0be52'),
      new THREE.Color('#c8dcff'),
    ];

    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (Math.random() - 0.5) * 48;
      dustPos[i * 3 + 1] = (Math.random() - 0.5) * 34;
      dustPos[i * 3 + 2] = -2 - Math.random() * 42;
      dustSizes[i] = 1.6 + Math.random() * 4.2;
      dustPhases[i] = Math.random() * Math.PI * 2;
      dustSpeeds[i] = 0.25 + Math.random() * 0.72;

      const c = dustPalette[Math.random() < 0.85 ? Math.floor(Math.random() * 3) : 3];
      dustColors[i * 3] = c.r;
      dustColors[i * 3 + 1] = c.g;
      dustColors[i * 3 + 2] = c.b;
    }

    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    dustGeo.setAttribute('aSize', new THREE.BufferAttribute(dustSizes, 1));
    dustGeo.setAttribute('aPhase', new THREE.BufferAttribute(dustPhases, 1));
    dustGeo.setAttribute('aSpeed', new THREE.BufferAttribute(dustSpeeds, 1));
    dustGeo.setAttribute('aColor', new THREE.BufferAttribute(dustColors, 3));

    this.dustMaterial = new THREE.ShaderMaterial({
      vertexShader: DUST_VERT,
      fragmentShader: DUST_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(quality.dpr, 1.75) },
        uParallax: { value: new THREE.Vector2(0, 0) },
      },
    });

    this.dustPoints = new THREE.Points(dustGeo, this.dustMaterial);
    this.scene.add(this.dustPoints);
  }

  resize(width: number, height: number, dpr: number): void {
    const safeDpr = Math.min(dpr, 1.75);
    this.renderer.setPixelRatio(safeDpr);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.starMaterial.uniforms.uPixelRatio.value = safeDpr;
    this.dustMaterial.uniforms.uPixelRatio.value = safeDpr;
  }

  render(elapsed: number): void {
    this.starMaterial.uniforms.uTime.value = elapsed;
    this.dustMaterial.uniforms.uTime.value = elapsed;
    this.starMaterial.uniforms.uParallax.value.set(this.bridge.parallaxX, this.bridge.parallaxY);
    this.dustMaterial.uniforms.uParallax.value.set(this.bridge.parallaxX, this.bridge.parallaxY);

    // Extremely subtle slow celestial roll
    this.starPoints.rotation.z = elapsed * 0.008;
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.starPoints.geometry.dispose();
    this.dustPoints.geometry.dispose();
    this.starMaterial.dispose();
    this.dustMaterial.dispose();
    this.renderer.dispose();
  }
}
