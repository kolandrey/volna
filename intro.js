// Заставка при запуске: пять волн, вход, пробитая цель, логотип. Касание пропускает. Данные в это время уже загружаются.
{
  const G = '61,220,132', END = 3500, FADE = 350, clamp = x => Math.max(0, Math.min(1, x)), part = (t, a, b) => clamp((t - a) / (b - a));
  const out = x => 1 - (1 - x) ** 3, both = x => x < .5 ? 2 * x * x : 1 - (2 - 2 * x) ** 2 / 2, back = x => 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2;
  const WAVE = [[-.03, .76], [.13, .62], [.22, .69], [.41, .43], [.51, .52], [.63, .36], [.76, .53]], GOAL = .29, IN = 6;
  const LOGO = [[3, 18], [7, 12], [9.5, 15], [14, 7], [16.5, 11], [21, 4]];
  const line = [];
  for (let i = 0; i < IN; i++) for (let k = 0; k < 40; k++) { const u = k / 40, [a, b] = WAVE[i], [c, d] = WAVE[i + 1]; line.push([a + (c - a) * u, b + (d - b) * (1 - Math.cos(Math.PI * u)) / 2]); }
  line.push(WAVE[IN]); const up = []; for (let k = 1; k <= 60; k++) { const u = k / 60; up.push([.76 + .13 * u, .53 - .75 * u ** 2.2]); }
  const rnd = i => { const x = Math.sin(i * 127.1 + 3) * 43758.5; return x - Math.floor(x); };

  function draw(c, W, H, t) {
    c.globalAlpha = 1; c.fillStyle = '#040605'; c.fillRect(0, 0, W, H); c.lineCap = c.lineJoin = 'round'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const glow = (x, y, r, a) => { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(${G},${a})`); g.addColorStop(1, `rgba(${G},0)`); c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r); };
    const text = (s, x, y, size, color, w = 700) => { c.font = `${w} ${size}px Onest,system-ui,sans-serif`; c.fillStyle = color; c.fillText(s, x, y); };
    const path = p => { c.beginPath(); p.forEach(([x, y], i) => i ? c.lineTo(x * W, y * H) : c.moveTo(x * W, y * H)); };
    const beam = (w, a) => { for (const [k, o] of [[6, .1], [3, .2], [1, 1]]) { c.lineWidth = w * k; c.strokeStyle = k === 1 ? `rgba(190,255,215,${a})` : `rgba(${G},${o * a})`; c.stroke(); } };
    if (t < 2150) {                                   // рисунок волн и рывок к цели
      const a = both(part(t, 80, 1300)), b = part(t, 1620, 2050), pts = line.slice(0, 1 + Math.round(a * (line.length - 1))).concat(up.slice(0, Math.round(b * b * up.length))), [hx, hy] = pts.at(-1), hit = hy < GOAL ? part(t, 1900, 2150) : 0;
      c.save(); c.globalAlpha = 1 - part(t, 2020, 2150); c.translate(0, H * .5 * b ** 3);   // камера уходит вверх за точкой
      if (!hit) { c.globalAlpha *= part(t, 200, 600) * .9; c.setLineDash([7, 7]); c.lineWidth = 2; c.strokeStyle = '#cfe8da'; c.beginPath(); c.moveTo(0, GOAL * H); c.lineTo(W, GOAL * H); c.stroke(); c.setLineDash([]); text('Цель', 38, GOAL * H - 16, 15, '#cfe8da', 600); c.globalAlpha = 1 - part(t, 2020, 2150); }
      else for (let i = 0; i < 46; i++) { const x = (i / 46) * W, d = 1 - Math.min(1, Math.abs(x / W - .85) * 1.4), v = out(hit) * 130 * (.3 + d); c.save(); c.translate(x + (rnd(i) - .5) * v, GOAL * H + (rnd(i + 60) - .7) * v); c.rotate(rnd(i + 9) * 6 * hit); c.globalAlpha *= 1 - hit * .7; c.fillStyle = '#cfe8da'; c.fillRect(-4, -1, 8, 2); c.restore(); }
      path(pts); beam(3, 1);
      for (let i = 1; i <= 5; i++) { const k = part(a, i / IN - .04, i / IN + .05); if (k) { c.globalAlpha = k * .75 * (1 - part(t, 2020, 2150)); text(i, WAVE[i][0] * W, WAVE[i][1] * H + (i % 2 ? -18 : 20), 15, '#98a69f', 600); } } c.globalAlpha = 1 - part(t, 2020, 2150);
      const tag = back(part(t, 1290, 1560)), ex = WAVE[IN][0] * W, ey = WAVE[IN][1] * H;
      if (t > 1290) {
        const p = part(t, 1290, 1800); c.lineWidth = 2; c.strokeStyle = `rgba(${G},${.8 * (1 - p)})`; c.beginPath(); c.arc(ex, ey, 10 + 60 * out(p), 0, 7); c.stroke();
        c.fillStyle = '#040605'; c.strokeStyle = 'rgb(' + G + ')'; c.lineWidth = 3; c.beginPath(); c.arc(ex, ey, 9, 0, 7); c.fill(); c.stroke();
        c.fillStyle = '#f3f7f4'; for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(ex, ey + 20 + i * 9, 1.8, 0, 7); c.fill(); }
        c.save(); c.translate(ex, ey + 66); c.scale(tag, tag); c.fillStyle = 'rgb(' + G + ')'; c.beginPath(); c.roundRect ? c.roundRect(-44, -20, 88, 40, 10) : c.rect(-44, -20, 88, 40); c.fill(); text('Вход', 0, 1, 21, '#04140b'); c.restore();
      }
      glow(hx * W, hy * H, 46 + 60 * b, .75); c.fillStyle = '#eafff2'; c.beginPath(); c.arc(hx * W, hy * H, 4, 0, 7); c.fill(); c.restore();
    }
    const cx = W / 2, cy = H * .4;
    if (t > 2020 && t < 2700) {                       // точка летит к середине, мимо проносятся штрихи
      const p = out(part(t, 2020, 2380)), y = H * 1.05 + (cy - H * 1.05) * p, a = part(t, 2020, 2120) * (1 - part(t, 2380, 2650));
      c.lineWidth = 1.5; for (let i = 0; i < 26; i++) { const sy = (rnd(i) + part(t, 2020, 2700) * (1 + rnd(i + 30))) % 1.2 * H; c.strokeStyle = `rgba(${G},${.35 * a})`; c.beginPath(); c.moveTo(rnd(i + 5) * W, sy - 50); c.lineTo(rnd(i + 5) * W, sy); c.stroke(); }
      c.beginPath(); c.moveTo(cx, H * 1.05); c.lineTo(cx, y); beam(3, a); glow(cx, y, 90, .8 * a);
    }
    if (t > 2360) {                                   // вспышка и логотип
      const p = part(t, 2360, 3000), s = back(part(t, 2360, 2680)), R = 58; glow(cx, cy, 90 + 190 * out(p), .5 - .3 * p);
      c.lineWidth = 2.5; c.strokeStyle = `rgba(${G},${.8 * (1 - p)})`; c.beginPath(); c.arc(cx, cy, 40 + Math.max(W, H) * .55 * out(p), 0, 7); c.stroke();
      c.save(); c.translate(cx, cy); c.scale(s, s); c.fillStyle = 'rgb(' + G + ')'; c.beginPath(); c.roundRect ? c.roundRect(-R, -R, 2 * R, 2 * R, 30) : c.rect(-R, -R, 2 * R, 2 * R); c.fill();
      const k = R * 1.5 / 24, q = both(part(t, 2500, 2920)) * (LOGO.length - 1), n = Math.floor(q); c.beginPath(); LOGO.forEach(([x, y], i) => { if (i > n) return; const X = (x - 12) * k, Y = (y - 11) * k; i ? c.lineTo(X, Y) : c.moveTo(X, Y); if (i === n && LOGO[i + 1]) { const u = q - n, [a, b] = LOGO[i + 1]; c.lineTo(X + (a - x) * k * u, Y + (b - y) * k * u); } });
      c.lineWidth = 9; c.strokeStyle = '#04140b'; if (q > 0) c.stroke(); c.restore();
      const f = out(part(t, 2560, 2900)), g = out(part(t, 2720, 3050)); c.globalAlpha = f; text('Волна', cx, cy + 108 + 14 * (1 - f), 44, '#f3f7f4'); c.globalAlpha = g; text('Риск известен до входа', cx, cy + 152 + 10 * (1 - g), 17, '#98a69f', 500); c.globalAlpha = 1;
    }
  }

  // at — показать один неподвижный кадр (для проверки)
  self.volnaIntro = at => {
    const el = document.createElement('canvas'), c = el.getContext('2d'), k = Math.min(2, devicePixelRatio || 1); let W, H, t0 = 0, gone = false; if (!c) return;
    const fit = () => { W = innerWidth; H = innerHeight; el.width = W * k; el.height = H * k; c.setTransform(k, 0, 0, k, 0, 0); };
    el.id = 'intro'; el.setAttribute('aria-hidden', 'true'); document.body.append(el); fit();
    const end = () => { if (gone) return; gone = true; el.style.opacity = 0; el.style.pointerEvents = 'none'; removeEventListener('resize', fit); setTimeout(() => el.remove(), FADE); };
    if (at !== undefined) { draw(c, W, H, at); return el; }
    addEventListener('resize', fit); el.onclick = end; addEventListener('keydown', end, { once: true }); setTimeout(end, END + 1500);
    const step = now => { if (gone) return; t0 = t0 || now; const t = now - t0; try { draw(c, W, H, t); } catch { return end(); } t < END ? requestAnimationFrame(step) : end(); }; requestAnimationFrame(step);
  };
  let seen = false; try { seen = sessionStorage.getItem('intro'); sessionStorage.setItem('intro', '1'); } catch {}
  if (!seen && !matchMedia('(prefers-reduced-motion:reduce)').matches) volnaIntro();
}
