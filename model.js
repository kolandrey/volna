// Расчёты без интерфейса: разбор сигналов, размер позиции, ведение сделки, статистика, прогноз.
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(); else root.Model = make();
})(typeof self !== 'undefined' ? self : this, function () {
  const MIN_RISK = 0.003;      // сделки со стопом ближе 0,3 % не берём (правило владельца)
  const FEE = 0.0001;          // комиссия биржи за сторону, условная; только для галочки в аналитике
  const SHARES = { v1: [0.25, 0.75], v2: [0.25, 0.25, 0.5] };
  // Десять стратегий владельца. need — внутреннее условие входа (сумма отметок flags); на экранах его не показываем.
  const STRATEGIES = [
    ['s1', 'Лимитка на 0,618', 1], ['s2', 'Лимитка на 0,618', 3], ['s3', 'Лимитка на 0,5', 1], ['s4', 'Лимитка на 0,618, только импульс', 1], ['s5', 'Пробой наклонки', 1],
    ['s6', 'Лимитка на 0,618', 0], ['s7', 'Лимитка на 0,5', 3], ['s8', 'Пробой наклонки', 0], ['s9', 'Лимитка на 0,5', 2], ['s10', 'Лимитка на 0,618', 2]
  ].map(([k, name, need]) => ({ k, no: 'Alpha #' + k.slice(1), name, need }));
  // Переход со старых ключей «стратегия:настройка» на новые.
  const OLD = { 'c3:1': 's1', 'c3:3': 's2', 'c8:1': 's3', 'c5:1': 's4', 'c6:1': 's5', 'c3:0': 's6', 'c8:3': 's7', 'c6:0': 's8', 'c8:2': 's9', 'c3:2': 's10' };
  function migrate(S) {
    const isOld = k => /^(c\d|lab)$/.test(k), picks = S.set.picks, a = S.a || {};
    if (![...Object.keys(picks), S.set.strat].some(isOld) && !('filt' in a)) return S;
    const family = k => Object.keys(OLD).filter(o => o.startsWith(k + ':')).map(o => OLD[o]);
    for (const o of S.orders) {       // та же сделка под новым ключом, чтобы не открыть её второй раз
      o.ids = [...new Set((o.ids || []).flatMap(i => { const j = i.indexOf(':'), k = i.slice(0, j); return j > 0 && isOld(k) ? family(k).map(n => n + i.slice(j)) : [i]; }))];
      if (!o.ids.length) o.ids = [o.key];
      if (o.src) o.src = [...new Set(o.src.map(k => isOld(k) ? OLD[k + ':' + (picks[k] || 0)] || k : k))];
    }
    S.set.picks = Object.fromEntries(Object.entries(picks).map(([k, f]) => isOld(k) ? OLD[k + ':' + (+f || 0)] : k).filter(Boolean).map(k => [k, 1]));
    if (isOld(S.set.strat)) S.set.strat = OLD[S.set.strat + ':' + (a.filt || 0)] || 's1';
    delete a.filt; S.known = {};
    return S;
  }
  const time = s => Date.parse(s.replace(' ', 'T') + ':00+01:00');   // время графика UTC+1

  function compact(raw) {
    const out = [];
    for (const r of raw) {
      const s = r.snap || {}, p = s.plan, f = s.five;
      if (!p || !f || !p.targets || p.targets.length < 2) continue;
      if (!['in_trade', 'potential', 'done'].includes(r.status)) continue;
      if (Math.abs(p.entry - p.stop) / p.entry < MIN_RISK) continue;
      if (r._c2 && !(r._c2.c1 && r._c2.c2)) continue;   // № 2: сетапы, не прошедшие её условия
      const sim = r.sim || {};
      out.push({
        key: r.key, dir: r.dir, st: r.status, entry: p.entry, stop: p.stop, targets: p.targets,
        end: (f.v || f.end) ? time((f.v || f.end)[0]) : null, be: p.breakeven_at || (f.v && f.v[1]), seen: r.first_seen,
        five: ['start', 'i', 'ii', 'iii', 'iv', 'v'].map(k => f[k] && [time(f[k][0]), f[k][1]]).filter(Boolean),
        entered: sim.entry_t || null, closed: sim.closed || null, atBe: !!sim.be, hits: (sim.hits || []).map(h => h[0]), ev: sim.hits || [],
        r1: sim.v1 ? sim.v1.R : null, r2: sim.v2 ? sim.v2.R : null
      });
    }
    return out;
  }
  // Сделки для статистики: [время закрытия, R вар.1, R вар.2]; сайт отдаёт только сделки, подошедшие под условия стратегии
  function ratingTrades(html) {
    const i = html.indexOf('var D='); if (i < 0) return null;
    const j = html.indexOf('};', i); if (j < 0) return null;
    const d = JSON.parse(html.slice(i + 6, j + 1)), out = {};
    for (const s of d.S) { const x = STRATEGIES.find(y => y.k === s.k); if (x) { out[s.k] = s.t || []; if (s.n) x.name = s.n; } }
    if (!Object.keys(out).length) return null;
    return out;
  }

  // Комиссия за вход и выход в долях риска (R): чем ближе стоп, тем она заметнее.
  const feeR = s => 2 * FEE * s.entry / Math.abs(s.entry - s.stop);
  function withFees(trades, setups) {
    const pool = {}; for (const s of setups) if (s.closed) (pool[s.closed] = pool[s.closed] || []).push(s);
    return trades.map(t => {
      const l = pool[t[0]] || [], i = l.findIndex(s => Math.abs(s.r1 - t[1]) < 0.001), s = i < 0 ? null : l.splice(i, 1)[0], f = s ? feeR(s) : null;
      return [t[0], t[1], t[2], 0, f, s];
    });
  }

  // Условия входа, те же правила, что в build.py сайта (filters). Свечи: [время открытия, hi, lo, close], по возрастанию.
  function rsi(k, n) {
    const out = new Map(); let up = 0, dn = 0;
    for (let i = 1; i < k.length; i++) {
      const d = k[i][3] - k[i - 1][3], u = Math.max(d, 0), w = Math.max(-d, 0);
      if (i <= n) { up += u / n; dn += w / n; } else { up = (up * (n - 1) + u) / n; dn = (dn * (n - 1) + w) / n; }
      if (i >= n) out.set(k[i][0], dn === 0 ? 100 : 100 - 100 / (1 + up / dn));
    }
    return out;
  }
  // Отметки сигнала на момент t: 1 = RSI 21 на 15m, 2 = дивергенция RSI 9 на 3m. null, если свечей не хватает.
  function flags(sig, t, k15, k3) {
    const M15 = 9e5, M3 = 18e4, from = sig.end, sg = sig.dir === 'long' ? 1 : -1;
    const r15 = rsi(k15, 21), last = k15.filter(c => c[0] + M15 <= t && r15.has(c[0])).at(-1);
    if (!last || t - last[0] >= 2 * M15 || !from) return null;
    const r3 = rsi(k3, 9), w = k3.filter(c => from <= c[0] && c[0] + M3 <= t && r3.has(c[0]));
    if (!k3.length || k3[0][0] > from - 30 * M3 || t - k3.at(-1)[0] >= 3 * M3) return null;
    const ext = c => (sg > 0 ? c[2] : c[1]) * sg, val = c => r3.get(c[0]) * sg;
    let j = 0, div = false; w.forEach((c, i) => { if (ext(c) < ext(w[j])) j = i; });
    for (let i = 1; i < j - 2 && !div; i++) div = ext(w[i]) <= ext(w[i - 1]) && ext(w[i]) <= ext(w[i + 1]) && val(w[j]) > val(w[i]);
    const v = r15.get(last[0]);
    return (sg > 0 ? v > 45 : v < 55 ? 1 : 0) * 1 + (div ? 2 : 0);
  }

  // «Рейтинг»: от лучшей к худшей; меньше MIN_N сделок — отдельно.
  const MIN_N = 5;
  function rating(trades, exit, from = 0) {
    const all = [];
    for (const s of STRATEGIES) {
      const l = (trades[s.k] || []).filter(t => t[0] >= from).sort((a, b) => a[0] - b[0]);
      if (l.length) all.push({ k: s.k, ...stats(l.map(t => exit === 'v1' ? t[1] : t[2])) });
    }
    all.sort((a, b) => b.sum - a.sum);
    return { good: all.filter(x => x.n >= MIN_N), few: all.filter(x => x.n < MIN_N) };
  }
  // Закрытые сигналы стратегии.
  function past(trades, setups) {
    const pool = setups.filter(s => s.closed);
    return trades.map(t => { const i = pool.findIndex(s => s.closed === t[0] && Math.abs(s.r1 - t[1]) < 0.001); return i < 0 ? null : pool.splice(i, 1)[0]; }).filter(Boolean);
  }

  // Ход закрытой сделки при выбранном выходе: что, когда, по какой цене, какая доля закрыта и сколько это R.
  function story(s, exit) {
    const sh = SHARES[exit], d = sign(s), gap = Math.abs(s.entry - s.stop), out = []; let left = 1, n = 0;
    for (const [name, t, px] of s.ev || []) {
      if (left <= 1e-6) break; const target = name.startsWith('цель'), part = target ? Math.min(left, sh[n]) : left;
      out.push({ kind: target ? 'target' : name === 'стоп' ? 'stop' : 'be', i: target ? n++ : -1, t, px, part, r: part * (px - s.entry) * d / gap }); left = +(left - part).toFixed(6);
    }
    return out;
  }

  const sign = p => p.dir === 'long' ? 1 : -1;
  // Размер от риска: на стопе теряем заданную долю депозита. 1 R = 1% депозита, риск 1,5% = 1,5 R. Комиссий и плеча в расчёте нет (решение владельца).
  function size(sig, set, balance) {
    const unit = balance / 100, loss = set.rmode === 'usd' ? +set.riskUsd : unit * set.risk, gap = Math.abs(sig.entry - sig.stop);
    const qty = loss / gap, notional = qty * sig.entry, d = sign(sig);
    const win = SHARES[set.exit].reduce((a, s, i) => a + s * qty * (sig.targets[i] - sig.entry) * d, 0);
    let error = '';
    if (!(balance > 0)) error = 'На счёте нет денег.';
    else if (!(loss > 0)) error = 'Укажите риск на сделку.';
    else if (gap / sig.entry < MIN_RISK) error = 'Стоп слишком близко ко входу, такие сделки не берём.';
    return { qty, notional, loss, unit, r: loss / unit, win, error };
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
    p.pnl += q * (px - p.entry) * sign(p); p.volume += q * px; p.left = Math.max(0, +(p.left - share).toFixed(6));
  }
  function open(p, t) { p.st = 'open'; p.opened = t; p.volume += p.qty * p.entry; }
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
  const risked = p => p.qty * Math.abs(p.entry - p.stop);                    // сколько $ теряем на первом стопе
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
  return { STRATEGIES, migrate, SHARES, FEE, rsi, flags, rating, past, story, compact, ratingTrades, withFees, size, order, step, close, floating, risked, atRisk, inR, stats, equity, forecast, sign };
});
