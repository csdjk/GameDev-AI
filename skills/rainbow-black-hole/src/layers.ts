// Adapted from Rainbow Black Hole, © 2026 00GameDevs (@00vchannel), MIT. See ../LICENSE.
import * as T from "three";
import { programs } from "./glsl";
export const defaults = {
  size: 1,
  speed: 1,
  tiltDeg: 32,
  coreScale: 1,
  jetIntensity: 1,
  ribbonIntensity: 1.1,
  flareIntensity: 1.2,
  finaleIntensity: 1,
  warpStrength: 0.95,
  warpRadius: 2.25,
  chromaticStrength: 0.45,
  gold: "#ffca28",
  magenta: "#ff0099",
  cyan: "#00e5ff",
  lime: "#a2ff00",
  violet: "#5c12ff",
  orange: "#ff5500",
  quality: "high",
};
export type Options = typeof defaults;
type Palette = "gold" | "magenta" | "cyan" | "lime" | "violet" | "orange";
type Layer = T.Mesh<T.BufferGeometry, T.ShaderMaterial>;
export function createLens() {
  return {
    uniforms: {
      tDiffuse: { value: null as T.Texture | null },
      uCenter: { value: new T.Vector2(0.5, 0.5) },
      uAspect: { value: 16 / 9 },
      uHorizonRadius: { value: 0.075 },
      uWarpRadius: { value: 2.65 },
      uTime: { value: 0 },
      uWarpStrength: { value: 0.95 },
      uChromaticStrength: { value: 0.45 },
      uOverdrive: { value: 0 },
      uIgnite: { value: 1 },
      uPinch: { value: 0 },
      uShockWave: { value: 0 },
      uShockRadius: { value: 0 },
      uColorCyan: { value: new T.Color("#00e5ff") },
      uColorMagenta: { value: new T.Color("#ff0099") },
      uColorGold: { value: new T.Color("#ffca28") },
    },
    name: "Lens",
    ...programs.Lens,
  };
}
// Independent streams keep the layout stable when another layer changes detail.
function sequence(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

export class BlackHole {
  coreMesh!: Layer;
  voidAuraMesh!: Layer;
  photonRing!: Layer;
  prominencesMesh!: Layer;
  accretionDisk!: Layer;
  bentArchesMesh!: Layer;
  polarJetsMesh!: Layer;
  jetHelicesMesh!: Layer;
  jetMachRingsMesh!: Layer;
  allRibbonsMesh!: Layer;
  spacetimeCracksMesh!: Layer;
  crystalShardsMesh!: Layer;
  microStreaksMesh!: Layer;
  instantFlashMesh!: Layer;
  brokenArcsMesh!: Layer;
  prismFanMesh!: Layer;
  starFlaresMesh!: Layer;
  eventRingMesh!: Layer;
  stardustMesh!: Layer;
  group;
  duration;
  time;
  state;
  quality;
  params;
  _tmpVec3;
  _tmpVec3B;
  _tmpScale;
  _tmpCamDir;
  _tmpLocalCam;
  _tmpQuat;
  _tmpInvQuat;
  _tmpTiltedInvQuat;
  _lastEinsteinAzimuth;
  readonly brushTexture;
  tiltedGroup;
  einsteinGroup;
  coreGroup;
  static _sharedBrushTex: T.DataTexture | null = null;
  static _sharedBrushRefCount = 0;
  private _disposables: { dispose(): void }[] = [];
  private _shaderMaterials: T.ShaderMaterial[] = [];
  // Every layer samples the same timeline on both the Three and native paths.
  // Bind once per layer rather than walking every material on each animation tick.
  private readonly timeline = {
    uTime: new T.Uniform(0),
    uPhaseTime: new T.Uniform(0),
    uIgnite: new T.Uniform(0),
    uIgniteJet: new T.Uniform(0),
    uIgniteDisk: new T.Uniform(0),
    uIgniteHalo: new T.Uniform(0),
    uIgniteArc: new T.Uniform(0),
    uOverdrive: new T.Uniform(0),
    uCollapse: new T.Uniform(0),
    uPulse: new T.Uniform(0),
    uIntroRift: new T.Uniform(0),
    uPinch: new T.Uniform(0),
    uIntroBurst: new T.Uniform(0),
    uFinale: new T.Uniform(0),
    uFlashT: new T.Uniform(0),
    uFlashStrength: new T.Uniform(0),
    uArcT: new T.Uniform(0),
    uArcIntensity: new T.Uniform(0),
    uArcExpand: new T.Uniform(0),
  };
  constructor(options: Options) {
    this.group = new T.Group();
    this.group.name = "BlackHole";
    this.duration = 10;
    this.time = 0;
    this.quality = options.quality;
    this.params = {
      tiltDeg: options.tiltDeg,
      coreScale: options.coreScale,
      jetIntensity: options.jetIntensity,
      ribbonIntensity: options.ribbonIntensity,

      flareIntensity: options.flareIntensity,
      finaleIntensity: options.finaleIntensity,
      warpStrength: options.warpStrength,
      warpRadius: options.warpRadius,
      chromaticStrength: options.chromaticStrength,
      colors: {
        gold: new T.Color(options.gold),
        magenta: new T.Color(options.magenta),
        cyan: new T.Color(options.cyan),
        lime: new T.Color(options.lime),
        violet: new T.Color(options.violet),
        orange: new T.Color(options.orange),
      },
    };

    this.state = this._computeTimelineState(0);
    this._tmpVec3 = new T.Vector3();
    this._tmpVec3B = new T.Vector3();
    this._tmpScale = new T.Vector3(1, 1, 1);
    this._tmpCamDir = new T.Vector3();
    this._tmpLocalCam = new T.Vector3();
    this._tmpQuat = new T.Quaternion();
    this._tmpInvQuat = new T.Quaternion();
    this._tmpTiltedInvQuat = new T.Quaternion();
    this._lastEinsteinAzimuth = 0;
    this.brushTexture = BlackHole._acquireSharedBrushTexture();
    this.tiltedGroup = new T.Group();
    this.tiltedGroup.rotation.order = "ZYX";
    this.tiltedGroup.rotation.x = 0.27;
    this.tiltedGroup.rotation.z = T.MathUtils.degToRad(this.params.tiltDeg);
    this.group.add(this.tiltedGroup);
    this.einsteinGroup = new T.Group();
    this.tiltedGroup.add(this.einsteinGroup);
    this.coreGroup = new T.Group();
    this.group.add(this.coreGroup);
    this._buildEventHorizonCore();
    this._buildVoidAbsorptionAura();
    this._buildPhotonRingAndGlow();
    this._buildHorizonProminences();
    this._buildPrimary3DAccretionDisk();
    this._buildRelativisticEinsteinArches();
    this._buildPolarJetCores();
    this._buildPolarJetHelices();
    this._buildPolarJetMachRings();
    this._buildInwardTidalRibbons();
    this._buildSpacetimeCracks();
    this._buildPrismaticCrystalShards();
    this._buildInfallingFilaments();
    this._buildInstantWhiteHotFlash();
    this._buildRotatingBrokenArcs();
    this._buildRainbowPrismFan();
    this._buildJewelStarFlares();
    this._buildSingularityRiftAndNova();
    this._buildSupernovaStardust();
  }
  _track<R extends { dispose(): void }>(res: R) {
    this._disposables.push(res);
    return res;
  }
  _regMat(mat: T.ShaderMaterial) {
    this._track(mat);
    for (const [name, slot] of Object.entries(this.timeline)) {
      if (mat.uniforms[name]) mat.uniforms[name] = slot;
    }
    this._shaderMaterials.push(mat);
    return mat;
  }
  static _acquireSharedBrushTexture() {
    if (!BlackHole._sharedBrushTex) {
      BlackHole._sharedBrushTex = BlackHole._createPainterlyNoiseTexture(
        256,
        256,
      );
      BlackHole._sharedBrushRefCount = 0;
    }
    BlackHole._sharedBrushRefCount++;
    return BlackHole._sharedBrushTex;
  }
  static _releaseSharedBrushTexture() {
    if (BlackHole._sharedBrushRefCount > 0) {
      BlackHole._sharedBrushRefCount--;
      if (BlackHole._sharedBrushRefCount === 0 && BlackHole._sharedBrushTex) {
        BlackHole._sharedBrushTex.dispose();
        BlackHole._sharedBrushTex = null;
      }
    }
  }
  static _createPainterlyNoiseTexture(w: number, h: number) {
    const data = new Uint8Array(w * h * 4);
    const hash2 = (
      ix: number,
      iy: number,
      px: number,
      py: number,
      seed: number,
    ) => {
      const x = ((ix % px) + px) % px;
      const y = ((iy % py) + py) % py;
      let n =
        Math.imul(x, 374761393) +
        Math.imul(y, 668265263) +
        Math.imul(seed, 1442695041);
      n = (n ^ (n >>> 13)) >>> 0;
      n = Math.imul(n, 1274126177) >>> 0;
      return ((n ^ (n >>> 16)) >>> 0) * 23283064365386963e-26;
    };
    const vnoise = (
      u: number,
      v: number,
      px: number,
      py: number,
      seed: number,
    ) => {
      const gx = u * px,
        gy = v * py;
      const ix = gx | 0,
        iy = gy | 0;
      const fx = gx - ix,
        fy = gy - iy;
      const ux = fx * fx * (3 - 2 * fx);
      const uy = fy * fy * (3 - 2 * fy);
      const a = hash2(ix, iy, px, py, seed);
      const b = hash2(ix + 1, iy, px, py, seed);
      const c = hash2(ix, iy + 1, px, py, seed);
      const d = hash2(ix + 1, iy + 1, px, py, seed);
      return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy;
    };
    const fbm = (
      u: number,
      v: number,
      px: number,
      py: number,
      seed: number,
    ) => {
      let val = 0,
        amp = 0.52,
        m = 1;
      for (let o = 0; o < 4; o++) {
        val += amp * vnoise(u, v, px * m, py * m, seed + o * 17);
        m <<= 1;
        amp *= 0.5;
      }
      return val;
    };
    for (let y = 0; y < h; y++) {
      const v = y / h;
      for (let x = 0; x < w; x++) {
        const u = x / w;
        const r = fbm(u, v, 4, 24, 13);
        const g = fbm(u, v, 10, 40, 79);
        const b = fbm(u, v, 8, 8, 194);
        const aRaw = Math.abs(fbm(u, v, 6, 18, 311) * 2 - 1);
        const a = Math.pow(1 - aRaw, 1.55);
        const idx = (y * w + x) * 4;
        data[idx] = r >= 1 ? 255 : r <= 0 ? 0 : (r * 255) | 0;
        data[idx + 1] = g >= 1 ? 255 : g <= 0 ? 0 : (g * 255) | 0;
        data[idx + 2] = b >= 1 ? 255 : b <= 0 ? 0 : (b * 255) | 0;
        data[idx + 3] = a >= 1 ? 255 : a <= 0 ? 0 : (a * 255) | 0;
      }
    }
    const tex = new T.DataTexture(data, w, h, T.RGBAFormat);
    tex.wrapS = T.RepeatWrapping;
    tex.wrapT = T.RepeatWrapping;
    tex.minFilter = T.LinearMipmapLinearFilter;
    tex.magFilter = T.LinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    return tex;
  }
  _buildEventHorizonCore() {
    const geo = this._track(new T.SphereGeometry(1.36, 44, 30));
    const mat = this._regMat(
      new T.ShaderMaterial({
        side: T.FrontSide,
        depthWrite: true,
        depthTest: true,
        uniforms: {
          uOverdrive: { value: 0 },
          uColViolet: { value: this.params.colors.violet },
          uColGold: { value: this.params.colors.gold },
        },
        name: "EventHorizonCore",
        ...programs.EventHorizonCore,
      }),
    );
    this.coreMesh = new T.Mesh(geo, mat);
    this.coreMesh.renderOrder = 10;
    this.coreGroup.add(this.coreMesh);
  }
  _buildVoidAbsorptionAura() {
    const geo = this._track(new T.PlaneGeometry(13, 13, 1, 1));
    const mat = this._regMat(
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: T.NormalBlending,
        side: T.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uIgnite: { value: 1 },
          uCollapse: { value: 0 },
          uPulse: { value: 0 },
          uBrush: { value: this.brushTexture },
          uColViolet: { value: this.params.colors.violet },
        },
        name: "VoidAbsorptionAura",
        ...programs.VoidAbsorptionAura,
      }),
    );
    this.voidAuraMesh = new T.Mesh(geo, mat);
    this.voidAuraMesh.renderOrder = 4;
    this.coreGroup.add(this.voidAuraMesh);
  }
  _buildPhotonRingAndGlow() {
    const geo = this._track(new T.PlaneGeometry(11.6, 11.6, 1, 1));
    const mat = this._regMat(
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: T.AdditiveBlending,
        side: T.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uIgnite: { value: 1 },
          uOverdrive: { value: 0 },
          uPulse: { value: 0 },
          uFlareIntensity: { value: this.params.flareIntensity },
          uBrush: { value: this.brushTexture },
          uColGold: { value: this.params.colors.gold },
          uColOrange: { value: this.params.colors.orange },
          uColMagenta: { value: this.params.colors.magenta },
          uColCyan: { value: this.params.colors.cyan },
        },
        name: "PhotonRingAndGlow",
        ...programs.PhotonRingAndGlow,
      }),
    );
    this.photonRing = new T.Mesh(geo, mat);
    this.photonRing.renderOrder = 12;
    this.coreGroup.add(this.photonRing);
  }
  _buildHorizonProminences() {
    const geo = this._track(new T.RingGeometry(1.34, 2.75, 72, 1));
    const mat = this._regMat(
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: T.AdditiveBlending,
        side: T.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uPhaseTime: { value: 0 },
          uIgniteHalo: { value: 1 },
          uOverdrive: { value: 0 },
          uCollapse: { value: 0 },
          uPulse: { value: 0 },
          uBrush: { value: this.brushTexture },
          uColGold: { value: this.params.colors.gold },
          uColOrange: { value: this.params.colors.orange },
          uColMagenta: { value: this.params.colors.magenta },
          uColCyan: { value: this.params.colors.cyan },
        },
        name: "HorizonProminences",
        ...programs.HorizonProminences,
      }),
    );
    this.prominencesMesh = new T.Mesh(geo, mat);
    this.prominencesMesh.renderOrder = 13;
    this.coreGroup.add(this.prominencesMesh);
  }
  _buildPrimary3DAccretionDisk() {
    const segs = this.quality === "low" ? 60 : 96;
    const rings = 28,
      rIn = 1.54;
    const pos = [],
      uvs = [],
      idx = [];
    for (let r = 0; r <= rings; r++) {
      const v = r / rings;
      const rad = rIn + Math.pow(v, 1.16) * 5.41;
      const funnelY = -Math.exp(-v * 5.2) * 0.06;
      for (let s = 0; s <= segs; s++) {
        const u = s / segs;
        const ang = u * Math.PI * 2;
        const warp =
          (Math.sin(ang * 2 + v * 3.6) * 0.08 +
            Math.cos(ang * 3 - v * 3) * 0.04) *
          T.MathUtils.smoothstep(v, 0.22, 0.72);
        pos.push(Math.cos(ang) * rad, funnelY + warp, Math.sin(ang) * rad);
        uvs.push(u, v);
      }
    }
    const stride = segs + 1;
    for (let r = 0; r < rings; r++)
      for (let s = 0; s < segs; s++) {
        const a = r * stride + s,
          b = a + 1,
          c = a + stride,
          d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    const geo = this._track(new T.BufferGeometry());
    geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
    geo.setIndex(new T.BufferAttribute(new Uint16Array(idx), 1));
    const mat = this._regMat(
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: T.NormalBlending,
        side: T.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uPhaseTime: { value: 0 },
          uIgniteDisk: { value: 1 },
          uOverdrive: { value: 0 },
          uCollapse: { value: 0 },
          uPulse: { value: 0 },
          uRibbonIntensity: { value: this.params.ribbonIntensity },
          uBrush: { value: this.brushTexture },
          uColGold: { value: this.params.colors.gold },
          uColOrange: { value: this.params.colors.orange },
          uColMagenta: { value: this.params.colors.magenta },
          uColViolet: { value: this.params.colors.violet },
          uColCyan: { value: this.params.colors.cyan },
          uColLime: { value: this.params.colors.lime },
        },
        name: "Primary3DAccretionDisk",
        ...programs.Primary3DAccretionDisk,
      }),
    );
    this.accretionDisk = new T.Mesh(geo, mat);
    this.accretionDisk.renderOrder = 16;
    this.tiltedGroup.add(this.accretionDisk);
  }
  _buildRelativisticEinsteinArches() {
    const buildArch = (
      signY: number,
      rInner: number,
      widthScale: number,
      zCurve: number,
    ) => {
      const segsU = 40,
        segsV = 6;
      const pos = [],
        uvs = [],
        signs = [],
        idx = [];
      for (let i = 0; i <= segsU; i++) {
        const u = i / segsU;
        const ang = (u - 0.5) * Math.PI * 1.18;
        const crestFactor = Math.cos(ang * 0.82);
        for (let j = 0; j <= segsV; j++) {
          const v = j / segsV;
          const r =
            rInner +
            Math.pow(v, 1.15) * widthScale * (0.58 + 0.42 * crestFactor);
          const x = Math.sin(ang) * r * 1.08;
          const y = Math.cos(ang * 0.9) * r * signY;
          const z = -Math.cos(ang) * (zCurve + v * 0.65);
          pos.push(x, y, z);
          uvs.push(u, v);
          signs.push(signY);
        }
      }
      const stride = 7;
      for (let i = 0; i < segsU; i++)
        for (let j = 0; j < segsV; j++) {
          const a = i * stride + j,
            b = a + 1,
            c = a + stride,
            d = c + 1;
          idx.push(a, b, c, b, d, c);
        }
      return {
        pos,
        uvs,
        signs,
        idx,
      };
    };
    const parts = [
      buildArch(1, 1.4, 2.65, 0.62),
      buildArch(-1, 1.38, 1.92, 0.5),
    ];
    const totalV = parts.reduce((n, p) => n + p.pos.length / 3, 0);
    const totalI = parts.reduce((n, p) => n + p.idx.length, 0);
    const pos = new Float32Array(totalV * 3);
    const uv = new Float32Array(totalV * 2);
    const aSign = new Float32Array(totalV);
    const idx = new Uint16Array(totalI);
    let vOff = 0,
      iOff = 0;
    for (const p of parts) {
      pos.set(p.pos, vOff * 3);
      uv.set(p.uvs, vOff * 2);
      aSign.set(p.signs, vOff);
      for (let k = 0; k < p.idx.length; k++) idx[iOff + k] = p.idx[k] + vOff;
      vOff += p.pos.length / 3;
      iOff += p.idx.length;
    }
    const geo = this._track(new T.BufferGeometry());
    geo.setAttribute("position", new T.BufferAttribute(pos, 3));
    geo.setAttribute("uv", new T.BufferAttribute(uv, 2));
    geo.setAttribute("aSign", new T.BufferAttribute(aSign, 1));
    geo.setIndex(new T.BufferAttribute(idx, 1));
    const mat = this._regMat(
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: T.AdditiveBlending,
        side: T.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uPhaseTime: { value: 0 },
          uIgniteHalo: { value: 1 },
          uOverdrive: { value: 0 },
          uCollapse: { value: 0 },
          uPulse: { value: 0 },
          uPoleFade: { value: 1 },
          uBrush: { value: this.brushTexture },
          uColGold: { value: this.params.colors.gold },
          uColOrange: { value: this.params.colors.orange },
          uColMagenta: { value: this.params.colors.magenta },
          uColCyan: { value: this.params.colors.cyan },
          uColViolet: { value: this.params.colors.violet },
        },
        name: "RelativisticEinsteinArches",
        ...programs.RelativisticEinsteinArches,
      }),
    );
    this.bentArchesMesh = new T.Mesh(geo, mat);
    this.bentArchesMesh.renderOrder = 15;
    this.einsteinGroup.add(this.bentArchesMesh);
  }
  _buildPolarJetCores() {
    const buildFin = (signY: number, angleY: number) => {
      const segsY = 20,
        segsX = 2;
      const pos = [],
        uvs = [],
        signs = [],
        idx = [];
      const c = Math.cos(angleY),
        s = Math.sin(angleY),
        yMin = 1.32;
      for (let i = 0; i <= segsY; i++) {
        const v = i / segsY;
        const y = (yMin + Math.pow(v, 1.06) * 8.129999999999999) * signY;
        const halfW =
          0.14 + 0.62 * Math.sin(Math.pow(v, 0.55) * Math.PI) * (1 - 0.34 * v);
        for (let j = 0; j <= segsX; j++) {
          const u = j / segsX;
          const x0 = (u - 0.5) * 2 * halfW;
          pos.push(x0 * c, y, x0 * s);
          uvs.push(u, v);
          signs.push(signY);
        }
      }
      const stride = 3;
      for (let i = 0; i < segsY; i++)
        for (let j = 0; j < segsX; j++) {
          const a = i * stride + j,
            b = a + 1,
            c0 = a + stride,
            d = c0 + 1;
          idx.push(a, b, c0, b, d, c0);
        }
      return {
        pos,
        uvs,
        signs,
        idx,
      };
    };
    const parts = [];
    for (const signY of [1, -1])
      for (let k = 0; k < 3; k++)
        parts.push(buildFin(signY, (k * Math.PI) / 3));
    const totalV = parts.reduce((n, p) => n + p.pos.length / 3, 0);
    const totalI = parts.reduce((n, p) => n + p.idx.length, 0);
    const pos = new Float32Array(totalV * 3);
    const uv = new Float32Array(totalV * 2);
    const aSign = new Float32Array(totalV);
    const idx = new Uint16Array(totalI);
    let vOff = 0,
      iOff = 0;
    for (const p of parts) {
      pos.set(p.pos, vOff * 3);
      uv.set(p.uvs, vOff * 2);
      aSign.set(p.signs, vOff);
      for (let k = 0; k < p.idx.length; k++) idx[iOff + k] = p.idx[k] + vOff;
      vOff += p.pos.length / 3;
      iOff += p.idx.length;
    }
    const geo = this._track(new T.BufferGeometry());
    geo.setAttribute("position", new T.BufferAttribute(pos, 3));
    geo.setAttribute("uv", new T.BufferAttribute(uv, 2));
    geo.setAttribute("aSign", new T.BufferAttribute(aSign, 1));
    geo.setIndex(new T.BufferAttribute(idx, 1));
    const mat = this._regMat(
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: T.AdditiveBlending,
        side: T.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uPhaseTime: { value: 0 },
          uIgniteJet: { value: 1 },
          uOverdrive: { value: 0 },
          uCollapse: { value: 0 },
          uPulse: { value: 0 },
          uJetIntensity: { value: this.params.jetIntensity },
          uBrush: { value: this.brushTexture },
          uColGold: { value: this.params.colors.gold },
          uColCyan: { value: this.params.colors.cyan },
          uColMagenta: { value: this.params.colors.magenta },
          uColViolet: { value: this.params.colors.violet },
        },
        name: "PolarJetCores",
        ...programs.PolarJetCores,
      }),
    );
    this.polarJetsMesh = new T.Mesh(geo, mat);
    this.polarJetsMesh.renderOrder = 14;
    this.tiltedGroup.add(this.polarJetsMesh);
  }
  _buildPolarJetHelices() {
    const segsU = this.quality === "low" ? 24 : 38;
    const strandCount = 6;
    const vertsPerStrand = (segsU + 1) * 2;
    const trisPerStrand = segsU * 2;
    const pos = new Float32Array(strandCount * vertsPerStrand * 3);
    const aTan = new Float32Array(strandCount * vertsPerStrand * 3);
    const aWidth = new Float32Array(strandCount * vertsPerStrand);
    const uv = new Float32Array(strandCount * vertsPerStrand * 2);
    const aMeta = new Float32Array(strandCount * vertsPerStrand * 3);
    const idx = new Uint16Array(strandCount * trisPerStrand * 3);
    let vPtr = 0,
      iPtr = 0;
    for (let s = 0; s < strandCount; s++) {
      const signY = s < 3 ? 1 : -1;
      const localIdx = s % 3;
      const basePhase = (localIdx / 3) * Math.PI * 2 + (signY > 0 ? 0 : 1.05);
      const twistDir = localIdx === 1 ? -1 : 1;
      const baseV = vPtr;
      const pts = new Array(segsU + 1);
      for (let i = 0; i <= segsU; i++) {
        const u = i / segsU;
        const y = (1.42 + Math.pow(u, 1.04) * 6.9) * signY;
        const rad =
          (0.2 + 0.52 * Math.pow(u, 0.78)) * (1 - 0.48 * Math.pow(u, 1.8));
        const ang = basePhase + u * Math.PI * 5 * twistDir;
        pts[i] = [Math.cos(ang) * rad, y, Math.sin(ang) * rad];
      }
      for (let i = 0; i <= segsU; i++) {
        const u = i / segsU;
        const pPrev = pts[Math.max(0, i - 1)];
        const pNext = pts[Math.min(segsU, i + 1)];
        let tx = pNext[0] - pPrev[0],
          ty = pNext[1] - pPrev[1],
          tz = pNext[2] - pPrev[2];
        const tl = Math.hypot(tx, ty, tz) || 1;
        tx /= tl;
        ty /= tl;
        tz /= tl;
        const halfW =
          (0.022 + 0.048 * Math.sin(Math.pow(u, 0.68) * Math.PI)) *
          (localIdx === 0 ? 1.15 : 0.85);
        for (let j = 0; j < 2; j++) {
          const v = j;
          pos[vPtr * 3] = pts[i][0];
          pos[vPtr * 3 + 1] = pts[i][1];
          pos[vPtr * 3 + 2] = pts[i][2];
          aTan[vPtr * 3] = tx;
          aTan[vPtr * 3 + 1] = ty;
          aTan[vPtr * 3 + 2] = tz;
          aWidth[vPtr] = (v - 0.5) * 2 * halfW;
          uv[vPtr * 2] = u;
          uv[vPtr * 2 + 1] = v;
          aMeta[vPtr * 3] = localIdx;
          aMeta[vPtr * 3 + 1] = signY;
          aMeta[vPtr * 3 + 2] = twistDir;
          vPtr++;
        }
      }
      for (let i = 0; i < segsU; i++) {
        const a = baseV + i * 2,
          b = a + 1,
          c = a + 2,
          d = a + 3;
        idx[iPtr++] = a;
        idx[iPtr++] = b;
        idx[iPtr++] = c;
        idx[iPtr++] = b;
        idx[iPtr++] = d;
        idx[iPtr++] = c;
      }
    }
    const geo = this._track(new T.BufferGeometry());
    geo.setAttribute("position", new T.BufferAttribute(pos, 3));
    geo.setAttribute("aTangent", new T.BufferAttribute(aTan, 3));
    geo.setAttribute("aWidthOff", new T.BufferAttribute(aWidth, 1));
    geo.setAttribute("uv", new T.BufferAttribute(uv, 2));
    geo.setAttribute("aMeta", new T.BufferAttribute(aMeta, 3));
    geo.setIndex(new T.BufferAttribute(idx, 1));
    const mat = this._regMat(
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: T.AdditiveBlending,
        side: T.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uPhaseTime: { value: 0 },
          uIgniteJet: { value: 1 },
          uOverdrive: { value: 0 },
          uCollapse: { value: 0 },
          uPulse: { value: 0 },
          uJetIntensity: { value: this.params.jetIntensity },
          uRibbonIntensity: { value: this.params.ribbonIntensity },
          uBrush: { value: this.brushTexture },
          uColGold: { value: this.params.colors.gold },
          uColCyan: { value: this.params.colors.cyan },
          uColMagenta: { value: this.params.colors.magenta },
          uColLime: { value: this.params.colors.lime },
        },
        name: "PolarJetHelices",
        ...programs.PolarJetHelices,
      }),
    );
    this.jetHelicesMesh = new T.Mesh(geo, mat);
    this.jetHelicesMesh.renderOrder = 17;
    this.tiltedGroup.add(this.jetHelicesMesh);
  }
  _buildPolarJetMachRings() {
    const geo = this._track(new T.RingGeometry(0.68, 1, 44, 1));
    geo.rotateX(Math.PI / 2);
    const count = 10;
    const aRing = /* @__PURE__ */ new Float32Array(40);
    for (let i = 0; i < count; i++) {
      const signY = i < 5 ? 1 : -1;
      const slot = i % 5;
      aRing[i * 4] = signY;
      aRing[i * 4 + 1] = slot / 5;
      aRing[i * 4 + 2] = 0.52 + (slot % 3) * 0.16;
      aRing[i * 4 + 3] = i % 3;
    }
    geo.setAttribute("aRing", new T.InstancedBufferAttribute(aRing, 4));
    const mat = this._regMat(
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: T.AdditiveBlending,
        side: T.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uPhaseTime: { value: 0 },
          uIgniteJet: { value: 1 },
          uOverdrive: { value: 0 },
          uCollapse: { value: 0 },
          uPulse: { value: 0 },
          uJetIntensity: { value: this.params.jetIntensity },
          uBrush: { value: this.brushTexture },
          uColGold: { value: this.params.colors.gold },
          uColCyan: { value: this.params.colors.cyan },
          uColMagenta: { value: this.params.colors.magenta },
        },
        name: "PolarJetMachRings",
        ...programs.PolarJetMachRings,
      }),
    );
    const mesh = new T.InstancedMesh(geo, mat, count);

    mesh.frustumCulled = false;
    mesh.renderOrder = 18;
    this.jetMachRingsMesh = mesh;
    this.tiltedGroup.add(mesh);
  }
  _buildInwardTidalRibbons() {
    const configs = [];
    const totalArms =
      this.quality === "low" ? 22 : this.quality === "medium" ? 32 : 42;
    const rand = sequence(202611);
    for (let i = 0; i < totalArms; i++) {
      const hero = i < 18;
      const tier = i % 3;
      const startAng =
        (i % 3) * 2.0943951 + (hero ? 0.25 : 1.15) + (rand() - 0.5) * 0.95;
      const arcLen = -(2.25 + rand() * 1.45);
      const rStart = hero ? 5.9 + rand() * 2.2 : 4.9 + rand() * 2.3;
      const rEnd = 2.45 + rand() * 0.95;
      const width = hero ? 0.105 + rand() * 0.085 : 0.058 + rand() * 0.058;
      const planeTiltX = (rand() - 0.5) * (hero ? 0.14 : 0.24);
      const planeTiltZ = (rand() - 0.5) * (hero ? 0.14 : 0.22);
      const yLift = (rand() - 0.5) * (hero ? 0.42 : 0.72);
      configs.push({
        startAng,
        arcLen,
        rStart,
        rEnd,
        width,
        planeTiltX,
        planeTiltZ,
        yLift,
        pal: tier + (i % 2) * 3,
        seed: rand(),
        spd: 0.75 + rand() * 0.65,
      });
    }
    const segsU = this.quality === "low" ? 20 : 28;
    const vertsPerRibbon = (segsU + 1) * 2;
    const trisPerRibbon = segsU * 2;
    const totalV = configs.length * vertsPerRibbon;
    const totalI = configs.length * trisPerRibbon * 3;
    const positions = new Float32Array(totalV * 3);
    const aTangent = new Float32Array(totalV * 3);
    const aWidthOff = new Float32Array(totalV);
    const uvs = new Float32Array(totalV * 2);
    const aPalette = new Float32Array(totalV * 3);
    const indices = new Uint16Array(totalI);
    let vPtr = 0,
      iPtr = 0;
    for (let rIdx = 0; rIdx < configs.length; rIdx++) {
      const cfg = configs[rIdx];
      const baseV = vPtr;
      const cx = Math.cos(cfg.planeTiltX),
        sx = Math.sin(cfg.planeTiltX);
      const cz = Math.cos(cfg.planeTiltZ),
        sz = Math.sin(cfg.planeTiltZ);
      const centers = new Array(segsU + 1);
      for (let i = 0; i <= segsU; i++) {
        const u = i / segsU;
        const ang = cfg.startAng + Math.pow(u, 1.15) * cfg.arcLen;
        const rad = T.MathUtils.lerp(cfg.rStart, cfg.rEnd, Math.pow(u, 0.82));
        const x0 = Math.cos(ang) * rad;
        const z0 = Math.sin(ang) * rad;
        const y0 =
          cfg.yLift * Math.pow(1 - u, 1.35) +
          Math.sin(u * Math.PI * 2) * 0.25 * (1 - u);
        const y1 = y0 * cx - z0 * sx;
        const z1 = y0 * sx + z0 * cx;
        const x2 = x0 * cz - y1 * sz;
        const y2 = x0 * sz + y1 * cz;
        centers[i] = [x2, y2, z1];
      }
      for (let i = 0; i <= segsU; i++) {
        const u = i / segsU;
        const taper = Math.sin(Math.pow(u, 0.68) * Math.PI) * (1 - 0.38 * u);
        const halfW = cfg.width * (0.1 + 0.9 * taper);
        const pPrev = centers[Math.max(0, i - 1)];
        const pNext = centers[Math.min(segsU, i + 1)];
        let tx = pNext[0] - pPrev[0],
          ty = pNext[1] - pPrev[1],
          tz = pNext[2] - pPrev[2];
        const tl = Math.hypot(tx, ty, tz) || 1;
        tx /= tl;
        ty /= tl;
        tz /= tl;
        for (let j = 0; j < 2; j++) {
          positions[vPtr * 3] = centers[i][0];
          positions[vPtr * 3 + 1] = centers[i][1];
          positions[vPtr * 3 + 2] = centers[i][2];
          aTangent[vPtr * 3] = tx;
          aTangent[vPtr * 3 + 1] = ty;
          aTangent[vPtr * 3 + 2] = tz;
          aWidthOff[vPtr] = (j - 0.5) * 2 * halfW;
          uvs[vPtr * 2] = u;
          uvs[vPtr * 2 + 1] = j;
          aPalette[vPtr * 3] = cfg.pal;
          aPalette[vPtr * 3 + 1] = cfg.seed;
          aPalette[vPtr * 3 + 2] = cfg.spd;
          vPtr++;
        }
      }
      for (let i = 0; i < segsU; i++) {
        const a = baseV + i * 2,
          b = a + 1,
          c = a + 2,
          d = a + 3;
        indices[iPtr++] = a;
        indices[iPtr++] = b;
        indices[iPtr++] = c;
        indices[iPtr++] = b;
        indices[iPtr++] = d;
        indices[iPtr++] = c;
      }
    }
    const geo = this._track(new T.BufferGeometry());
    geo.setAttribute("position", new T.BufferAttribute(positions, 3));
    geo.setAttribute("aTangent", new T.BufferAttribute(aTangent, 3));
    geo.setAttribute("aWidthOff", new T.BufferAttribute(aWidthOff, 1));
    geo.setAttribute("uv", new T.BufferAttribute(uvs, 2));
    geo.setAttribute("aPalette", new T.BufferAttribute(aPalette, 3));
    geo.setIndex(new T.BufferAttribute(indices, 1));
    const mat = this._regMat(
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: T.NormalBlending,
        side: T.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uPhaseTime: { value: 0 },
          uIgniteArc: { value: 1 },
          uOverdrive: { value: 0 },
          uCollapse: { value: 0 },
          uPulse: { value: 0 },
          uRibbonIntensity: { value: this.params.ribbonIntensity },
          uBrush: { value: this.brushTexture },
          uColGold: { value: this.params.colors.gold },
          uColMagenta: { value: this.params.colors.magenta },
          uColCyan: { value: this.params.colors.cyan },
          uColLime: { value: this.params.colors.lime },
          uColViolet: { value: this.params.colors.violet },
          uColOrange: { value: this.params.colors.orange },
        },
        name: "InwardTidalRibbons",
        ...programs.InwardTidalRibbons,
      }),
    );
    this.allRibbonsMesh = new T.Mesh(geo, mat);
    this.allRibbonsMesh.renderOrder = 15;
    this.tiltedGroup.add(this.allRibbonsMesh);
  }
  _buildSpacetimeCracks() {
    const crackCount = 18;
    const segs = 12;
    const pos = /* @__PURE__ */ new Float32Array(1404);
    const aTan = /* @__PURE__ */ new Float32Array(1404);
    const aWidth = /* @__PURE__ */ new Float32Array(468);
    const uv = /* @__PURE__ */ new Float32Array(936);
    const aMeta = /* @__PURE__ */ new Float32Array(1404);
    const idx = /* @__PURE__ */ new Uint16Array(1296);
    const rand = sequence(88421);
    let vPtr = 0,
      iPtr = 0;
    for (let c = 0; c < crackCount; c++) {
      const baseV = vPtr;
      const ang0 = (c / crackCount) * Math.PI * 2 + (rand() - 0.5) * 0.28;
      const rIn = 1.48 + rand() * 0.65;
      const rOut = 3.8 + rand() * 3.1;
      const zSlope = (rand() - 0.5) * 2.2;
      const maxW = 0.045 + rand() * 0.045;
      const crackSeed = rand();
      const crackPal = c % 3;
      const pts = new Array(13);
      let perpJitter = 0;
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const r = T.MathUtils.lerp(rIn, rOut, u);
        if (i > 0 && i < segs) perpJitter += (rand() - 0.5) * 0.55;
        perpJitter *= 0.72;
        const a = ang0 + perpJitter * 0.16;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r;
        const z = zSlope * u + (rand() - 0.5) * 0.25 * u;
        pts[i] = [x, y, z];
      }
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const pPrev = pts[Math.max(0, i - 1)];
        const pNext = pts[Math.min(segs, i + 1)];
        let tx = pNext[0] - pPrev[0],
          ty = pNext[1] - pPrev[1],
          tz = pNext[2] - pPrev[2];
        const tl = Math.hypot(tx, ty, tz) || 1;
        tx /= tl;
        ty /= tl;
        tz /= tl;
        const halfW =
          maxW *
          (1 - Math.pow(u, 1.35)) *
          (0.35 + 0.65 * Math.sin(u * Math.PI));
        for (let j = 0; j < 2; j++) {
          pos[vPtr * 3] = pts[i][0];
          pos[vPtr * 3 + 1] = pts[i][1];
          pos[vPtr * 3 + 2] = pts[i][2];
          aTan[vPtr * 3] = tx;
          aTan[vPtr * 3 + 1] = ty;
          aTan[vPtr * 3 + 2] = tz;
          aWidth[vPtr] = (j - 0.5) * 2 * halfW;
          uv[vPtr * 2] = u;
          uv[vPtr * 2 + 1] = j;
          aMeta[vPtr * 3] = crackSeed;
          aMeta[vPtr * 3 + 1] = crackPal;
          aMeta[vPtr * 3 + 2] = c < 6 ? 1 : 0;
          vPtr++;
        }
      }
      for (let i = 0; i < segs; i++) {
        const a = baseV + i * 2,
          b = a + 1,
          c0 = a + 2,
          d = a + 3;
        idx[iPtr++] = a;
        idx[iPtr++] = b;
        idx[iPtr++] = c0;
        idx[iPtr++] = b;
        idx[iPtr++] = d;
        idx[iPtr++] = c0;
      }
    }
    const geo = this._track(new T.BufferGeometry());
    geo.setAttribute("position", new T.BufferAttribute(pos, 3));
    geo.setAttribute("aTangent", new T.BufferAttribute(aTan, 3));
    geo.setAttribute("aWidthOff", new T.BufferAttribute(aWidth, 1));
    geo.setAttribute("uv", new T.BufferAttribute(uv, 2));
    geo.setAttribute("aMeta", new T.BufferAttribute(aMeta, 3));
    geo.setIndex(new T.BufferAttribute(idx, 1));
    const mat = this._regMat(
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: T.AdditiveBlending,
        side: T.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uIntroRift: { value: 0 },
          uIgnite: { value: 1 },
          uOverdrive: { value: 0 },
          uCollapse: { value: 0 },
          uPulse: { value: 0 },
          uColCyan: { value: this.params.colors.cyan },
          uColMagenta: { value: this.params.colors.magenta },
          uColGold: { value: this.params.colors.gold },
        },
        name: "SpacetimeCracks",
        ...programs.SpacetimeCracks,
      }),
    );
    this.spacetimeCracksMesh = new T.Mesh(geo, mat);
    this.spacetimeCracksMesh.renderOrder = 13;
    this.group.add(this.spacetimeCracksMesh);
  }
  _buildPrismaticCrystalShards() {
    const geo = this._track(new T.OctahedronGeometry(0.16, 0));
    geo.scale(0.42, 2.25, 0.42);
    geo.computeVertexNormals();
    const count =
      this.quality === "low" ? 36 : this.quality === "medium" ? 54 : 72;
    const aOrbit = new Float32Array(count * 4);
    const aMeta = new Float32Array(count * 4);
    const rand = sequence(41927);
    for (let i = 0; i < count; i++) {
      aOrbit[i * 4] = 4.8 + rand() * 3;
      aOrbit[i * 4 + 1] = rand() * Math.PI * 2;
      aOrbit[i * 4 + 2] = 0.24 + rand() * 0.36;
      aOrbit[i * 4 + 3] = (rand() - 0.5) * 2.6;
      aMeta[i * 4] = 0.65 + rand() * 1.1;
      aMeta[i * 4 + 1] = i % 6;
      aMeta[i * 4 + 2] = rand();
      aMeta[i * 4 + 3] = 2 + rand() * 4.5;
    }
    geo.setAttribute("aOrbit", new T.InstancedBufferAttribute(aOrbit, 4));
    geo.setAttribute("aMeta", new T.InstancedBufferAttribute(aMeta, 4));
    const mat = this._regMat(
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: T.NormalBlending,
        side: T.FrontSide,
        uniforms: {
          uTime: { value: 0 },
          uPhaseTime: { value: 0 },
          uIgniteArc: { value: 1 },
          uOverdrive: { value: 0 },
          uCollapse: { value: 0 },
          uColCyan: { value: this.params.colors.cyan },
          uColMagenta: { value: this.params.colors.magenta },
          uColGold: { value: this.params.colors.gold },
          uColLime: { value: this.params.colors.lime },
          uColViolet: { value: this.params.colors.violet },
          uColOrange: { value: this.params.colors.orange },
        },
        name: "PrismaticCrystalShards",
        ...programs.PrismaticCrystalShards,
      }),
    );
    const mesh = new T.InstancedMesh(geo, mat, count);

    mesh.frustumCulled = false;
    mesh.renderOrder = 19;
    this.crystalShardsMesh = mesh;
    this.tiltedGroup.add(mesh);
  }
  _buildInfallingFilaments() {
    const p1 = new T.PlaneGeometry(0.032, 0.92);
    const p2 = new T.PlaneGeometry(0.032, 0.92);
    p2.rotateY(Math.PI / 2);
    const pos = new Float32Array(p1.attributes.position.array.length * 2);
    const uv = new Float32Array(p1.attributes.uv.array.length * 2);
    const idx = new Uint16Array(p1.index!.array.length * 2);
    pos.set(p1.attributes.position.array, 0);
    pos.set(p2.attributes.position.array, p1.attributes.position.array.length);
    uv.set(p1.attributes.uv.array, 0);
    uv.set(p2.attributes.uv.array, p1.attributes.uv.array.length);
    idx.set(p1.index!.array, 0);
    const off = p1.attributes.position.count;
    for (let i = 0; i < p2.index!.count; i++)
      idx[p1.index!.count + i] = p2.index!.array[i] + off;
    p1.dispose();
    p2.dispose();
    const geo = this._track(new T.BufferGeometry());
    geo.setAttribute("position", new T.BufferAttribute(pos, 3));
    geo.setAttribute("uv", new T.BufferAttribute(uv, 2));
    geo.setIndex(new T.BufferAttribute(idx, 1));
    const count =
      this.quality === "low" ? 120 : this.quality === "medium" ? 180 : 240;
    const aStreak = new Float32Array(count * 4);
    const aMeta = new Float32Array(count * 3);
    const rand = sequence(5519);
    for (let i = 0; i < count; i++) {
      aStreak[i * 4] = 4.6 + rand() * 5.2;
      aStreak[i * 4 + 1] = rand() * Math.PI * 2;
      aStreak[i * 4 + 2] = 0.42 + rand() * 0.72;
      aStreak[i * 4 + 3] = (rand() - 0.5) * 4.2;
      aMeta[i * 3] = 0.55 + rand() * 1.15;
      aMeta[i * 3 + 1] = i % 6;
      aMeta[i * 3 + 2] = rand();
    }
    geo.setAttribute("aStreak", new T.InstancedBufferAttribute(aStreak, 4));
    geo.setAttribute("aMeta", new T.InstancedBufferAttribute(aMeta, 3));
    const mat = this._regMat(
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: T.AdditiveBlending,
        side: T.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uPhaseTime: { value: 0 },
          uIntroRift: { value: 0 },
          uIgniteArc: { value: 1 },
          uOverdrive: { value: 0 },
          uCollapse: { value: 0 },
          uColCyan: { value: this.params.colors.cyan },
          uColMagenta: { value: this.params.colors.magenta },
          uColLime: { value: this.params.colors.lime },
          uColGold: { value: this.params.colors.gold },
          uColOrange: { value: this.params.colors.orange },
          uColViolet: { value: this.params.colors.violet },
        },
        name: "InfallingFilaments",
        ...programs.InfallingFilaments,
      }),
    );
    const mesh = new T.InstancedMesh(geo, mat, count);

    mesh.frustumCulled = false;
    mesh.renderOrder = 21;
    this.microStreaksMesh = mesh;
    this.tiltedGroup.add(mesh);
  }
  _buildInstantWhiteHotFlash() {
    const geo = this._track(new T.PlaneGeometry(21, 21, 1, 1));
    const mat = this._regMat(
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: T.AdditiveBlending,
        side: T.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uFlashT: { value: -1 },
          uFlashStrength: { value: 0 },
          uTiltRad: { value: T.MathUtils.degToRad(this.params.tiltDeg) },
          uFlareIntensity: { value: this.params.flareIntensity },
          uColGold: { value: this.params.colors.gold },
          uColCyan: { value: this.params.colors.cyan },
          uColMagenta: { value: this.params.colors.magenta },
        },
        name: "InstantWhiteHotFlash",
        ...programs.InstantWhiteHotFlash,
      }),
    );
    this.instantFlashMesh = new T.Mesh(geo, mat);
    this.instantFlashMesh.renderOrder = 36;
    this.group.add(this.instantFlashMesh);
  }
  _buildRotatingBrokenArcs() {
    const arcCount = 14;
    const segsU = 24;
    const pos = /* @__PURE__ */ new Float32Array(2100);
    const uv = /* @__PURE__ */ new Float32Array(1400);
    const aMeta = /* @__PURE__ */ new Float32Array(2800);
    const idx = /* @__PURE__ */ new Uint16Array(2016);
    const rand = sequence(73319);
    let vPtr = 0,
      iPtr = 0;
    for (let k = 0; k < arcCount; k++) {
      const baseV = vPtr;
      const startAng = rand() * Math.PI * 2;
      const arcSpan = 0.95 + rand() * 1.45;
      const baseR = 2.1 + rand() * 2.6;
      const halfW = 0.075 + rand() * 0.125;
      const tiltX = (rand() - 0.5) * 1.65;
      const tiltY = (rand() - 0.5) * 1.65;
      const cx = Math.cos(tiltX),
        sx = Math.sin(tiltX);
      const cy = Math.cos(tiltY),
        sy = Math.sin(tiltY);
      const rotSpeed = (k % 2 === 0 ? 1 : -1) * (2.8 + rand() * 2.2);
      const expandScale = 1.45 + rand() * 1.25;
      const delay = rand() * 0.18;
      const pal = k % 4;
      for (let i = 0; i <= segsU; i++) {
        const u = i / segsU;
        const ang = startAng + u * arcSpan;
        const taper = Math.sin(Math.pow(u, 0.72) * Math.PI);
        for (let j = 0; j < 2; j++) {
          const v = j;
          const r = baseR + (v - 0.5) * 2 * halfW * (0.15 + 0.85 * taper);
          const x0 = Math.cos(ang) * r;
          const y0 = Math.sin(ang) * r;
          const z0 = 0;
          const y1 = y0 * cx - z0 * sx;
          const z1 = y0 * sx + z0 * cx;
          const x2 = x0 * cy + z1 * sy;
          const z2 = -x0 * sy + z1 * cy;
          pos[vPtr * 3] = x2;
          pos[vPtr * 3 + 1] = y1;
          pos[vPtr * 3 + 2] = z2;
          uv[vPtr * 2] = u;
          uv[vPtr * 2 + 1] = v;
          aMeta[vPtr * 4] = rotSpeed;
          aMeta[vPtr * 4 + 1] = expandScale;
          aMeta[vPtr * 4 + 2] = delay;
          aMeta[vPtr * 4 + 3] = pal;
          vPtr++;
        }
      }
      for (let i = 0; i < segsU; i++) {
        const a = baseV + i * 2,
          b = a + 1,
          c = a + 2,
          d = a + 3;
        idx[iPtr++] = a;
        idx[iPtr++] = b;
        idx[iPtr++] = c;
        idx[iPtr++] = b;
        idx[iPtr++] = d;
        idx[iPtr++] = c;
      }
    }
    const geo = this._track(new T.BufferGeometry());
    geo.setAttribute("position", new T.BufferAttribute(pos, 3));
    geo.setAttribute("uv", new T.BufferAttribute(uv, 2));
    geo.setAttribute("aMeta", new T.BufferAttribute(aMeta, 4));
    geo.setIndex(new T.BufferAttribute(idx, 1));
    const mat = this._regMat(
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: T.AdditiveBlending,
        side: T.DoubleSide,
        uniforms: {
          uArcT: { value: -1 },
          uArcIntensity: { value: 0 },
          uArcExpand: { value: 1 },
          uBrush: { value: this.brushTexture },
          uColGold: { value: this.params.colors.gold },
          uColCyan: { value: this.params.colors.cyan },
          uColMagenta: { value: this.params.colors.magenta },
          uColLime: { value: this.params.colors.lime },
        },
        name: "RotatingBrokenArcs",
        ...programs.RotatingBrokenArcs,
      }),
    );
    this.brokenArcsMesh = new T.Mesh(geo, mat);
    this.brokenArcsMesh.renderOrder = 26;
    this.tiltedGroup.add(this.brokenArcsMesh);
  }
  _buildRainbowPrismFan() {
    const geo = this._track(new T.RingGeometry(1.55, 5.85, 72, 1));
    const mat = this._regMat(
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: T.AdditiveBlending,
        side: T.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uIgniteArc: { value: 1 },
          uOverdrive: { value: 0 },
          uCollapse: { value: 0 },
          uPulse: { value: 0 },
          uTiltRad: { value: T.MathUtils.degToRad(this.params.tiltDeg) },
          uFlareIntensity: { value: this.params.flareIntensity },
          uColGold: { value: this.params.colors.gold },
          uColCyan: { value: this.params.colors.cyan },
          uColMagenta: { value: this.params.colors.magenta },
          uColLime: { value: this.params.colors.lime },
          uColViolet: { value: this.params.colors.violet },
          uColOrange: { value: this.params.colors.orange },
        },
        name: "RainbowPrismFan",
        ...programs.RainbowPrismFan,
      }),
    );
    this.prismFanMesh = new T.Mesh(geo, mat);
    this.prismFanMesh.renderOrder = 9;
    this.coreGroup.add(this.prismFanMesh);
  }
  _buildJewelStarFlares() {
    const geo = this._track(new T.PlaneGeometry(1, 1));
    const count = 32;
    const aFlare = /* @__PURE__ */ new Float32Array(128);
    const aMeta = /* @__PURE__ */ new Float32Array(96);
    const anchors = [
      [2.55, 1.65, 0.55, 3.65],
      [-2.65, -1.68, 0.55, 3.1],
      [3.85, 2.45, 0.42, 2.45],
      [-1.75, 4.35, 0.6, 2.85],
      [1.85, -4.15, 0.6, 2.35],
      [-4.1, 0.45, 0.48, 2.15],
    ];
    const rand = sequence(9103);
    for (let i = 0; i < count; i++) {
      if (i < anchors.length) {
        aFlare[i * 4] = anchors[i][0];
        aFlare[i * 4 + 1] = anchors[i][1];
        aFlare[i * 4 + 2] = anchors[i][2];
        aFlare[i * 4 + 3] = anchors[i][3];
      } else {
        const ang = rand() * Math.PI * 2;
        const r = 2.6 + rand() * 5.2;
        aFlare[i * 4] = Math.cos(ang) * r;
        aFlare[i * 4 + 1] = Math.sin(ang) * r;
        aFlare[i * 4 + 2] = (rand() - 0.5) * 2.2;
        aFlare[i * 4 + 3] =
          i < 16 ? 1.15 + rand() * 0.85 : 0.55 + rand() * 0.65;
      }
      aMeta[i * 3] = rand() * Math.PI * 2;
      aMeta[i * 3 + 1] = i < 6 ? 0.558 : (rand() - 0.5) * 0.7;
      aMeta[i * 3 + 2] = i % 4;
    }
    geo.setAttribute("aFlare", new T.InstancedBufferAttribute(aFlare, 4));
    geo.setAttribute("aMeta", new T.InstancedBufferAttribute(aMeta, 3));
    const mat = this._regMat(
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: T.AdditiveBlending,
        side: T.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uPhaseTime: { value: 0 },
          uIgniteDisk: { value: 1 },
          uOverdrive: { value: 0 },
          uCollapse: { value: 0 },
          uPulse: { value: 0 },
          uFlareIntensity: { value: this.params.flareIntensity },
          uColCyan: { value: this.params.colors.cyan },
          uColMagenta: { value: this.params.colors.magenta },
          uColGold: { value: this.params.colors.gold },
        },
        name: "JewelStarFlares",
        ...programs.JewelStarFlares,
      }),
    );
    const mesh = new T.InstancedMesh(geo, mat, count);

    mesh.frustumCulled = false;
    mesh.renderOrder = 30;
    this.starFlaresMesh = mesh;
    this.group.add(mesh);
  }
  _buildSingularityRiftAndNova() {
    const geo = this._track(new T.PlaneGeometry(23, 23, 1, 1));
    const mat = this._regMat(
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: T.AdditiveBlending,
        side: T.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uIntroRift: { value: 0 },
          uPinch: { value: 0 },
          uIntroBurst: { value: 0 },
          uCollapse: { value: 0 },
          uFinale: { value: 0 },
          uFinaleIntensity: { value: this.params.finaleIntensity },
          uTiltRad: { value: T.MathUtils.degToRad(this.params.tiltDeg) },
          uBrush: { value: this.brushTexture },
          uColGold: { value: this.params.colors.gold },
          uColCyan: { value: this.params.colors.cyan },
          uColMagenta: { value: this.params.colors.magenta },
          uColLime: { value: this.params.colors.lime },
          uColViolet: { value: this.params.colors.violet },
        },
        name: "SingularityRiftAndNova",
        ...programs.SingularityRiftAndNova,
      }),
    );
    this.eventRingMesh = new T.Mesh(geo, mat);
    this.eventRingMesh.renderOrder = 32;
    this.group.add(this.eventRingMesh);
  }
  _buildSupernovaStardust() {
    const geo = this._track(new T.PlaneGeometry(1, 1));
    const count =
      this.quality === "low" ? 120 : this.quality === "medium" ? 180 : 240;
    const lanceCount = Math.floor(count * 0.42);
    const aDir = new Float32Array(count * 4);
    const aMeta = new Float32Array(count * 4);
    const aKind = new Float32Array(count);
    const rand = sequence(61209);
    for (let i = 0; i < count; i++) {
      const isLance = i < lanceCount;
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      const dx = Math.sin(phi) * Math.cos(theta);
      const dy = Math.cos(phi) * (isLance ? 0.78 : 0.85);
      const dz = Math.sin(phi) * Math.sin(theta);
      const len = Math.hypot(dx, dy, dz) || 1;
      aDir[i * 4] = dx / len;
      aDir[i * 4 + 1] = dy / len;
      aDir[i * 4 + 2] = dz / len;
      aDir[i * 4 + 3] = isLance ? 4.8 + rand() * 6.8 : 2.8 + rand() * 7.6;
      aMeta[i * 4] = isLance ? 0.34 + rand() * 0.46 : 0.24 + rand() * 0.74;
      aMeta[i * 4 + 1] = i % 6;
      aMeta[i * 4 + 2] = rand() * Math.PI * 2;
      aMeta[i * 4 + 3] = isLance ? 0.48 + rand() * 0.26 : 0.72 + rand() * 0.24;
      aKind[i] = isLance ? 1 : 0;
    }
    geo.setAttribute("aDir", new T.InstancedBufferAttribute(aDir, 4));
    geo.setAttribute("aMeta", new T.InstancedBufferAttribute(aMeta, 4));
    geo.setAttribute("aKind", new T.InstancedBufferAttribute(aKind, 1));
    const mat = this._regMat(
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: T.AdditiveBlending,
        side: T.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uFinale: { value: 0 },
          uFinaleIntensity: { value: this.params.finaleIntensity },
          uColCyan: { value: this.params.colors.cyan },
          uColMagenta: { value: this.params.colors.magenta },
          uColGold: { value: this.params.colors.gold },
          uColLime: { value: this.params.colors.lime },
          uColViolet: { value: this.params.colors.violet },
          uColOrange: { value: this.params.colors.orange },
        },
        name: "SupernovaStardust",
        ...programs.SupernovaStardust,
      }),
    );
    const mesh = new T.InstancedMesh(geo, mat, count);

    mesh.frustumCulled = false;
    mesh.renderOrder = 34;
    this.stardustMesh = mesh;
    this.group.add(mesh);
  }
  setParam(
    key: Exclude<keyof Options, Palette | "quality" | "size" | "speed">,
    value: number,
  ) {
    this.params[key] = value;
    if (key === "tiltDeg") {
      value = T.MathUtils.degToRad(value);
      this.tiltedGroup.rotation.z = value;
    }
    const bindings: Record<string, string> = {
      tiltDeg: "uTiltRad",
      ribbonIntensity: "uRibbonIntensity",
      flareIntensity: "uFlareIntensity",
      jetIntensity: "uJetIntensity",
      finaleIntensity: "uFinaleIntensity",
    };
    const uniform = bindings[key];
    if (uniform)
      for (const mat of this._shaderMaterials) {
        if (mat.uniforms[uniform]) mat.uniforms[uniform].value = value;
      }
  }
  setColor(slot: Palette, hex: string) {
    this.params.colors[slot].set(hex);
  }
  _computeTimelineState(cyc: number) {
    const W = 1.54;
    let phaseTime = cyc;
    if (cyc > 7.2 && cyc <= 8.74) {
      const s = (cyc - 7.2) / W;
      phaseTime = cyc + ((2.6 * W) / 3) * s * s * s;
    } else if (cyc > 8.74) phaseTime = cyc + (2.6 * W) / 3 + 2.6 * (cyc - 8.74);
    const introRift = cyc < 0.58 ? T.MathUtils.clamp(cyc / 0.56, 0, 1) : 0;
    const introPinch =
      cyc >= 0.4 && cyc < 0.57
        ? Math.sin(T.MathUtils.clamp((cyc - 0.4) / 0.16, 0, 1) * Math.PI * 0.85)
        : 0;
    const introBurst =
      cyc >= 0.56 && cyc < 1.48
        ? T.MathUtils.clamp((cyc - 0.56) / 0.92, 0, 1)
        : 0;
    let tidalPulse = 0;
    let tidalArcT = -1;
    if (cyc >= 2.25 && cyc < 7.2) {
      const beatCycle = (cyc - 2.25) % 1.8;
      const beatNorm = beatCycle / 1.8;
      if (beatCycle < 0.85) {
        const b = beatCycle / 0.85;
        tidalPulse = Math.exp(-b * 4.2) * T.MathUtils.smoothstep(b, 0, 0.08);
        tidalArcT = b;
      }
      tidalPulse = Math.max(tidalPulse, 0.22 * Math.sin(beatNorm * Math.PI));
    }
    const overdrive =
      cyc > 7.2 && cyc < 8.74 ? T.MathUtils.smoothstep(cyc, 7.2, 8.1) : 0;
    const cp = T.MathUtils.clamp((cyc - 8.12) / 0.618, 0, 1);
    const collapse = cyc < 8.74 ? cp * cp : 1;
    const endPinch =
      cyc >= 8.54 && cyc < 8.74
        ? Math.pow(T.MathUtils.clamp((cyc - 8.54) / 0.195, 0, 1), 2)
        : 0;
    const pinch = Math.max(introPinch, endPinch);
    const finale =
      cyc >= 8.74 ? T.MathUtils.clamp((cyc - 8.74) / 1.22, 0, 1) : 0;
    const finGain = this.params.finaleIntensity;
    let flashT = -1,
      flashStrength = 0;
    if (cyc >= 0.56 && cyc < 0.96) {
      flashT = (cyc - 0.56) / 0.4;
      flashStrength = 1.08;
    } else if (cyc >= 8.74 && cyc < 9.2) {
      flashT = (cyc - 8.74) / 0.46;
      flashStrength = 1.68 * finGain;
    }
    let arcT = -1,
      arcIntensity = 0,
      arcExpand = 1;
    if (cyc >= 0.56 && cyc < 1.46) {
      arcT = (cyc - 0.56) / 0.9;
      arcIntensity = 1;
      arcExpand = 1;
    } else if (cyc >= 8.74 && cyc < 9.58) {
      arcT = (cyc - 8.74) / 0.84;
      arcIntensity = 1.48 * finGain;
      arcExpand = 1.38;
    } else if (tidalArcT >= 0 && tidalArcT < 1) {
      arcT = tidalArcT;
      arcIntensity = 0.45;
      arcExpand = 1;
    }
    let coreScaleMult = 0.001;
    if (cyc < 0.56) coreScaleMult = 0.001;
    else if (cyc < 0.72) {
      const p = (cyc - 0.56) / 0.16;
      coreScaleMult = 1.22 * (1 - Math.pow(1 - p, 3));
    } else if (cyc < 1.14) {
      const p = (cyc - 0.72) / 0.42;
      coreScaleMult = 1.22 - 0.22 * T.MathUtils.smoothstep(p, 0, 1);
    } else if (cyc < 7.2) coreScaleMult = 1;
    else if (cyc < 8.12)
      coreScaleMult = 1 + 0.08 * T.MathUtils.smoothstep(cyc, 7.2, 8.12);
    else if (cyc < 8.74) coreScaleMult = Math.max(0.001, 1.08 * (1 - cp * cp));
    const igniteCore = T.MathUtils.smoothstep(cyc, 0.55, 0.76);
    const igniteJet = T.MathUtils.smoothstep(cyc, 0.56, 0.82);
    const igniteDisk = T.MathUtils.smoothstep(cyc, 0.57, 1.08);
    const igniteHalo = T.MathUtils.smoothstep(cyc, 0.62, 1.28);
    const igniteArc = T.MathUtils.smoothstep(cyc, 0.64, 1.58);
    return {
      phaseTime,
      introRift,
      pinch,
      introBurst,
      tidalPulse,
      overdrive,
      collapse,
      finale,
      flashT,
      flashStrength,
      arcT,
      arcIntensity,
      arcExpand,
      coreScaleMult,
      igniteCore,
      igniteJet,
      igniteDisk,
      igniteHalo,
      igniteArc,
    };
  }
  syncLensingPass(
    lensingPass: ReturnType<typeof createLens>,
    camera: T.PerspectiveCamera,
    aspect: number,
  ) {
    const u = lensingPass.uniforms;
    this.group.getWorldPosition(this._tmpVec3);
    const camDist = Math.max(camera.position.distanceTo(this._tmpVec3), 2.5);
    this._tmpVec3B.copy(this._tmpVec3).project(camera);
    u.uCenter.value.set(
      this._tmpVec3B.x * 0.5 + 0.5,
      this._tmpVec3B.y * 0.5 + 0.5,
    );
    u.uAspect.value = aspect;
    this._tmpScale.setFromMatrixScale(this.group.matrixWorld);
    const halfH = camDist / camera.projectionMatrix.elements[5];
    const worldRadius =
      1.36 * this.params.coreScale * Math.max(this._tmpScale.x, 0.001);
    u.uHorizonRadius.value = T.MathUtils.clamp(
      (worldRadius / halfH) * 0.5,
      0.022,
      0.35,
    );
    const cyc = ((this.time % this.duration) + this.duration) % this.duration;
    const st = this.state;
    const wellFade = 1 - T.MathUtils.smoothstep(cyc, 8.7, 8.75);
    const shockFade = 1 - T.MathUtils.smoothstep(cyc, 8.95, 9.72);
    let shockWave = 0,
      shockRadius = 1.2;
    if (st.introBurst > 0.005) {
      const eB = 1 - Math.pow(1 - st.introBurst, 2.2);
      shockWave =
        Math.sin(st.introBurst * Math.PI) * (1 - st.introBurst * 0.35);
      shockRadius = T.MathUtils.lerp(1.15, 4.4, eB);
    } else if (cyc >= 8.74 && cyc < 9.66) {
      const f = T.MathUtils.clamp((cyc - 8.74) / 0.92, 0, 1);
      const eF = 1 - Math.pow(1 - f, 2.5);
      shockWave =
        Math.sin(Math.min(f * 5, 1) * Math.PI * 0.5) *
        Math.pow(1 - f, 1.25) *
        1.55 *
        this.params.finaleIntensity;
      shockRadius = T.MathUtils.lerp(0.85, 5.8, eF);
    } else if (st.tidalPulse > 0.08) {
      const beatCycle = (cyc - 2.25) % 1.8;
      const b = T.MathUtils.clamp(beatCycle / 0.85, 0, 1);
      shockWave = (1 - b) * 0.55;
      shockRadius = T.MathUtils.lerp(1.25, 3.6, 1 - Math.pow(1 - b, 2));
    }
    u.uTime.value = this.time;
    u.uWarpStrength.value =
      this.params.warpStrength *
      (1 + 0.55 * st.collapse * wellFade) *
      shockFade;
    u.uWarpRadius.value = this.params.warpRadius * (1.18 - 0.25 * st.collapse);
    u.uChromaticStrength.value =
      this.params.chromaticStrength *
      (1.15 +
        0.72 * st.collapse * wellFade +
        0.35 * st.tidalPulse +
        0.55 * shockWave);
    u.uIgnite.value = st.igniteCore * wellFade;
    u.uOverdrive.value =
      Math.max(st.overdrive, st.collapse * 0.95, st.tidalPulse * 0.45) *
      wellFade;
    if (u.uPinch) u.uPinch.value = cyc > 8 ? st.pinch * 0.35 : st.pinch;
    if (u.uShockWave) u.uShockWave.value = shockWave * shockFade;
    if (u.uShockRadius) u.uShockRadius.value = shockRadius;
    u.uColorCyan.value.copy(this.params.colors.cyan);
    u.uColorMagenta.value.copy(this.params.colors.magenta);
    u.uColorGold.value.copy(this.params.colors.gold);
  }
  setTime(t: number, camera: T.PerspectiveCamera) {
    this.time = ((t % this.duration) + this.duration) % this.duration;
    const cyc = this.time;
    const st = this._computeTimelineState(cyc);
    this.state = st;
    const coreAlive =
      st.igniteCore * (1 - T.MathUtils.smoothstep(cyc, 8.7, 8.75));
    const u = this.timeline;
    u.uTime.value = cyc;
    u.uPhaseTime.value = st.phaseTime;
    u.uIgnite.value = coreAlive;
    u.uIgniteJet.value = st.igniteJet;
    u.uIgniteDisk.value = st.igniteDisk;
    u.uIgniteHalo.value = st.igniteHalo;
    u.uIgniteArc.value = st.igniteArc;
    u.uOverdrive.value = st.overdrive;
    u.uCollapse.value = st.collapse;
    u.uPulse.value = st.tidalPulse;
    u.uIntroRift.value = st.introRift;
    u.uPinch.value = st.pinch;
    u.uIntroBurst.value = st.introBurst;
    u.uFinale.value = st.finale;
    u.uFlashT.value = st.flashT;
    u.uFlashStrength.value = st.flashStrength;
    u.uArcT.value = st.arcT;
    u.uArcIntensity.value = st.arcIntensity;
    u.uArcExpand.value = st.arcExpand;
    const pulseScale =
      this.params.coreScale *
      st.coreScaleMult *
      (1 +
        0.032 *
          st.overdrive *
          (1 - st.collapse) *
          Math.sin(st.phaseTime * 7.5) +
        0.035 * st.tidalPulse);
    this.coreGroup.scale.setScalar(pulseScale);
    const coreVis = st.coreScaleMult > 0.005;
    this.coreGroup.visible = coreVis;
    const notVoid = st.finale < 0.005;
    const jetActive = this.params.jetIntensity > 0.005;
    const ribActive = this.params.ribbonIntensity > 0.005;
    const flareActive = this.params.flareIntensity > 0.005;
    const finaleActive = this.params.finaleIntensity > 0.005;
    this.voidAuraMesh.visible = coreVis && notVoid;
    this.photonRing.visible = coreVis && notVoid && flareActive;
    this.prominencesMesh.visible =
      coreVis && st.igniteHalo > 0.005 && st.collapse < 0.995 && notVoid;
    this.accretionDisk.visible =
      st.igniteDisk > 0.005 && st.collapse < 0.995 && notVoid && ribActive;
    this.bentArchesMesh.visible =
      st.igniteHalo > 0.005 && st.collapse < 0.995 && notVoid;
    this.polarJetsMesh.visible =
      st.igniteJet > 0.005 && st.collapse < 0.995 && notVoid && jetActive;
    this.jetHelicesMesh.visible =
      st.igniteJet > 0.005 && st.collapse < 0.995 && notVoid && jetActive;
    this.jetMachRingsMesh.visible =
      st.igniteJet > 0.02 && st.collapse < 0.99 && notVoid && jetActive;
    this.allRibbonsMesh.visible =
      st.igniteArc > 0.005 && st.collapse < 0.995 && notVoid && ribActive;
    this.spacetimeCracksMesh.visible =
      (st.introRift > 0.005 || (coreVis && st.collapse < 0.995)) && notVoid;
    this.crystalShardsMesh.visible =
      st.igniteArc > 0.015 && st.collapse < 0.995 && notVoid;
    this.microStreaksMesh.visible =
      (st.introRift > 0.005 || st.igniteArc > 0.005 || st.collapse > 0.01) &&
      st.collapse < 0.995 &&
      notVoid;
    this.instantFlashMesh.visible =
      st.flashT >= 0 &&
      st.flashT < 1 &&
      st.flashStrength > 0.005 &&
      flareActive;
    this.brokenArcsMesh.visible =
      st.arcT >= 0 && st.arcT < 1 && st.arcIntensity > 0.01;
    this.prismFanMesh.visible =
      coreVis &&
      st.igniteArc > 0.015 &&
      st.collapse < 0.99 &&
      notVoid &&
      flareActive;
    this.starFlaresMesh.visible =
      st.igniteDisk > 0.005 && st.collapse < 0.995 && notVoid && flareActive;
    this.eventRingMesh.visible =
      st.introRift > 0.005 ||
      st.introBurst > 0.005 ||
      (st.collapse > 0.14 && st.finale < 0.015) ||
      (st.finale > 0.002 && st.finale < 0.96 && finaleActive);
    this.stardustMesh.visible =
      st.finale > 0.001 && st.finale < 0.97 && finaleActive;
    if (camera) {
      this.group.getWorldQuaternion(this._tmpInvQuat).invert();
      this._tmpQuat.copy(camera.quaternion).premultiply(this._tmpInvQuat);
      this.voidAuraMesh.quaternion.copy(this._tmpQuat);
      this.photonRing.quaternion.copy(this._tmpQuat);
      this.prominencesMesh.quaternion.copy(this._tmpQuat);
      this.prismFanMesh.quaternion.copy(this._tmpQuat);
      this.eventRingMesh.quaternion.copy(this._tmpQuat);
      this.instantFlashMesh.quaternion.copy(this._tmpQuat);
      this._tmpVec3.setFromMatrixPosition(this.group.matrixWorld);
      this._tmpCamDir
        .subVectors(camera.position, this._tmpVec3)
        .applyQuaternion(this._tmpInvQuat)
        .normalize();
      this.voidAuraMesh.position.copy(this._tmpCamDir).multiplyScalar(-0.65);
      this.prismFanMesh.position.copy(this._tmpCamDir).multiplyScalar(-0.48);
      this.photonRing.position.copy(this._tmpCamDir).multiplyScalar(0.02);
      this.prominencesMesh.position.copy(this._tmpCamDir).multiplyScalar(0.04);
      this.eventRingMesh.position.copy(this._tmpCamDir).multiplyScalar(0.18);
      this.instantFlashMesh.position.copy(this._tmpCamDir).multiplyScalar(0.3);
      this.tiltedGroup.getWorldQuaternion(this._tmpTiltedInvQuat).invert();
      this._tmpLocalCam
        .subVectors(camera.position, this._tmpVec3)
        .applyQuaternion(this._tmpTiltedInvQuat)
        .normalize();
      const horiz = Math.hypot(this._tmpLocalCam.x, this._tmpLocalCam.z);
      if (horiz > 0.06)
        this._lastEinsteinAzimuth = Math.atan2(
          this._tmpLocalCam.x,
          this._tmpLocalCam.z,
        );
      this.einsteinGroup.rotation.y = this._lastEinsteinAzimuth;
      const poleFade = T.MathUtils.smoothstep(horiz, 0.14, 0.48);
      if (this.bentArchesMesh.material.uniforms.uPoleFade)
        this.bentArchesMesh.material.uniforms.uPoleFade.value = poleFade;
    }
  }
  dispose() {
    if (!this._disposables.length) return;
    for (const resource of this._disposables) resource.dispose();
    this._disposables.length = 0;
    this._shaderMaterials.length = 0;
    BlackHole._releaseSharedBrushTexture();
  }
}
