// Every sound is synthesised here; there are no audio files.
let ac, out, mus, sfxG, muted = false, noiseB;
export const audio = {
  start() {
    if (ac) { ac.resume(); return; }
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    out = ac.createGain(); out.gain.value = muted ? 0 : .9; const c = ac.createDynamicsCompressor(); out.connect(c); c.connect(ac.destination);
    sfxG = ac.createGain(); sfxG.gain.value = .8; sfxG.connect(out); mus = ac.createGain(); mus.gain.value = .32; mus.connect(out);
    noiseB = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noiseB.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    next = ac.currentTime + .1; setInterval(tick, 60);
  },
  mute(m) { muted = m; if (out) out.gain.setTargetAtTime(m ? 0 : .9, ac.currentTime, .03); },
  pause(p) { if (ac) p ? ac.suspend() : ac.resume(); },
  heat: 0, tune: 0
};
function tone(f0, f1, d, type = 'sine', g = .2, t = 0, dst = sfxG, att = .005) {
  if (!ac) return; const T = ac.currentTime + t, o = ac.createOscillator(), a = ac.createGain(); o.type = type;
  o.frequency.setValueAtTime(f0, T); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), T + d);
  a.gain.setValueAtTime(0, T); a.gain.linearRampToValueAtTime(g, T + att); a.gain.exponentialRampToValueAtTime(.0008, T + d); o.connect(a); a.connect(dst); o.start(T); o.stop(T + d + .03);
}
function noise(d, f, q, g, t = 0, type = 'bandpass', f1, dst = sfxG) {
  if (!ac) return; const T = ac.currentTime + t, s = ac.createBufferSource(), b = ac.createBiquadFilter(), a = ac.createGain(); s.buffer = noiseB; s.loop = true;
  b.type = type; b.frequency.setValueAtTime(f, T); if (f1) b.frequency.exponentialRampToValueAtTime(f1, T + d); b.Q.value = q;
  a.gain.setValueAtTime(g, T); a.gain.exponentialRampToValueAtTime(.0008, T + d); s.connect(b); b.connect(a); a.connect(dst); s.start(T, Math.random() * .8); s.stop(T + d + .03);
}
function voice(pitch, form, d, g) {                       // a little throat: saw wave through two moving formants
  if (!ac) return; const T = ac.currentTime, o = ac.createOscillator(), a = ac.createGain(); o.type = 'sawtooth';
  pitch.forEach(([t, f]) => t ? o.frequency.linearRampToValueAtTime(f, T + t * d) : o.frequency.setValueAtTime(f, T));
  a.gain.setValueAtTime(0, T); a.gain.linearRampToValueAtTime(g, T + d * .18); a.gain.setValueAtTime(g, T + d * .55); a.gain.linearRampToValueAtTime(0, T + d);
  for (const k of [0, 1]) { const b = ac.createBiquadFilter(); b.type = 'bandpass'; b.Q.value = 5 + k * 3; form.forEach(([t, f]) => t ? b.frequency.linearRampToValueAtTime(f * (k ? 2.3 : 1), T + t * d) : b.frequency.setValueAtTime(f * (k ? 2.3 : 1), T)); o.connect(b); b.connect(a); }
  a.connect(sfxG); o.start(T); o.stop(T + d + .05);
}
const R = (a, b) => a + Math.random() * (b - a);
export const sfx = {
  step: v => noise(.035, R(260, 420), 1.2, .05 + v * .05), jump: () => { noise(.12, 500, .8, .12, 0, 'bandpass', 1400); tone(210, 420, .1, 'sine', .07); },
  land: v => { noise(.09, 190, .8, .14 + v * .22, 0, 'lowpass'); tone(110, 55, .1, 'sine', .12 + v * .15); },
  pounce: () => { noise(.24, 700, .9, .25, 0, 'bandpass', 2600); voice([[0, 520], [.4, 800], [1, 620]], [[0, 700], [1, 1100]], .16, .18); },
  kick: () => { noise(.07, 900, 1, .22); tone(180, 320, .08, 'triangle', .12); }, claw: () => noise(.05, R(2200, 3400), 3, .07),
  meow: () => { const p = R(.92, 1.1); voice([[0, 480 * p], [.25, 720 * p], [.6, 650 * p], [1, 400 * p]], [[0, 500], [.35, 1150], [1, 560]], R(.42, .6), .42); },
  yowl: () => voice([[0, 700], [.2, 1150], [.7, 980], [1, 620]], [[0, 800], [.3, 1500], [1, 700]], .42, .42),
  hiss: () => noise(.45, 4200, .7, .22, 0, 'highpass', 6500), splash: () => { noise(.4, 900, .6, .35, 0, 'bandpass', 300); for (let i = 0; i < 5; i++) tone(R(500, 1100), R(900, 1700), .07, 'sine', .07, .06 + i * .05); },
  treat: n => { const s = [0, 2, 4, 7, 9, 12, 14, 16][Math.min(7, n)]; tone(660 * 2 ** (s / 12), 660 * 2 ** (s / 12), .16, 'triangle', .13); tone(1320 * 2 ** (s / 12), 1320 * 2 ** (s / 12), .1, 'sine', .07, .03); },
  moth: () => [0, 4, 7, 11, 14].forEach((s, i) => tone(880 * 2 ** (s / 12), 880 * 2 ** (s / 12), .4, 'sine', .11, i * .06)),
  glass: () => { noise(.14, 5200, .8, .3, 0, 'highpass'); for (let i = 0; i < 7; i++) tone(R(1800, 5200), R(1700, 5000), R(.08, .3), 'sine', .06, R(0, .12)); }, clink: () => { tone(2300, 2250, .12, 'sine', .1); tone(3400, 3300, .07, 'sine', .05); },
  boing: () => { tone(150, 620, .28, 'square', .07); tone(200, 900, .25, 'triangle', .2); }, check: () => [0, 7].forEach((s, i) => tone(440 * 2 ** (s / 12), 440 * 2 ** (s / 12), .3, 'triangle', .1, i * .09)),
  zoom: () => { [0, 3, 7, 10, 12].forEach((s, i) => tone(330 * 2 ** (s / 12), 335 * 2 ** (s / 12), .16, 'sawtooth', .06, i * .045)); noise(.4, 600, .8, .18, 0, 'bandpass', 4200); },
  box: () => { noise(.16, 320, .7, .5, 0, 'lowpass'); noise(.1, 900, .8, .2, .05); }, win: () => [0, 4, 7, 12, 16, 19].forEach((s, i) => tone(392 * 2 ** (s / 12), 392 * 2 ** (s / 12), .5, 'triangle', .11, .25 + i * .09)),
  purr: d => { if (!ac) return; const n = Math.floor(d * 24); for (let i = 0; i < n; i++) { const t = i / 24, br = .55 + .45 * Math.sin(t * 3.2); noise(.034, 150, 1.5, .28 * br, t, 'lowpass'); tone(52, 40, .035, 'triangle', .16 * br, t); } },
  flap: () => { for (let i = 0; i < 6; i++) noise(.05, 900, .8, .13 - i * .015, i * .075, 'bandpass', 500); }, squeak: () => { tone(2100, 2900, .05, 'sine', .07); tone(2500, 3200, .06, 'sine', .06, .08); },
  ui: () => tone(520, 760, .07, 'triangle', .1)
};
// ── sneaky jazz trio: upright bass, brushes, vibraphone ──
let next = 0, st = 0; const hz = m => 440 * 2 ** ((m - 69) / 12);
const TUNES = [
  { bpm: 104, bass: [[38, 41, 45, 48], [43, 46, 50, 46], [36, 40, 43, 46], [41, 40, 39, 37]], ch: [[65, 69, 72], [65, 70, 74], [64, 70, 74], [65, 69, 72]] },
  { bpm: 116, bass: [[40, 43, 47, 50], [45, 43, 42, 41], [40, 47, 43, 42], [35, 39, 42, 39]], ch: [[67, 71, 74], [67, 72, 76], [67, 71, 74], [66, 69, 75]] },
  { bpm: 124, bass: [[45, 48, 52, 55], [41, 45, 48, 45], [38, 41, 45, 48], [40, 44, 47, 44]], ch: [[67, 72, 76], [69, 72, 76], [65, 69, 72], [68, 71, 74]] }];
function tick() {
  if (!ac || ac.state !== 'running') return; const T = TUNES[audio.tune % 3]; if (next < ac.currentTime - .5) next = ac.currentTime + .05;
  while (next < ac.currentTime + .18) {
    const d = 60 / T.bpm, sw = st % 2 ? d * .34 : d * .66, t = next - ac.currentTime, beat = Math.floor(st / 2) % 4, bar = Math.floor(st / 8) % 4, off = st % 2, h = audio.heat;
    if (!off) { const f = hz(T.bass[bar][beat]); tone(f * 1.02, f, .34, 'triangle', .55, t, mus, .008); tone(f * 2, f * 2, .1, 'sine', .16, t, mus); noise(.02, 1400, 1, .1, t, 'bandpass', 0, mus); }
    noise(off ? .05 : .09, off ? 6800 : 5200, .7, (off ? .05 : beat % 2 ? .12 : .05) + h * .05, t, 'highpass', 0, mus);
    if ((st % 8 === 3 || (st % 8 === 6 && bar % 2)) ) T.ch[bar].forEach((n, i) => tone(hz(n), hz(n), .9, 'sine', .085, t + i * .012, mus, .004));
    if (h > .5 || (bar === 3 && Math.random() < .35)) { const n = T.ch[bar][Math.floor(Math.random() * 3)] + 12; if (Math.random() < .6) tone(hz(n), hz(n), .3, 'sine', .09, t, mus, .003); }
    if (h > .5 && !off) tone(95, 45, .1, 'sine', .4, t, mus);
    next += sw; st++;
  }
}
