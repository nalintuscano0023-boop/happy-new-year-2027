import * as THREE from 'three';
import {
  NUMERALS_2027,
  NUMERALS_2027_WIDTH,
  type GlyphCmd,
} from './numerals2027';
import { TIMELINE, clamp01, easeInOutCubic, easeOutCubic, smoothstep } from './timeline';
import type { QualityProfile, SceneBridge } from './types';

function splitSubpaths(cmds: GlyphCmd[]): GlyphCmd[][] {
  const paths: GlyphCmd[][] = [];
  let current: GlyphCmd[] = [];
  for (const cmd of cmds) {
    if (cmd.t === 'M' && current.length > 0) {
      paths.push(current);
      current = [];
    }
    current.push(cmd);
    if (cmd.t === 'Z') {
      paths.push(current);
      current = [];
    }
  }
  if (current.length > 0) paths.push(current);
  return paths;
}

function buildThreePath(cmds: GlyphCmd[]): THREE.Path {
  const path = new THREE.Path();
  for (const c of cmds) {
    if (c.t === 'M') path.moveTo(c.x, c.y);
    else if (c.t === 'L') path.lineTo(c.x, c.y);
    else if (c.t === 'Q') path.quadraticCurveTo(c.x1, c.y1, c.x, c.y);
    else if (c.t === 'C') path.bezierCurveTo(c.x1, c.y1, c.x2, c.y2, c.x, c.y);
    else if (c.t === 'Z') path.closePath();
  }
  return path;
}

function polygonAreaAbs(pts: THREE.Vector2[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    a += p1.x * p2.y - p2.x * p1.y;
  }
  return Math.abs(a) * 0.5;
}

function pointInPolygon(pt: THREE.Vector2, poly: THREE.Vector2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function buildGlyphShapes(cmds: GlyphCmd[]): THREE.Shape[] {
  const subpaths = splitSubpaths(cmds);
  const items = subpaths.map((sp) => {
    const p = buildThreePath(sp);
    const pts = p.getPoints(24);
    const area = polygonAreaAbs(pts);
    return { sp, pts, area };
  });

  // Largest contours first so outer shells classify before inner counters (e.g. '0')
  items.sort((a, b) => b.area - a.area);

  const shapes: { shape: THREE.Shape; pts: THREE.Vector2[]; depth: number }[] = [];
  for (const item of items) {
    if (item.pts.length < 3 || item.area < 1e-4) continue;
    const testPt = item.pts[0];
    let containingIndex = -1;
    let nestingDepth = 0;
    for (let i = 0; i < shapes.length; i++) {
      if (pointInPolygon(testPt, shapes[i].pts)) {
        nestingDepth++;
        containingIndex = i;
      }
    }
    if (nestingDepth % 2 === 1 && containingIndex >= 0) {
      shapes[containingIndex].shape.holes.push(buildThreePath(item.sp));
    } else {
      const shape = new THREE.Shape();
      for (const c of item.sp) {
        if (c.t === 'M') shape.moveTo(c.x, c.y);
        else if (c.t === 'L') shape.lineTo(c.x, c.y);
        else if (c.t === 'Q') shape.quadraticCurveTo(c.x1, c.y1, c.x, c.y);
        else if (c.t === 'C') shape.bezierCurveTo(c.x1, c.y1, c.x2, c.y2, c.x, c.y);
        else if (c.t === 'Z') shape.closePath();
      }
      shapes.push({ shape, pts: item.pts, depth: nestingDepth });
    }
  }
  return shapes.map((s) => s.shape);
}

/**
 * Generates an area-weighted array of 3D surface points on the extruded glyphs
 * so the 4-6s golden particle vortex coalesces precisely into the 2027 geometry.
 */
function sampleGlyphSurface(
  geometries: THREE.BufferGeometry[],
  sampleCount: number,
): Float32Array {
  const triMeta: { geo: THREE.BufferGeometry; pos: THREE.BufferAttribute; a: number; b: number; c: number; cumArea: number }[] = [];
  let totalArea = 0;
  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const vc = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();

  for (const geo of geometries) {
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const index = geo.getIndex();
    const triCount = index ? index.count / 3 : pos.count / 3;
    for (let t = 0; t < triCount; t++) {
      const a = index ? index.getX(t * 3) : t * 3;
      const b = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const c = index ? index.getX(t * 3 + 2) : t * 3 + 2;
      va.fromBufferAttribute(pos, a);
      vb.fromBufferAttribute(pos, b);
      vc.fromBufferAttribute(pos, c);
      ab.subVectors(vb, va);
      ac.subVectors(vc, va);
      const area = ab.cross(ac).length() * 0.5;
      if (area <= 1e-6) continue;
      // Slightly emphasize the front beveled silhouette so numerals read razor-sharp during gather
      const frontBoost = va.z > 0.02 || vb.z > 0.02 || vc.z > 0.02 ? 2.6 : 0.7;
      totalArea += area * frontBoost;
      triMeta.push({ geo, pos, a, b, c, cumArea: totalArea });
    }
  }

  const out = new Float32Array(sampleCount * 3);
  for (let i = 0; i < sampleCount; i++) {
    const pick = Math.random() * totalArea;
    let lo = 0;
    let hi = triMeta.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (triMeta[mid].cumArea < pick) lo = mid + 1;
      else hi = mid;
    }
    const tri = triMeta[lo];
    let r1 = Math.random();
    let r2 = Math.random();
    if (r1 + r2 > 1) {
      r1 = 1 - r1;
      r2 = 1 - r2;
    }
    const r0 = 1 - r1 - r2;
    va.fromBufferAttribute(tri.pos, tri.a);
    vb.fromBufferAttribute(tri.pos, tri.b);
    vc.fromBufferAttribute(tri.pos, tri.c);
    out[i * 3] = va.x * r0 + vb.x * r1 + vc.x * r2;
    out[i * 3 + 1] = va.y * r0 + vb.y * r1 + vc.y * r2;
    out[i * 3 + 2] = va.z * r0 + vb.z * r1 + vc.z * r2;
  }
  return out;
}

/**
 * Creates a bespoke studio-lit metallic reflection environment map so the
 * beveled gold surfaces shimmer like luxury horology / cinema title cards.
 */
function buildGoldStudioEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#09070c');

  const panelConfigs: { pos: [number, number, number]; rot: [number, number, number]; size: [number, number]; color: string; intensity: number }[] = [
    // Brilliant overhead champagne key softbox
    { pos: [0, 9, 4], rot: [Math.PI / 2.4, 0, 0], size: [18, 4], color: '#fff4d4', intensity: 4.5 },
    // Right warm gold rim strip
    { pos: [10, 2, 5], rot: [0, -Math.PI / 2.2, 0], size: [10, 8], color: '#ffcf66', intensity: 3.4 },
    // Left cool silver contrast strip (gives realistic gold-to-platinum bevel contrast!)
    { pos: [-10, 3, 5], rot: [0, Math.PI / 2.2, 0], size: [9, 8], color: '#dce8ff', intensity: 2.5 },
    // Bottom warm bounce
    { pos: [0, -8, 6], rot: [-Math.PI / 2.5, 0, 0], size: [16, 4], color: '#d89624', intensity: 2.1 },
    // Front bright jewel catchlight bar
    { pos: [0, 1.5, 11], rot: [0, Math.PI, 0], size: [14, 1.6], color: '#fff9e6', intensity: 3.8 },
    // Back violet-sapphire ambient accent for luxury edge depth
    { pos: [-6, -2, -10], rot: [0, 0.35, 0], size: [12, 6], color: '#7a58d6', intensity: 1.6 },
    { pos: [6, 2, -10], rot: [0, -0.35, 0], size: [12, 6], color: '#3f8cff', intensity: 1.4 },
  ];

  const disposables: (THREE.BufferGeometry | THREE.Material)[] = [];
  for (const cfg of panelConfigs) {
    const geo = new THREE.PlaneGeometry(cfg.size[0], cfg.size[1]);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(cfg.color).multiplyScalar(cfg.intensity),
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(...cfg.pos);
    mesh.rotation.set(...cfg.rot);
    envScene.add(mesh);
    disposables.push(geo, mat);
  }

  const target = pmrem.fromScene(envScene, 0.035);
  for (const d of disposables) d.dispose();
  pmrem.dispose();
  return target.texture;
}

function createStarGlintTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    // Soft golden core halo
    const rad = ctx.createRadialGradient(cx, cy, 0, cx, cy, size * 0.48);
    rad.addColorStop(0, 'rgba(255, 254, 245, 1)');
    rad.addColorStop(0.14, 'rgba(255, 232, 160, 0.85)');
    rad.addColorStop(0.4, 'rgba(255, 198, 72, 0.16)');
    rad.addColorStop(1, 'rgba(255, 180, 40, 0)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, size, size);

    // Crisp 4-point cinema diamond lens flare spikes
    ctx.save();
    ctx.translate(cx, cy);
    for (let k = 0; k < 2; k++) {
      ctx.rotate((k * Math.PI) / 2);
      const grad = ctx.createLinearGradient(-size * 0.48, 0, size * 0.48, 0);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.44, 'rgba(255,246,214,0.85)');
      grad.addColorStop(0.5, 'rgba(255,255,255,1)');
      grad.addColorStop(0.56, 'rgba(255,246,214,0.85)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-size * 0.48, 0);
      ctx.lineTo(0, -2.6);
      ctx.lineTo(size * 0.48, 0);
      ctx.lineTo(0, 2.6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

const GATHER_VERT = /* glsl */ `
  attribute vec3 aStart;
  attribute vec3 aTarget;
  attribute float aDelay;
  attribute float aSize;
  attribute float aSeed;

  uniform float uProgress;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uVisibility;
  uniform float uOrbitGlow;

  varying float vAlpha;
  varying float vGoldMix;

  void main() {
    float p = clamp((uProgress - aDelay) / max(0.08, 1.0 - aDelay), 0.0, 1.0);
    // Smooth cubic ease with subtle swirl convergence
    float ease = 1.0 - pow(1.0 - p, 3.0);

    vec3 pos = mix(aStart, aTarget, ease);

    // Spiraling golden vortex curl while traveling inward
    float swirlAmt = (1.0 - ease) * sin(p * 3.14159) * 3.2;
    float ang = aSeed * 6.28318 + uTime * 1.1 + ease * 2.4;
    pos.x += cos(ang) * swirlAmt;
    pos.y += sin(ang) * swirlAmt * 0.72;
    pos.z += sin(ang * 1.3) * swirlAmt * 0.9;

    // Gentle shimmering float once settled
    pos.y += sin(uTime * 1.9 + aSeed * 18.0) * 0.025 * ease;

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    float twinkle = 0.52 + 0.48 * sin(uTime * 4.5 + aSeed * 24.0);
    vGoldMix = clamp(aSeed * 0.7 + ease * 0.3, 0.0, 1.0);

    float fadeIn = smoothstep(0.0, 0.14, p);
    float ambientHold = uOrbitGlow * (0.28 + 0.72 * pow(max(0.0, sin(uTime * 2.6 + aSeed * 35.0)), 6.0));
    vAlpha = uVisibility * fadeIn * twinkle * mix(1.0, ambientHold, smoothstep(0.88, 1.0, uProgress));

    gl_PointSize = aSize * uPixelRatio * (34.0 / max(4.0, -mvPos.z)) * (0.75 + 0.45 * twinkle);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const GATHER_FRAG = /* glsl */ `
  varying float vAlpha;
  varying float vGoldMix;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    float core = pow(smoothstep(0.5, 0.0, d), 2.4);
    float spark = pow(smoothstep(0.28, 0.0, d), 2.0);
    vec3 gold = vec3(1.0, 0.80, 0.28);
    vec3 champagne = vec3(1.0, 0.96, 0.84);
    vec3 col = mix(gold, champagne, clamp(vGoldMix * 0.45 + spark * 0.65, 0.0, 1.0));
    gl_FragColor = vec4(col, core * vAlpha);
  }
`;

interface GlintAnchor {
  sprite: THREE.Sprite;
  basePos: THREE.Vector3;
  phase: number;
  speed: number;
  baseScale: number;
}

/**
 * Three.js hero centerpiece:
 * - Sculpted 3D metallic beveled Palatino Bold "2027"
 * - Bespoke studio gold reflection environment map
 * - Real-time sweeping metallic highlight + dynamic firework rim lights
 * - 3D surface-sampled golden particle vortex reveal (4.0s - 6.0s)
 * - Sparkling diamond lens-flare glints across golden numeral edges
 */
export class ThreeHero2027Scene {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private heroGroup: THREE.Group;
  private numeralMeshes: THREE.Mesh[] = [];
  private frontMat: THREE.MeshPhysicalMaterial;
  private sideMat: THREE.MeshPhysicalMaterial;
  private edgeGlowMat: THREE.MeshBasicMaterial;
  private envMap: THREE.Texture;

  private sweepLight: THREE.PointLight;
  private burstLight: THREE.PointLight;
  private fireworkRimLeft: THREE.PointLight;
  private fireworkRimRight: THREE.PointLight;
  private rimLight: THREE.DirectionalLight;

  private gatherPoints: THREE.Points;
  private gatherMat: THREE.ShaderMaterial;
  private glints: GlintAnchor[] = [];
  private glintTex: THREE.CanvasTexture;

  private bridge: SceneBridge;
  private baseCameraZ = 11.2;
  private targetPositions: Float32Array;
  private viewportHeight = 720;

  constructor(canvas: HTMLCanvasElement, bridge: SceneBridge, quality: QualityProfile) {
    this.bridge = bridge;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(quality.dpr, 2));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.24;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.5, 80);
    this.camera.position.set(0, 0, this.baseCameraZ);

    // Studio metallic reflection environment
    this.envMap = buildGoldStudioEnvMap(this.renderer);
    this.scene.environment = this.envMap;

    // Dramatic luxury cinema lighting rig
    const hemiLight = new THREE.HemisphereLight('#fff2cf', '#1b244c', 0.95);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#fff4d6', 2.8);
    keyLight.position.set(3.5, 6.2, 8.5);
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#b9d4ff', 1.25);
    fillLight.position.set(-6.5, 2.0, 5.5);
    this.scene.add(fillLight);

    this.rimLight = new THREE.DirectionalLight('#ffd066', 2.6);
    this.rimLight.position.set(0, -3.5, -5.5);
    this.scene.add(this.rimLight);

    // Sweeping specular glint light gliding across the beveled gold face
    this.sweepLight = new THREE.PointLight('#fff9e2', 14, 15, 1.5);
    this.sweepLight.position.set(-8, 1.6, 3.6);
    this.scene.add(this.sweepLight);

    // Hero burst radiance light right behind 2027
    this.burstLight = new THREE.PointLight('#ffdc7d', 0, 26, 1.2);
    this.burstLight.position.set(0, 0, -1.6);
    this.scene.add(this.burstLight);

    // Dynamic lights driven by live firework flashes so 2027 catches firework reflections!
    this.fireworkRimLeft = new THREE.PointLight('#ffcf6e', 0, 24, 1.3);
    this.fireworkRimLeft.position.set(-7.5, 3.0, 1.8);
    this.scene.add(this.fireworkRimLeft);

    this.fireworkRimRight = new THREE.PointLight('#82c8ff', 0, 24, 1.3);
    this.fireworkRimRight.position.set(7.5, 3.0, 1.8);
    this.scene.add(this.fireworkRimRight);

    // Sculpted metallic gold materials
    this.frontMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#ffd369'),
      metalness: 0.94,
      roughness: 0.13,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
      reflectivity: 1.0,
      envMapIntensity: 1.82,
      emissive: new THREE.Color('#7a4b09'),
      emissiveIntensity: 0.34,
      transparent: true,
      opacity: 0,
    });

    this.sideMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#da9b26'),
      metalness: 0.92,
      roughness: 0.2,
      clearcoat: 0.6,
      clearcoatRoughness: 0.16,
      envMapIntensity: 1.5,
      emissive: new THREE.Color('#5a3505'),
      emissiveIntensity: 0.26,
      transparent: true,
      opacity: 0,
    });

    this.edgeGlowMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ffe8a0'),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.heroGroup = new THREE.Group();
    this.heroGroup.position.set(0, 0.26, 0);
    this.scene.add(this.heroGroup);

    const extrudedGeometries: THREE.BufferGeometry[] = [];
    for (const glyph of NUMERALS_2027) {
      const shapes = buildGlyphShapes(glyph.cmds);
      if (shapes.length === 0) continue;

      const geo = new THREE.ExtrudeGeometry(shapes, {
        depth: 0.58,
        bevelEnabled: true,
        bevelThickness: 0.14,
        bevelSize: 0.085,
        bevelOffset: 0,
        bevelSegments: quality.tier === 'mobile' ? 4 : 6,
        curveSegments: quality.tier === 'mobile' ? 14 : 20,
      });

      // Center depth around z = 0 so 3D rotation swings symmetrically
      geo.translate(0, 0, -0.29);
      geo.computeVertexNormals();
      extrudedGeometries.push(geo);

      const mesh = new THREE.Mesh(geo, [this.frontMat, this.sideMat]);
      mesh.renderOrder = 1;
      this.heroGroup.add(mesh);
      this.numeralMeshes.push(mesh);

      // Subtle glowing rim silhouette shell behind each numeral for luminous golden edges
      const glowMesh = new THREE.Mesh(geo, this.edgeGlowMat);
      glowMesh.position.z = -0.14;
      glowMesh.scale.set(1.018, 1.018, 0.72);
      glowMesh.renderOrder = 0;
      this.heroGroup.add(glowMesh);
    }

    // Build 3D surface-sampled golden particle vortex reveal
    const count = quality.heroParticleCount;
    this.targetPositions = sampleGlyphSurface(extrudedGeometries, count);
    const startPositions = new Float32Array(count * 3);
    const delays = new Float32Array(count);
    const sizes = new Float32Array(count);
    const seeds = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const radius = 5.8 + Math.random() * 10.5;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(1 - 2 * Math.random());
      startPositions[i * 3] = Math.sin(phi) * Math.cos(theta) * radius * 1.4;
      startPositions[i * 3 + 1] = Math.cos(phi) * radius * 0.78;
      startPositions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * radius * 0.9 + 1.5;

      // Slight left-to-right wave bias + organic randomness
      const txNorm = (this.targetPositions[i * 3] / NUMERALS_2027_WIDTH + 0.5);
      delays[i] = clamp01(txNorm * 0.24 + Math.random() * 0.28);
      sizes[i] = 1.45 + Math.random() * 2.9;
      seeds[i] = Math.random();
    }

    const gatherGeo = new THREE.BufferGeometry();
    gatherGeo.setAttribute('position', new THREE.BufferAttribute(this.targetPositions, 3));
    gatherGeo.setAttribute('aStart', new THREE.BufferAttribute(startPositions, 3));
    gatherGeo.setAttribute('aTarget', new THREE.BufferAttribute(this.targetPositions, 3));
    gatherGeo.setAttribute('aDelay', new THREE.BufferAttribute(delays, 1));
    gatherGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    gatherGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

    this.gatherMat = new THREE.ShaderMaterial({
      vertexShader: GATHER_VERT,
      fragmentShader: GATHER_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uProgress: { value: 0 },
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(quality.dpr, 2) },
        uVisibility: { value: 0 },
        uOrbitGlow: { value: 0.45 },
      },
    });

    this.gatherPoints = new THREE.Points(gatherGeo, this.gatherMat);
    this.gatherPoints.renderOrder = 2;
    this.heroGroup.add(this.gatherPoints);

    // Sparkling diamond lens-flare glints pinned precisely to the sculpted serif corners of 2027
    this.glintTex = createStarGlintTexture();
    const glintCoords: [number, number, number][] = [
      [-4.95, 1.28, 0.49],  // First '2' upper curve
      [-3.32, -1.48, 0.49], // First '2' lower right serif
      [-1.46, 1.62, 0.49],  // '0' crown highlight
      [-0.52, -0.45, 0.49], // '0' right rim bevel
      [0.86, 1.46, 0.49],   // Second '2' upper arch
      [2.32, -1.48, 0.49],  // Second '2' lower right serif
      [3.38, 1.56, 0.49],   // '7' top-left serif
      [5.28, 1.58, 0.49],   // '7' top-right apex
      [4.02, -1.46, 0.49],  // '7' lower tip
    ];

    glintCoords.forEach(([x, y, z], idx) => {
      const mat = new THREE.SpriteMaterial({
        map: this.glintTex,
        color: idx % 2 === 0 ? '#fff9e6' : '#ffd872',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      const baseScale = 0.96 + (idx % 3) * 0.28;
      sprite.position.set(x, y, z);
      sprite.scale.set(baseScale, baseScale, 1);
      sprite.renderOrder = 3;
      this.heroGroup.add(sprite);
      this.glints.push({
        sprite,
        basePos: new THREE.Vector3(x, y, z),
        phase: idx * 1.17,
        speed: 0.85 + (idx % 4) * 0.27,
        baseScale,
      });
    });
  }

  resize(width: number, height: number, dpr: number): void {
    const safeDpr = Math.min(dpr, 2);
    this.viewportHeight = Math.max(1, height);
    this.renderer.setPixelRatio(safeDpr);
    this.renderer.setSize(width, height, false);
    const aspect = width / Math.max(1, height);
    this.camera.aspect = aspect;

    // Fit 2027 (~20% smaller, balanced across desktop, tablet, ultrawide, and portrait mobile)
    const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const targetSpanRatio = aspect < 0.72 ? 0.69 : aspect < 1.2 ? 0.59 : 0.5;
    const desiredVisibleWidth = NUMERALS_2027_WIDTH / targetSpanRatio;
    const desiredVisibleHeight = desiredVisibleWidth / aspect;
    const distFromWidth = desiredVisibleHeight / (2 * Math.tan(fovRad * 0.5));
    const minDistFromHeight = 3.62 / (2 * Math.tan(fovRad * 0.5) * 0.264);
    this.baseCameraZ = Math.max(distFromWidth, minDistFromHeight);
    this.camera.position.z = this.baseCameraZ;
    this.camera.updateProjectionMatrix();

    // Keep 2027 slightly elevated for balanced framing above the title and paragraph
    this.heroGroup.position.y = aspect < 0.75 ? 1.45 : 0.78;
    this.gatherMat.uniforms.uPixelRatio.value = safeDpr;
  }

  /** Returns projected center Y (%) and height (px) of 3D "2027" for exact HTML framing. */
  getProjectedBounds(): { centerYPercent: number; heightPx: number } {
    const aspect = this.camera.aspect;
    const baseY = aspect < 0.75 ? 1.45 : 0.78;
    const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const visibleWorldH = 2 * this.baseCameraZ * Math.tan(fovRad * 0.5);
    const heightPx = Math.round((3.62 / Math.max(0.01, visibleWorldH)) * this.viewportHeight);
    const lookY = baseY * 0.15;
    const ndcY = ((baseY - lookY) / (visibleWorldH * 0.5));
    const centerYPercent = (1 - ndcY) * 50;
    return { centerYPercent, heightPx };
  }

  render(elapsed: number): void {
    const px = this.bridge.parallaxX;
    const py = this.bridge.parallaxY;

    // 4.0-6.0s golden particle gather progress
    const gatherProgress = clamp01(
      (elapsed - TIMELINE.PARTICLE_GATHER_START) /
        (TIMELINE.PARTICLE_GATHER_END - TIMELINE.PARTICLE_GATHER_START),
    );
    const gatherVis =
      elapsed < TIMELINE.PARTICLE_GATHER_START - 0.1
        ? 0
        : smoothstep(TIMELINE.PARTICLE_GATHER_START - 0.1, TIMELINE.PARTICLE_GATHER_START + 0.55, elapsed);

    this.gatherMat.uniforms.uTime.value = elapsed;
    this.gatherMat.uniforms.uProgress.value = gatherProgress;
    this.gatherMat.uniforms.uVisibility.value = gatherVis;

    // Solid metallic 3D 2027 materialization from inside the glowing particle cloud
    const solidReveal = smoothstep(TIMELINE.SOLID_REVEAL_START, TIMELINE.SOLID_REVEAL_END, elapsed);
    const revealEase = easeOutCubic(solidReveal);

    this.frontMat.opacity = revealEase;
    this.sideMat.opacity = revealEase;
    this.frontMat.depthWrite = solidReveal > 0.25;
    this.sideMat.depthWrite = solidReveal > 0.25;

    // Glowing edge aura peaks during the golden burst then settles into an opulent golden rim
    const burst = this.bridge.heroBurst;
    const ambientHalo = 0.08 + 0.04 * Math.sin(elapsed * 1.4);
    this.edgeGlowMat.opacity = revealEase * Math.min(0.75, ambientHalo + burst * 0.52);

    // Subtle emissive surge on burst
    this.frontMat.emissiveIntensity = 0.26 + burst * 0.85;
    this.sideMat.emissiveIntensity = 0.18 + burst * 0.6;
    this.burstLight.intensity = burst * 36;

    // Cinematic breathing, gentle entrance zoom & slow 3D float
    const entranceScale = 0.86 + 0.14 * easeInOutCubic(solidReveal);
    const breathScale = 1 + Math.sin(elapsed * 0.9) * 0.015 + burst * 0.04;
    this.heroGroup.scale.setScalar(entranceScale * breathScale);

    const floatY = Math.sin(elapsed * 0.72) * 0.11;
    const baseY = this.camera.aspect < 0.75 ? 1.45 : 0.78;
    this.heroGroup.position.y = baseY + floatY;
    this.heroGroup.rotation.y = Math.sin(elapsed * 0.42) * 0.095 + px * 0.065;
    this.heroGroup.rotation.x = Math.cos(elapsed * 0.34) * 0.036 - py * 0.042;
    this.heroGroup.rotation.z = Math.sin(elapsed * 0.26) * 0.01;

    // Subtle camera breathing
    this.camera.position.x = px * 0.42;
    this.camera.position.y = py * 0.25;
    this.camera.position.z = this.baseCameraZ + Math.sin(elapsed * 0.31) * 0.28 - burst * 0.35;
    this.camera.lookAt(0, baseY * 0.15, 0);

    // Sweeping specular sheen across the beveled metallic numerals every ~6.5s
    const sweepCycle = (elapsed * 0.22) % 1.45;
    const sweepX = -9.5 + sweepCycle * 14.5;
    this.sweepLight.position.set(sweepX, 1.3 + Math.sin(elapsed * 0.8) * 0.9, 3.8);
    this.sweepLight.intensity = revealEase * (sweepCycle < 1.15 ? 20 : 4);

    // Sync rim lights to the brightest live firework flashes on left & right sky
    let leftPower = 0;
    let rightPower = 0;
    let lr = 1, lg = 0.82, lb = 0.45;
    let rr = 0.55, rg = 0.78, rb = 1.0;

    for (let i = 0; i < this.bridge.flashes.length; i++) {
      const fl = this.bridge.flashes[i];
      if (fl.x < 0.5) {
        if (fl.intensity > leftPower) {
          leftPower = fl.intensity;
          lr = fl.r / 255;
          lg = fl.g / 255;
          lb = fl.b / 255;
        }
      } else {
        if (fl.intensity > rightPower) {
          rightPower = fl.intensity;
          rr = fl.r / 255;
          rg = fl.g / 255;
          rb = fl.b / 255;
        }
      }
    }

    this.fireworkRimLeft.color.setRGB(lr, lg, lb);
    this.fireworkRimLeft.intensity = Math.min(26, leftPower * 22);
    this.fireworkRimRight.color.setRGB(rr, rg, rb);
    this.fireworkRimRight.intensity = Math.min(26, rightPower * 22);

    // Keep rim light softly dancing behind the bevels
    this.rimLight.position.x = Math.sin(elapsed * 0.45) * 4.0;

    // Animated diamond star-glints sparking along the golden corners of 2027
    for (let i = 0; i < this.glints.length; i++) {
      const g = this.glints[i];
      const wave = Math.sin(elapsed * g.speed + g.phase);
      const peak = Math.pow(Math.max(0, wave), 7.5);
      const burstBoost = burst * 0.75;
      const op = revealEase * Math.min(1, peak * 0.95 + burstBoost);
      (g.sprite.material as THREE.SpriteMaterial).opacity = op;
      const sc = g.baseScale * (0.45 + peak * 0.95 + burstBoost * 0.55);
      g.sprite.scale.set(sc, sc, 1);
      g.sprite.material.rotation = elapsed * 0.35 + g.phase;
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.heroGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) {
        (obj as THREE.Mesh).geometry.dispose();
      }
    });
    this.frontMat.dispose();
    this.sideMat.dispose();
    this.edgeGlowMat.dispose();
    this.gatherPoints.geometry.dispose();
    this.gatherMat.dispose();
    this.glintTex.dispose();
    for (const g of this.glints) {
      g.sprite.material.dispose();
    }
    this.envMap.dispose();
    this.renderer.dispose();
  }
}
