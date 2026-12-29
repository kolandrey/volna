// Расчёты без интерфейса: разбор сигналов, размер позиции, ведение сделки, статистика, прогноз.
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(); else root.Model = make();
})(typeof self !== 'undefined' ? self : this, function () {
  const MIN_RISK = 0.003;      // сделки со стопом ближе 0,3 % не берём (правило владельца)
  const FEE = 0.0005;          // комиссия биржи за сторону, условная
  const SHARES = { v1: [0.25, 0.75], v2: [0.25, 0.25, 0.5] };
  const STRATEGIES = [
    ['c1', '№ 1', 'Слом волны C'], // № 2 нет: в её файле лежат и отсеянные сетапы, отличить их пока нельзя
    ['c3', '№ 3', 'Лимитка на 0,618'], ['c4', '№ 4', 'Пробитие наклонки и тест'],
    ['c5', '№ 5', 'Лимитка на 0,618, только импульс'], ['c6', '№ 6', 'Пробой наклонки'],
    ['c7', '№ 7', 'Тест волны 1'], ['c8', '№ 8', 'Лимитка на 0,5'], ['c9', '№ 9', 'Лимитка на 0,786']
  ].map(([k, no, name]) => ({ k, no, name }));
  const time = s => Date.parse(s.replace(' ', 'T') + ':00+01:00');   // время графика UTC+1

  function compact(raw) {
    const out = [];
    for (const r of raw) {
      const s = r.snap || {}, p = s.plan, f = s.five;
      if (!p || !f || !p.targets || p.targets.length < 2) continue;
      if (!['in_trade', 'potential', 'done'].includes(r.status)) continue;
      if (Math.abs(p.entry - p.stop) / p.entry < MIN_RISK) continue;
      const sim = r.sim || {};
      out.push({
        key: r.key, dir: r.dir, st: r.status, entry: p.entry, stop: p.stop, targets: p.targets,
        be: p.breakeven_at || (f.v && f.v[1]), seen: r.first_seen,
        five: ['start', 'i', 'ii', 'iii', 'iv', 'v'].map(k => f[k] && [time(f[k][0]), f[k][1]]).filter(Boolean),
        entered: sim.entry_t || null, closed: sim.closed || null, atBe: !!sim.be, hits: (sim.hits || []).map(h => h[0]),
        r1: sim.v1 ? sim.v1.R : null, r2: sim.v2 ? sim.v2.R : null
      });
    }
    return out;
  }
  // Сделки для статистики: [время закрытия, R вар.1, R вар.2, отметки: 1 = RSI, 2 = дивергенция]
  function ratingTrades(html) {
    const i = html.indexOf('var D='); if (i < 0) return null;
    const j = html.indexOf('};', i); if (j < 0) return null;
    const d = JSON.parse(html.slice(i + 6, j + 1)), out = {};
    for (const s of d.S) out[s.k === 'claude' ? 'c1' : s.k] = s.t;
    return out;
  }

  // Комиссия за вход и выход в долях риска (R): чем ближе стоп, тем она заметнее.
  const feeR = s => 2 * FEE * s.entry / Math.abs(s.entry - s.stop);
  function withFees(trades, setups) {
    const pool = {}; for (const s of setups) if (s.closed) (pool[s.closed] = pool[s.closed] || []).push(s);
    return trades.map(t => {
      const l = pool[t[0]] || [], i = l.findIndex(s => Math.abs(s.r1 - t[1]) < 0.001), s = i < 0 ? null : l.splice(i, 1)[0], f = s ? feeR(s) : null;
      return [t[0], t[1], t[2], t[3], f];
    });
  }

  const sign = p => p.dir === 'long' ? 1 : -1;
  // Размер от риска: на стопе теряем заданную долю депозита. 1 R = 1% депозита, риск 1,5% = 1,5 R. Комиссии входят в этот убыток. Плеча в расчёте нет.
  const perCoin = p => Math.abs(p.entry - p.stop) + FEE * (p.entry + p.stop); // убыток на стопе с одной монеты, с комиссиями
  function size(sig, set, balance) {
    const unit = balance / 100, loss = set.rmode === 'usd' ? +set.riskUsd : unit * set.risk, gap = Math.abs(sig.entry - sig.stop);
    const qty = loss / perCoin(sig), notional = qty * sig.entry, d = sign(sig);
    const win = SHARES[set.exit].reduce((a, s, i) => a + s * qty * ((sig.targets[i] - sig.entry) * d - FEE * (sig.targets[i] + sig.entry)), 0);
    let error = '';
    if (!(balance > 0)) error = 'На счёте нет денег.';
    else if (!(loss > 0)) error = 'Укажите риск на сделку.';
    else if (gap / sig.entry < MIN_RISK) error = 'Стоп слишком близко ко входу, такие сделки не берём.';
    return { qty, notional, loss, unit, r: loss / unit, win, fees: notional * FEE * 2, error };
  }
  function order(sig, sz, set, price, now) {
    return {
      id: sig.key + '-' + now, key: sig.key, dir: sig.dir, entry: sig.entry, stop: sig.stop, stopNow: sig.stop, be: sig.be,
      targets: sig.targets.slice(0, SHARES[set.exit].length), exit: set.exit, qty: sz.qty, unit: sz.unit,
      st: 'pending', above: sig.entry > price, left: 1, next: 0, atBe: false, pnl: 0, volume: 0, created: now, test: !!sig.test
    };
  }
  function exitPart(p, share, px) {
    const q = p.qty * share;
    p.pnl += q * (px - p.entry) * sign(p) - q * px * FEE; p.volume += q * px; p.left = Math.max(0, +(p.left - share).toFixed(6));
  }
  function open(p, t) { p.st = 'open'; p.opened = t; p.pnl -= p.qty * p.entry * FEE; p.volume += p.qty * p.entry; }
  function close(p, px, t, why) { if (p.left > 0) exitPart(p, p.left, px); p.st = 'closed'; p.closedAt = t; p.why = why; }
  // Один шаг цены (тик: hi = lo). Внутри одной свечи стоп проверяется раньше целей.
  function step(p, hi, lo, t) {
    const ev = [], d = sign(p), fav = d > 0 ? hi : lo, adv = d > 0 ? lo : hi;
    if (p.st === 'pending') {
      if (p.above ? hi >= p.entry : lo <= p.entry) {
        open(p, t); ev.push('open');
        if ((adv - p.stopNow) * d <= 0) { close(p, p.stopNow, t, 'stop'); ev.push('stop'); }
      } else if ((fav - p.be) * d >= 0 || (adv - p.stop) * d <= 0) { p.st = 'cancelled'; p.closedAt = t; ev.push('cancel'); }
      return ev;
    }
    if (p.st !== 'open') return ev;
    if ((adv - p.stopNow) * d <= 0) { const why = p.atBe ? 'be' : 'stop'; close(p, p.stopNow, t, why); return [why]; }
    const shares = SHARES[p.exit];
    while (p.next < p.targets.length && (fav - p.targets[p.next]) * d >= 0) {
      exitPart(p, Math.min(p.left, shares[p.next]), p.targets[p.next]); p.next++; ev.push('target');
    }
    if (p.left <= 1e-6) { p.left = 0; p.st = 'closed'; p.closedAt = t; p.why = 'target'; ev.push('done'); return ev; }
    if (!p.atBe && (fav - p.be) * d >= 0) { p.atBe = true; p.stopNow = p.entry; ev.push('tobe'); }
    return ev;
  }
  const risked = p => p.qty * perCoin(p);                    // сколько $ теряем на первом стопе
  const atRisk = p => p.atBe ? 0 : risked(p) * p.left;       // сколько под риском сейчас
  const inR = (p, usd) => usd / (p.unit || 100);
  const floating = (p, px) => p.st === 'open' ? p.qty * p.left * (px - p.entry) * sign(p) : 0;

  function stats(rs, flat = 0.001) {   // flat: убыток меньше этого считаем безубытком (в нём только комиссия)
    let sum = 0, peak = 0, dd = 0, run = 0, streak = 0, gain = 0, lossSum = 0, win = 0, loss = 0;
    for (const r of rs) {
      sum += r; peak = Math.max(peak, sum); dd = Math.max(dd, peak - sum);
      if (r > 0.001) { win++; gain += r; } else { lossSum -= Math.min(0, r); if (r < -flat) loss++; }
      if (r < -flat) streak = Math.max(streak, ++run); else run = 0;
    }
    return { n: rs.length, sum, dd, streak, win, loss, zero: rs.length - win - loss, rate: rs.length ? win / rs.length : 0, pf: lossSum ? gain / lossSum : null, avg: rs.length ? sum / rs.length : 0 };
  }
  function equity(rs, dep, risk, compound) {
    let b = dep; return rs.map(r => b = Math.max(0, b + (compound ? b : dep) * risk / 100 * r));
  }
  function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  // Прогноз: 2000 случайных продолжений из прошлых сделок; плохой, средний и хороший исход.
  function forecast(rs, perDay, days, dep, risk, compound) {
    if (rs.length < 5) return null;
    const rnd = rng(7), runs = 2000, n = Math.max(1, Math.round(perDay * days)), marks = 10, cols = Array.from({ length: marks + 1 }, () => []);
    for (let k = 0; k < runs; k++) {
      let b = dep, c = 0; cols[0].push(dep);
      for (let i = 1; i <= n; i++) {
        b = Math.max(0, b + (compound ? b : dep) * risk / 100 * rs[Math.floor(rnd() * rs.length)]);
        while (c < marks && i >= Math.round(n * (c + 1) / marks)) cols[++c].push(b);
      }
    }
    return { n, days, points: cols.map((a, i) => { a.sort((x, y) => x - y); const q = f => a[Math.floor(f * (a.length - 1))]; return { day: days * i / marks, lo: q(.1), mid: q(.5), hi: q(.9) }; }), lossShare: cols[marks].filter(x => x < dep).length / runs };
  }
  return { STRATEGIES, SHARES, FEE, compact, ratingTrades, withFees, size, order, step, close, floating, risked, atRisk, inR, stats, equity, forecast, sign };
});
