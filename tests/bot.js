// A simple robot player: uses only the buttons a person has.
window.makeBot = (skill = {}) => { let k = 1, t = 0, lastK = 0, stuck = 0, pT = 0, held = 0; const late = skill.late || 0, R = window.__z;
  const f = (p, I, press, L, G) => {
    t += 1 / 120; stuck += 1 / 120; const r = L.route; if (G.falls !== f.falls) { f.falls = G.falls; f.deaths.push([k, r[k]?.[0], +p.x.toFixed(2)]); }
    if (p.dead) { f.re = 1; return; } if (f.re) { f.re = 0; let b = 1e9; r.forEach((q, i) => { const d = Math.hypot(q[0] - p.x, (q[1] - p.y) * 2); if (d < b) { b = d; k = i; } }); k = Math.min(k + 1, r.length - 1); }
    let [tx, ty, fl] = r[k]; const mv = L.movers.find(m => !m.vac && Math.abs(m.x - tx) < .1 && Math.abs(m.y - ty) < .7 && fl === 1); if (mv) { tx = mv.px; ty = mv.py; }
    const dx = tx - p.x, g = p.ground; if (g && Math.abs(dx) < .28 && Math.abs(p.y - ty) < .22 && fl !== 2) { k = Math.min(k + 1, r.length - 1); stuck = 0; return; }
    if (g && fl !== 2) { for (let j = k + 1; j < Math.min(k + 5, r.length); j++) if (Math.abs(r[j][0] - p.x) < .4 && Math.abs(r[j][1] - p.y) < .12 && r[j][2] !== 2) { k = Math.min(j + 1, r.length - 1); stuck = 0; return; } const dr = Math.sign(tx - r[k - 1][0]); if (k < r.length - 1 && (p.x - tx) * dr > .28 && Math.abs(p.y - ty) < .3) { k++; stuck = 0; return; } }
    const vac = L.movers.find(m => m.vac); if (fl === 7 && g) { if (g.mover === vac) { k++; stuck = 0; return; } const d = vac.px - p.x; I.x = Math.abs(d) < 2 ? 0 : 0; if (d > .6 && d < 2.1) { press.jump(); I.jump = true; I.x = 1; } return; } if (fl === 7) { const d = vac.px - p.x; I.x = Math.abs(d) < .08 ? 0 : Math.sign(d); I.jump = p.vy > 0; return; }
    if (g?.mover?.vac && Math.abs(tx - p.x) > 1.5) { const d = vac.px - p.x; I.x = Math.abs(d) > .1 ? Math.sign(d) * .3 : 0; I.jump = false; stuck = 0; return; }
    if (stuck > 9) { f.stuck.push([k, +p.x.toFixed(2), +p.y.toFixed(2)]); stuck = 0; let b = 1e9; r.forEach((q, i) => { const d = Math.hypot(q[0] - p.x, (q[1] - p.y) * 2); if (d < b) { b = d; k = Math.min(i + 1, r.length - 1); } }); }
    I.x = Math.abs(dx) > .08 ? Math.sign(dx) * (Math.abs(dx) < .3 && !g ? .5 : 1) : 0; I.down = false; I.jump = p.vy > 0 && p.mode !== 'wall';
    if (fl === 2) { if (!g && p.vy > 4) { k++; stuck = 0; } return; }
    if (g?.mover && !g.mover.vac && !mv && Math.abs(dx) > 2.75) { I.x = Math.abs(p.x - g.mover.px) > .2 ? Math.sign(g.mover.px - p.x) * .3 : 0; I.jump = false; return; }
    if (g && (fl === 1 || fl === 3 || fl === 4 || fl === 5) && fl !== 6) { const edge = dx > 0 ? g.x1 - p.x : p.x - g.x0, up = ty - p.y; const nextWater = L.water.some(w => p.x + .25 > w.x0 - .1 && p.x < w.x1); const go = fl === 5 ? Math.abs(dx) < (f.sh ?? 1.35) || edge < .2 : fl === 4 ? edge < .14 - late : (edge < .17 - late && !(g.y1 === 0 && L.i < 3)) || (Math.abs(dx) < 1.15 + Math.max(0, .4 - up) && up > .15) || (g.y1 === 0 && L.i < 3 && nextWater) || Math.abs(dx) < .9; 
      if (mv && Math.abs(dx) > 2.35 && edge < .3) { I.x = 0; return; } if (mv && g.mover && edge > .25 && Math.abs(dx) > 1.5) return; if (go) { press.jump(); I.jump = true; } return; }
    if (g && ty - p.y > .3 && Math.abs(dx) < 1.2) { press.jump(); I.jump = true; }
    if (fl === 4 && !g && p.vy < -.6 && p.air > 0) press.pounce();
    if (fl === 6) { if (g) { I.x = -1; if (p.x < -3.5) { press.jump(); I.jump = true; } return; } if (p.mode !== 'wall') I.x = p.y > ty - .25 ? 1 : (p.vx < 0 ? -1 : 1); }
    if (p.mode === 'wall') { I.x = p.wallS; const top = p.wall.y1; if (!p.wall.climb && p.wallT < .3 && top - p.y > .45 && !(p.wallS > 0 && top - p.y < .62)) { press.jump(); I.jump = true; } }
  }; f.deaths = []; f.stuck = []; f.falls = 0; f.k = () => k; return f; };
