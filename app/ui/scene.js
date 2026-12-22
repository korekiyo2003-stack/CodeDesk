/* CodeDesk 背景板：四幅程序绘制的铁路沿线风景，跟随真实时间变换天色，列车颜色取自当前课程的线路色。
   静止部分画在离屏画布上只画一次，每帧只画列车、云、海面反光和星光，不占多少性能。 */
window.Scene = (() => {
  const TOD = {
    dawn: { sky: ['#6f86b5', '#d9a7ac', '#fbd9b0'], haze: '#eebfa6', base: '#4a4f73', lit: 0.25, sun: ['#fff0d0', 0.2, 0.66], sea: ['#c9a3ab', '#59668f'] },
    day: { sky: ['#3f8fc4', '#8cc6de', '#dcedec'], haze: '#c3dde2', base: '#2f5a6e', lit: 0, sun: ['#fffbe8', 0.76, 0.2], sea: ['#7fc0cf', '#23708f'] },
    dusk: { sky: ['#3a3468', '#c4566f', '#ffb765'], haze: '#ea8b66', base: '#2b2447', lit: 0.45, sun: ['#ffe2a0', 0.7, 0.62], sea: ['#e58a68', '#3a2d58'] },
    night: { sky: ['#080f24', '#142446', '#2d4a72'], haze: '#2f4b70', base: '#0a1424', lit: 0.5, sun: ['#f1eed8', 0.8, 0.2], sea: ['#27456b', '#0a162c'] },
  };
  const now = () => { const h = new Date().getHours(); return h >= 5 && h < 8 ? 'dawn' : h >= 8 && h < 16 ? 'day' : h >= 16 && h < 19 ? 'dusk' : 'night'; };
  const rnd = (s) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const mix = (a, b, t) => { const x = hex(a), y = hex(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
  const alpha = (c, a) => `rgba(${hex(c).join(',')},${a})`;
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };

  function sky(g, w, h, P, tod, R) {
    const l = g.createLinearGradient(0, 0, 0, h * 0.72); P.sky.forEach((c, i) => l.addColorStop(i / 2, c)); g.fillStyle = l; g.fillRect(0, 0, w, h);
    const [c, sx, sy] = P.sun, x = w * sx, y = h * sy, r = h * (tod === 'night' ? 0.055 : 0.075);
    const glow = g.createRadialGradient(x, y, r * 0.5, x, y, r * 8); glow.addColorStop(0, alpha(c, tod === 'night' ? 0.22 : 0.55)); glow.addColorStop(1, alpha(c, 0)); g.fillStyle = glow; g.fillRect(0, 0, w, h);
    g.fillStyle = c; g.beginPath(); if (tod === 'night') { g.arc(x, y, r, 0.35, 4.35, false); g.quadraticCurveTo(x - r * 0.35, y + r * 0.35, x + r * Math.cos(0.35), y + r * Math.sin(0.35)); } else g.arc(x, y, r, 0, 7); g.fill();
    if (tod === 'night') { for (let i = 0; i < w / 9; i++) { g.fillStyle = `rgba(255,255,255,${0.15 + R() * 0.6})`; const s = R() < 0.08 ? 2 : 1; g.fillRect(R() * w, R() * h * 0.5, s, s); } }
  }
  /** 一层城市天际线。depth 越大越近 */
  function city(g, w, y0, P, depth, R, scale) {
    const col = mix(P.haze, P.base, 0.22 + depth * 0.68), side = mix(col, P.base, 0.28), win = P.lit ? '#ffd98a' : mix(col, '#ffffff', 0.18);
    let x = -20;
    while (x < w) {
      const bw = (18 + R() * 46) * scale, tall = R() < 0.14, bh = (tall ? 90 + R() * 80 : 26 + R() * 62) * scale; const top = y0 - bh;
      g.fillStyle = col; g.fillRect(x, top, bw, bh + 200); g.fillStyle = side; g.fillRect(x + bw * 0.72, top, bw * 0.28, bh + 200);
      const k = R(); g.fillStyle = col;
      if (tall) { g.fillRect(x + bw * 0.46, top - 26 * scale, 2 * scale, 26 * scale); if (P.lit) { g.fillStyle = '#ff6b57'; g.fillRect(x + bw * 0.46 - 0.5, top - 27 * scale, 3 * scale, 3 * scale); } }
      else if (k < 0.25) { g.fillRect(x + bw * 0.2, top - 9 * scale, 10 * scale, 7 * scale); g.fillRect(x + bw * 0.2 + 1, top - 3 * scale, 1.5 * scale, 3 * scale); g.fillRect(x + bw * 0.2 + 7 * scale, top - 3 * scale, 1.5 * scale, 3 * scale); }
      else if (k < 0.4) { g.beginPath(); g.moveTo(x, top); g.lineTo(x + bw / 2, top - 11 * scale); g.lineTo(x + bw, top); g.fill(); }
      const cw = 3.2 * scale, ch = 4 * scale, gx = 7 * scale, gy = 9 * scale;
      for (let yy = top + 7 * scale; yy < y0; yy += gy) { const row = R() < P.lit * 0.5; for (let xx = x + 5 * scale; xx < x + bw - 6 * scale; xx += gx) { const on = P.lit ? R() < P.lit * (row ? 1.6 : 0.55) : R() < 0.5; if (on) { g.fillStyle = P.lit ? alpha(R() < 0.15 ? '#bfe3ff' : win, 0.35 + depth * 0.6) : alpha(win, 0.5); g.fillRect(xx, yy, cw, ch); } } }
      x += bw + (R() < 0.3 ? 6 * scale : 0);
    }
  }
  function ridge(g, w, y0, amp, col, R, snow) {
    const n = 9, pts = [];
    for (let i = 0; i <= n; i++) pts.push([(i / n) * w, y0 - amp * (i % 2 ? 0.45 + R() * 0.55 : R() * 0.35)]);
    const line = []; for (let i = 0; i < n; i++) for (let k = 0; k < 14; k++) { const t = k / 14, a = pts[i], b = pts[i + 1]; line.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + (R() - 0.5) * amp * 0.075]); } line.push(pts[n]);
    const path = () => { g.beginPath(); g.moveTo(0, y0 + 400); line.forEach((p) => g.lineTo(p[0], p[1])); g.lineTo(w, y0 + 400); g.closePath(); };
    path(); g.fillStyle = col; g.fill();
    if (snow) { g.save(); path(); g.clip(); for (let i = 1; i < n; i += 2) { const [px, py] = pts[i]; const d = amp * 0.3; g.fillStyle = snow; g.beginPath(); g.moveTo(px, py - 12); g.lineTo(px + d * 1.5, py + d); for (let k = 0; k <= 8; k++) g.lineTo(px + d * 1.5 - (k / 8) * d * 3, py + d * (k % 2 ? 0.62 : 1.05)); g.fill(); g.fillStyle = alpha('#27364f', 0.14); g.beginPath(); g.moveTo(px, py - 8); g.lineTo(px + d * 1.6, py + d * 1.1); g.lineTo(px + d * 0.2, py + d * 1.1); g.fill(); } g.restore(); }
  }
  function pines(g, w, y0, col, R, s) { g.fillStyle = col; for (let x = -10; x < w + 10; x += 9 * s + R() * 10 * s) { const hh = (18 + R() * 26) * s, b = hh * 0.24; for (let k = 0; k < 4; k++) { const ty = y0 - hh + (k * hh) / 4.6; g.beginPath(); g.moveTo(x, ty); g.lineTo(x + b * (0.45 + k * 0.2), ty + hh * 0.36); g.lineTo(x - b * (0.45 + k * 0.2), ty + hh * 0.36); g.fill(); } } }
  /** 高架桥面、桥墩与接触网 */
  function track(g, w, h, deck, P, arch) {
    const c = mix(P.base, '#000000', 0.25), hi = mix(P.haze, P.base, 0.45);
    g.fillStyle = c;
    if (arch) { const s = 92; g.fillRect(0, deck + 7, w, h); g.globalCompositeOperation = 'destination-out'; for (let x = -30; x < w; x += s) { g.beginPath(); g.moveTo(x + 10, h + 5); g.lineTo(x + 10, deck + 62); g.arc(x + s / 2 + 1, deck + 62, s / 2 - 9, Math.PI, 0); g.lineTo(x + s - 8, h + 5); g.fill(); } g.globalCompositeOperation = 'source-over'; }
    else for (let x = 40; x < w; x += 170) { g.beginPath(); g.moveTo(x - 24, deck + 14); g.lineTo(x + 34, deck + 14); g.lineTo(x + 15, deck + 36); g.lineTo(x + 15, h); g.lineTo(x - 5, h); g.lineTo(x - 5, deck + 36); g.fill(); }
    g.fillRect(0, deck + 3, w, 13); g.fillStyle = hi; g.fillRect(0, deck + 3, w, 2); g.fillStyle = c; g.fillRect(0, deck - 1, w, 2);
  }
  function wires(g, w, deck, P) {
    g.strokeStyle = g.fillStyle = mix(P.base, '#000000', 0.35); g.lineWidth = 1; const top = deck - 48;
    for (let x = 85; x < w + 170; x += 170) { g.fillRect(x, top - 6, 3, deck - top + 8); g.fillRect(x - 18, top + 2, 20, 2); g.beginPath(); g.moveTo(x - 16, top + 12); g.lineTo(x, top + 2); g.stroke(); g.beginPath(); g.moveTo(x - 185, top + 2); g.quadraticCurveTo(x - 100, top + 13, x - 15, top + 2); g.stroke(); }
    g.fillRect(0, top + 12, w, 1);
  }
  function train(g, x, deck, color, P, tod) {
    const L = 104, H = 28, n = 6, dark = tod === 'night' || tod === 'dusk', body = dark ? mix('#f4f6f5', P.haze, 0.3) : '#f7f9f8', y = deck - H - 3;
    for (let i = 0; i < n; i++) {
      const a = x + i * (L + 3), head = i === 0, tail = i === n - 1;
      g.fillStyle = '#1b252c'; for (const o of [16, 28, L - 28, L - 16]) { g.beginPath(); g.arc(a + o, deck - 2.5, 3.4, 0, 7); g.fill(); } g.fillRect(a + 8, deck - 6, L - 16, 3); if (!tail) g.fillRect(a + L - 1, y + 7, 5, 16);
      g.fillStyle = body; g.beginPath(); g.roundRect(a, y, L, H - 3, head ? [13, 3, 2, 5] : tail ? [3, 13, 5, 2] : 3); g.fill();
      g.fillStyle = color; g.fillRect(a + (head ? 2 : 0), y + H - 11, L - (tail ? 2 : 0) - (head ? 2 : 0), 5); g.fillRect(a + 14, y, L - 28, 2);
      const win = dark ? '#ffe3a1' : '#2d4a5b'; g.fillStyle = win;
      for (const o of head ? [26, 42, 70, 84] : tail ? [10, 26, 54, 70] : [8, 24, 52, 68]) { g.beginPath(); g.roundRect(a + o, y + 6, 13, 9, 1.5); g.fill(); }
      g.fillStyle = dark ? '#d9b877' : '#8aa0ac'; const d = head ? 58 : 40; g.fillRect(a + d, y + 5, 9, 17);
      if (head || tail) { g.fillStyle = '#22343f'; g.beginPath(); if (head) { g.moveTo(a + 3, y + 12); g.lineTo(a + 10, y + 3); g.lineTo(a + 20, y + 3); g.lineTo(a + 20, y + 13); } else { g.moveTo(a + L - 3, y + 12); g.lineTo(a + L - 10, y + 3); g.lineTo(a + L - 20, y + 3); g.lineTo(a + L - 20, y + 13); } g.fill(); }
      if (i === 1 || i === 4) { g.strokeStyle = '#33434d'; g.lineWidth = 1.3; g.beginPath(); g.moveTo(a + 46, y); g.lineTo(a + 56, y - 7); g.lineTo(a + 48, y - 13); g.moveTo(a + 41, y - 13); g.lineTo(a + 56, y - 13); g.stroke(); }
    }
    if (dark) { const b = g.createLinearGradient(x, 0, x - 150, 0); b.addColorStop(0, 'rgba(255,240,190,.5)'); b.addColorStop(1, 'rgba(255,240,190,0)'); g.fillStyle = b; g.beginPath(); g.moveTo(x + 1, y + 16); g.lineTo(x - 150, y + 4); g.lineTo(x - 150, deck + 2); g.lineTo(x + 1, y + 20); g.fill(); }
    return n * (L + 3);
  }
  function cloud(g, x, y, s, c) { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, 120 * s, 9 * s, 5 * s); g.roundRect(x + 22 * s, y - 8 * s, 66 * s, 10 * s, 5 * s); g.roundRect(x - 26 * s, y + 7 * s, 82 * s, 7 * s, 4 * s); g.fill(); }

  const NET = ['#1f66b3', '#d9480f', '#00808a', '#7b3fa0', '#8a5a00', '#c9a200'];
  /** 线路网：45 度折线的抽象线路图，返回每条线的折点供小车行驶 */
  function network(g, w, h, dark) {
    g.fillStyle = dark ? '#101c25' : '#dfe6e8'; g.fillRect(0, 0, w, h);
    g.strokeStyle = dark ? '#1a2a35' : '#d2dbde'; g.lineWidth = 1; for (let x = 0.5; x < w; x += 40) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } for (let y = 0.5; y < h; y += 40) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    const river = h * 0.62; g.strokeStyle = dark ? '#17303f' : '#c3dbe4'; g.lineWidth = 46; g.lineJoin = 'round'; g.beginPath(); g.moveTo(-40, river); g.lineTo(w * 0.3, river); g.lineTo(w * 0.3 + 90, river - 90); g.lineTo(w * 0.72, river - 90); g.lineTo(w * 0.72 + 150, river + 60); g.lineTo(w + 40, river + 60); g.stroke();
    const R = rnd(77), lines = NET.map((c, i) => { let y = h * (0.12 + i * 0.145), x = -30; const p = [[x, y]]; while (x < w + 30) { const run = 110 + R() * 190; x += run; p.push([x, y]); const up = R() < 0.5 ? -1 : 1, d = 30 + R() * 60, ny = Math.min(h * 0.94, Math.max(h * 0.07, y + up * d)); x += Math.abs(ny - y); y = ny; p.push([x, y]); } return { c: dark ? mix(c, '#ffffff', 0.18) : c, p }; });
    g.lineCap = 'round'; for (const l of lines) { g.strokeStyle = l.c; g.lineWidth = 8; g.beginPath(); l.p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.stroke(); }
    for (const l of lines) for (let i = 1; i < l.p.length; i += 1) { const a = l.p[i - 1], b = l.p[i]; if (a[1] !== b[1]) continue; for (let x = a[0] + 28; x < b[0] - 10; x += 62) { g.fillStyle = dark ? '#101c25' : '#fff'; g.strokeStyle = l.c; g.lineWidth = 3.5; g.beginPath(); g.arc(x, a[1], 6.5, 0, 7); g.fill(); g.stroke(); } }
    return lines;
  }
  function along(p, d) { for (let i = 1; i < p.length; i++) { const L = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); if (d <= L) { const t = d / L; return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t]; } d -= L; } return null; }

  function paint(w, h, o) {
    const tod = o.tod === 'auto' ? now() : o.tod, P = TOD[tod], back = canvas(w, h), front = canvas(w, h), g = back.getContext('2d'), f = front.getContext('2d'), deck = Math.round(h * (o.deck || 0.62)), R = rnd(4211), S = { back, front, tod, P, deck, scene: o.scene };
    if (o.scene === 'net') { S.lines = network(g, w, h, tod === 'night' || tod === 'dusk'); return S; }
    sky(g, w, h, P, tod, R);
    if (o.scene === 'city') {
      city(g, w, deck + 6, P, 0, rnd(91), 1.25); const mist = g.createLinearGradient(0, deck - 130, 0, deck + 10); mist.addColorStop(0, alpha(P.haze, 0)); mist.addColorStop(1, alpha(P.haze, 0.6)); g.fillStyle = mist; g.fillRect(0, deck - 130, w, 200);
      city(g, w, deck + 46, P, 0.45, rnd(17), 1.05); city(g, w, h + 6, P, 0.95, rnd(53), Math.max(1, (h - deck) / 120)); track(f, w, h, deck, P); wires(f, w, deck, P);
    } else if (o.scene === 'coast') {
      const hz = Math.round(h * 0.5); const isl = canvas(w * 0.46, h), ig = isl.getContext('2d'); ridge(ig, w * 0.46, hz + 2, h * 0.17, mix(P.haze, P.base, 0.32), rnd(8)); g.fillStyle = mix(P.haze, P.base, 0.32); g.beginPath(); g.ellipse(w * 0.46, hz + 3, w * 0.1, h * 0.1, 0, Math.PI, 0); g.fill(); g.drawImage(isl, 0, 0); g.fillStyle = mix(P.haze, P.base, 0.42); g.beginPath(); g.ellipse(w * 0.86, hz + 3, w * 0.1, h * 0.07, 0, Math.PI, 0); g.fill();
      const lx = w * 0.9, ly = hz - h * 0.06; S.lamp = [lx, ly - 34]; g.fillStyle = '#f3f1ea'; g.beginPath(); g.moveTo(lx - 5, ly); g.lineTo(lx - 3, ly - 28); g.lineTo(lx + 3, ly - 28); g.lineTo(lx + 5, ly); g.fill(); g.fillStyle = '#c62f2f'; g.fillRect(lx - 4.4, ly - 18, 8.8, 5); g.fillRect(lx - 3.5, ly - 33, 7, 2); g.fillRect(lx - 2, ly - 40, 4, 4); g.fillStyle = '#ffe9a8'; g.fillRect(lx - 2.5, ly - 37, 5, 5);
      const sea = g.createLinearGradient(0, hz, 0, h); P.sea.forEach((c, i) => sea.addColorStop(i, c)); g.fillStyle = sea; g.fillRect(0, hz, w, h - hz); S.hz = hz;
      const s = deck + 13; f.fillStyle = mix(P.base, '#000000', 0.2); f.beginPath(); f.moveTo(0, h); f.lineTo(0, s); f.lineTo(w, s); f.lineTo(w, h); f.fill(); const T = rnd(5); for (let y = s + 14; y < h; y += 9) for (let x = T() * 12; x < w; x += 9 + T() * 26) { const k = (y - s) / (h - s), a = 3 + k * 8; f.strokeStyle = mix(P.base, P.haze, 0.05 + T() * 0.22); f.lineWidth = 1 + k; f.beginPath(); f.moveTo(x - a * 0.5, y - a); f.lineTo(x, y); f.lineTo(x + a * 0.6, y - a * 0.8); f.stroke(); }
      for (let x = 0; x < w; x += 3) { f.fillStyle = mix(P.base, P.haze, T() * 0.3); const t = 4 + T() * 9; f.fillRect(x, s - t * 0.4, 2, t); } f.fillStyle = mix(P.base, '#000000', 0.3); f.fillRect(0, deck + 1, w, 13); f.fillStyle = mix(P.haze, P.base, 0.5); f.fillRect(0, deck + 1, w, 1.5); wires(f, w, deck, P);
    } else {
      const snow = mix('#ffffff', P.haze, tod === 'night' ? 0.55 : 0.22); ridge(g, w, h * 0.55, h * 0.46, mix(P.haze, P.base, 0.3), rnd(29), snow); ridge(g, w, h * 0.63, h * 0.27, mix(P.haze, P.base, 0.52), rnd(12)); pines(g, w, h * 0.63 + 12, mix(P.haze, P.base, 0.68), rnd(3), 0.8); g.fillStyle = mix(P.haze, P.base, 0.68); g.fillRect(0, h * 0.63 + 6, w, h);
      const m = g.createLinearGradient(0, h * 0.58, 0, h * 0.95); m.addColorStop(0, alpha(P.haze, 0)); m.addColorStop(1, alpha(P.haze, 0.55)); g.fillStyle = m; g.fillRect(0, h * 0.58, w, h); track(f, w, h, deck, P, true); wires(f, w, deck, P); pines(f, w, h + 6, mix(P.base, '#000000', 0.45), rnd(6), 1.7);
    }
    return S;
  }
  function frame(g, S, w, h, t, color) {
    g.drawImage(S.back, 0, 0);
    if (S.scene === 'net') { S.lines.forEach((l, i) => { for (let k = 0; k < 3; k++) { const q = along(l.p, (t * (34 + i * 5) + k * w * 0.42) % (w * 1.25)); if (q) { g.fillStyle = '#ffc400'; g.beginPath(); g.arc(q[0], q[1], 5, 0, 7); g.fill(); } } }); return; }
    const { P, deck, tod } = S, c = alpha(mix(P.haze, '#ffffff', tod === 'night' ? 0.05 : 0.6), tod === 'night' ? 0.22 : 0.6);
    for (let i = 0; i < 5; i++) cloud(g, ((i * 397 + t * (4 + i)) % (w + 300)) - 170, h * (0.1 + ((i * 7) % 5) * 0.055), 0.7 + (i % 3) * 0.35, c);
    if (S.scene === 'coast') {
      const [sc, sx] = P.sun; for (let i = 0; i < 46; i++) { const y = S.hz + 3 + i * i * 0.075 * (h / 400) + i, sp = 8 + i * 2.4, x = w * sx + Math.sin(t * 0.7 + i * 2.1) * sp; if (y > h) break; g.fillStyle = alpha(sc, 0.5 - i * 0.008); g.fillRect(x - sp * 0.6, y, sp * (0.6 + 0.6 * Math.abs(Math.sin(t + i * 1.7))), 1.5); }
      if (tod !== 'day') { const [x, y] = S.lamp, a = Math.sin(t * 0.6), len = w * 0.34 * a; g.fillStyle = `rgba(255,240,190,${0.05 + 0.18 * Math.abs(a)})`; g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y - 16); g.lineTo(x + len, y + 16); g.fill(); }
      else { g.strokeStyle = '#f7faf9'; g.lineWidth = 1.6; for (let i = 0; i < 4; i++) { const x = (w * 0.3 + i * 58 + t * 13) % w, y = h * 0.3 + Math.sin(t * 0.8 + i) * 9 + i * 7, b = 5 + 3 * Math.sin(t * 5 + i); g.beginPath(); g.moveTo(x - 9, y - b); g.quadraticCurveTo(x - 4, y - 5, x, y); g.quadraticCurveTo(x + 4, y - 5, x + 9, y - b); g.stroke(); } }
    }
    const span = w + 900, x = w + 60 - ((t * 105 + w * 0.72) % (span + 260)); if (x > -700) train(g, x, deck, color, P, tod);
    g.drawImage(S.front, 0, 0);
  }
  /** 挂到一个 canvas 上。animate=false 时只画一帧，用于编辑器背景与缩略图 */
  function mount(cv, get, animate = true) {
    let S = null, sig = '', raf = 0, last = 0, t0 = performance.now(), on = false; const calm = matchMedia('(prefers-reduced-motion:reduce)');
    function draw(ts) {
      if (!cv.clientWidth || !cv.clientHeight) return; const o = get(), z = o.zoom || 1, w = cv.clientWidth / z, h = cv.clientHeight / z, dpr = Math.min(2, devicePixelRatio || 1) * z, k = [w, h, dpr, o.scene, o.tod === 'auto' ? now() : o.tod].join();
      if (k !== sig) { sig = k; cv.width = w * dpr; cv.height = h * dpr; S = paint(w, h, o); }
      const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); frame(g, S, w, h, animate && !calm.matches ? (ts - t0) / 1000 : 1.5, o.color);
    }
    const loop = (ts) => { if (!on) return; raf = requestAnimationFrame(loop); if (ts - last < 32) return; last = ts; draw(ts); };
    const api = { once: () => draw(performance.now()), start() { if (on) return; if (!animate || calm.matches) return api.once(); on = true; raf = requestAnimationFrame(loop); }, stop() { on = false; cancelAnimationFrame(raf); } };
    new ResizeObserver(() => { if (cv.clientWidth) api.once(); }).observe(cv);
    return api;
  }
  return { mount, now, names: { city: '高架', coast: '海岸', alps: '山岭', net: '线路网' }, times: { auto: '跟随时间', dawn: '清晨', day: '白天', dusk: '傍晚', night: '夜晚' } };
})();
