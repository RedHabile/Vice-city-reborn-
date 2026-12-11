import {
  Color3, Color4, DirectionalLight, Effect, HemisphericLight, MeshBuilder, ParticleSystem, ShaderMaterial,
  Texture, DynamicTexture, Vector3, type Mesh, type Scene,
} from './babylon';
import { clamp, lerp, smooth } from './util';

Effect.ShadersStore['vcrSkyVertexShader'] = `
precision highp float;
attribute vec3 position;
uniform mat4 worldViewProjection;
varying vec3 vDir;
void main(){ vDir = position; gl_Position = worldViewProjection * vec4(position,1.0); }`;
Effect.ShadersStore['vcrSkyFragmentShader'] = `
precision highp float;
varying vec3 vDir;
uniform vec3 sunDir; uniform vec3 topCol; uniform vec3 horCol; uniform vec3 cloudLit; uniform vec3 cloudDark;
uniform float cover; uniform float night; uniform float time;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x), mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),f.x), f.y); }
float fbm(vec2 p){ float a=0.5; float s=0.0; for(int i=0;i<4;i++){ s+=a*noise(p); p*=2.03; a*=0.5; } return s; }
void main(){
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  vec3 col = mix(horCol, topCol, pow(h, 0.5));
  float sd = max(dot(d, sunDir), 0.0);
  float up = step(-0.04, sunDir.y);
  col += vec3(1.0,0.7,0.4) * pow(sd, 6.0) * 0.28 * up;
  col += vec3(1.0,0.92,0.75) * pow(sd, 700.0) * 2.0 * up * (1.0 - cover*0.8);
  vec3 md = -sunDir;
  float mo = pow(max(dot(d, md), 0.0), 2500.0);
  col += vec3(0.85,0.92,1.0) * mo * night * 3.0 * step(0.0, md.y);
  if (night > 0.02 && d.y > 0.0) {
    vec3 q = floor(d * 260.0);
    float s = hash(q.xy + q.z * 31.7);
    float tw = 0.7 + 0.3 * sin(time * 2.0 + s * 50.0);
    col += vec3(1.0) * step(0.9972, s) * night * smoothstep(0.02, 0.25, d.y) * tw * (1.0 - cover);
  }
  if (d.y > 0.01) {
    vec2 uv = d.xz / (d.y + 0.14) * 1.1 + vec2(time * 0.012, time * 0.005);
    float n = fbm(uv);
    float thr = 0.74 - cover * 0.36;
    float c = smoothstep(thr, thr + 0.24, n) * smoothstep(0.01, 0.2, d.y);
    float n2 = fbm(uv + sunDir.xz * 0.12);
    float lit = clamp(0.62 + (n - n2) * 3.0, 0.0, 1.0);
    vec3 cc = mix(cloudDark, cloudLit, lit);
    col = mix(col, cc, c * 0.93);
  }
  gl_FragColor = vec4(col, 1.0);
}`;

export type WeatherName = 'clear' | 'cloudy' | 'rain' | 'fog';
const WEATHER: Record<WeatherName, { cover: number; rain: number; fog: number }> = {
  clear: { cover: 0.12, rain: 0, fog: 0 }, cloudy: { cover: 0.65, rain: 0, fog: 0.1 },
  rain: { cover: 0.95, rain: 1, fog: 0.35 }, fog: { cover: 0.55, rain: 0, fog: 1 },
};
export const WEATHER_FR: Record<WeatherName, string> = { clear: 'Dégagé', cloudy: 'Nuageux', rain: 'Pluie', fog: 'Brouillard' };

const mix3 = (a: number[], b: number[], t: number) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

export class Sky {
  hour = 17.6; dayLength = 840; // secondes pour un cycle de 24 h
  weather: WeatherName = 'clear'; cur = { ...WEATHER.clear }; target = WEATHER.clear; timer = 120;
  sunDir = new Vector3(); night = 0; dayF = 1; sunElev = 0.5;
  hemi: HemisphericLight; sun: DirectionalLight; mesh: Mesh; mat: ShaderMaterial;
  fogColor = new Color3(0.7, 0.8, 0.9); top = new Color3(); hor = new Color3();
  rainPS: ParticleSystem; rainPos = new Vector3(); time = 0; fogBase = 0.0042; auto = true;

  constructor(private scene: Scene) {
    this.hemi = new HemisphericLight('hemi', new Vector3(0, 1, 0), scene);
    this.hemi.groundColor = new Color3(0.25, 0.23, 0.2); this.hemi.specular = Color3.Black();
    this.sun = new DirectionalLight('sun', new Vector3(-0.4, -1, 0.3), scene);
    this.sun.specular = new Color3(1, 0.95, 0.85);
    this.mat = new ShaderMaterial('sky', scene, { vertex: 'vcrSky', fragment: 'vcrSky' }, {
      attributes: ['position'], uniforms: ['worldViewProjection', 'sunDir', 'topCol', 'horCol', 'cloudLit', 'cloudDark', 'cover', 'night', 'time'],
    });
    this.mat.backFaceCulling = false; this.mat.disableDepthWrite = true;
    this.mesh = MeshBuilder.CreateSphere('sky', { diameter: 1800, segments: 12 }, scene);
    this.mesh.material = this.mat; this.mesh.infiniteDistance = true; this.mesh.isPickable = false; this.mesh.alwaysSelectAsActiveMesh = true;
    scene.fogMode = 2; // EXP2
    scene.clearColor = new Color4(0.7, 0.8, 0.9, 1); scene.ambientColor = new Color3(0.38, 0.38, 0.42);

    const tex = new DynamicTexture('rainT', { width: 8, height: 64 }, scene, false);
    const c = tex.getContext() as CanvasRenderingContext2D; const g = c.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.7, 'rgba(220,235,255,0.8)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(3, 0, 2, 64); tex.update();
    const ps = new ParticleSystem('rain', 1600, scene);
    ps.particleTexture = tex as unknown as Texture; ps.emitter = this.rainPos;
    ps.minEmitBox = new Vector3(-22, 14, -22); ps.maxEmitBox = new Vector3(22, 18, 22);
    ps.direction1 = new Vector3(-0.08, -1, 0.04); ps.direction2 = new Vector3(-0.12, -1, 0.08);
    ps.minEmitPower = 26; ps.maxEmitPower = 34; ps.minLifeTime = 0.55; ps.maxLifeTime = 0.6;
    ps.emitRate = 0; ps.gravity = Vector3.Zero(); ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    ps.billboardMode = ParticleSystem.BILLBOARDMODE_STRETCHED;
    ps.minSize = 0.5; ps.maxSize = 0.8; ps.minScaleX = 0.04; ps.maxScaleX = 0.06; ps.minScaleY = 1.4; ps.maxScaleY = 2.2;
    ps.color1 = new Color4(0.8, 0.88, 1, 0.5); ps.color2 = new Color4(0.8, 0.88, 1, 0.35); ps.colorDead = new Color4(0.8, 0.88, 1, 0);
    ps.start(); this.rainPS = ps;
  }

  setWeather(w: WeatherName) { this.weather = w; this.target = WEATHER[w]; this.timer = 100 + Math.random() * 120; }
  get rain() { return this.cur.rain; }
  get hourLabel() { return this.hour; }

  update(dt: number, cam: Vector3, speedFactor = 1) {
    this.time += dt;
    this.hour = (this.hour + (dt * 24 * speedFactor) / this.dayLength) % 24;
    if (this.auto) {
      this.timer -= dt;
      if (this.timer <= 0) {
        const r = Math.random();
        this.setWeather(r < 0.45 ? 'clear' : r < 0.7 ? 'cloudy' : r < 0.9 ? 'rain' : 'fog');
      }
    }
    const k = Math.min(1, dt / 18);
    this.cur.cover = lerp(this.cur.cover, this.target.cover, k); this.cur.rain = lerp(this.cur.rain, this.target.rain, k); this.cur.fog = lerp(this.cur.fog, this.target.fog, k);
    const h = ((this.hour - 6) / 12) * Math.PI;
    const s = new Vector3(Math.cos(h), Math.sin(h), -0.32).normalize();
    this.sunDir.copyFrom(s); const e = s.y; this.sunElev = e;
    const k1 = smooth((e + 0.2) / 0.2), k2 = smooth((e - 0.0) / 0.4);
    const night = [0.015, 0.025, 0.07], nHor = [0.04, 0.06, 0.12];
    const dusk = [0.2, 0.25, 0.5], dHor = [1.0, 0.52, 0.3];
    const day = [0.2, 0.42, 0.82], dayH = [0.66, 0.79, 0.92];
    let top = mix3(mix3(night, dusk, k1), day, k2); let hor = mix3(mix3(nHor, dHor, k1), dayH, k2);
    const grey = clamp(this.cur.cover * 0.75 + this.cur.fog * 0.2, 0, 0.85); const br = lerp(0.12, 1, smooth((e + 0.15) / 0.4));
    top = mix3(top, [0.45 * br, 0.5 * br, 0.55 * br], grey * (1 - this.cur.rain * 0.3)); hor = mix3(hor, [0.6 * br, 0.64 * br, 0.68 * br], grey * 0.8);
    if (this.cur.rain > 0.3) { top = mix3(top, [0.22 * br, 0.25 * br, 0.3 * br], this.cur.rain * 0.5); hor = mix3(hor, [0.38 * br, 0.4 * br, 0.43 * br], this.cur.rain * 0.5); }
    this.top.set(top[0], top[1], top[2]); this.hor.set(hor[0], hor[1], hor[2]);
    const fogMix = this.cur.fog * 0.7; this.hor.set(lerp(hor[0], 0.7 * br, fogMix), lerp(hor[1], 0.72 * br, fogMix), lerp(hor[2], 0.75 * br, fogMix));
    this.night = 1 - smooth((e + 0.12) / 0.3); this.dayF = 1 - this.night;
    const cl = mix3([0.12, 0.14, 0.22], mix3([1, 0.62, 0.45], [1, 1, 1], k2), smooth((e + 0.1) / 0.25));
    const cd = mix3([0.03, 0.04, 0.08], mix3([0.45, 0.3, 0.4], [0.55, 0.62, 0.72], k2), smooth((e + 0.1) / 0.25));
    const gc = grey * 0.5; const mat = this.mat;
    mat.setVector3('sunDir', this.sunDir); mat.setColor3('topCol', this.top); mat.setColor3('horCol', this.hor);
    mat.setColor3('cloudLit', new Color3(...mix3(cl, [0.6 * br, 0.62 * br, 0.65 * br], gc)));
    mat.setColor3('cloudDark', new Color3(...mix3(cd, [0.3 * br, 0.32 * br, 0.36 * br], gc)));
    mat.setFloat('cover', this.cur.cover); mat.setFloat('night', this.night); mat.setFloat('time', this.time);
    this.fogColor.copyFrom(this.hor);
    const sc = this.scene; sc.fogColor = this.fogColor; (sc.clearColor as Color4).set(this.hor.r, this.hor.g, this.hor.b, 1);
    sc.fogDensity = this.fogBase + this.cur.fog * 0.016 + this.cur.rain * 0.0025 + this.night * 0.0006;

    // lumières
    const sunI = smooth((e + 0.06) / 0.3), moonI = 0.22 * smooth((-e - 0.08) / 0.2);
    const overcast = 1 - this.cur.cover * 0.55 - this.cur.rain * 0.1;
    if (e > -0.07) { this.sun.direction.set(-s.x, -s.y, -s.z); } else { this.sun.direction.set(s.x, s.y, s.z); }
    if (this.sun.direction.y > -0.42) this.sun.direction.y = -0.42; this.sun.direction.normalize();
    const warm = [1.0, 0.62 + 0.33 * k2, 0.4 + 0.5 * k2];
    const sunC = mix3(warm, [0.55, 0.65, 1.0], 1 - smooth((e + 0.1) / 0.2));
    this.sun.diffuse.set(sunC[0], sunC[1], sunC[2]);
    this.sun.intensity = (sunI * 1.45 + moonI) * overcast;
    this.hemi.intensity = lerp(0.5, 1.08, this.dayF) * lerp(1, 0.94, this.cur.cover);
    const hd = mix3([0.2, 0.26, 0.5], mix3([0.95, 0.72, 0.62], [0.9, 0.94, 1], k2), this.dayF);
    this.hemi.diffuse.set(hd[0], hd[1], hd[2]);
    this.hemi.groundColor.set(hd[0] * 0.5, hd[1] * 0.48, hd[2] * 0.45);
    this.rainPos.set(cam.x, cam.y, cam.z);
    this.rainPS.emitRate = this.cur.rain > 0.15 ? 1500 * this.cur.rain : 0;
  }
}
