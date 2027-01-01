// ─────────────────────────────────────────────────────────────
//  cat.js : the cat. No pre-made animation clips: every pose is computed.
//  * feet are world-locked while on the ground, so they never skate
//  * footfall order follows real cats: lateral-sequence walk, diagonal trot, gallop
//  * the spine flexes, the head stays level, the tail is a springy chain
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';

export const S = 1.25;              // model -> world scale
const H = 0.198;                    // body-centre height above the paws (model units)
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const fr = v => v - Math.floor(v);

// Shared "moonlit fur" rim glow, tinted per level.
export const rim = { color: { value: new THREE.Color(0x8fb4ff) }, power: { value: 0.55 } };
function furMaterial(color = 0x0f0e12, rough = 0.7) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.05 });
  m.onBeforeCompile = s => {
    s.uniforms.rimC = rim.color; s.uniforms.rimP = rim.power;
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 rimC; uniform float rimP;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float fz = 1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
        float up = 0.35 + 0.65 * clamp(normal.y * 0.8 + 0.4, 0.0, 1.0);
        totalEmissiveRadiance += rimC * rimP * pow(fz, 2.6) * up;`);
  };
  return m;
}

// Close-up fluff: a few see-through copies pushed outwards, each keeping fewer hairs.
function addShells(mesh, su, sv, len, layers, list) {
  for (let i = 1; i <= layers; i++) {
    const k = i / layers, m = furMaterial(new THREE.Color(0x0e0d11).lerp(new THREE.Color(0x2a2833), k), .75), prev = m.onBeforeCompile;
    m.onBeforeCompile = s => {
      prev(s); s.uniforms.shK = { value: k }; s.uniforms.shL = { value: len }; s.uniforms.shS = { value: new THREE.Vector2(su, sv) };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float shK, shL; varying vec2 vF;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvF = uv; transformed += normal * shL * shK + vec3(-shL * shK * shK * .9, 0., 0.);');
      s.fragmentShader = s.fragmentShader.replace('void main() {', `uniform float shK; uniform vec2 shS; varying vec2 vF;
        void main() { vec2 q = vF * shS, c = floor(q), f = fract(q) - .5; float h = fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5); if (h < shK * .85 || length(f) > .62 * (1.15 - shK)) discard;`);
    };
    m.customProgramCacheKey = () => 'shell'; const c = new THREE.Mesh(mesh.geometry, m); c.frustumCulled = false; c.visible = false; c.userData.far = i % 2 === 0 && i <= 4 && len > .005; mesh.add(c); list.push(c);
  }
}

// A smooth tube whose centre line and radii are rewritten every frame.
class Tube {
  constructor(rings, segs, mat, capA = .08, capB = .08) {
    this.r = rings; this.s = segs; this.ca = capA; this.cb = capB;
    this.pos = new Float32Array((rings + 1) * (segs + 1) * 3);
    this.nor = new Float32Array(this.pos.length);
    const idx = [];
    for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
      const a = i * (segs + 1) + j, b = a + segs + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    const uv = []; for (let i = 0; i <= rings; i++) for (let j = 0; j <= segs; j++) uv.push((.5 - .5 * Math.cos(Math.PI * i / rings)), j / segs);
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.castShadow = true; this.mesh.frustumCulled = false;
  }
  // c: array of [x, y, z, radiusUp, radiusSide]
  set(c) {
    const n = c.length - 1, { r, s, pos, nor } = this;
    const at = (t, k) => {                                   // Catmull-Rom
      const f = clamp(t, 0, .99999) * n, i = Math.floor(f), u = f - i;
      const p0 = c[Math.max(0, i - 1)][k], p1 = c[i][k], p2 = c[i + 1][k], p3 = c[Math.min(n, i + 2)][k];
      return .5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u * u * u);
    };
    let o = 0;
    for (let i = 0; i <= r; i++) {
      const t = .5 - .5 * Math.cos(Math.PI * i / r) * (1 - .0) , e = .004;
      const x = at(t, 0), y = at(t, 1), z = at(t, 2);
      let tx = at(t + e, 0) - at(t - e, 0), ty = at(t + e, 1) - at(t - e, 1), tz = at(t + e, 2) - at(t - e, 2);
      const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
      let nx = -ty, ny = tx; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
      const bx = -tz * ny, by = tz * nx, bz = tx * ny - ty * nx;
      let cap = 1, tilt = 0;
      if (t < this.ca) { const q = 1 - t / this.ca; cap = Math.sqrt(Math.max(0, 1 - q * q)); tilt = -q; }
      if (t > 1 - this.cb) { const q = 1 - (1 - t) / this.cb; cap = Math.sqrt(Math.max(0, 1 - q * q)); tilt = q; }
      const ru = at(t, 3) * cap, rs = at(t, 4) * cap;
      for (let j = 0; j <= s; j++) {
        const a = TAU * j / s, ca = Math.cos(a), sa = Math.sin(a);
        pos[o] = x + nx * ru * ca + bx * rs * sa;
        pos[o + 1] = y + ny * ru * ca + by * rs * sa;
        pos[o + 2] = z + bz * rs * sa;
        const k = Math.sqrt(1 - tilt * tilt);
        nor[o] = (nx * ca + bx * sa) * k + tx * tilt;
        nor[o + 1] = (ny * ca + by * sa) * k + ty * tilt;
        nor[o + 2] = bz * sa * k + tz * tilt;
        o += 3;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.normal.needsUpdate = true;
  }
}

// ── Head: one seamless mesh, made by casting rays out to a smooth union of blobs ──
const BLOBS = [ // x fwd, y up, z side, radius
  [-.004, .004, 0, .041], [-.014, .006, .008, .038], [-.014, .006, -.008, .038], [.014, .010, .014, .026], [.014, .010, -.014, .026],
  [.006, -.012, .024, .0225], [.006, -.012, -.024, .0225],    // cheeks
  [.043, -.0125, .0092, .0128], [.043, -.0125, -.0092, .0128], // whisker pads
  [.038, .001, 0, .0115], [.035, -.0225, 0, .0115],            // nose bridge, chin
];
function skullRadius(x, y, z) {   // distance from the head centre to the fur, along a direction
  const k = .011; let t = .1;
  for (let n = 0; n < 40; n++) {
    let d = 9; for (const b of BLOBS) { const q = Math.hypot(x * t - b[0], y * t - b[1], z * t - b[2]) - b[3], h = clamp(.5 + .5 * (d - q) / k, 0, 1); d = lerp(d, q, h) - k * h * (1 - h); }
    t -= d * .8;
  }
  return t;
}
function headGeometry() {
  const g = new THREE.SphereGeometry(1, 56, 40), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); v.multiplyScalar(skullRadius(v.x, v.y, v.z)); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); return g;
}
function earGeometry(inner) {       // cupped triangle with a soft tip
  const g = new THREE.BufferGeometry(), P = [], I = [], U = 10, V = 10;
  for (let i = 0; i <= V; i++) for (let j = 0; j <= U; j++) {
    const v = i / V, u = j / U * 2 - 1, w = .0265 * Math.pow(1 - v, .72) + .0016;
    const cup = (1 - u * u) * .011 * (1 - v * .8);
    P.push(-cup + (inner ? .0016 : -.0012 - .013 * (1 - u * u) * (1 - v)), v * .052 - .006 + (1 - Math.abs(u)) * .003, u * w * (inner ? .8 : 1));
  }
  for (let i = 0; i < V; i++) for (let j = 0; j < U; j++) { const a = i * (U + 1) + j, b = a + U + 1; I.push(a, b, a + 1, b, b + 1, a + 1); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}

// Legs in array order: left hind, left fore, right hind, right fore.
const LEG = [{ f: 0, z: .034 }, { f: 1, z: .03 }, { f: 0, z: -.034 }, { f: 1, z: -.03 }];
const HOME = [-.13, .125, -.13, .125];
const OFF = { walk: [0, .25, .5, .75], trot: [0, .5, .5, 1], gallop: [0, .61, .11, .49] };

export class Cat {
  constructor() {
    this.root = new THREE.Group(); this.root.rotation.order = 'YXZ'; this.root.scale.setScalar(S);
    const fur = this.fur = furMaterial(), g = this.root;
    this.body = new Tube(34, 20, fur, .13, .03); this.tail = new Tube(26, 10, fur, .02, .05);
    this.legs = LEG.map(() => new Tube(24, 14, fur, .2, .05));
    g.add(this.body.mesh, this.tail.mesh, ...this.legs.map(l => l.mesh));
    // paws with toes
    const pawG = new THREE.SphereGeometry(1, 14, 10);
    this.paws = LEG.map(() => {
      const p = new THREE.Group();
      const add = (x, y, z, a, b, c) => { const m = new THREE.Mesh(pawG, fur); m.position.set(x, y, z); m.scale.set(a, b, c); m.castShadow = true; p.add(m); };
      add(.004, .011, 0, .0235, .0135, .018); add(.021, .0085, .0085, .0105, .0088, .0076); add(.021, .0085, -.0085, .0105, .0088, .0076); add(.0245, .009, 0, .0105, .009, .0074);
      g.add(p); return p;
    });
    // head
    const h = this.head = new THREE.Group(); g.add(h);
    const skull = new THREE.Mesh(headGeometry(), fur); skull.castShadow = true; h.add(skull);
    const inM = new THREE.MeshStandardMaterial({ color: 0x8a7478, roughness: .9, side: 2 });
    const furD = furMaterial(); furD.side = THREE.DoubleSide;
    this.ears = [1, -1].map(s => {
      const e = new THREE.Group(); e.add(new THREE.Mesh(earGeometry(false), furD), new THREE.Mesh(earGeometry(true), inM));
      e.children[0].castShadow = true; e.position.set(-.006, .034, s * .0255); e.userData.s = s; h.add(e); return e;
    });
    this.eyeMat = new THREE.MeshStandardMaterial({ color: 0xa9d84c, emissive: 0x7fc832, emissiveIntensity: .55, roughness: .12 });
    const blk = new THREE.MeshBasicMaterial({ color: 0x020203 }), wht = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const eg = new THREE.SphereGeometry(1, 18, 14);
    this.eyes = [1, -1].map(s => {
      const e = new THREE.Group(); const d = new THREE.Vector3(.80, .24, s * .50).normalize(), rr = skullRadius(d.x, d.y, d.z) - .0042; e.position.copy(d.multiplyScalar(rr)); e.rotation.y = -s * .50; e.rotation.z = .1;
      const ball = new THREE.Mesh(eg, this.eyeMat); ball.scale.set(.0078, .0100, .0118); e.add(ball);
      const pu = new THREE.Mesh(eg, blk); pu.position.x = .0024; pu.scale.set(.0068, .0088, .004); e.add(pu);
      const hi = new THREE.Mesh(eg, wht); hi.position.set(.0078, .0036, .0028); hi.scale.setScalar(.0016); e.add(hi);
      e.userData.pu = pu; h.add(e); return e;
    });
    const nose = new THREE.Mesh(eg, new THREE.MeshStandardMaterial({ color: 0x2b2226, roughness: .35 })); nose.position.set(.0525, -.0045, 0); nose.scale.set(.0036, .003, .0048); h.add(nose);
    const wp = []; for (const s of [1, -1]) for (let i = 0; i < 4; i++) {
      const a = (i - 1.5) * .17; wp.push(.048, -.013 - i * .002, s * .017, .048 + .004 * i, -.012 + a * .05, s * .045, .048 + .004 * i, -.012 + a * .05, s * .045, .036, -.014 + a * .1, s * .075);
    }
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3));
    h.add(new THREE.LineSegments(wg, this.whisk = new THREE.LineBasicMaterial({ color: 0xd8dcea, transparent: true, opacity: .65 })));
    // the white collar, with a little tag
    this.collar = new THREE.Group();
    const col = new THREE.Mesh(new THREE.TorusGeometry(.0462, .0048, 10, 34), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: .22, roughness: .6 }));
    col.rotation.y = Math.PI / 2; col.scale.z = 1.35; col.castShadow = true; this.collar.add(col);
    const tag = new THREE.Mesh(new THREE.SphereGeometry(.0085, 12, 10), new THREE.MeshStandardMaterial({ color: 0xffd67a, metalness: .8, roughness: .25, emissive: 0x6b4a10 })); tag.position.set(.006, -.052, 0); this.collar.add(tag);
    g.add(this.collar);

    this.shells = []; addShells(this.body.mesh, 210, 150, .0062, 6, this.shells); addShells(this.tail.mesh, 190, 50, .007, 5, this.shells);
    addShells(skull, 190, 110, .0036, 5, this.shells); this.legs.forEach(l => addShells(l.mesh, 120, 64, .004, 4, this.shells));
    // ── animation state ──
    this.phase = 0; this.g = 0; this.feet = LEG.map((l, i) => ({ s: HOME[i], from: HOME[i], x: HOME[i], y: -H, lift: 0, down: true, px: HOME[i], py: -H }));
    this.tr = 1; this.mode = 'ground'; this.pitch = 0; this.yaw = 0; this.dir = 1; this.t = 0; this.squash = 0; this.sv = 0;
    this.sit = 0; this.low = 0; this.puff = 0; this.blink = 2; this.tailA = new Float32Array(11); this.tailV = new Float32Array(11); this.lastP = 0; this.headP = .2; this.headY = 0; this.nk = .5; this.pub = .5; this.v = 0;
    this.off = [...OFF.walk];
    this.steps = 0;
  }
  fluffy(on) { if (this.fl !== on) { this.fl = on; this.shells.forEach(s => s.visible = on > 1 || on === 1 && s.userData.far); this.whisk.opacity = on > 1 ? .65 : .22; } }   // 2 = close-up coat, 1 = lighter coat for play, 0 = slow phones
  land(impact) { this.sv -= clamp(impact, 0, 9) * .22; }

  // st: {x, y, vx, vy, dir, mode, wallX, ground:[x0,x1], low, puff, idle, excited, look:{x,y}, face}
  update(dt, st) {
    dt = Math.min(dt, .05); this.t += dt;
    const wall = st.mode === 'wall', air = st.mode === 'air', F = this.feet;
    if (st.mode !== this.mode) {                                   // remember the pose we are leaving, blend out of it
      F.forEach(f => { f.px = f.x; f.py = f.y; }); this.tr = 0;
      const sB = (wall ? st.y + .25 : st.x * st.dir) / S;
      if (!air) { this.phase = wall ? 0 : .5; F.forEach((f, i) => { f.s = f.from = sB + HOME[i]; f.down = false; }); }
      if (air && st.vy > 2 && this.mode === 'ground') { this.lag = .062; this.pin = .1; F.forEach((f, i) => { f.wx = this.root.position.x + st.dir * f.x * S; f.wy = this.root.position.y - H * S; }); } else if (!air) this.pin = 0;
      this.mode = st.mode;
    }
    const sB = (wall ? st.y + .25 : st.x * st.dir) / S;
    if (st.dir !== this.dir) { this.dir = st.dir; F.forEach((f, i) => { f.px = f.x; f.py = f.y; f.s = f.from = sB + HOME[i]; f.down = false; }); this.tr = 0; }
    this.tr = Math.min(1, this.tr + dt / (air ? .07 : .09));
    const vS = (wall ? st.vy : st.vx * st.dir) / S, v = this.v = Math.abs(vS);

    this.lag = (this.lag || 0) * Math.exp(-13 * dt); this.pin = Math.max(0, (this.pin || 0) - dt);
    // ── sitting, crouching, fluffing up ──
    this.sit = damp(this.sit, st.idle > 1.6 && st.mode === 'ground' ? 1 : 0, st.idle > 1.6 ? 5 : 14, dt);
    this.low = damp(this.low, st.low ? 1 : 0, 14, dt);
    this.puff = damp(this.puff, st.puff ? 1 : 0, st.puff ? 30 : 4, dt);
    this.sv += (-this.squash * 300 - this.sv * 24) * dt; this.squash = clamp(this.squash + this.sv * dt, -.095, .03);
    const sit = this.sit, low = this.low;

    // ── gait choice: 0 walk, 1 trot, 2 gallop ──
    const gT = wall ? 1 : sm(.95, 1.45, v) + sm(2.0, 2.7, v); this.g = damp(this.g, gT, 9, dt);
    const gw = this.g, gal = clamp(gw - 1, 0, 1), trot = clamp(gw, 0, 1);
    const L = wall ? .3 : (.30 + .235 * v) * (1 + .05 * Math.sin(this.t * 2.7) + .03 * Math.sin(this.t * 4.3)), duty = gw < 1 ? lerp(.66, .46, trot) : lerp(.46, .27, gal);
    for (let i = 0; i < 4; i++) this.off[i] = gw < 1 ? lerp(OFF.walk[i], OFF.trot[i], trot) : lerp(OFF.trot[i], OFF.gallop[i], gal);
    const moving = v > .06 && !air;
    if (moving) this.phase += Math.sign(vS || 1) * v * dt / L;
    const ph = this.phase, W = (o) => Math.cos(TAU * (ph - o));
    const run = moving ? 1 : 0, mv = this.mv = damp(this.mv || 0, run, 12, dt);

    // ── spine ──
    const amp = gal * mv, flex = W(.93) * amp;                       // +1 gathered, -1 stretched
    let hx = -.13 + .05 * Math.max(-.85, flex), hy = -.008 - .022 * W(.24) * amp, cx = .125 - .022 * flex, cy = -.006 - .02 * W(.7) * amp, mid = .004 + (flex > 0 ? .038 : .012) * flex;
    const tb = trot * (1 - gal) * mv * .007, wb = (1 - trot) * mv * .005, two = Math.cos(TAU * 2 * (ph - .1));
    const wk = (1 - trot) * mv; hy -= two * (tb + wb * 1.3); cy += two * (wb * 1.3 - tb); mid += wk * .006 * Math.sin(TAU * 2 * ph + .6); cy -= (1 - trot) * mv * .008;
    const sway = Math.sin(TAU * (ph + .1)) * (1 - gal) * mv * .007;
    hy += wk * .005 * Math.sin(TAU * ph + 1); let hz = sway, cz = -sway;
    // air poses: launch (long, hind legs pushed out), apex (tucked), descent (front legs reaching)
    const vn = clamp(st.vy / 4.5, -1, 1), la = air ? sm(.3, .8, vn) : 0, de = air ? sm(.05, .75, -vn) : 0, ap = air ? 1 - la - de : 0;
    if (air) { hx += -.022 * la + .04 * ap + .012 * de; cx += .02 * la - .008 * ap + .012 * de; mid += .034 * ap - .012 * la + .012 * de; }
    if (st.dash) { hx -= .03; cx += .035; mid -= .022; }
    const sq = this.squash; hy += sq * .75; cy += sq; mid += -sq * .36;
    const breathe = Math.sin(this.t * 2.1) * .0016 * (1 - mv);
    // crouch-walk, and sit
    hy -= .07 * low; cy -= .072 * low; mid += .008 * low;
    if (wall) { mid -= .012; hx += .012 * Math.sin(TAU * ph * 2); }
    hx = lerp(hx, -.062, sit); hy = lerp(hy, -.13, sit); cx = lerp(cx, .058, sit); cy = lerp(cy, .044, sit); mid = lerp(mid, .0, sit);

    // ── feet ──
    const tgt = [], r0 = this.root.position;
    for (let i = 0; i < 4; i++) {
      const f = F[i], hind = !LEG[i].f; let x, y;
      if (air) {
        const s2 = LEG[i].z > 0 ? 1 : -1;
        if (hind) { x = hx + la * -.19 + ap * .01 + de * -.05 + s2 * .016; y = hy - (la * .155 + ap * .125 + de * .15) + s2 * .006; }
        else { x = cx + la * .085 + ap * .075 + de * .13 + s2 * .02; y = cy - (la * .095 + ap * .12 + de * .18) + s2 * .012; }
        if (st.dash) { x += hind ? -.1 : .11; y += hind ? .03 : .05; }
        if (!hind && de > 0) { const A = -1.2 - this.pitch * .9, q = .208; x = lerp(x, cx + Math.cos(A) * q + s2 * .018, de); y = lerp(y, cy - .01 + Math.sin(A) * q + s2 * .01, de); }   // reach for the ground with straight forelegs
        if (hind && this.pin > 0) { const wx = (f.wx - r0.x) * st.dir / S, wy = (f.wy - r0.y) / S, c = Math.cos(this.pitch), n = Math.sin(this.pitch); let lx = wx * c + wy * n, ly = -wx * n + wy * c; const ddx = lx - hx, ddy = ly - hy, dd = Math.hypot(ddx, ddy), m = .236; if (dd > m) { lx = hx + ddx * m / dd; ly = hy + ddy * m / dd; } x = lx; y = ly; }
        f.stance = false;
      } else if (moving) {
        const p = fr(ph - this.off[i]), home = HOME[i] + (hind ? -.022 * amp : .018 * amp - .022 * (1 - gal)), reach = duty * L / 2 * (1 + (hind ? .12 : .04) * amp);
        const fwd = vS >= 0;
        if (p < duty) {
          if (!f.down) { f.down = true; f.s = this.tr < 1 ? sB + home + reach * (1 - 2 * p / duty) * (fwd ? 1 : -1) : f.land ?? f.s; this.steps++; if (!this.onStep) ; else this.onStep(i, f); }
          f.lift = 0; f.from = f.s;
          // rescue a foot that has been left too far behind (hard braking etc.)
          const rel = f.s - sB - home; if (Math.abs(rel) > reach + .09) f.s = sB + home + Math.sign(rel) * (reach + .09);
        } else {
          if (f.down) { f.down = false; f.from = f.s; f.fx = f.s - sB; }
          const u = (p - duty) / (1 - duty), rem = (1 - u) * (1 - duty) * L;
          const land = sB + rem * Math.sign(vS) + home + reach * Math.sign(vS); f.land = clampG(land, st, wall);
          const e = u * u * (3 - 2 * u); f.s = lerp(f.from, f.land, lerp(u, e, .75)); if (hind && gal > 0 && fwd && f.fx != null) { const k = sm(.2, 1, u), tr = f.fx - .035 * Math.sin(Math.min(1, u / .32) * 1.571); f.s = lerp(f.s, sB + lerp(tr, f.land - sB, k), gal); }
          f.lift = Math.sin(Math.PI * Math.pow(u, .8)) * lerp(lerp(.022, .04, trot), .072, gal) * (hind ? lerp(.9, .95 * sm(0, .45, u), gal) : 1) * (1 - low * .5);
        }
        f.stance = f.down; x = f.s - sB; y = -H + f.lift;
      } else {                                                        // standing: small corrective steps back under the body
        let want = HOME[i] + (LEG[i].z > 0 ? .012 : -.012); if (hind) want = lerp(want, .012, sit); else want = lerp(want, .078, sit);
        if (wall) want = HOME[i] + [-.02, .04, .03, -.02][i];
        const d = sB + want - f.s; f.s += d * (1 - Math.exp(-16 * dt)); f.lift = Math.min(.018, Math.abs(d) * .4); f.from = f.s; f.land = f.s; f.stance = true; f.down = false;
        x = f.s - sB; y = -H + f.lift;
      }
      const k = this.tr * this.tr * (3 - 2 * this.tr);
      f.x = lerp(f.px, x, k); f.y = lerp(f.py, y, k); tgt.push(f);
    }

    // ── place the whole cat ──
    let pT = 0;
    if (wall) pT = Math.PI / 2; else if (air) pT = st.dash ? .06 : clamp(Math.atan2(st.vy, Math.max(1.6, Math.abs(st.vx)) * 1.15), -.85, .95) * .82;
    else pT = (hy - cy) * 0;
    if (st.mantle != null) { pT = lerp(Math.PI / 2, 0, sm(.3, 1, st.mantle)); }
    const pOld = this.pitch; this.pitch = damp(this.pitch, pT, air ? 13 : 20, dt);
    const faceCam = lerp(.14, .62, Math.max(sit, st.idle > .25 ? .55 : 0)) + (st.face || 0);
    let yT = st.dir > 0 ? -faceCam : -Math.PI + faceCam; if (wall) yT = st.dir > 0 ? -.12 : -Math.PI + .12;
    this.yaw = damp(this.yaw, yT, 15, dt);
    const r = this.root; r.rotation.set(0, this.yaw, this.pitch);
    let px = st.x, py = st.y + H * S;
    if (wall) { px = st.wallX - st.dir * H * S; py = st.y + .25; }
    this.cx = this.tr < 1 && this.cx != null ? damp(this.cx, px - st.x, 22, dt) : damp(this.cx ?? 0, px - st.x, 40, dt);
    this.cy = damp(this.cy ?? H * S, py - st.y, wall || air ? 18 : 30, dt);
    r.position.set(st.x + this.cx, st.y + this.cy - this.lag * S, 0);

    // ── build body tube ──
    const pf = 1 + this.puff * .22 + breathe * 6, mx = (hx + cx) / 2, my = (hy + cy) / 2 + mid;
    const nkT = sit > .5 ? 1.0 : st.idle > .25 ? .72 : air ? .28 : wall ? -.02 : lerp(.36, .3, gal) - low * .25; this.nk = damp(this.nk, nkT, 9, dt);
    const tors = Math.atan2(cy - hy, cx - hx), na = this.nk + tors * .35;
    const nx = cx + Math.cos(na) * .085, ny = cy + .022 + Math.sin(na) * .085;
    const hb = mv * ((1 - gal) * .0045 * Math.sin(TAU * 2 * ph - 1.1) - gal * .012 * W(.82)); const hdx = nx + Math.cos(na * .7) * .037 + mv * .004 * Math.sin(TAU * 2 * ph), hdy = ny + Math.sin(na * .7) * .037 + .004 + hb;
    const ux = -Math.sin(tors), uy = Math.cos(tors);
    this.body.set([
      [hx - .078 * Math.cos(tors), hy - .078 * Math.sin(tors) + .004, hz, .030, .030],
      [hx - .026, hy + .002, hz, .060 * pf, .053 * pf],
      [lerp(hx, mx, .55) + ux * .004, lerp(hy, my, .55) + uy * .006, hz * .5, .068 * pf, .060 * pf],
      [mx, my - .011, 0, .073 * pf, .063 * pf],
      [lerp(mx, cx, .55), lerp(my, cy, .55) - .004, cz * .5, .070 * pf, .060 * pf],
      [cx + .012, cy - .002, cz, .063 * pf, .053 * pf],
      [lerp(cx, nx, .6) + .006, lerp(cy, ny, .6) + .002, cz * .5, .053, .046],
      [nx, ny, 0, .044, .041], [hdx, hdy, 0, .037, .036]]);
    // collar sits on the neck, square to it
    const kx = lerp(cx, nx, .86) + .006, ky = lerp(cy, ny, .86) + .003; this.collar.position.set(kx, ky, cz * .3); this.collar.rotation.z = Math.atan2(ny - cy, nx - cx) * .9 + .02;

    // ── legs ──
    for (let i = 0; i < 4; i++) {
      const f = F[i], z = LEG[i].z, hind = !LEG[i].f, pts = this.legs[i];
      const sw = f.stance || air && de > .3 ? 0 : clamp(f.lift * 16, 0, 1);
      if (hind) {
        const jx = hx, jy = hy - .012, rel = f.x - jx;
        let a = lerp(.80, 2.2, clamp((rel + .17) / .34, 0, 1)) + (air ? .15 * ap - .1 * la : 0) + sw * .3 * sm(-.14, 0, rel); a = lerp(a, 2.75, sit); // metatarsus angle: upright at toe-off, leaning back at touchdown
        const kx2 = f.x - .004 + Math.cos(a) * .062, ky2 = f.y + .012 + Math.sin(a) * .062;
        const k = ik(jx, jy, kx2, ky2, .088, .094, 1);
        const zz = z + hz;
        pts.set([[jx - .008, jy + .03, zz * .6, .042 * pf, .024], [lerp(jx, k[0], .5) - .004, lerp(jy, k[1], .5), zz * .98, .046 * pf, .026], [k[0], k[1], zz, .0305, .0215], [lerp(k[0], kx2, .6), lerp(k[1], ky2, .6), zz, .0205, .0172], [kx2, ky2, zz, .0158, .0148], [f.x - .002, f.y + .014, zz, .0140, .0148]]);
      } else {
        const rel = f.x - cx, jx = cx + .006 + clamp(rel * .2, -.035, .035), jy = cy - .018 + (f.stance && mv ? .006 : 0);
        const a = lerp(1.2, 1.85, clamp((rel + .17) / .34, 0, 1)) + sw * (rel < .07 ? .95 : .25) + (air ? ap * .9 + la * .5 : 0);
        const wx = f.x - .002 + Math.cos(a) * .034, wy = f.y + .01 + Math.sin(a) * .034;
        const k = ik(jx, jy, wx, wy, .080, .088, -1);
        const zz = z + cz, scap = (f.stance ? .020 : -.010) * mv * (1 - gal * .6); f.sc = damp(f.sc || 0, scap, 14, dt);
        pts.set([[jx - .004 - rel * .12, jy + .047 + f.sc, zz * .62, .034 * pf, .021], [lerp(jx, k[0], .45) + .002, lerp(jy, k[1], .45), zz * .98, .033 * pf, .022], [k[0], k[1], zz, .0245, .0200], [lerp(k[0], wx, .55), lerp(k[1], wy, .55), zz, .0195, .0175], [wx, wy, zz, .0160, .0158], [f.x - .001, f.y + .013, zz, .0142, .0155]]);
      }
      const p = this.paws[i]; p.position.set(f.x, f.y, z + (hind ? hz : cz));
      p.rotation.z = f.stance ? 0 : air ? (hind ? -la * 1.2 - ap * .3 : -ap * .9 - la * .5 + de * .1) : -sw * (f.x - (hind ? hx : cx) < .05 ? .75 : .1);
    }

    // ── tail: each joint is a damped spring chasing a target curl ──
    const N = 10, dp = (this.pitch - pOld) / Math.max(dt, .001);
    const up = (1 - trot) * (1 - sit) * (air || wall ? 0 : 1), fast = gal * (air ? 0 : 1);
    let bx = hx - .058 * Math.cos(tors), by = hy + .016 - .058 * Math.sin(tors);
    const pts = []; let ax = bx + .02, ay = by, acc = 0, tz = hz;
    const base = lerp(lerp(2.6, 2.02, up), 2.95, fast);
    const tc = [];
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1);
      let want;                                                        // change of angle per joint
      if (i === 0) want = (air ? 0 : mv * (gal * .2 * W(.15) + (1 - gal) * .07 * Math.sin(TAU * ph))) + (air ? 2.9 - vn * -.55 : wall ? 2.7 : sit > .5 ? 3.95 : base);
      else if (sit > .5) want = i < 5 ? -.17 : .05 + .05 * Math.sin(this.t * 1.3 + u * 3);
      else if (air) want = (vn > 0 ? .05 : -.07) + .03 * Math.sin(this.t * 7 - u * 4);
      else want = lerp(.035 - u * .03 + u * u * u * (Math.sin(this.t * .8) * .42 - .12), -.06, fast) + Math.sin(this.t * lerp(1.7, 9, fast) - u * 3.4) * lerp(.05 + u * .05, .07 + u * .05, fast);
      this.tailV[i] += ((want - this.tailA[i]) * lerp(150, 48, u) - this.tailV[i] * lerp(16, 7.5, u) - dp * (i < 4 ? 2.2 : 1)) * dt;
      this.tailA[i] += this.tailV[i] * dt; acc += this.tailA[i];
      if (sit > .5 && i > 0) tz += .016 * sit;
      const rr = lerp(.0195, .0140, u) * (1 + this.puff * 1.3); pts.push([ax, ay, tz + Math.sin(this.t * 2.2 - u * 3) * .012 * u, rr, rr]);
      ax += Math.cos(acc) * .0305; ay += Math.sin(acc) * .0305;
      if (!air && !wall) { const fl = -H + .012; if (ay < fl) ay = fl; }
    }
    pts.push([ax, ay, tz, .0125 * (1 + this.puff), .0125 * (1 + this.puff)]); this.tail.set(pts);

    // ── head: keeps itself level and watches the red dot ──
    let look = 0, ly = 0;
    if (st.look) { const dx = (st.look.x - r.position.x) * st.dir, dy = st.look.y - r.position.y - .1; if (dx > .15) look = clamp(Math.atan2(dy, dx), -.6, .7); }
    if (sit > .3 || st.idle > .8) { const c = Math.sin(this.t * .55); if (c > -.2) { ly = -.75; look *= .2; } }
    this.headP = damp(this.headP, mv * gal * .13 * W(.6) + (wall ? -.28 : -this.pitch * .8) + look * (wall ? 0 : .75) - .05 + (st.tilt || 0), 11, dt); this.headY = damp(this.headY, ly, 6, dt);
    const hd = this.head; hd.position.set(hdx + .016, hdy + .006, 0); hd.rotation.order = 'YXZ'; hd.rotation.set(Math.sin(this.t * .55) * .12 * sit, this.headY, this.headP); hd.scale.setScalar(1.2);
    // ears swivel, flatten when spooked
    this.ears.forEach((e, i) => { const s = e.userData.s, tw = Math.max(0, Math.sin(this.t * 1.1 + i * 2.1) - .93) * 5; e.rotation.set(s * (.3 + this.puff * .75 + gal * .08), -s * (.95 - tw * .7), .12 + this.puff * .5 + gal * .32); });
    this.blink -= dt; if (this.blink < -.13) this.blink = 1.6 + Math.random() * 3.5;
    const bl = this.blink < 0 ? .1 : st.happy ? .16 : 1;
    this.pub = damp(this.pub, st.excited || this.puff > .3 ? 1 : sit > .5 ? .3 : .55, 7, dt);
    this.eyes.forEach(e => { e.scale.y = damp(e.scale.y, bl, 45, dt); e.userData.pu.scale.z = lerp(.0022, .0085, this.pub); });
  }
}
function clampG(s, st, wall) {        // never step past the end of a shelf
  if (wall || !st.ground) return s;
  let a = st.ground[0] * st.dir / S, b = st.ground[1] * st.dir / S; if (a > b) [a, b] = [b, a]; return clamp(s, a + .01, b - .01);
}
function ik(ax, ay, bx, by, l1, l2, bend) {   // two-bone IK, bend = which way the joint points
  const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || .001; const m = (l1 + l2) * .995;
  if (d > m) { l1 *= d / m; l2 *= d / m; }
  const a = Math.acos(clamp((d * d + l1 * l1 - l2 * l2) / (2 * d * l1), -1, 1)), b = Math.atan2(dy, dx) + a * bend;
  return [ax + Math.cos(b) * l1, ay + Math.sin(b) * l1];
}
