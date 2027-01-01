// ─────────────────────────────────────────────────────────────
//  game.js : input, physics, camera, effects and menus.
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { Cat, rim, S } from './cat.js';
import { Level, makeThing, makeMover, makeBox, makeCuke, makeTreat, makeCritter, materials } from './world.js';
import { audio, sfx } from './audio.js';

const $ = id => document.getElementById(id), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('zoomies_' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('zoomies_' + k, JSON.stringify(v)); } catch { } } };
const touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
document.body.classList.toggle('touch', touch);

// ── tuning: everything that decides how the cat FEELS ──
const T = {
  run: 4.6, zoomRun: 5.6, accel: 40, turn: 80, stop: 38, airAccel: 30, airStop: 15,
  jump: 6.0, gUp: 15.8, gCut: 42, gDown: 21, fall: 9.5, hang: .6, coyote: .12, buffer: .15,
  dashV: 7.2, dashT: .17, dashCool: .28, kickX: 3.8, kickY: 5.5, wallTime: .6, climb: 2.3, slide: 1.3, cuke: 8.8, w: .17, h: .26
};

// ── renderer and lights ──
const R = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true, powerPreference: 'high-performance' });
R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.08;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(26, 1, .3, 140);
const hemi = new THREE.HemisphereLight(0x9fb2ee, 0x6a4536, 1.25), sun = new THREE.DirectionalLight(0xffe3bd, 2.1); scene.add(hemi, sun, sun.target);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .02; sun.shadow.radius = 4;
const pts = [0, 1, 2].map(() => { const p = new THREE.PointLight(0xffc27a, 0, 5.5, 1.6); scene.add(p); return p; });
let W = 1, H = 1, dpr = Math.min(devicePixelRatio || 1, 2), portrait = false;
function resize() { W = innerWidth; H = innerHeight; portrait = H > W * 1.05; R.setPixelRatio(dpr); R.setSize(W, H, false); cam.aspect = W / H; cam.updateProjectionMatrix(); document.body.classList.toggle('portrait', portrait); }
addEventListener('resize', resize); resize();

// ── sky, for the rooftops: moonlit night that turns to sunrise as you run ──
const skyM = new THREE.ShaderMaterial({ depthWrite: false, uniforms: { k: { value: 0 }, t: { value: 0 }, asp: { value: 1 } }, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,.9999,1.); }', fragmentShader: `
  varying vec2 v; uniform float k,t,asp; float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
  void main(){ float y=v.y; vec3 a=mix(vec3(.16,.19,.42),vec3(.03,.05,.17),smoothstep(.2,1.,y)), b=mix(vec3(1.,.50,.25),vec3(.20,.24,.52),smoothstep(.28,.95,y)); b=mix(b,vec3(.93,.38,.45),smoothstep(.34,.52,y)*(1.-smoothstep(.52,.85,y))*.75);
  vec3 c=mix(a,b,k); vec2 q=vec2(v.x*asp,y); vec2 g=floor(q*70.); float s=step(.985,h(g))*smoothstep(.45,.0,length(fract(q*70.)-.5)); c+=s*(.5+.5*sin(t*2.+h(g+3.)*40.))*(1.-k)*smoothstep(.35,.7,y);
  vec2 mp=vec2(asp*.76,.80+k*.25); float md=length(q-mp); c+=vec3(.95,.95,.85)*smoothstep(.062,.058,md)*(.85+.15*n(q*40.)); c+=vec3(.35,.42,.7)*exp(-md*7.)*(1.-k*.7);
  vec2 sp=vec2(asp*.66,.16+k*.27); float sd=length(q-sp); c=mix(c,vec3(1.,.90,.62),smoothstep(.1,.094,sd)*smoothstep(.55,.8,k)); c+=vec3(1.,.55,.25)*exp(-sd*4.)*k*.8;
  float cl=n(vec2(q.x*2.2+t*.012,y*9.))*.6+n(vec2(q.x*5.+t*.02,y*18.))*.4; c=mix(c,mix(vec3(.22,.25,.5),vec3(1.,.66,.55),k),smoothstep(.55,.85,cl)*.45*smoothstep(.3,.5,y)*(1.-smoothstep(.75,1.,y))); gl_FragColor=vec4(c,1.); }` });
const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), skyM); sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);
const city = new THREE.Group(); scene.add(city); const cityM = [];
{ // three layers of distant buildings with lit windows
  const c = document.createElement('canvas'); c.width = 128; c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 128, 256);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) if (Math.random() < .3) { g.fillStyle = Math.random() < .8 ? '#ffc56e' : '#9fd0ff'; g.globalAlpha = .35 + Math.random() * .65; g.fillRect(x * 16 + 4, y * 16 + 4, 8, 9); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  [[-9, 0x1b2146, 34, 5], [-20, 0x252c5c, 40, 11], [-38, 0x343b76, 46, 20]].forEach(([z, col, n, hh], l) => {
    const m = new THREE.MeshBasicMaterial({ color: col }); m.userData.base = new THREE.Color(col); m.userData.dawn = new THREE.Color([0x4a2c4e, 0x8a4a5e, 0xc8705f][l]); cityM.push(m);
    const wm = new THREE.MeshBasicMaterial({ map: t, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: .75 - l * .18 }); m.userData.win = wm;
    for (let i = 0; i < n; i++) { const w = 1.6 + Math.random() * 2.6 * (1 + l * .5), h = 14 + Math.random() * hh * .55, x = -14 - l * 8 + i * (w * .4 + 2.3 + l * .9), g = new THREE.BoxGeometry(w, h, 1.5), b = new THREE.Mesh(g, m); b.position.set(x, -15 + h / 2 + l * .6, z - Math.random() * 2); city.add(b); const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wm), uv = p.geometry.attributes.uv; for (let k = 0; k < 4; k++) uv.setXY(k, uv.getX(k) * Math.round(w * .8), uv.getY(k) * Math.round(h / 4)); p.position.set(x, b.position.y, b.position.z + .76); city.add(p); if (Math.random() < .3) { const tw = new THREE.Mesh(new THREE.CylinderGeometry(.03, .05, 2.2), m); tw.position.set(x, -15 + h + l * .6 + 1, b.position.z); city.add(tw); } }
  });
}

// ── particles: one instanced mesh for every puff, shard, spark and droplet ──
const PN = 260, pm = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: .8, emissive: 0xffffff, emissiveIntensity: .12 }), PN), P = Array.from({ length: PN }, () => ({ l: 0 })); pm.frustumCulled = false; pm.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(pm); let pi = 0; const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _c = new THREE.Color(), rr = (a, b) => a + Math.random() * (b - a);
for (let i = 0; i < PN; i++) pm.setColorAt(i, _c.set(0xffffff));
function puff(n, x, y, o) { for (let i = 0; i < n; i++) { const p = P[pi = (pi + 1) % PN]; Object.assign(p, { x: x + rr(-1, 1) * (o.sx ?? .08), y: y + rr(0, 1) * (o.sy ?? .03), z: rr(-.15, .25), vx: (o.vx || 0) + rr(-1, 1) * (o.sp ?? .8), vy: (o.vy || 0) + rr(0, 1) * (o.up ?? .8), vz: rr(-.4, .8) * (o.sp ?? .8), g: o.g ?? 1.5, l: 1, d: 1 / rr(o.life * .6, o.life), s: rr(.5, 1) * o.size, r: rr(0, 6), fl: o.fl }); pm.setColorAt(pi, _c.set(Array.isArray(o.col) ? o.col[i % o.col.length] : o.col)); } pm.instanceColor.needsUpdate = true; }
const dust = (x, y, n = 6, vx = 0) => puff(n, x, y, { col: [0xe8d8bd, 0xcdb994], size: .032, life: .45, vx, g: -.4, sp: .5, up: .5 });
function stepParts(dt) { for (let i = 0; i < PN; i++) { const p = P[i]; if (p.l > 0) { p.l -= dt * p.d; p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.fl != null && p.y < p.fl && p.vy < 0) { p.y = p.fl; p.vy *= -.35; p.vx *= .6; p.vz *= .6; } } const s = p.l > 0 ? p.s * Math.min(1, p.l * 2.2) : 0; _q.setFromEuler(_e.set(p.r + p.l * 5, p.r * 2 + p.l * 4, 0)); _m.makeScale(s, s, s).premultiply(_m2.makeRotationFromQuaternion(_q)).setPosition(p.x || 0, p.y || 0, p.z || 0); pm.setMatrixAt(i, _m); } pm.instanceMatrix.needsUpdate = true; }
const _m2 = new THREE.Matrix4();

// soft round sprites: light pools, laser dot, contact shadow
const soft = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), k = g.createRadialGradient(64, 64, 0, 64, 64, 64); k.addColorStop(0, '#fff'); k.addColorStop(.25, 'rgba(255,255,255,.55)'); k.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = k; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
const add = (color, opacity = 1) => new THREE.MeshBasicMaterial({ map: soft, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
const laser = new THREE.Group(); { const a = new THREE.Mesh(new THREE.PlaneGeometry(.42, .42), add(0xff1030, .75)), b = new THREE.Mesh(new THREE.CircleGeometry(.026, 20), new THREE.MeshBasicMaterial({ color: 0xff5066 })), c = new THREE.Mesh(new THREE.CircleGeometry(.013, 16), new THREE.MeshBasicMaterial({ color: 0xfff0f0 })); c.position.z = .002; laser.add(a, b, c); } scene.add(laser);
const blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: soft, color: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); blob.rotation.x = -Math.PI / 2; scene.add(blob);

const cat = new Cat(); scene.add(cat.root);

// ── level loading ──
let L = null, dyn = null, G = {}, goalBox, treatMesh, state = 'title';
const treatG = makeTreat(), treatM = new THREE.MeshStandardMaterial({ color: 0xffb13d, emissive: 0xff8a1f, emissiveIntensity: .55, roughness: .4 });
function load(i) {
  if (L) { scene.remove(L.group, dyn); L.group.traverse(o => o.geometry?.dispose()); }
  L = new Level(i); dyn = new THREE.Group(); scene.add(L.group, dyn); audio.tune = i;
  sky.visible = city.visible = !!L.sky; scene.background = L.sky ? null : new THREE.Color(0x140f20); scene.fog = L.sky ? new THREE.Fog(0x2a3060, 14, 60) : null;
  treatMesh = new THREE.InstancedMesh(treatG, treatM, L.treats.length); treatMesh.frustumCulled = false; dyn.add(treatMesh);
  for (const t of L.things) { t.g = makeThing(t.kind); t.g.position.set(t.x, t.y, 0); t.h = t.kind === 'vase' ? .34 : t.kind === 'pot' ? .25 : .11; t.y0 = t.y; dyn.add(t.g); }
  for (const c of L.cukes) { c.g = makeCuke(); c.g.position.set(c.x, c.y, 0); dyn.add(c.g); }
  const MM = materials(); for (const c of L.checks) { const g = new THREE.Group(), a = new THREE.Mesh(new THREE.SphereGeometry(.26, 24, 14), c.mat = MM.navy.clone()); a.scale.set(1, .16, .8); a.position.y = .03; a.receiveShadow = true; g.add(a); g.position.set(c.x, c.y, -.02); dyn.add(g); c.g = g; }
  for (const c of L.critters) { c.g = makeCritter(c.k); dyn.add(c.g); }
  if (L.vac) L.movers.push({ vac: L.vac, w: .78, y: L.vac.y ?? .1, x: L.vac.x0, look: 'vac' });
  for (const m of L.movers) { m.g = makeMover(m.w, m.look, m.rope); dyn.add(m.g); m.s = L.solid(0, 1, 0, .05, { one: true, mover: m }); m.s.one = true; }
  for (const m of L.moths) { const g = new THREE.Group(), q = new THREE.Shape(); q.moveTo(0, 0); q.bezierCurveTo(.02, .09, .13, .13, .135, .07); q.bezierCurveTo(.135, .03, .08, .0, .05, -.005); q.bezierCurveTo(.11, -.02, .1, -.09, .065, -.085); q.bezierCurveTo(.03, -.08, .01, -.03, 0, 0); const w = new THREE.ShapeGeometry(q, 8); m.w = [1, -1].map(s => { const k = new THREE.Mesh(w, new THREE.MeshBasicMaterial({ color: 0x8fe9ff, side: 2 })); k.scale.x = s; g.add(k); return k; }); const b = new THREE.Mesh(new THREE.CapsuleGeometry(.009, .06), new THREE.MeshBasicMaterial({ color: 0xffffff })); const gl = new THREE.Mesh(new THREE.PlaneGeometry(.7, .7), add(0x7fe8ff, .45)); gl.position.z = -.05; g.add(b, gl); m.g = g; g.position.set(m.x, m.y, .05); dyn.add(g); }
  for (const l of L.lights) if (l.type === 'moon') { // window glow and a slanting shaft of moonlight
    const a = new THREE.Mesh(new THREE.PlaneGeometry(l.w * 3.2, l.h * 3), add(0x6f9cff, .2)); a.position.set(l.x, l.y, -.9); dyn.add(a);
    const g = new THREE.BufferGeometry(), y0 = l.y + l.h * .5, w = l.w / 2; g.setAttribute('position', new THREE.Float32BufferAttribute([l.x - w, y0, -.9, l.x + w, y0, -.9, l.x + w * .6, .015, .8, l.x + w * 3.4, .015, .8], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 0, 0, 1, 0], 2)); g.setIndex([0, 2, 1, 1, 2, 3]);
      const sm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: 2, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 v; void main(){ float a=smoothstep(0.,.35,v.x)*smoothstep(1.,.65,v.x)*smoothstep(0.,.35,v.y)*(.35+.65*v.y); gl_FragColor=vec4(vec3(.45,.6,1.)*a*.34,1.); }' }); dyn.add(new THREE.Mesh(g, sm)); }
    else { const a = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), add(l.col, .34)); a.position.set(l.x, l.y, -.85); dyn.add(a); }
  for (const w of L.water) { const g = new THREE.Shape(), a = w.x1 - w.x0, n = 46, P = []; for (let k = 0; k < n; k++) { const t = k / n * 6.283, c = Math.cos(t), s = Math.sin(t), q = 2.6; P.push(new THREE.Vector2(Math.sign(c) * Math.abs(c) ** (2 / q) * (a / 2 + .05) , Math.sign(s) * Math.abs(s) ** (2 / q) * (.72 + .05 * Math.sin(t * 7)))); } g.setFromPoints(P); const m = new THREE.Mesh(new THREE.ShapeGeometry(g, 4), w.m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, uniforms: { t: { value: 0 } }, vertexShader: 'varying vec2 p; void main(){ p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `varying vec2 p; uniform float t; void main(){ vec2 q=p*vec2(5.,8.); float w=sin(q.x+t*1.3+sin(q.y*1.3+t))+sin(q.y*1.7-t*1.1+sin(q.x*.8)); float c=smoothstep(.9,1.15,w)-smoothstep(1.25,1.6,w); vec3 a=mix(vec3(.10,.34,.62),vec3(.25,.62,.9),.5+.25*w); gl_FragColor=vec4(a+c*vec3(.7,.85,.9),.80); }` })); m.rotation.x = -Math.PI / 2; m.position.set((w.x0 + w.x1) / 2, w.y, .2); dyn.add(m); }
  goalBox = makeBox(); goalBox.position.set(L.goal.x, L.goal.y, 0); dyn.add(goalBox);
  const gg = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), add(0xffd27a, .4)); gg.position.set(L.goal.x, L.goal.y + .3, -.6); dyn.add(gg);
  // laser route: cumulative distance along the intended path
  let d = 0; L.rd = L.route.map((p, k) => k ? d += Math.hypot(p[0] - L.route[k - 1][0], p[1] - L.route[k - 1][1]) : 0);
  const warm = L.sky ? 0xaab8ff : 0xffe3bd; sun.color.set(warm); hemi.intensity = L.sky ? 1.5 : 1.25; reset(true); cat.fluffy(1); R.compile(scene, cam);   // warm up the graphics now, not in the middle of a jump
}
let p = {};
function reset(all) {
  const s = L.start; if (all) { G = { t: 0, treats: 0, moths: 0, broke: 0, falls: 0, flow: 0, zoom: 0, combo: 0, comboT: 0, cp: null, prog: 0, started: false, flowT: 0, hit: 0 }; for (const c of L.checks) { c.on = false; c.mat.color.set(0x2a3560); c.mat.emissive?.set(0); } for (const t of L.treats) t.got = false; for (const m of L.moths) m.got = 0; for (const t of L.things) { t.s = 0; t.y = t.y0; t.g.visible = true; t.g.position.set(t.x, t.y, 0); t.g.rotation.set(0, 0, 0); } for (const c of L.cukes) c.hit = 0; for (const c of L.critters) { c.t = 0; c.g.visible = true; c.g.position.set(c.x, c.y, -.18); c.g.scale.setScalar(1); c.d = c.x % .2 > .1 ? 1 : -1; } }
  const a = G.cp || s; p = { x: a.x, y: a.y, vx: 0, vy: 0, dir: 1, ground: null, coy: 0, buf: 0, dbuf: 0, dash: 0, dcool: 0, air: 1, mode: 'air', wallT: T.wallTime, kick: 0, lastWall: 0, idle: 0, puff: 0, spin: 0 };
}

// ── input: keyboard, gamepad and touch all end up in the same few values ──
const I = { x: 0, jump: false, down: false }, keys = {};
const press = { jump() { p.buf = T.buffer; }, pounce() { p.dbuf = T.buffer; } };
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') { if (e.key === 'Enter') e.target.blur(); return; } const k = e.key.toLowerCase(); if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k) && !(k === ' ' && state !== 'play' && document.activeElement?.tagName === 'BUTTON')) e.preventDefault(); if (e.repeat) return; keys[k] = 1; audio.start();
  const onB = document.activeElement?.tagName === 'BUTTON' && document.activeElement.offsetParent; if ($('res').classList.contains('on')) { if (k === 'r') $('rAgain').click(); else if ((k === ' ' || k === 'enter') && !onB) $('rNext').click(); return; } if (state === 'pause' && (k === ' ' || k === 'enter') && !onB) { pause(); return; }
  if (k === ' ' || k === 'arrowup' || k === 'w' || k === 'z') { if (state === 'play') press.jump(); else if (k === ' ' && state === 'title' && document.activeElement?.tagName !== 'BUTTON') $('play').click(); }
  if (k === 'shift' || k === 'x' || k === 'j' || k === 'e') press.pounce(); if (k === 'escape' || k === 'p') pause(); if (k === 'r' && state === 'play') go(L.i); if (k === 'm') $('mute').click();
});
addEventListener('keyup', e => keys[e.key.toLowerCase()] = 0); addEventListener('blur', () => { releaseAll(); if (state === 'play' && G.started) pause(true); });
// ── touch controls ──
// Every finger gets ONE job when it lands (run, jump or pounce) and keeps it until it lifts, wherever it slides.
// Each touch event carries the full list of fingers really on the glass, so a missed "finger up" fixes itself.
const stick = { id: null, x: 0, y: 0, ox: 0, oy: 0 }, btn = { jump: null, pounce: null }, base = $('stick'), knob = $('knob');
const REACH = 26;                                        // pixels from the centre to a full-speed push
function dropStick() { stick.id = null; stick.x = stick.y = 0; base.classList.remove('on'); knob.style.transform = base.style.left = base.style.top = ''; }   // and back to its home corner
function dropBtn(n) { btn[n] = null; $(n === 'jump' ? 'bJump' : 'bPounce').classList.remove('on'); }
function releaseAll() { dropStick(); dropBtn('jump'); dropBtn('pounce'); for (const k in keys) keys[k] = 0; }
const near = (el, t, pad) => { const r = el.getBoundingClientRect(); return Math.hypot(t.clientX - r.x - r.width / 2, t.clientY - r.y - r.height / 2) < r.width / 2 + pad; };
function grab(t) { stick.id = t.identifier; stick.ox = t.clientX; stick.oy = t.clientY; stick.x = stick.y = 0; base.style.left = t.clientX + 'px'; base.style.top = t.clientY + 'px'; base.classList.add('on'); }
function push(n, t) { btn[n] = t.identifier; $(n === 'jump' ? 'bJump' : 'bPounce').classList.add('on'); press[n](); }
function sync(e) {                                       // let go of anything whose finger is no longer down
  const live = new Set([...e.touches].map(t => t.identifier)); if (stick.id !== null && !live.has(stick.id)) dropStick(); for (const n of ['jump', 'pounce']) if (btn[n] !== null && !live.has(btn[n])) dropBtn(n);
}
addEventListener('touchstart', e => {
  sync(e); if (state !== 'play' || e.target.closest?.('#ctl')) return; e.preventDefault(); audio.start();
  for (const t of e.changedTouches) {
    if (near($('bPounce'), t, 8)) push('pounce', t); else if (near($('bJump'), t, 10)) push('jump', t);
    else if (t.clientX < innerWidth * .5 || stick.id === null && near(base, t, 24)) { if (stick.id === null) grab(t); }
    else if (t.clientX > innerWidth * .56 && t.clientY > innerHeight * .24) push('jump', t);          // a thin strip in the middle does nothing, so the two thumbs never clash
  }
}, { passive: false });
addEventListener('touchmove', e => {
  sync(e); if (state !== 'play') return; for (const t of e.touches) if (t.identifier === stick.id) { const dx = clamp(t.clientX - stick.ox, -40, 40), dy = clamp(t.clientY - stick.oy, -40, 46); stick.x = (t.clientX - stick.ox) / REACH; stick.y = (t.clientY - stick.oy) / 46; knob.style.transform = `translate(${dx}px,${dy}px)`; }   // the centre stays put
}, { passive: true });
for (const ev of ['touchend', 'touchcancel']) addEventListener(ev, sync, { passive: true });
document.addEventListener('touchmove', e => { if (!e.target.closest('.scroll')) e.preventDefault(); }, { passive: false }); document.addEventListener('contextmenu', e => e.preventDefault()); document.addEventListener('dblclick', e => e.preventDefault()); document.addEventListener('gesturestart', e => e.preventDefault());
let pad = {}; function readInput() {
  let x = (keys.arrowright || keys.d ? 1 : 0) - (keys.arrowleft || keys.a || keys.q ? 1 : 0), d = keys.arrowdown || keys.s, j = keys[' '] || keys.arrowup || keys.w || keys.z || btn.jump !== null;
  if (stick.id !== null) { const a = Math.abs(stick.x); x = a < .32 ? 0 : Math.sign(stick.x) * clamp(a, .45, 1); d = d || stick.y > .8 && a < .6; }
  const g = navigator.getGamepads?.()[0]; if (g) { const ax = g.axes[0]; if (Math.abs(ax) > .25) x = ax; if (g.buttons[14]?.pressed) x = -1; if (g.buttons[15]?.pressed) x = 1; const J = g.buttons[0].pressed, K = g.buttons[2].pressed || g.buttons[7]?.pressed || g.buttons[5]?.pressed; if (J && !pad.J) press.jump(); if (K && !pad.K) press.pounce(); j = j || J; d = d || g.axes[1] > .7; pad = { J, K }; }
  if (!bot) { I.x = clamp(x, -1, 1); I.jump = !!j; I.down = !!d; }
}
let bot = null;

// ── game events ──
const flow = v => { if (G.zoom <= 0) { G.flow = Math.min(1, G.flow + v); if (G.flow >= 1) { G.zoom = 6.5; sfx.zoom(); pop('ZOOMIES!', 'zoom'); p.puff = .5; } } else G.zoom = Math.min(7, G.zoom + v * 2); G.flowT = 1.3; };
let popT; function pop(t, c = '') { const e = $('pop'); e.textContent = t; e.className = ''; void e.offsetWidth; e.className = 'go ' + c; clearTimeout(popT); popT = setTimeout(() => e.className = '', 1100); }
const buzz = n => { try { navigator.vibrate?.(n); } catch { } }; let shake = 0;
function jumpFrom(vx, vy, kick) { p.vy = vy; if (vx != null) p.vx = vx; p.ground = null; p.coy = 0; p.buf = 0; p.mode = 'air'; p.cut = true; }
function swat(t) { t.s = 1; t.vx = p.vx * .7 + p.dir * 1.2; t.vy = rr(1.6, 2.6); t.vr = -p.dir * rr(6, 13); G.broke++; flow(.14); sfx.clink(); }
function hurt(kind, wy = 0) {
  if (p.dead) return; p.dead = .01; G.falls++; G.flow = 0; G.zoom = 0; if (kind === 'water') { sfx.splash(); sfx.yowl(); puff(26, p.x, wy + .05, { col: [0x6fc3ff, 0xd8f3ff, 0x3a8fd8], size: .035, life: .8, g: 7, sp: 1.6, up: 3.6, fl: wy }); p.vy = 5.2; p.vx *= -.35; p.puff = 1; } else { sfx.yowl(); } shake = calm ? 0 : .12; buzz(40); $('fade').classList.add('on');
}

// ── one physics tick (120 per second) ──
const overlap = (s, x, y) => x + T.w > s.x0 && x - T.w < s.x1 && y + T.h > s.y0 && y < s.y1;
function tick(dt) {
  G.time = (G.time || 0) + dt;
  for (const m of L.movers) {                                       // moving platforms first, so the cat is carried along
    let x, y; if (m.vac) { const r = m.vac.x1 - m.vac.x0, u = (G.time * m.vac.sp / r + .0) % 2, k = u < 1 ? u : 2 - u; x = m.vac.x0 + r * k; y = m.vac.y ?? .1; m.g.rotation.y += dt * .6; } else { const a = G.time * 6.283 / m.per + (m.ph || 0); x = m.x + Math.sin(a) * m.ax; y = m.y + Math.sin(a) * m.ay - (m.dip || 0); }
    m.dip = damp(m.dip || 0, p.ground?.mover === m && !m.vac ? .05 : 0, 9, dt); const dx = x - (m.px ?? x), dy = y - (m.py ?? y); m.px = x; m.py = y; Object.assign(m.s, { x0: x - m.w / 2, x1: x + m.w / 2, y0: y - .07, y1: y }); m.g.position.set(x, y, 0); if (p.ground === m.s) { p.x += dx; p.y = y; }
  }
  if (p.dead) { p.dead += dt; p.vy -= 16 * dt; p.x += p.vx * dt; p.y += p.vy * dt;  if (p.dead > .42) { reset(false); cat.mode = ''; $('fade').classList.remove('on'); camSnap = true; } return; }
  if (state === 'win') return winTick(dt);
  const ix = I.x, ax = Math.abs(ix); if (ax > .1 || p.buf > 0) G.started = true; if (G.started) G.t += dt;
  p.buf -= dt; p.dbuf -= dt; p.dcool -= dt; p.kick -= dt; p.coy -= dt; p.puff -= dt; p.land = (p.land || 0) - dt;
  if (G.flowT > 0) G.flowT -= dt; else if (G.zoom <= 0) G.flow = Math.max(0, G.flow - dt * .12); if (G.zoom > 0) { G.zoom -= dt; G.flow = Math.max(0, G.zoom / 6.5); } G.comboT -= dt; if (G.comboT < 0) G.combo = 0;
  const max = G.zoom > 0 ? T.zoomRun : T.run;

  if (p.mode === 'mantle') {                                        // hauling up over a ledge
    p.mt += dt / .145; const t = Math.min(1, p.mt), u = Math.min(1, t / .55), v = clamp((t - .35) / .65, 0, 1); const ms = p.mTo.s; const tx = p.mTo.x, ty = ms.y1; p.y = lerp(p.mFrom.y, ty, 1 - (1 - u) ** 2); p.x = lerp(p.mFrom.x, tx, v * v * (3 - 2 * v));
    if (p.buf > 0 && t > .5) { p.mode = 'air'; p.y = ty; jumpFrom(p.dir * Math.max(2.6, ax * max), T.jump); sfx.jump(); return; } if (t >= 1) { p.mode = 'ground'; p.y = ty; p.ground = ms; p.vx = p.dir * ax * max * .9; p.vy = 0; p.air = 1; p.wallT = T.wallTime; } return;
  }
  // running
  let want = ix * max, kicking = p.kick > 0 && Math.sign(ix) === p.lastWall; if (kicking) want = -p.lastWall * T.kickX;
  const g = p.ground; if (p.dash > 0) { p.dash -= dt; p.vx = p.dir * T.dashV; if (p.dash <= 0) p.vx = p.dir * (max + .5); }
  else { if (p.kick > 0 && !ix) want = p.vx; const same = Math.sign(want) === Math.sign(p.vx) || !p.vx, a = Math.abs(want) < .05 ? (g ? T.stop : T.airStop) : same ? (Math.abs(p.vx) > Math.abs(want) ? (g ? 9 : 3.5) : g ? T.accel : T.airAccel) : g ? T.turn : T.airAccel * 1.5; p.vx += clamp(want - p.vx, -a * dt, a * dt); }
  if (ax > .1 && p.dash <= 0 && !kicking && p.mode !== 'wall') p.dir = Math.sign(ix);
  // jumping
  if (p.buf > 0 && I.down && g?.one) { p.drop = g; p.dropT = .22; p.ground = null; p.buf = 0; p.y -= .01; }
  else if (p.buf > 0 && (g || p.coy > 0)) { jumpFrom(null, T.jump); p.dash = 0; sfx.jump(); dust(p.x - p.dir * .15, p.y, 5, -p.vx * .2); }
  else if (p.buf > 0 && p.mode === 'wall' && p.wall.climb && Math.sign(ix) === p.wallS) { p.buf = 0; p.vy = 4.4; sfx.claw(); dust(p.x + p.wallS * T.w, p.y + .1, 4); }
  else if (p.buf > 0 && (p.mode === 'wall' || p.wc > 0)) { const s = p.mode === 'wall' ? p.wallS : p.lastWall; p.lastWall = s; p.kick = .28; p.wc = 0; p.dir = -s; jumpFrom(-s * T.kickX, T.kickY); p.wallT = T.wallTime; p.air = 1; sfx.kick(); flow(.11); dust(p.x + s * T.w, p.y + .1, 7, -s); }
  if (p.dbuf > 0 && p.dcool <= 0 && (g || p.air > 0) && p.mode !== 'wall') { p.dbuf = 0; if (!g) p.air--; p.dash = T.dashT; p.dcool = T.dashCool + T.dashT; p.vy = g ? 1.3 : Math.max(p.vy * .3, 1.15); p.ground = null; p.mode = 'air'; p.cut = false; if (ax > .1) p.dir = Math.sign(ix); sfx.pounce(); flow(.05); puff(6, p.x - p.dir * .25, p.y + .15, { col: [0xfff1d0, 0xffcf80], size: .024, life: .35, vx: -p.dir * 1.5, g: 0, sp: .4, up: .3 }); buzz(8); }
  // gravity: floaty at the top while the button is held, quick on the way down
  if (!p.ground && p.mode !== 'wall') { let gr = p.vy > 0 ? (I.jump || !p.cut ? T.gUp : T.gCut) : T.gDown; if (Math.abs(p.vy) < .9 && I.jump) gr *= T.hang; if (p.dash > 0) gr *= .15; p.vy = Math.max(-T.fall, p.vy - gr * dt); }
  // wall: claws out
  if (p.mode === 'wall') {
    const s = p.wallS, W2 = p.wall, hold = Math.sign(ix) === s && ax > .2 || p.kick > 0; p.wc = W2.climb ? .2 : .1; p.dir = s;
    if (!hold || p.y + T.h < W2.y0 + .05) { p.mode = 'air'; p.lastWall = s; p.vx = 0; }
    else { p.wallT -= W2.climb ? 0 : dt; const k = p.wallT / T.wallTime, v = W2.climb ? T.climb : k > 0 ? T.climb * Math.min(1, k * 1.8) : -T.slide; p.vy += clamp(v - p.vy, -30 * dt, 22 * dt); p.vx = 0; if (Math.random() < dt * (p.vy < -.5 ? 14 : 9)) { sfx.claw(); puff(1, p.x + s * T.w, p.y + .2, { col: 0xe8d8bd, size: .016, life: .4, sp: .3, up: .2, g: 3 }); } if (p.y + .3 > W2.y1 && !W2.noTop) { mantle(W2, s); return; } }
  } else p.wc = (p.wc || 0) - dt;

  // ── move sideways ──
  const ox = p.x; p.x += p.vx * dt; let hitW = null, hs = 0;
  for (const s of L.solids) { if (s.one || !overlap(s, p.x, p.y)) continue; if (p.y + .135 >= s.y1 && g) { if (!L.solids.some(q => q !== s && !q.one && overlap(q, p.x, s.y1))) { p.stepUp = (p.stepUp || 0) - (s.y1 - p.y); p.y = s.y1; continue; } } if (!g && p.vy < 2.5 && s.y1 - p.y < .17 && !s.bare && !L.solids.some(q => q !== s && !q.one && overlap(q, p.x, s.y1))) { p.stepUp = (p.stepUp || 0) - (s.y1 - p.y); p.y = s.y1; p.vy = Math.min(p.vy, 0); continue; }   // toes just caught the lip: keep running, no stop
    const dir = ox < (s.x0 + s.x1) / 2 ? 1 : -1; if (ox + T.w > s.x0 + .02 && ox - T.w < s.x1 - .02) continue; p.x = dir > 0 ? s.x0 - T.w - .0005 : s.x1 + T.w + .0005; hitW = s; hs = dir; }
  if (hitW) { const v = Math.abs(p.vx); if (p.dash > 0 && !p.ground) p.dash = 0; p.vx = 0; const toward = Math.sign(ix) === hs && ax > .2 || p.kick > 0 && p.lastWall !== hs; if (!p.ground && toward && !hitW.bare) { const d = hitW.y1 - p.y; if (d < .40 && d > -.02 && p.vy < 3.6) { mantle(hitW, hs); return; } if (p.mode !== 'wall' && p.vy < 4.4) { if (hs !== p.lastWall || hitW !== p.lwS) { p.wallT = T.wallTime; } p.lwS = hitW; p.mode = 'wall'; p.wall = hitW; p.wallS = hs; p.kick = 0; p.vy = Math.max(p.vy, -1.2); p.lastWall = hs; p.air = 1; sfx.claw(); dust(p.x + hs * T.w, p.y + .2, 3); } } }
  else if (p.mode === 'wall') { const s = p.wall; const still = Math.abs(p.wallS > 0 ? s.x0 - T.w - p.x : p.x - s.x1 - T.w) < .02 && p.y < s.y1 && p.y + T.h > s.y0; if (!still) p.mode = 'air'; }

  // ── move vertically ──
  const oy = p.y; if (!p.ground || p.ground.mover == null) p.y += p.ground ? 0 : p.vy * dt; const was = p.ground; p.ground = null; p.dropT = (p.dropT || 0) - dt;
  for (const s of L.solids) {
    if (p.x + T.w * .8 <= s.x0 || p.x - T.w * .8 >= s.x1) continue;
    if (p.vy <= 0 && oy >= s.y1 - .035 && p.y <= s.y1 + .002 && !(s === p.drop && p.dropT > 0)) { if (!p.ground || s.y1 > p.ground.y1) { p.ground = s; } }
    else if (!s.one && p.vy > 0 && oy + T.h <= s.y0 + .02 && p.y + T.h > s.y0) { const l = s.x0 - (p.x + T.w), r = s.x1 - (p.x - T.w); if (Math.abs(l) < .1) p.x += l - .001; else if (Math.abs(r) < .1) p.x += r + .001; else { p.y = s.y0 - T.h; p.vy = Math.min(0, p.vy); } }
  }
  if (p.ground) { const v = -p.vy; p.y = p.ground.y1; p.vy = 0; if (!was) { p.mode = 'ground'; p.air = 1; p.wallT = T.wallTime; p.lastWall = 0; p.kick = 0; if (v > 1.2) { cat.land(v); sfx.land(clamp(v / 8, 0, 1)); dust(p.x, p.y, Math.round(3 + v)); if (Math.abs(p.vx) > 2.5) flow(.035); p.land = .12; if (p.ground.mover && !p.ground.mover.vac) p.ground.mover.dip = .1; } } }
  else { if (was && p.mode === 'ground') { p.mode = 'air'; if (p.vy <= 0) p.coy = T.coyote; } else if (p.mode === 'ground') p.mode = 'air'; }
  // near miss on a shelf edge: paws catch it
  if (!p.ground && p.mode === 'air' && p.vy < .8 && ax > .2) for (const s of L.solids) { const e = ix > 0 ? s.x0 - p.x : p.x - s.x1; if (s.one && !s.rope && e > -.06 && e < T.w + .07 && s.y1 - p.y > .01 && s.y1 - p.y < .36 && p.dropT < 0) { if (s.y1 - p.y < .16 && e < T.w * .7) { p.stepUp = (p.stepUp || 0) - (s.y1 - p.y); p.y = s.y1; p.vy = 0; p.ground = s; p.mode = 'ground'; p.air = 1; break; } mantle(s, Math.sign(ix)); return; } }

  // ── things to touch ──
  for (const w of L.water) if (p.x > w.x0 && p.x < w.x1 && p.y < w.y + .024 && p.y > w.y - .2) { hurt('water', w.y); return; } if (p.y < L.killY || L.pit && p.y < (G.cp?.y ?? 0) - L.pit) { hurt('fall'); return; }
  for (const c of L.cukes) { c.hit -= dt; if (Math.abs(p.x - c.x) < .33 && p.y < c.y + .2 && p.y > c.y - .1 && c.hit <= 0) { c.hit = .6; p.ground = null; p.mode = 'air'; p.vy = T.cuke; p.vx *= .55; p.cut = false; p.air = 1; p.puff = .8; p.dash = 0; sfx.boing(); sfx.yowl(); pop('CUCUMBER!', 'cuke'); G.hit = .045; flow(.15); dust(p.x, p.y, 12); shake = calm ? 0 : .06; buzz(25); } }
  for (const t of L.treats) if (!t.got && Math.abs(t.x - p.x) < .3 && Math.abs(t.y - p.y - .16) < .33) { t.got = true; G.treats++; G.combo = G.comboT > 0 ? G.combo + 1 : 0; G.comboT = 1.1; sfx.treat(G.combo); flow(.045); puff(5, t.x, t.y, { col: [0xffc65c, 0xfff0c0], size: .02, life: .4, sp: 1, up: 1, g: 2 }); }
  for (const m of L.moths) if (!m.got && Math.hypot(m.g.position.x - p.x, m.g.position.y - p.y - .15) < .42) { m.got = 1; G.moths++; sfx.moth(); flow(.3); pop('Moth ' + G.moths + ' of 3'); puff(16, m.g.position.x, m.g.position.y, { col: [0x9ff2ff, 0xffffff], size: .024, life: .8, sp: 1.3, up: 1.2, g: .6 }); }
  for (const t of L.things) if (!t.s && Math.abs(t.x - p.x) < .24 && p.y < t.y + t.h && p.y + T.h > t.y && (Math.abs(p.vx) > 1.1 || p.dash > 0)) swat(t);
  for (const c of L.checks) if (!c.on && Math.abs(p.x - c.x) < .4 && Math.abs(p.y - c.y) < .12 && p.ground) { c.on = true; G.cp = c; sfx.check(); c.mat.color.set(0xe8a23c); pop('Cosy spot saved'); puff(8, c.x, c.y + .05, { col: 0xffe0a0, size: .022, life: .6, sp: .7, up: 1, g: .5 }); }
  if (p.x > L.goal.x - .5 && p.y > L.goal.y - .1 && p.y < L.goal.y + 2.9 && (p.x > L.goal.x - .25 || p.y < L.goal.y + .55)) return win();   // anywhere over the box counts: no flying past it
  p.idle = p.ground && Math.abs(p.vx) < .08 && ax < .1 ? p.idle + dt : 0;
  if (G.zoom > 0 && Math.random() < dt * 55 && Math.abs(p.vx) > 2) puff(1, p.x - p.dir * .3, p.y + rr(.08, .3), { col: [0x9dff6e, 0xffe46b, 0xff8ad0], size: .026, life: .55, vx: -p.vx * .1, sp: .25, up: .2, g: -.3 });
}
function mantle(s, d) { p.mode = 'mantle'; p.mt = 0; p.dir = d; p.mFrom = { x: p.x, y: p.y }; p.mTo = { s, x: d > 0 ? Math.max(p.x + .1, s.x0 + .16) : Math.min(p.x - .1, s.x1 - .16) }; p.vx = p.vy = 0; p.dash = 0; p.ground = null; p.wallM = d > 0 ? s.x0 : s.x1; sfx.claw(); }

// ── winning: hop in the box ──
function win() { state = 'win'; p.w0 = { x: p.x, y: p.y }; p.wt = 0; p.mode = 'air'; p.ground = null; p.dir = 1; $('hud').classList.add('off'); $('hint').className = ''; }
function winTick(dt) {
  const a = p.wt; p.wt += dt; const t = Math.min(1, p.wt / .42);
  if (a < .42) { p.x = lerp(p.w0.x, L.goal.x - .03, t); const y1 = L.goal.y + .02; const ny = lerp(p.w0.y, y1, t) + 4 * .5 * t * (1 - t); p.vy = (ny - p.y) / dt; p.vx = 1.5; p.y = ny; if (p.wt >= .42) { p.mode = 'ground'; p.vx = p.vy = 0; cat.land(6); sfx.box(); sfx.win(); dust(p.x, p.y + .3, 10); puff(60, p.x, p.y + .5, { col: [0xff5f8a, 0xffd04a, 0x58d6c9, 0xfff3d6, 0x8f7bff], size: .03, life: 1.9, sp: 1.9, up: 4.2, g: 4.5 }); shake = calm ? 0 : .05; } }
  else { p.idle += dt; if (a < 1.25 && p.wt >= 1.25) { results(); sfx.purr(4); } }
}

// ── laser dot: runs ahead along the route and shows the way ──
const LZ = { d: 0, x: 0, y: 0 };
function laserStep(dt) {
  const r = L.route, rd = L.rd; let best = 1e9, bd = G.prog; for (let i = 1; i < r.length; i++) { if (rd[i] < G.prog - 3 || rd[i - 1] > G.prog + 5) continue; const ax = r[i - 1][0], ay = r[i - 1][1], bx = r[i][0] - ax, by = r[i][1] - ay, t = clamp(((p.x - ax) * bx + (p.y - ay) * by) / (bx * bx + by * by || 1), 0, 1), q = Math.hypot(ax + bx * t - p.x, ay + by * t - p.y); if (q < best) { best = q; bd = rd[i - 1] + (rd[i] - rd[i - 1]) * t; } }
  G.prog = bd; let want = bd + 1.5 + Math.abs(p.vx) * .16; let k = 1; while (k < r.length - 1 && rd[k] < want) k++; if (r[k][2]) want = rd[k] - (k > 0 ? 0 : 0);                       // over gaps the dot waits on the landing spot
  LZ.d = damp(LZ.d, want, 9, dt); k = 1; while (k < r.length - 1 && rd[k] < LZ.d) k++; const t = clamp((LZ.d - rd[k - 1]) / (rd[k] - rd[k - 1] || 1), 0, 1); const T0 = G.time || clock;
  LZ.x = lerp(r[k - 1][0], r[k][0], t) + Math.sin(T0 * 5.1) * .05 + Math.sin(T0 * 13) * .012; LZ.y = lerp(r[k - 1][1], r[k][1], t) + .07 + Math.cos(T0 * 6.3) * .02;
}

// ── hints ──
const HT = { move: ['Slide your left thumb to run. Chase the red dot!', 'Arrow keys or A / D to run. Follow the red dot!'], jump: ['Tap the right side to jump. Hold to go higher', 'SPACE to jump. Hold it to go higher'], water: ['Water. Absolutely not.', 'Water. Absolutely not.'], cuke: ['Is that… a cucumber?', 'Is that… a cucumber?'], climb: ['Jump onto the post and keep pushing to climb', 'Jump onto the post and hold RIGHT to climb'], pounce: ['Long gap: jump, then POUNCE in the air', 'Long gap: jump, then SHIFT to pounce'], swat: ['Run into things. You’re a cat.', 'Run into things. You’re a cat.'], kick: ['Jump at the wall, then keep tapping JUMP', 'Jump at the wall, then keep tapping SPACE'], under: ['Something smells good under the sofa', 'Something smells good under the sofa'], vac: ['The robot vacuum makes a fine boat', 'The robot vacuum makes a fine boat'], roof: ['Don’t look down', 'Don’t look down'], drop: ['Pull down and tap JUMP to drop through a shelf', 'DOWN + SPACE drops through a shelf'], back: ['Up, and back the other way', 'Up, and back the other way'], up: ['Only one way out of this alley: up', 'Only one way out of this alley: up'] };
let hintNow = '', hintT = 0; function hints(dt) { if ((hintT -= dt) < 0 && hintNow) $('hint').className = ''; let h = ''; if (state === 'play') for (const [a, b, k, ym] of L.hints) if (p.x > a && p.x < b && p.y < (ym ?? 99)) h = k; if (h !== hintNow) { hintNow = h; if (h) { $('hint').textContent = HT[h][touch ? 0 : 1]; $('hint').className = 'on'; hintT = 4.2; } else $('hint').className = ''; const P = (id, on) => $(id).classList.toggle('pulse', on); P('bJump', ['jump', 'kick', 'up'].includes(h)); P('bPounce', h === 'pounce'); P('stick', ['move', 'climb'].includes(h)); } }

// ── camera ──
// V is where Bolt is DRAWN: blended between the last two physics steps, so he glides on any screen (60, 90 or 120 Hz)
const V = { x: 0, y: 0, px: 0, py: 0 }; function blend() { const a = state === 'title' ? 1 : clamp(acc * 120, 0, 1); if (Math.hypot(p.x - V.px, p.y - V.py) > .4) { V.px = p.x; V.py = p.y; } V.x = lerp(V.px, p.x, a); V.y = lerp(V.py, p.y, a); for (const m of L.movers) if (m.qx != null) m.g.position.set(lerp(m.qx, m.px, a), lerp(m.qy, m.py, a), 0); }
const C = { x: 0, y: .5, h: 3.3, look: 0, side: 1, held: 0, by: 0 }; let camSnap = true;
function camera(dt) {
  const play = state === 'play' || state === 'pause', asp = W / H; let vh, tx, ty;
  if (play) { vh = Math.max(3.25, 3.95 / asp); if (G.zoom > 0) vh *= 1.06; const vw = vh * asp; const mvg = Math.abs(p.vx) > 1.2, sd = Math.sign(p.vx); if (mvg && sd === C.side) C.held = .3; else if (mvg) { C.held -= dt; if (C.held < 0) C.side = sd; }   // look ahead only once he has really turned
    C.look = damp(C.look, C.side * vw * (mvg ? .17 : .1), mvg ? 2.6 : 1.2, dt); if (camSnap) { C.side = p.dir; C.look = p.dir * vw * .14; C.by = V.y; } tx = V.x + C.look;
    if (p.ground || p.mode === 'wall' || p.mode === 'mantle' || V.y < C.by) C.by = V.y; else if (V.y > C.by + .95) C.by = V.y - .95;                                 // ordinary hops do not move the camera
    ty = Math.max(portrait ? vh * .07 : .62, C.by + (portrait ? vh * .07 : .42)); if (L.sky) ty = C.by + (portrait ? vh * .06 : L.up ? .5 : .25); if (L.up) tx = clamp(tx, -4.6 + Math.min(vw / 2, 4.6), 4.6 - Math.min(vw / 2, 4.6)); }
  else if (state === 'win') { vh = portrait ? 2.1 / asp : 1.95; tx = L.goal.x + (portrait ? 0 : vh * asp * .2); ty = L.goal.y + (portrait ? .2 - vh * .2 : .42); }
  else { vh = portrait ? Math.max(1.9, 1.05 / asp) : 1.5; tx = p.x + (portrait ? 0 : -vh * asp * .2); ty = p.y + (portrait ? vh * .03 + .26 : .40); }
  const k = play ? 1 : .45; if (camSnap) { C.x = tx; C.y = ty; C.h = vh; camSnap = false; } C.x = damp(C.x, tx, play ? 16 : 3, dt); C.y = damp(C.y, ty, (V.y < C.y - 1 ? 11 : 6.5) * k, dt); C.h = damp(C.h, vh, play ? 3.5 : 2.6, dt); shake = damp(shake, 0, 9, dt);
  const D = C.h / 2 / Math.tan(cam.fov * Math.PI / 360), el = L.sky ? .07 : .115, a = 0, sx = (Math.random() - .5) * shake, sy = (Math.random() - .5) * shake;
  cam.position.set(C.x + Math.sin(a) * D * .5 + sx, C.y + Math.sin(el) * D + sy, Math.cos(el) * D); cam.lookAt(C.x + sx, C.y + sy, 0);
  const r = Math.max(C.h * asp, Math.min(C.h, 9)) * .62 + 1, s = sun.shadow.camera; if (Math.abs(s.right - r) > .3) { s.left = -r; s.right = r; s.top = r; s.bottom = -r; s.near = 1; s.far = 30; s.updateProjectionMatrix(); } const q = r / 512, gx = Math.round(C.x / q) * q, gy = Math.round(C.y / q) * q; sun.target.position.set(gx, gy, 0); sun.position.set(gx - 3.4, gy + 9, 7.5);
}

// ── draw a frame ──
let clock = 0; const _o = new THREE.Object3D();
function visuals(dt) {
  clock += dt; blend(); const mant = p.mode === 'mantle', wall = p.mode === 'wall'; let low = false; if (p.ground && state !== 'win') for (const s of L.solids) if (!s.one && s.y0 > p.y + .2 && s.y0 < p.y + .40 && p.x + .3 > s.x0 && p.x - .3 < s.x1) low = true;
  p.stepUp = damp(p.stepUp || 0, 0, 22, dt); const gr = p.ground; let gx = null; if (gr && !gr.rope) { let a = gr.x0, b = gr.x1; for (const s of L.solids) if (Math.abs(s.y1 - gr.y1) < .02) { if (s.x0 <= b + .05 && s.x1 > b) b = s.x1; if (s.x1 >= a - .05 && s.x0 < a) a = s.x0; } gx = [a, b]; }
  const carry = gr?.mover ? 0 : 0; const atTitle = state === 'title';
  cat.update(dt, { x: V.x, y: V.y + (p.stepUp || 0), vx: p.vx + carry, vy: wall ? p.vy : mant ? 1.5 : p.vy, dir: p.dir, mode: mant ? 'air' : p.mode === 'wall' ? 'wall' : gr || p.mode === 'ground' ? 'ground' : 'air', wallX: wall ? V.x + p.wallS * T.w : 0, ground: gx, low, puff: p.puff > 0, dash: p.dash > 0, mantle: mant ? p.mt : null, idle: p.idle, excited: G.zoom > 0 || p.dash > 0, look: state === 'win' ? null : { x: laser.position.x, y: laser.position.y }, happy: state === 'win' && Math.sin(clock * .8) > -.2, face: state === 'win' ? .35 : 0 });
  if (!atTitle && state !== 'win') laserStep(dt); else if (atTitle) { LZ.x = p.x + .62 + Math.sin(clock * .9) * .25 + Math.sin(clock * 7) * .015; LZ.y = .05 + Math.max(0, Math.sin(clock * .43)) * .35; } laser.position.set(LZ.x, LZ.y, .24); laser.visible = state !== 'win'; laser.children[0].scale.setScalar(1 + Math.sin(clock * 21) * .07);
  // contact shadow tells you where you will land
  let fy = -99, fs = null; for (const s of L.solids) if (p.x > s.x0 && p.x < s.x1 && s.y1 <= p.y + .03 && s.y1 > fy) { fy = s.y1; fs = s; } const hh = p.y - fy, room = fs ? 2 * Math.min(p.x - fs.x0, fs.x1 - p.x) + .1 : 1; blob.visible = fy > -50 && !wall; blob.position.set(V.x, fy + .014, 0); blob.scale.set(Math.min(room, .95 - clamp(hh * .2, 0, .4)), .5 - clamp(hh * .1, 0, .2), 1); blob.material.opacity = clamp(.75 - hh * .22, .25, .75);
  L.treats.forEach((t, i) => { _o.position.set(t.x, t.y + Math.sin(clock * 3 + i * .7) * .025, 0); _o.rotation.set(0, Math.sin(clock * 2.2 + i * .5) * .7, .12); _o.scale.setScalar(t.got ? 0 : 1.25); _o.updateMatrix(); treatMesh.setMatrixAt(i, _o.matrix); }); treatMesh.instanceMatrix.needsUpdate = true;
  for (const m of L.moths) { m.g.visible = !m.got; const t = clock + m.x; m.g.position.set(m.x + Math.sin(t * 1.3) * .13, m.y + Math.sin(t * 2.1) * .08, .05); m.g.rotation.z = Math.sin(t * 1.7) * .3; const f = Math.sin(t * 24) * .9; m.w[0].rotation.y = f; m.w[1].rotation.y = -f; }
  for (const c of L.cukes) { const k = clamp(c.hit, 0, .6); c.g.rotation.z = Math.sin(k * 40) * k * .8; c.g.position.y = c.y + k * .25; }
  for (const c of L.checks) { const on = Math.abs(p.x - c.x) < .3 && Math.abs(p.y - c.y) < .05; c.g.scale.y = damp(c.g.scale.y, on ? .6 : 1, 12, dt); } for (const w of L.water) w.m.uniforms.t.value = clock;
  for (const t of L.things) if (t.s === 1) { t.vy -= 12 * dt; const q = t.g.position, oy = q.y; q.x += t.vx * dt; q.y += t.vy * dt; t.g.rotation.z += t.vr * dt; let hit = q.y < Math.max(L.killY, -12); for (const s of L.solids) if (q.x > s.x0 && q.x < s.x1 && oy >= s.y1 && q.y < s.y1 && t.vy < 0) { q.y = s.y1; hit = true; } if (hit) { t.s = 2; t.g.visible = false; if (q.y > -11) { puff(13, q.x, q.y + .02, { col: [t.g.userData.col, t.g.userData.col, 0xf5efe2], size: .034, life: 1.1, sp: 1.3, up: 2.1, g: 8, fl: q.y + .01 }); sfx.glass(); } } }
  for (const c of L.critters) if (c.g.visible) { const g = c.g, dx = g.position.x - p.x, T1 = clock + c.x * 7;
    if (!c.t) { const near = Math.hypot(dx, c.y - p.y) < (c.k === 'bird' ? 1.35 : 1.7) && state === 'play'; g.rotation.y = c.d > 0 ? 0 : Math.PI; g.rotation.z = c.k === 'bird' ? -Math.max(0, Math.sin(T1 * 2.1) - .5) * 1.1 : 0; if (near) { c.t = .001; c.d = Math.sign(dx) || 1; c.k === 'bird' ? sfx.flap() : sfx.squeak(); if (c.k === 'bird') puff(4, c.x, c.y + .1, { col: 0xc8cfe6, size: .016, life: .9, sp: .6, up: .8, g: .5 }); flow(.04); } }
    else { c.t += dt; g.rotation.y = c.d > 0 ? 0 : Math.PI; if (c.k === 'bird') { g.position.x += c.d * (1.2 + c.t * 2.2) * dt; g.position.y += (1.5 + c.t * 1.6) * dt; g.position.z += .25 * dt; g.rotation.z = .35; g.userData.w.forEach((w, i) => w.rotation.x = (i ? -1 : 1) * Math.sin(c.t * 42) * 1.05); if (c.t > 2.6) g.visible = false; } else { g.position.x += c.d * 3.4 * dt; g.position.z = Math.max(-.85, g.position.z - 1.1 * dt); g.position.y = c.y + Math.abs(Math.sin(c.t * 30)) * .012; if (c.t > .55) g.scale.multiplyScalar(Math.exp(-9 * dt)); if (c.t > 1) g.visible = false; } } }
  // nearest three lamps get the real lights
  const near = L.lights.filter(l => l.type === 'lamp').sort((a, b) => Math.abs(a.x - C.x) - Math.abs(b.x - C.x)); pts.forEach((q, i) => { const l = near[i]; if (l) { q.position.set(l.x, l.y, l.z); q.color.set(l.col); q.intensity = 5 * clamp(2.2 - Math.abs(l.x - C.x) / 5, 0, 1); } else q.intensity = 0; });
  if (L.sky) { const k = !L.dawn ? 0 : state === 'win' ? 1 : clamp((p.x - 30) / 34, 0, 1), s = k * k * (3 - 2 * k); G.dawn = damp(G.dawn ?? s, s, 1.5, dt); const d = G.dawn; skyM.uniforms.k.value = d; skyM.uniforms.t.value = clock; skyM.uniforms.asp.value = W / H; sun.color.set(0xaab8ff).lerp(_c.set(0xffb27a), d); sun.intensity = 2 + d * .9; hemi.color.set(0x9fb2ee).lerp(_c.set(0xffc9b0), d); scene.fog.color.set(0x2a3060).lerp(_c.set(0xd98a78), d); cityM.forEach(m => { m.color.copy(m.userData.base).lerp(m.userData.dawn, d); m.userData.win.opacity = .6 * (1 - d * .75); }); rim.color.value.set(0x8fb4ff).lerp(_c.set(0xffb070), d); rim.power.value = 1.25 - d * .35; city.position.x = C.x * .18; } else { rim.color.value.set(0x9dbcff); rim.power.value = .62; sun.intensity = 2.1; hemi.color.set(0x9fb2ee); }
  cat.fluffy(state !== 'play' && state !== 'pause' ? 2 : q > 1 ? 0 : 1); stepParts(dt); audio.heat = damp(audio.heat, G.zoom > 0 ? 1 : 0, 3, dt); hints(dt); hud();
}
cat.onStep = () => { if (state === 'play' && p.ground && Math.abs(p.vx) > .4) sfx.step(Math.abs(p.vx) / 5); };
const fmt = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`; let hudS = '';
function hud() { const s = L.i + fmt(G.t) + '|' + G.treats + '|' + G.moths + '|' + G.broke; if (s !== hudS) { hudS = s; $('time').textContent = fmt(G.t); $('nT').textContent = `${G.treats}/${L.treats.length}`; $('nM').textContent = `${G.moths}/${L.moths.length}`; $('nB').textContent = `${G.broke}/${L.things.length}`; } $('pg').style.left = clamp(G.prog / L.rd[L.rd.length - 1] * 100, 0, 100).toFixed(1) + '%'; $('bar').style.transform = `scaleX(${G.flow.toFixed(3)})`; $('flow').classList.toggle('hot', G.zoom > 0); }

// ── main loop, with automatic quality drop on slow phones ──
let last = 0, acc = 0, slow = 0, q = 0, manual = false;
function frame(now) {
  if (manual) return; requestAnimationFrame(frame); const raw = (now - last) / 1000; last = now; const dt = clamp(raw, .001, .05);
  if (raw > .024 && raw < .2) slow += raw; else slow = Math.max(0, slow - raw * 2); if (slow > 2.5 && q < 3) { slow = 0; q++; if (q === 1) dpr = Math.min(dpr, 1.5); if (q === 2) { dpr = 1.1; sun.shadow.mapSize.set(1024, 1024); sun.shadow.map?.dispose(); sun.shadow.map = null; } if (q === 3) dpr = .85; resize(); }
  advance(dt); R.render(scene, cam);
}
function advance(dt) { if (state !== 'pause') { readInput(); if (G.hit > 0) { G.hit -= dt; } else if (state !== 'title') { acc += dt; while (acc >= 1 / 120) { acc -= 1 / 120; V.px = p.x; V.py = p.y; for (const m of L.movers) { m.qx = m.px; m.qy = m.py; } if (bot) bot(p, I, press, L, G); tick(1 / 120); } } else { p.idle += dt; if (bday && Math.random() < dt * 14) puff(1, p.x + rr(-1, 1), p.y + 1.5, { col: [0xff5f8a, 0xffd04a, 0x58d6c9, 0x8f7bff][Math.random() * 4 | 0], size: .022, life: 2.6, sp: .3, up: .1, g: .7 }); } visuals(dt); } camera(dt); }

// ── menus ──
let save = store.get('save', { un: 0, best: {}, name: '' });
// The star of the show. On his birthday (October 11) the title screen throws a party.
const CAT = 'Bolt', nm = () => CAT, now = new Date(), bday = now.getMonth() === 9 && now.getDate() === 11;
$('tName').textContent = bday ? `Happy birthday, ${CAT}! He has the` : `${CAT} has the`;
const LV = [['Kitchen', '2:14 AM'], ['Living Room', '3:33 AM'], ['Attic', '4:20 AM'], ['Fire Escape', '5:05 AM'], ['Rooftops', '5:58 AM']], paws = n => [0, 1, 2].map(i => `<svg class="${i < n ? 'got' : ''}"><use href="#iP"/></svg>`).join('');
function levels() { $('levels').innerHTML = ''; LV.forEach(([n, t], i) => { const b = document.createElement('button'); b.className = 'lv' + (i > save.un ? ' lock' : ''); b.disabled = i > save.un; const B = save.best[i]; b.innerHTML = `<small>${t}</small><b>${n}</b><i>${i > save.un ? 'Locked' : B ? paws((B.a ? 1 : 0) + (B.b ? 1 : 0) + (B.c ? 1 : 0)) + fmt(B.t) : 'New'}</i>`; b.onclick = () => { sfx.ui(); go(i); }; $('levels').append(b); }); }
function show(s) { state = s; releaseAll(); for (const id of ['title', 'res', 'pz']) $(id).classList.toggle('on', id === ({ title: 'title', results: 'res', pause: 'pz' })[s]); $('hud').classList.toggle('off', s !== 'play'); $('pad').classList.toggle('on', s === 'play'); }
function title() { load(0); p = { ...p, x: 1.55, y: 0, mode: 'ground', ground: L.solids[L.solids.length - 1], dir: 1, idle: 3 }; p.ground = L.solids.find(s => s.y1 === 0); levels(); show('title'); camSnap = true; }
function go(i) { audio.start(); document.activeElement?.blur?.(); load(i); show('play'); camSnap = true; cat.mode = ''; $('fade').classList.remove('on'); hintNow = '-'; const c = $('card'); c.innerHTML = `<small>${LV[i][1]}</small>The ${LV[i][0]}`; c.className = ''; void c.offsetWidth; c.className = 'go'; setTimeout(() => sfx.meow(), 250); }
function pause(force) { if (state === 'play') { show('pause'); $('hint').className = ''; audio.pause(true); } else if (state === 'pause' && !force) { audio.pause(false); show('play'); hintNow = '-'; } }
function results() {
  const i = L.i, B = save.best[i], rec = !B || G.t < B.t, fast = G.t <= L.par, all = G.moths >= L.moths.length, mess = G.broke >= L.things.length, n = fast + all + mess, last = i === LV.length - 1;
  save.best[i] = { t: rec ? G.t : B.t, a: fast || !!B?.a, b: all || !!B?.b, c: mess || !!B?.c }; save.un = Math.max(save.un, Math.min(LV.length - 1, i + 1)); store.set('save', save);
  $('rGrade').textContent = ['Good kitty', 'Nice prowl', 'Swift paws', 'Purrfect'][n]; $('rSub').textContent = last ? `${nm()} ran all night. Time for breakfast.` : `If ${nm()} fits, ${nm()} sits.`;
  $('rTime').textContent = fmt(G.t); $('rBest').textContent = rec ? 'New best!' : 'Best ' + fmt(B.t); $('rT').textContent = `${G.treats}/${L.treats.length} treats`;
  [['gA', fast, `Fast: under ${L.par} s`], ['gB', all, `Moths: ${G.moths}/${L.moths.length}`], ['gC', mess, `Mess: ${G.broke}/${L.things.length}`]].forEach(([id, ok, t]) => { $(id).className = ok ? 'got' : ''; $(id).lastElementChild.textContent = t; }); $('rNext').textContent = last ? 'Back home' : 'Next: ' + LV[i + 1][0]; $('res').classList.add('on');
}
$('play').onclick = () => { sfx.ui(); go(save.un > 0 && !save.best[save.un] ? save.un : 0); }; $('rNext').onclick = () => { $('res').classList.remove('on'); L.i < LV.length - 1 ? go(L.i + 1) : title(); }; $('rAgain').onclick = () => { $('res').classList.remove('on'); go(L.i); }; $('pause').onclick = () => pause(); $('pRes').onclick = () => pause(); $('pRe').onclick = () => { audio.pause(false); go(L.i); }; $('pHome').onclick = () => { audio.pause(false); title(); };
let mu = store.get('mute', false); const mb = () => { audio.mute(mu); $('mute').classList.toggle('muted', mu); $('mute').setAttribute('aria-pressed', mu); }; $('mute').onclick = () => { mu = !mu; store.set('mute', mu); mb(); }; mb();
$('c').addEventListener('pointerdown', () => { audio.start(); if (state === 'title') { sfx.meow(); cat.sv += .25; } }); document.addEventListener('visibilitychange', () => { if (document.hidden) { releaseAll(); if (state === 'play') pause(true); } });
title(); requestAnimationFrame(t => { last = t; requestAnimationFrame(frame); });

// test hooks: let the automated play-tests drive the same physics the player gets
window.__z = { cam, go, title, T, cat, get p() { return p; }, get G() { return G; }, get L() { return L; }, get state() { return state; }, setBot(f) { bot = f; }, manual() { manual = true; }, adv(n, dt = 1 / 60) { for (let i = 0; i < n; i++) advance(dt); }, render() { R.render(scene, cam); }, sim(n) { let k = 0; while (k++ < n && state === 'play') { if (bot) bot(p, I, press, L, G); tick(1 / 120); } return k; }, info: () => R.info.render, place(x, y) { p.x = x; p.y = y; p.vx = p.vy = 0; p.ground = null; camSnap = true; }, snap() { camSnap = true; }, warp: d => { dpr = d; resize(); } };
