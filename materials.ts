import {
  Color3, DynamicTexture, FresnelParameters, StandardMaterial, Texture, Constants, type Scene,
} from './babylon';
import { mulberry32, signalState, type RGB } from './util';

export const FACADE_TW = 32; // un motif = 8 baies de 4 m
export const FACADE_TH = 28.8; // 8 étages de 3,6 m
export const STYLE = { GLASS: 0, CONCRETE: 1, BRICK: 2, STUCCO: 3, INDUSTRIAL: 4 };

function mkTex(scene: Scene, name: string, w: number, h: number, mips = true) {
  const t = new DynamicTexture(name, { width: w, height: h }, scene, mips, Texture.TRILINEAR_SAMPLINGMODE);
  t.wrapU = Texture.WRAP_ADDRESSMODE; t.wrapV = Texture.WRAP_ADDRESSMODE;
  t.anisotropicFilteringLevel = 4;
  return t;
}

function drawFacade(scene: Scene, style: number, size: number) {
  const dif = mkTex(scene, 'facD' + style, size, size);
  const emi = mkTex(scene, 'facE' + style, size, size);
  const d = dif.getContext() as CanvasRenderingContext2D;
  const e = emi.getContext() as CanvasRenderingContext2D;
  const cell = size / 8;
  const rnd = mulberry32(1234 + style * 77);
  // fond
  const bg = ['#4c6475', '#b3b0a6', '#8d4c3b', '#e8dfcc', '#8c969b'][style];
  d.fillStyle = bg; d.fillRect(0, 0, size, size);
  e.fillStyle = '#000'; e.fillRect(0, 0, size, size);
  if (style === 2) { // briques
    for (let y = 0; y < size; y += 6) for (let x = 0; x < size; x += 14) { d.fillStyle = `rgba(${rnd() < 0.5 ? '40,10,5' : '255,200,170'},${0.06 + rnd() * 0.08})`; d.fillRect(x + (y / 6 % 2) * 7, y, 13, 5); }
  }
  if (style === 4) { for (let x = 0; x < size; x += 5) { d.fillStyle = x % 10 === 0 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.08)'; d.fillRect(x, 0, 2, size); } }
  if (style === 1) { for (let k = 0; k < 600; k++) { d.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},0.05)`; d.fillRect(rnd() * size, rnd() * size, 3, 3); } }
  const warm = ['#ffd98a', '#ffe9b8', '#ffc870', '#cfe6ff', '#fff2d0'];
  for (let fy = 0; fy < 8; fy++) for (let fx = 0; fx < 8; fx++) {
    const x = fx * cell, y = fy * cell; const lit = rnd() < (style === 4 ? 0.2 : 0.42);
    const wc = warm[Math.floor(rnd() * warm.length)];
    const drawWin = (wx: number, wy: number, ww: number, wh: number) => {
      if (style === 0) { const g = d.createLinearGradient(wx, wy, wx + ww, wy + wh); g.addColorStop(0, lit ? '#a58f58' : '#8fb7cf'); g.addColorStop(1, lit ? '#7d6a3f' : '#1e3446'); d.fillStyle = g; }
      else d.fillStyle = lit ? '#9d8650' : '#1c2a35';
      d.fillRect(wx, wy, ww, wh);
      if (lit) { e.fillStyle = wc; e.fillRect(wx, wy, ww, wh); }
      d.fillStyle = 'rgba(0,0,0,0.35)'; d.fillRect(wx, wy + wh / 2 - 1, ww, 2); d.fillRect(wx + ww / 2 - 1, wy, 2, wh); // croisillons
    };
    const s = cell / 64;
    if (style === 0) { drawWin(x + 2 * s, y + 3 * s, 60 * s, 58 * s); }
    else if (style === 1) { d.fillStyle = '#7d7a72'; d.fillRect(x, y + 6 * s, cell, 3 * s); drawWin(x + 4 * s, y + 14 * s, 56 * s, 34 * s); }
    else if (style === 2) { d.fillStyle = '#e8e0d4'; d.fillRect(x + 14 * s, y + 8 * s, 36 * s, 46 * s); drawWin(x + 17 * s, y + 11 * s, 30 * s, 40 * s); }
    else if (style === 3) { drawWin(x + 18 * s, y + 14 * s, 28 * s, 34 * s); d.fillStyle = '#4d7a58'; d.fillRect(x + 10 * s, y + 14 * s, 7 * s, 34 * s); d.fillRect(x + 47 * s, y + 14 * s, 7 * s, 34 * s); }
    else if (fy % 4 === 1) { drawWin(x + 6 * s, y + 18 * s, 52 * s, 20 * s); }
  }
  dif.update(); emi.update();
  return { dif, emi };
}

export class Mats {
  plain: StandardMaterial; fa: StandardMaterial[] = []; neon: Record<string, StandardMaterial> = {};
  glow: StandardMaterial; lamp: StandardMaterial; sigNS: StandardMaterial; sigEW: StandardMaterial;
  glass: StandardMaterial; dark: StandardMaterial; chrome: StandardMaterial; water: StandardMaterial; gauge: StandardMaterial; screen: StandardMaterial;
  headT: StandardMaterial; tailT: StandardMaterial; interior: StandardMaterial;
  env: DynamicTexture; private paints = new Map<string, StandardMaterial>();
  private emis: DynamicTexture[] = []; private neonBase: Record<string, Color3> = {};
  private waterBump: DynamicTexture; private envT = 0;
  private fres: FresnelParameters;

  constructor(private scene: Scene, public texSize = 512) {
    // texture de grain pour les surfaces génériques
    const grain = mkTex(scene, 'grain', 128, 128);
    const g = grain.getContext() as CanvasRenderingContext2D; const r = mulberry32(99);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const v = 205 + Math.floor(r() * 50); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 1, 1); }
    grain.update();
    // texture d'environnement (reflets ciel + silhouette de la ville)
    this.env = new DynamicTexture('env', { width: 256, height: 128 }, scene, false, Texture.BILINEAR_SAMPLINGMODE);
    this.env.coordinatesMode = Texture.EQUIRECTANGULAR_MODE; this.env.wrapU = Texture.WRAP_ADDRESSMODE;
    this.paintEnv(new Color3(0.2, 0.45, 0.85), new Color3(0.7, 0.8, 0.9), 0);

    this.fres = new FresnelParameters({ bias: 0.12, power: 2, leftColor: new Color3(0.25, 0.25, 0.25), rightColor: Color3.White() });

    this.plain = new StandardMaterial('plain', scene);
    this.plain.diffuseTexture = grain; this.plain.specularColor = new Color3(0.05, 0.05, 0.05);
    this.plain.reflectionTexture = this.env; this.plain.reflectionTexture.level = 0;
    this.plain.ambientColor = new Color3(0.55, 0.55, 0.6);

    for (let s = 0; s < 5; s++) {
      const m = new StandardMaterial('fa' + s, scene);
      const { dif, emi } = drawFacade(scene, s, texSize);
      m.diffuseTexture = dif; m.emissiveTexture = emi; emi.level = 0;
      m.specularColor = s === 0 ? new Color3(0.5, 0.55, 0.6) : new Color3(0.08, 0.08, 0.08);
      m.specularPower = s === 0 ? 48 : 16;
      if (s === 0) { m.reflectionTexture = this.env; m.reflectionTexture.level = 0.5; m.reflectionFresnelParameters = this.fres; }
      m.ambientColor = new Color3(0.55, 0.55, 0.6);
      this.emis.push(emi); this.fa.push(m);
    }
    const nc: Record<string, [number, number, number]> = { c: [0.1, 0.9, 1], m: [1, 0.2, 0.8], o: [1, 0.55, 0.12], g: [0.25, 1, 0.4], r: [1, 0.15, 0.15], w: [1, 0.95, 0.8] };
    for (const k of Object.keys(nc)) {
      const m = new StandardMaterial('neon' + k, scene); m.diffuseColor = Color3.Black(); m.specularColor = Color3.Black();
      this.neonBase[k] = new Color3(...nc[k]); m.emissiveColor = this.neonBase[k].scale(0.5); this.neon[k] = m;
    }
    // lueur au sol des lampadaires
    const gl = mkTex(scene, 'glowT', 64, 64, false); gl.hasAlpha = true; const gc = gl.getContext() as CanvasRenderingContext2D;
    const gr = gc.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,205,145,0.72)'); gr.addColorStop(0.38, 'rgba(255,170,90,0.24)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    gc.fillStyle = gr; gc.fillRect(0, 0, 64, 64); gl.update(); gl.wrapU = gl.wrapV = Texture.CLAMP_ADDRESSMODE;
    this.glow = new StandardMaterial('glow', scene); this.glow.diffuseColor = Color3.Black(); this.glow.specularColor = Color3.Black();
    this.glow.diffuseTexture = gl; this.glow.useAlphaFromDiffuseTexture = true; this.glow.emissiveTexture = gl; gl.level = 0; this.glow.disableLighting = true; this.glow.alpha = 1; this.glow.alphaMode = Constants.ALPHA_ADD; this.glow.disableDepthWrite = true; this.glow.backFaceCulling = false;
    this.lamp = new StandardMaterial('lamp', scene); this.lamp.diffuseColor = Color3.Black(); this.lamp.specularColor = Color3.Black(); this.lamp.emissiveColor = new Color3(0.3, 0.28, 0.2);
    this.sigNS = new StandardMaterial('sigNS', scene); this.sigNS.diffuseColor = Color3.Black(); this.sigNS.specularColor = Color3.Black();
    this.sigEW = this.sigNS.clone('sigEW');

    this.glass = new StandardMaterial('glass', scene);
    this.glass.diffuseColor = new Color3(0.04, 0.07, 0.09); this.glass.specularColor = new Color3(1, 1, 1); this.glass.specularPower = 120;
    this.glass.alpha = 0.5; this.glass.reflectionTexture = this.env; this.glass.reflectionTexture.level = 0.85; this.glass.reflectionFresnelParameters = this.fres; this.glass.backFaceCulling = false;
    this.dark = new StandardMaterial('dark', scene); this.dark.diffuseColor = new Color3(0.04, 0.04, 0.045); this.dark.specularColor = new Color3(0.25, 0.25, 0.25); this.dark.specularPower = 24;
    this.dark.diffuseTexture = grain;
    this.chrome = new StandardMaterial('chrome', scene); this.chrome.diffuseColor = new Color3(0.5, 0.52, 0.55); this.chrome.specularColor = Color3.White(); this.chrome.specularPower = 80;
    this.chrome.reflectionTexture = this.env; this.chrome.reflectionTexture.level = 0.7;
    this.interior = new StandardMaterial('interior', scene); this.interior.diffuseTexture = grain; this.interior.specularColor = new Color3(0.12, 0.12, 0.12);
    this.interior.ambientColor = new Color3(0.9, 0.9, 0.95);
    this.headT = new StandardMaterial('headT', scene); this.headT.diffuseColor = Color3.Black(); this.headT.emissiveColor = new Color3(0.4, 0.4, 0.35);
    this.tailT = new StandardMaterial('tailT', scene); this.tailT.diffuseColor = Color3.Black(); this.tailT.emissiveColor = new Color3(0.45, 0.02, 0.02);

    // cadrans
    const gt = mkTex(scene, 'gauge', 256, 128, false); const gx = gt.getContext() as CanvasRenderingContext2D;
    gx.fillStyle = '#07090c'; gx.fillRect(0, 0, 256, 128);
    const dial = (cx: number, maxV: number, step: number, label: string, red: number) => {
      gx.strokeStyle = '#9fb4c4'; gx.lineWidth = 2; gx.beginPath(); gx.arc(cx, 64, 52, 0, Math.PI * 2); gx.stroke();
      gx.fillStyle = '#cfe3f2'; gx.font = 'bold 11px sans-serif'; gx.textAlign = 'center';
      for (let v = 0; v <= maxV; v += step) {
        const a = Math.PI * 0.75 + (v / maxV) * Math.PI * 1.5;
        gx.strokeStyle = v >= red ? '#ff3a3a' : '#cfe3f2'; gx.lineWidth = 2;
        gx.beginPath(); gx.moveTo(cx + Math.cos(a) * 42, 64 + Math.sin(a) * 42); gx.lineTo(cx + Math.cos(a) * 50, 64 + Math.sin(a) * 50); gx.stroke();
        gx.fillText(String(label === 'km/h' ? v : v / 1000), cx + Math.cos(a) * 32, 68 + Math.sin(a) * 32);
      }
      gx.fillStyle = '#7dd3fc'; gx.fillText(label, cx, 92);
    };
    dial(64, 300, 20, 'km/h', 260); dial(192, 8000, 1000, 'x1000 rpm', 7000);
    gt.update();
    this.gauge = new StandardMaterial('gaugeM', scene); this.gauge.diffuseColor = Color3.Black(); this.gauge.emissiveTexture = gt; this.gauge.specularColor = Color3.Black();
    this.screen = new StandardMaterial('screen', scene); this.screen.diffuseColor = Color3.Black(); this.screen.emissiveColor = new Color3(0.1, 0.45, 0.55);

    // mer
    this.waterBump = mkTex(scene, 'wbump', 256, 256);
    const wc = this.waterBump.getContext() as CanvasRenderingContext2D; const id = wc.createImageData(256, 256);
    const hf = (x: number, y: number) => Math.sin(x * 0.0245 * 2 + Math.sin(y * 0.049) * 1.5) * 0.5 + Math.sin((x + y) * 0.049 * 1.0 + 1) * 0.35 + Math.sin(y * 0.098 * 1.0 - x * 0.0245) * 0.3 + Math.sin((x * 3 - y * 2) * 0.0245) * 0.2;
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const dx = hf(x + 1, y) - hf(x - 1, y), dy = hf(x, y + 1) - hf(x, y - 1);
      const k = (y * 256 + x) * 4; id.data[k] = 128 + dx * 140; id.data[k + 1] = 128 + dy * 140; id.data[k + 2] = 255; id.data[k + 3] = 255;
    }
    wc.putImageData(id, 0, 0); this.waterBump.update();
    this.water = new StandardMaterial('water', scene);
    this.water.diffuseColor = new Color3(0.03, 0.2, 0.3); this.water.specularColor = new Color3(0.9, 0.95, 1); this.water.specularPower = 90;
    this.water.bumpTexture = this.waterBump; (this.water.bumpTexture as Texture).uScale = 600; (this.water.bumpTexture as Texture).vScale = 600; this.water.bumpTexture.level = 0.6;
    this.water.reflectionTexture = this.env; this.water.reflectionTexture.level = 0.55; this.water.reflectionFresnelParameters = this.fres;
    this.water.emissiveColor = new Color3(0.0, 0.05, 0.08);
  }

  /** Réflexions : dégradé de ciel + silhouette de la ville. */
  paintEnv(top: Color3, hor: Color3, night: number) {
    const c = this.env.getContext() as CanvasRenderingContext2D;
    const W = 256, H = 128; const f = (v: number) => Math.round(v * 255);
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, `rgb(${f(top.r)},${f(top.g)},${f(top.b)})`);
    g.addColorStop(0.48, `rgb(${f(hor.r)},${f(hor.g)},${f(hor.b)})`);
    g.addColorStop(0.5, `rgb(${f(hor.r * 0.4)},${f(hor.g * 0.4)},${f(hor.b * 0.4)})`);
    g.addColorStop(1, `rgb(${f(hor.r * 0.15)},${f(hor.g * 0.15)},${f(hor.b * 0.15)})`);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    const r = mulberry32(5); c.fillStyle = `rgb(${f(0.05 + hor.r * 0.12)},${f(0.05 + hor.g * 0.12)},${f(0.07 + hor.b * 0.12)})`;
    for (let x = 0; x < W; x += 5) { const h = 4 + r() * 20 * (0.4 + Math.abs(Math.sin(x * 0.04))); c.fillRect(x, H / 2 - h, 5, h); }
    if (night > 0.3) { c.fillStyle = `rgba(255,220,150,${0.6 * night})`; for (let k = 0; k < 160; k++) c.fillRect(r() * W, H / 2 - r() * 18, 1, 1); }
    this.env.update();
  }

  paint(color: Color3, shared = true): StandardMaterial {
    const key = color.toHexString();
    if (shared) { const e = this.paints.get(key); if (e) return e; }
    const m = new StandardMaterial('paint' + key, this.scene);
    m.diffuseColor = color; m.specularColor = new Color3(0.95, 0.95, 0.95); m.specularPower = 90;
    m.reflectionTexture = this.env; m.reflectionTexture.level = 0.5; m.reflectionFresnelParameters = this.fres;
    m.ambientColor = new Color3(0.6, 0.6, 0.65);
    if (shared) this.paints.set(key, m);
    return m;
  }

  /** nuit : 0 (jour) .. 1 (nuit), rain : 0..1 */
  setNight(n: number, rain: number) {
    for (const e of this.emis) e.level = n * 1.15;
    for (const k of Object.keys(this.neon)) this.neon[k].emissiveColor = this.neonBase[k].scale(0.35 + 0.65 * n);
    (this.glow.emissiveTexture as Texture).level = n * 0.8;
    this.lamp.emissiveColor = new Color3(1, 0.86, 0.6).scale(0.25 + 0.9 * n);
    this.headT.emissiveColor = new Color3(1, 0.95, 0.8).scale(0.3 + 0.7 * n);
    this.tailT.emissiveColor = new Color3(0.9, 0.04, 0.03).scale(0.35 + 0.4 * n);
    this.plain.reflectionTexture!.level = rain * 0.3;
    this.plain.specularColor.set(0.05 + rain * 0.5, 0.05 + rain * 0.5, 0.05 + rain * 0.5);
    this.plain.specularPower = 8 + rain * 80;
    this.screen.emissiveColor = new Color3(0.1, 0.45, 0.55).scale(0.5 + 0.5 * n);
  }
  updateSignals(t: number) {
    const s = signalState(t);
    const col = (l: string) => (l === 'g' ? new Color3(0.1, 1, 0.3) : l === 'y' ? new Color3(1, 0.75, 0.1) : new Color3(1, 0.1, 0.08));
    this.sigNS.emissiveColor = col(s.ns); this.sigEW.emissiveColor = col(s.ew);
  }
  tick(dt: number, envTop: Color3, envHor: Color3, night: number) {
    (this.water.bumpTexture as Texture).uOffset += dt * 0.004; (this.water.bumpTexture as Texture).vOffset += dt * 0.0027;
    this.envT -= dt; if (this.envT <= 0) { this.envT = 4; this.paintEnv(envTop, envHor, night); }
  }
}

export type { RGB };
