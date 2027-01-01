{
const M = Model, $ = (q, r = document) => r.querySelector(q), KEY = 'volna-1', SITE = 'https://kolandrey.github.io/eth-waves/', OKX = 'https://www.okx.com/api/v5/market/';
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (x, d = 2) => (Object.is(x, -0) ? 0 : x).toLocaleString('ru-RU', { minimumFractionDigits: d, maximumFractionDigits: d });
const usd = (x, d = 2) => (x < 0 ? '−' : '') + '$' + num(Math.abs(x), d), sg = (x, f) => (x > 0 ? '+' : '') + f(x), R = x => (x < 0 ? '−' : x > 0 ? '+' : '') + num(Math.abs(x), 1) + ' R';
const cls = x => x > 0.001 ? 'up' : x < -0.001 ? 'dn' : '', when = t => new Date(t).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }), day = t => new Date(t).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });
const DIR = { long: 'Лонг', short: 'Шорт' };
const NOTIF = { signal: 'Новый сигнал', open: 'Позиция открыта', target: 'Взята цель', tobe: 'Стоп перенесён в безубыток', close: 'Позиция закрыта', cancel: 'Ордер снят', app: 'Тариф, скидки и новости приложения' };
const EX = [['Hyperliquid', 'Децентрализованная'], ['Aster', 'Децентрализованная'], ['Binance', 'Централизованная'], ['BingX', 'Централизованная'], ['Bitget', 'Централизованная'], ['OKX', 'Централизованная']];
const PLANS = [
  ['free', 'Бесплатный', 'Посмотреть, насколько хороши сигналы', ['История сигналов за любой период', 'Статистика и аналитика', 'Действующие сигналы без цен входа']],
  ['signals', 'Сигналы', 'Решаете и нажимаете сами', ['Всё из бесплатного', 'Действующие сигналы: вход, стоп, цели', 'Расчёт позиции под ваш счёт', 'Кнопка «Открыть позицию»', 'Уведомления']],
  ['auto', 'Автоматический', 'Приложение открывает и ведёт сделки', ['Всё из тарифа «Сигналы»', 'Позиции открываются сами', 'Стоп, цели и безубыток ведёт сервер', 'Ограничение числа сделок сразу']]
];
const DEF = { plan: 'free', start: 10000, set: { strat: 's6', picks: { s6: 1 }, rmode: 'pct', risk: 1, riskUsd: 50, exit: 'v1', auto: false, max: 5 }, orders: [], feed: [], unread: 0, tests: [], known: {}, ex: '', last: 0,
  notif: Object.fromEntries(Object.keys(NOTIF).map(k => [k, true])), a: { view: 'strat', per: 'all', from: '', to: '', dep: 1000, risk: 1, comp: true, fees: false, days: 30 }, sig: 'now' };
let S = structuredClone(DEF);
try { const o = JSON.parse(localStorage.getItem(KEY)); if (o) S = { ...S, ...o, set: { ...DEF.set, ...o.set }, notif: { ...DEF.notif, ...o.notif }, a: { ...DEF.a, ...o.a } };
  if (o && o.set && !o.set.picks) S.set.picks = { [o.set.strat || 'c3']: 0 };   // самые старые установки
  for (const x of S.orders) if (!x.ids) x.ids = [x.test ? x.key : (o.set.strat || 'c3') + ':' + x.key]; M.migrate(S); } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
const APK = self.VolnaApp || null; // мост оболочки Android, в браузере его нет
let D = null, price = 0, live = false, sheet = null, installer = null, ready = false;

/* ---------- счёт и сделки ---------- */
const active = () => S.orders.filter(o => o.st === 'pending' || o.st === 'open');
const balance = () => S.start + S.orders.reduce((a, o) => a + o.pnl, 0);
const pxOf = o => o.test ? o.simPx : price;
const picked = () => M.STRATEGIES.filter(s => s.k in S.set.picks).map(s => s.k);   // выбранные в рейтинге
const no = k => (M.STRATEGIES.find(s => s.k === k) || { no: k }).no.replace(' ', '\u00a0');
const need = k => M.STRATEGIES.find(s => s.k === k).need;
function signals() {             // сигналы выбранных стратегий; одинаковые сделки разных стратегий показываем один раз
  const m = new Map();
  for (const k of picked()) for (const s of D.setups[k] || []) if (s.st !== 'done') {
    const at = [s.dir, s.entry.toFixed(2), s.stop.toFixed(2)].join(), id = k + ':' + s.key, x = m.get(at);
    if (x) { x.ids.push(id); x.src.push(k); } else m.set(at, { ...s, key: id, ids: [id], src: [k] });
  }
  return [...S.tests, ...m.values()];
}
const same = (o, s) => o.ids.some(i => (s.ids || [s.key]).includes(i));
const ordered = s => S.orders.find(o => o.st !== 'cancelled' && same(o, s));
function pass(s, t) {            // выполнены ли условия выбранной стратегии на момент t; null — нет свечей
  const want = (s.src || []).filter(k => picked().includes(k)).map(need);
  if (!s.src || want.includes(0)) return true; if (!want.length) return false;
  const f = M.flags(s, t, K15, K3); return f === null ? null : want.some(n => (f & n) === n);
}
function chance(s) {             // можно ли ещё войти
  if (s.st === 'potential') return 'limit';
  const near = Math.abs(price - s.entry) <= 0.25 * Math.abs(s.entry - s.stop);
  return !s.atBe && !s.hits.length && near ? 'market' : 'late';
}
function place(s, auto) {
  const kind = chance(s), px = s.test ? s.px : price; if (kind === 'late') return 'Вход уже прошёл.';
  const use = kind === 'market' ? { ...s, entry: px } : s, z = M.size(use, S.set, balance()); if (z.error) return z.error;
  const o = M.order(use, z, S.set, px, Date.now()); if (s.test) o.simPx = px;
  Object.assign(o, { ids: s.ids || [s.key], src: s.src, end: s.end, auto: !!auto });
  S.orders.unshift(o);
  if (kind === 'market') events(o, M.step(o, px, px, Date.now()));
  else note('app', `${auto ? 'Автоматически поставлен' : 'Поставлен'} ордер: ${DIR[o.dir].toLowerCase()} ETH от ${num(o.entry)}`);
  save(); return '';
}
function events(o, list) {
  const n = `${DIR[o.dir]} ETH`;
  let k = o.next - list.filter(e => e === 'target').length;
  for (const e of list) {
    if (e === 'open') note('open', `${n}: позиция открыта по ${num(o.entry)}`);
    if (e === 'target') note('target', `${n}: взята цель ${num(o.targets[k++])}`);
    if (e === 'tobe') note('tobe', `${n}: стоп перенесён на вход ${num(o.entry)}`);
    if (e === 'cancel') note('cancel', `${n}: ордер снят, цена ушла без входа`);
    if (['stop', 'be', 'done'].includes(e)) note('close', `${n}: позиция закрыта, ${sg(o.pnl, usd)}`);
  }
}
function run(o, hi, lo, t) {     // шаг цены; автоматический ордер исполняется, только если условия стратегии выполнены в момент входа
  if (o.st === 'pending' && o.auto && (o.above ? hi >= o.entry : lo <= o.entry)) {
    if (!o.src.some(k => k in S.set.picks)) return drop(o, 'стратегия больше не выбрана', t);
    const p = pass(o, t);
    if (p === null) { o.wait = o.wait || t; return t - o.wait > 12e4 ? drop(o, 'не удалось проверить условия стратегии', t) : undefined; }   // свечи ещё не пришли
    if (!p) return drop(o, 'условия стратегии не выполнены', t);
  }
  events(o, M.step(o, hi, lo, t));
}
function drop(o, why, t = Date.now()) { o.st = 'cancelled'; o.closedAt = t; note('cancel', `${DIR[o.dir]} ETH: ордер снят, ${why}`); }
function auto() {
  for (const o of active()) if (o.st === 'pending' && o.auto && !o.src.some(k => k in S.set.picks)) drop(o, 'стратегия больше не выбрана');
  if (S.plan !== 'auto' || !S.set.auto) return;
  for (const s of signals()) if (s.st === 'potential' && !s.test && !S.orders.some(o => same(o, s)) && active().length < S.set.max) place(s, true);
}
function tick() {
  for (const o of active()) if (!o.test) run(o, price, price, Date.now());
  S.last = Date.now(); auto(); save();
}
function slide(o, to) {          // пробная сделка: цена идёт к новой точке мелкими шагами
  const from = o.simPx, n = Math.max(1, Math.ceil(Math.abs(to - from) / (from * 0.0005)));
  for (let i = 1; i <= n; i++) { const p = from + (to - from) * i / n; events(o, M.step(o, p, p, Date.now())); }
  o.simPx = to; save();
}
function note(type, text) {
  S.feed.unshift({ t: Date.now(), type, text }); S.feed.length = Math.min(S.feed.length, 60); S.unread++; $('#dot').hidden = false;
  if (!S.notif[type]) return; toast(text);
  if (APK) { APK.show(text); return; }
  try { if (self.Notification && Notification.permission === 'granted') navigator.serviceWorker.ready.then(r => r.showNotification('AlphaTake', { body: text, icon: 'icon-192.png' })).catch(() => {}); } catch {}
}
let tt; function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('on'), 3500); }

/* ---------- данные ---------- */
const get = async (u, kind = 'json') => { const c = new AbortController(), t = setTimeout(() => c.abort(), 8000); try { const r = await fetch(u, { signal: c.signal }); if (!r.ok) throw Error(r.status); return await r[kind](); } finally { clearTimeout(t); } };
let K15 = [], K3 = [];            // закрытые свечи OKX для условий стратегий: [время, hi, lo, close]
async function load(bar, len, old, from) {
  let all = [], after = '', known = old.length && old[0][0] <= from ? old.at(-1)[0] : 0;
  for (let i = 0; i < 26; i++) {
    if (i) await new Promise(r => setTimeout(r, 150));
    const j = await get(`${OKX}history-candles?instId=ETH-USDT&bar=${bar}&limit=300${after && '&after=' + after}`), d = j.data; if (!d || !d.length) throw Error('candles');
    all.push(...d); after = d.at(-1)[0]; if (+after <= Math.max(from, known)) break;
  }
  const m = new Map(known ? old.map(c => [c[0], c]) : []); for (const c of all) if (c[8] === '1') m.set(+c[0], [+c[0], +c[2], +c[3], +c[4]]);
  const k = [...m.values()].sort((a, b) => a[0] - b[0]); if (k.some((c, i) => i && c[0] - k[i - 1][0] !== len)) throw Error('gap'); return k;
}
let busy = null; const candles = () => busy = busy || loadAll().finally(() => { busy = null; });   // по одной загрузке: у биржи предел запросов
async function loadAll() {       // только если выбрана стратегия с условием входа; новые свечи раз в 3 минуты
  if (!picked().some(need)) return;
  const ends = [...signals(), ...active()].filter(s => s.src && s.end).map(s => s.end), from = Math.max(Date.now() - 15 * 864e5, Math.min(Date.now(), ...ends) - 120 * 18e4);
  if (K3.length && Date.now() < K3.at(-1)[0] + 36e4 && K3[0][0] <= from + 18e4) return;
  try { const a = await load('15m', 9e5, K15, Date.now() - 6 * 864e5), b = await load('3m', 18e4, K3, from); K15 = a; K3 = b; } catch {}
}
async function fresh() {
  const ks = [...new Set([...picked(), S.set.strat])], was = { ...S.known };
  const got = await Promise.allSettled([get(SITE + 'top/', 'text').then(h => { D.trades = M.ratingTrades(h) || D.trades; }), ...ks.map(k => get(SITE + k + '/setups.json').then(r => { D.setups[k] = M.compact(r); return k; }))]);
  const done = got.slice(1).filter(g => g.status === 'fulfilled').map(g => g.value); if (!done.length) return; D.at = Date.now();
  for (const s of signals()) if (s.st === 'potential' && s.ids && s.ids.every(i => { const j = i.indexOf(':'), old = was[i.slice(0, j)]; return old && !old.includes(i.slice(j + 1)); }))
    note('signal', `Новый сигнал ${s.src.map(no).join(', ')}: ${DIR[s.dir].toLowerCase()} ETH` + (S.plan === 'free' ? '' : ` от ${num(s.entry)}`));
  for (const k of done) S.known[k] = [...new Set([...(was[k] || []), ...D.setups[k].filter(s => s.st === 'potential').map(s => s.key)])].slice(-200);
  await candles(); auto(); save(); paint();
}
async function quote() {
  try { const j = await get(OKX + 'ticker?instId=ETH-USDT'); price = +j.data[0].last; live = true; } catch { live = false; }
  if (live && ready) { await candles(); const n = S.feed.length + S.unread; tick(); if (S.unread + S.feed.length !== n || ['signals', 'trades'].includes(tab())) paint(true); }
}
async function catchUp() {        // что было с ценой, пока приложение было закрыто
  const list = active().filter(o => !o.test); if (!list.length || !S.last) return;
  const min = (Date.now() - S.last) / 6e4, [bar, len] = min < 290 ? ['1m', 1] : min < 1450 ? ['5m', 5] : min < 4300 ? ['15m', 15] : ['1H', 60];
  try {
    await candles();
    const j = await get(`${OKX}candles?instId=ETH-USDT&bar=${bar}&limit=300`);
    for (const c of j.data.reverse()) if (+c[0] + len * 6e4 > S.last) for (const o of list) if (+c[0] >= o.created - len * 6e4) run(o, +c[2], +c[3], +c[0]);
  } catch {}
}

/* ---------- экраны ---------- */
const ICON = { home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', signals: 'M3 16l5-6 4 4 8-9M15 5h5v5', trades: 'M4 7h13l-3-3M20 17H7l3 3', stats: 'M5 20V11M12 20V4M19 20v-6', plans: 'M3 6h18v12H3zM3 10h18', profile: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4-6 8-6s7 2 8 6', star: 'M12 3l2.7 5.8 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3.1 1.2-6.200L3 9.600l6.3-.8z', shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4', auto: 'M13 3L5 14h6l-1 7 8-11h-6z', bank: 'M4 9l8-5 8 5zM6 9v8M10 9v8M14 9v8M18 9v8M4 20h16', bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4', phone: 'M7 3h10v18H7zM11 18h2', gift: 'M4 9h16v4H4zM6 13v8h12v-8M12 9v12M12 9c-5 0-5-6-2-5 1.5.5 2 3 2 5zM12 9c5 0 5-6 2-5-1.5.5-2 3-2 5z', next: 'M9 5l7 7-7 7', down: 'M5 9l7 7 7-7' };
const svg = k => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[k]}"/></svg>`, ic = k => `<span class="ic">${svg(k)}</span>`, hd = (k, t, first) => `<h2 class="hd"${first ? ' style="margin-top:0"' : ''}>${ic(k)}${t}</h2>`;
const pill = (x, t = R(x)) => `<span class="pill ${cls(x)}">${t}</span>`;
const TABS = [['home', 'Главная'], ['signals', 'Стратегии'], ['trades', 'Сделки'], ['stats', 'Аналитика'], ['profile', 'Профиль']];
const tab = () => { const h = location.hash.slice(1); if (h === 'plans') { S.prof = 'plans'; return 'profile'; } return TABS.some(t => t[0] === h) ? h : 'home'; };
const seg = (act, cur, items) => `<div class="seg">${items.map(([v, n]) => `<button data-act="${act}" data-v="${v}" aria-pressed="${String(v) === String(cur)}">${n}</button>`).join('')}</div>`;
const levels = (s, t) => `<dl class="lv"><div><dt>Вход</dt><dd>${num(s.entry)}</dd></div><div><dt>Стоп-лосс</dt><dd class="dn">${num(s.stopNow || s.stop)}</dd></div><div><dt>Безубыток после</dt><dd>${num(s.be)}</dd></div>${t.map((x, i) => `<div><dt>Цель ${i + 1}</dt><dd class="up">${num(x)}</dd></div>`).join('')}</dl>`;
const tg = s => s.targets.slice(0, M.SHARES[S.set.exit].length);
const now = o => `<small>${o.test ? 'Пробная цена' : live ? 'Цена сейчас' : 'Последняя цена'} <b>${num(o.simPx || (o.test && o.px) || price)}</b></small>`;   // цена своей монеты на каждой карточке
const offline = () => live ? '' : `<div class="note warn">Нет связи с биржей. Данные от ${when(D.at)}.</div>`;

function vSignals() {
  const list = signals(), open = S.plan !== 'free', cur = S.sig === 'now';
  const hm = new Map(); for (const k of picked()) for (const s of M.past(D.trades[k] || [], D.setups[k] || [])) { const id = [s.dir, s.entry.toFixed(2), s.stop.toFixed(2), s.closed].join(); if (hm.has(id)) hm.get(id).src.push(k); else hm.set(id, { ...s, src: [k] }); }
  const hist = [...hm.values()].sort((a, b) => b.closed - a.closed), key = S.set.exit === 'v1' ? 'r1' : 'r2';
  const rank = { limit: 0, market: 1, late: 2 }; list.sort((a, b) => rank[chance(a)] - rank[chance(b)] || b.seen - a.seen);
  return `<h1>Стратегии</h1><p class="mut">${picked().length ? 'В торговле: ' + picked().map(no).join(', ') + '.' : 'Ни одна стратегия не выбрана.'} ${S.plan === 'auto' ? S.set.auto ? 'Автоматическая торговля включена.' : 'Автоматическая торговля выключена.' : ''}</p>
  ${offline()}${seg('sig', S.sig, [['now', 'Сейчас ' + list.length], ['hist', 'История ' + hist.length], ['rate', 'Рейтинг']])}
  ${S.sig === 'rate' ? vRating() : cur ? `${open ? '' : '<div class="note">Цены входа, стопа и целей видны на платном тарифе. <button class="go" data-act="go" data-v="plans">Выбрать тариф</button></div>'}
  <div class="grid">${list.map(s => { const c = chance(s), o = ordered(s); return `<article class="box"><div class="row"><span class="dir ${s.dir === 'long' ? 'up' : 'dn'}">${DIR[s.dir]} ETH</span><small>${s.test ? 'Пробный' : when(s.seen)}</small></div>
    ${s.src ? `<small>${s.src.map(no).join(', ')}${s.st === 'potential' && s.src.every(need) ? '. ' + ({ true: 'Условия входа сейчас выполнены', false: 'Условия входа сейчас не выполнены', null: 'Условия входа проверяются' })[pass(s, Date.now())] : ''}</small>` : ''}
    <p>${o ? 'Вы в этом сигнале' : c === 'limit' ? 'Ждём цену входа' : c === 'market' ? 'Цена рядом со входом' : 'Сделка идёт, вход прошёл'}</p>
    ${now(s)}${open ? levels(s, tg(s)) + sum(s, o, c) + `<button class="${o || c === 'late' ? '' : 'go'}" data-act="sigopen" data-v="${esc(s.key)}">${o || c === 'late' ? 'Посмотреть' : 'Открыть позицию'}</button>` : `<p class="mut">Вход, стоп и цели скрыты</p>`}</article>`; }).join('') || (picked().length ? '<p>Сейчас сигналов нет. Когда появится новый, он будет здесь.</p>' : '<p>Отметьте стратегии в рейтинге, и здесь появятся их сигналы.</p>')}</div>
  ${open ? '<p style="margin-top:20px"><button data-act="test">Создать пробный сигнал</button></p>' : ''}`
  : `<ul class="list">${hist.map(s => `<li><div><b>${DIR[s.dir]} от ${num(s.entry)}</b><small>${s.src.map(no).join(', ')}, ${s.entered ? when(s.entered) + ' – ' : ''}${when(s.closed)}</small></div>${pill(s[key])}</li>`).join('')}</ul><p class="mut" style="margin-top:12px">1 R равен 1% депозита: столько теряется на стопе при риске 1%. Комиссии здесь не вычтены.</p>`}<p class="mut" style="margin-top:20px"><small>Демо-версия. Сигналы не являются советом покупать или продавать.</small></p>`;
}
function vRating() {              // те же строки, что в «Рейтинге» сайта
  const per = S.a.rper || 'all', r = M.rating(D.trades, S.set.exit, per === 'all' ? 0 : Date.now() - per * 864e5);
  const row = x => { const s = M.STRATEGIES.find(y => y.k === x.k), id = 'p-' + x.k; return `<li><label for="${id}" class="rate"><b>${no(x.k)}</b><small>${s.name}</small><small>Сделок ${x.n}, винрейт ${num(x.rate * 100, 0)}%, просадка ${x.dd ? '−' : ''}${num(x.dd, 1)} R</small></label>${pill(x.sum)}<input type="checkbox" id="${id}" data-pick="${x.k}" ${x.k in S.set.picks ? 'checked' : ''}></li>`; };
  const list = l => l.length ? `<ul class="list">${l.map(row).join('')}</ul>` : '<p>За этот период таких нет.</p>';
  return `<p>Отметьте стратегии: в торговлю пойдут сигналы только отмеченных.</p>
  ${seg('rper', per, [['all', 'Всё время'], ['30', 'Месяц'], ['7', 'Неделя']])}${list(r.good)}
  ${r.few.length ? '<h2>Мало сделок</h2><p class="mut">Меньше пяти закрытых сделок, судить рано.</p>' + list(r.few) : ''}
  <p class="mut" style="margin-top:12px"><small>Итог в R без комиссии биржи. Стратегии отобраны по этим же прошлым сделкам, поэтому дальше могут работать хуже.</small></p>`;
}
function vTrades() {
  const act = active(), done = S.orders.filter(o => o.st === 'closed' || o.st === 'cancelled'), fl = act.reduce((a, o) => a + M.floating(o, pxOf(o)), 0), b = balance();
  return `<h1>Сделки</h1><p class="mut">Демо-счёт. Настоящие деньги и биржи не участвуют. Результаты без комиссии биржи.</p>${offline()}
  <dl class="kpi"><div><dt>Баланс</dt><dd>${usd(b)}</dd></div><div><dt>Открытая прибыль</dt><dd class="${cls(fl)}">${sg(fl, usd)}</dd></div><div><dt>Под риском сейчас</dt><dd>${num(act.reduce((a, o) => a + M.atRisk(o), 0) / b * 100, 2)} R</dd></div></dl>
  ${act.length ? `<div class="grid">${act.map(o => { const px = pxOf(o), f = M.floating(o, px), lo = Math.min(o.stop, o.entry) * .99, hi = Math.max(o.stop, ...o.targets) * 1.005, a = o.dir === 'long' ? lo : Math.min(...o.targets) * .995, z = o.dir === 'long' ? hi : o.stop * 1.01;
    return `<article class="box"><div class="row"><span class="dir ${o.dir === 'long' ? 'up' : 'dn'}">${DIR[o.dir]} ETH</span><small>${o.test ? 'Пробная' : ''} ${o.st === 'pending' ? 'ждёт входа' : o.atBe ? 'стоп в безубытке' : 'открыта'}</small></div>
    ${o.st === 'open' ? `<div class="row"><b class="${cls(f + o.pnl)}" style="font-size:24px">${sg(f + o.pnl, usd)}</b><small>${R(M.inR(o, f + o.pnl))}, осталось ${num(o.left * 100, 0)}%</small></div>` : ''}
    <small>${num(o.qty, 4)} ETH, риск на сделку ${num(M.inR(o, M.risked(o)), 2)} R (${usd(M.risked(o))})</small>${now(o)}${levels(o, o.targets)}
    ${o.test ? `<label>Двигайте цену: <b id="sp-${esc(o.id)}">${num(px)}</b><input type="range" id="sl-${esc(o.id)}" data-slide="${esc(o.id)}" min="${a}" max="${z}" step="0.01" value="${px}"></label>` : ''}
    <button data-act="exit" data-v="${esc(o.id)}">${o.st === 'pending' ? 'Снять ордер' : 'Закрыть позицию'}</button></article>`; }).join('')}</div>`
    : `<div class="note">Открытых сделок нет. <button data-act="go" data-v="signals">Перейти к стратегиям</button></div>`}
  ${done.length ? `<h2>Завершённые</h2><ul class="list">${done.map(o => `<li><div><b>${DIR[o.dir]} от ${num(o.entry)}</b><small>${when(o.closedAt)}${o.st === 'closed' ? ', ' + R(M.inR(o, o.pnl)) : ''}, ${({ stop: 'стоп-лосс', be: 'безубыток', target: 'все цели', hand: 'закрыта вручную' })[o.why] || 'ордер снят'}</small></div>${o.st === 'cancelled' ? pill(0, 'без входа') : pill(o.pnl, sg(o.pnl, usd))}</li>`).join('')}</ul>` : ''}`;
}
function rows() {                // сделки для аналитики: [время, R, $]; 1 R = 1% депозита, поэтому риск уже внутри R
  const a = S.a; let l = a.view === 'me' ? S.orders.filter(o => o.st === 'closed').map(o => [o.closedAt, M.inR(o, o.pnl), o.pnl, o])
    : M.withFees(D.trades[S.set.strat] || [], D.setups[S.set.strat] || []).map(t => [t[0], ((S.set.exit === 'v1' ? t[1] : t[2]) - (a.fees ? t[4] || 0 : 0)) * a.risk, 0, t[5]]);
  let from = 0, to = Infinity; if (a.per === '30' || a.per === '7') from = Date.now() - a.per * 864e5;
  if (a.per === 'own') { if (a.from) from = new Date(a.from + 'T00:00').getTime(); if (a.to) to = new Date(a.to + 'T23:59:59').getTime(); }
  return l.filter(t => t[0] >= from && t[0] <= to).sort((x, y) => x[0] - y[0]);
}
let chartData = null, deals = null, dealsOpen = false, dealNow = null;
function vStats() {
  const a = S.a, me = a.view === 'me', l = rows(), rs = l.map(t => t[1]), s = M.stats(rs, !me && a.fees ? 0.07 * a.risk : 0.001), dep = me ? S.start : a.dep;
  const eq = me ? l.reduce((o, t) => (o.push((o.at(-1) ?? S.start) + t[2]), o), []) : M.equity(rs, a.dep, 1, a.comp), end = eq.at(-1) ?? dep;
  const span = l.length ? Math.max(1, (l.at(-1)[0] - l[0][0]) / 864e5) : 1, fdep = me ? balance() : a.dep, fc = M.forecast(rs, l.length / span, a.days, fdep, 1, a.comp), last = fc && fc.points.at(-1);
  const days = {}; l.forEach(t => { const k = day(t[0]); days[k] = (days[k] || 0) + t[1]; });
  chartData = { eq: l.length ? [{ x: l[0][0] - 36e5, y: dep, t: 'Старт' }, ...l.map((t, i) => ({ x: t[0], y: eq[i], t: when(t[0]) + ', ' + R(t[1]) }))] : [], days: Object.entries(days), fc };
  deals = { l, eq, dep, me };
  return `<h1>Аналитика</h1>${seg('view', a.view, [['strat', 'Стратегия'], ['me', 'Мой демо-счёт']])}
  ${seg('per', a.per, [['all', 'Всё время'], ['30', 'Месяц'], ['7', 'Неделя'], ['own', 'Свои даты']])}
  <div class="ctl">${a.per === 'own' ? `<label>С<input type="date" id="a-from" data-a="from" value="${esc(a.from)}"></label><label>По<input type="date" id="a-to" data-a="to" value="${esc(a.to)}"></label>` : ''}
  ${me ? '' : `<label>Стратегия<select id="a-strat" data-set="strat">${opts(M.STRATEGIES.map(x => [x.k, x.no + ': ' + x.name]), S.set.strat)}</select></label>
  <label>Депозит, $<input type="number" id="a-dep" data-a="dep" min="1" value="${a.dep}"></label><label>Риск на сделку, %<input type="number" id="a-risk" data-a="risk" min="0.1" max="10" step="0.1" value="${a.risk}"></label>`}</div>
  <div class="row n tick"><input type="checkbox" id="a-comp" data-a="comp" ${a.comp ? 'checked' : ''}><label for="a-comp">Сложный процент: риск растёт вместе с депозитом</label></div>
  ${me ? '' : `<div class="row n tick"><input type="checkbox" id="a-fee" data-a="fees" ${a.fees ? 'checked' : ''}><label for="a-fee">Вычесть примерную комиссию: 0,01% за вход и за выход</label></div>`}
  ${l.length ? `<dl class="kpi"><div><dt>Прибыль</dt><dd class="${cls(end - dep)}">${sg(end - dep, usd)}</dd></div><div><dt>Винрейт</dt><dd>${num(s.rate * 100, 0)}%</dd></div><div><dt>Сделок</dt><dd>${s.n}</dd></div><div><dt>Итог</dt><dd class="${cls(s.sum)}">${R(s.sum)}</dd></div></dl>
  <h2>Рост депозита</h2><div class="ch" id="c-eq"></div><h2>Результат по дням</h2><div class="ch" id="c-day"></div>
  <h2>Качество сделок</h2><div class="scroll"><table><tbody>${[['В плюс', s.win], ['В безубыток', s.zero], ['В минус', s.loss], ['Средний результат сделки', R(s.avg)], ['Прибыль на 1 R убытка', s.pf ? num(s.pf) : 'нет убытков'], ['Самая глубокая просадка', '−' + num(s.dd, 1) + ' R'], ['Стопов подряд, не больше', s.streak]].map(r => `<tr><td>${r[0]}</td><td><b>${r[1]}</b></td></tr>`).join('')}</tbody></table></div>
  <h2>Прогноз</h2>${seg('days', a.days, [[30, '1 месяц'], [90, '3 месяца'], [180, '6 месяцев']])}
  ${fc ? `<dl class="kpi"><div><dt>Плохой исход</dt><dd>${usd(last.lo, 0)}</dd></div><div><dt>Средний исход</dt><dd>${usd(last.mid, 0)}</dd></div><div><dt>Хороший исход</dt><dd>${usd(last.hi, 0)}</dd></div></dl><div class="ch" id="c-fc"></div>
  <div class="note warn">Это не обещание дохода. Расчёт повторяет прошлые сделки в случайном порядке, а истории всего ${num(span, 0)} дн. и ${s.n} сделок. ${me ? '' : 'Стратегия к тому же отобрана по этим же сделкам. '}В минусе заканчивают ${num(fc.lossShare * 100, 0)}% вариантов. Комиссии биржи ${!me && a.fees ? 'учтены примерно' : 'не вычтены'}, фандинг не учтён.</div>` : '<div class="note">Для прогноза нужно хотя бы пять закрытых сделок.</div>'}
  <details id="deals" ${dealsOpen ? 'open' : ''}><summary>Все сделки таблицей</summary><p class="mut">Нажмите на сделку, чтобы увидеть её график и расчёт.</p><div class="scroll"><table class="deals"><thead><tr><th>Закрыта</th><th>Результат</th><th>Депозит</th><th></th></tr></thead><tbody>${l.map((t, i) => `<tr ${t[3] ? `data-act="deal" data-v="${i}"` : ''}><td>${t[3] ? `<button data-act="deal" data-v="${i}">${when(t[0])}</button>` : when(t[0])}</td><td class="${cls(t[1])}">${R(t[1])}</td><td>${usd(eq[i])}</td><td>${t[3] ? svg('next') : ''}</td></tr>`).reverse().join('')}</tbody></table></div></details>`
  : `<div class="note">${me ? 'На демо-счёте пока нет закрытых сделок.' : 'За этот период закрытых сделок нет.'}</div>`}`;
}
const opts = (l, cur) => l.map(([v, n]) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(n)}</option>`).join('');
const volume = () => { const m = new Date(); m.setDate(1); m.setHours(0, 0, 0, 0); return S.orders.filter(o => (o.closedAt || o.opened || 0) >= m).reduce((a, o) => a + o.volume, 0); };
let homeData = null, homeWin = null, cdlBad = '', cdlBusy = false;
async function trade() {         // настоящие свечи вокруг показанной сделки; хранятся, чтобы не загружать повторно
  const s = homeWin, box = $('#c-cdl'); if (!s || !box) return; if (S.cdl && S.cdl.key === s.key) return candleChart(box, s, S.cdl.k); if (cdlBusy) return; cdlBusy = true;
  const from = s.five[0][0], span = (s.closed - from) / 6e4, [bar, len] = [['3m', 3], ['5m', 5], ['15m', 15], ['30m', 30], ['1H', 60], ['4H', 240]].find(b => span / b[1] <= 48) || ['4H', 240];
  try { const n = Math.min(100, Math.ceil(span / len) + 8), j = await get(`${OKX}history-candles?instId=ETH-USDT&bar=${bar}&limit=${n}&after=${s.closed + 4 * len * 6e4}`); if (!j.data || j.data.length < 10) throw Error('candles');
    S.cdl = { key: s.key, k: j.data.map(c => c.slice(0, 5).map(Number)).reverse() }; save(); } catch { cdlBad = s.key; }
  cdlBusy = false; if (tab() === 'home') paint(true);
}
function candleChart(box, s, k) {
  const W = box.clientWidth, H = 220, P = 66, hit = tg(s).slice(0, Math.max(1, s.hits.filter(h => h.startsWith('цель')).length)), all = [...k.flatMap(c => [c[2], c[3]]), s.entry, s.stop, ...hit], hi = Math.max(...all), lo = Math.min(...all);
  const Y = v => 12 + (hi - v) / (hi - lo) * (H - 44), w = (W - P) / k.length, X = i => w * (i + .5), bw = Math.max(2, w * .64), e = Math.max(0, k.findLastIndex ? k.findLastIndex(c => c[0] <= s.entered) : k.filter(c => c[0] <= s.entered).length - 1);
  const lab = [[s.entry, 'Вход', '--ink'], [s.stop, 'Стоп', '--dn'], ...hit.map((v, i) => [v, 'Цель ' + (i + 1), '--up'])].map(l => [...l, Y(l[0])]).sort((x, y) => x[3] - y[3]); lab.forEach((l, i) => { l[4] = Math.max(l[3], i ? lab[i - 1][4] + 18 : 0); });
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Свечи сделки: вход ${num(s.entry)}, стоп ${num(s.stop)}">${lab.map(l => `<line x1="0" x2="${W - P + 4}" y1="${l[3]}" y2="${l[3]}" stroke="var(${l[2]})" stroke-dasharray="4 5" opacity=".6"/><text x="${W - P + 10}" y="${l[4] + 4}" fill="var(${l[2]})">${l[1]}</text>`).join('')}
  ${k.map((c, i) => { const g = c[4] >= c[1] ? '--up' : '--dn', t = Y(Math.max(c[1], c[4])); return `<g fill="var(${g})"><rect x="${X(i) - .6}" y="${Y(c[2])}" width="1.2" height="${Math.max(1, Y(c[3]) - Y(c[2]))}"/><rect x="${X(i) - bw / 2}" y="${t}" width="${bw}" height="${Math.max(1.5, Y(Math.min(c[1], c[4])) - t)}" rx="1"/></g>`; }).join('')}
  <circle cx="${X(e)}" cy="${Y(s.entry)}" r="9" fill="none" stroke="var(--ink)" stroke-width="2"/><text x="0" y="${H - 4}" fill="var(--mut)">${when(k[0][0])}</text><text x="${W - P}" y="${H - 4}" text-anchor="end" fill="var(--mut)">${when(k.at(-1)[0])}</text></svg>`;
}
let homeSel = '', homeOpen = false, homeDrawn = '';   // выбранная на главной стратегия; при запуске всегда лучшая
function vHome() {               // презентация: настоящая статистика за 30 дней, по умолчанию лучшая стратегия рейтинга
  const since = Date.now() - 30 * 864e5, top = M.rating(D.trades, S.set.exit, since).good.slice(0, 10), id = x => x.k;
  const at = Math.max(0, top.findIndex(x => id(x) === homeSel)), best = top[at], col = S.set.exit === 'v1' ? 1 : 2, key = S.set.exit === 'v1' ? 'r1' : 'r2';
  const l = best ? (D.trades[best.k] || []).filter(t => t[0] >= since).sort((x, y) => x[0] - y[0]) : [];
  const eq = M.equity(l.map(t => t[col]), 1000, 1, true), end = eq.at(-1) || 1000;
  homeData = l.length ? [{ x: l[0][0] - 36e5, y: 1000, t: 'Старт' }, ...l.map((t, i) => ({ x: t[0], y: eq[i], t: when(t[0]) + ', ' + R(t[col]) }))] : [];
  const closed = best ? M.past(D.trades[best.k] || [], D.setups[best.k] || []) : [], past = [...closed].sort((x, y) => y.closed - x.closed).slice(0, 5);
  const win = closed.filter(s => s[key] > 0 && s.entered && s.closed >= since).sort((x, y) => y[key] - x[key])[0]; homeWin = win || null;
  const step = (n, act, v, t, d) => `<button class="go-to" data-act="${act}" data-v="${v}"><i>${n}</i><span><b>${t}</b><small>${d}</small></span>${svg('next')}</button>`;
  const menu = `<div class="drop"><button class="go wide" data-act="menu" aria-expanded="${homeOpen}" aria-controls="top10">Стратегии${svg('down')}</button>${homeOpen ? `<div class="menu" id="top10"><small>Лучшие за 30 дней</small>${top.map((x, i) => `<button data-act="pickhome" data-v="${id(x)}" aria-pressed="${i === at}"><i>${i + 1}</i><span><b>${no(x.k)}</b><small>${M.STRATEGIES.find(s => s.k === x.k).name}</small><small>Сделок ${x.n}, в плюс ${num(x.rate * 100, 0)}%</small></span>${pill(x.sum)}</button>`).join('')}</div>` : ''}</div>`;
  return `<section class="hero"><div><h1>Динамика роста нашей торговли <span>с риском в 1%</span></h1><p>Вход, стоп, цели и сумма сделки уже посчитаны.</p></div>
  ${best ? `<div class="box lit grow"><div class="row n"><h3>${no(best.k)}</h3><span class="pill">${at ? at + 1 + '-е место' : 'Лучшая'}</span></div>
  <div class="row n sumup"><b class="${cls(end - 1000)}">${sg((end / 1000 - 1) * 100, x => num(x, 1))}%</b><small>$1 000 → ${usd(end, 0)}<br>за ${Math.max(1, Math.round((l.at(-1)[0] - l[0][0]) / 864e5))} дн., риск 1%</small></div><div class="ch" id="c-home"></div></div><div>${menu}</div>` : '<div class="note">За последние 30 дней закрытых сделок мало, график появится позже.</div>'}</section>
  ${best ? `<dl class="kpi"><div><dt>Итог</dt><dd class="${cls(best.sum)}">${R(best.sum)}</dd></div><div><dt>Сделок</dt><dd>${best.n}</dd></div><div><dt>В плюс</dt><dd>${num(best.rate * 100, 0)}%</dd></div><div><dt>Просадка</dt><dd>${best.dd ? '−' : ''}${num(best.dd, 1)} R</dd></div></dl>
  <p class="mut"><small>Это расчёт по прошлым сигналам, а не доход на реальном счёте. Стратегии отобраны как лучшие по этим же сделкам, поэтому дальше могут работать хуже. Комиссии не вычтены. Прошлый результат не обещает будущего.</small></p>` : ''}
  <div class="tiles"><button data-act="rate">${ic('star')}Рейтинг</button><button data-act="go" data-v="stats">${ic('stats')}Аналитика</button><button data-act="go" data-v="plans">${ic('plans')}Тарифы</button></div>
  ${win && cdlBad !== win.key ? `<h2>Лучшая сделка за 30 дней</h2><div class="box"><div class="row n"><h3>${DIR[win.dir]} ETH, ${day(win.entered)}</h3>${pill(win[key])}</div><div class="cdl" id="c-cdl"></div></div>` : ''}
  ${past.length ? `<h2>Последние сделки</h2><ul class="list">${past.map(s => `<li><div><b>${DIR[s.dir]} ETH от ${num(s.entry)}</b><small>Закрыта ${when(s.closed)}</small></div>${pill(s[key])}</li>`).join('')}</ul>` : ''}
  <h2>С чего начать</h2><div class="box" style="gap:0;padding-block:4px">${step(1, 'go', 'profile', 'Задайте риск', 'Например, 50 USDT или 1% депозита на сделку')}${step(2, 'rate', '', 'Выберите стратегии', 'В рейтинге видны итог, просадка и число сделок')}${step(3, 'go', 'signals', 'Откройте сделку', 'Пока на демо-счёте, без настоящих денег')}</div>
  <p class="mut" style="margin-top:20px"><small>Сигналы не являются советом покупать или продавать.</small></p>`;
}
function vPlans() {
  const need = 67000, v = volume(), k = Math.min(1, v / need);
  return `<p class="mut">Цены ещё не назначены, оплаты нет. Включайте любой тариф, чтобы проверить его.</p>
  <div class="grid">${PLANS.map(([id, n, d, f]) => `<article class="box ${S.plan === id ? 'zone' : ''}"><h3>${n}</h3><p class="mut">${d}</p><ul class="ok">${f.map(x => `<li>${x}</li>`).join('')}</ul><button class="${S.plan === id ? '' : 'go'}" data-act="plan" data-v="${id}" ${S.plan === id ? 'disabled' : ''}>${S.plan === id ? 'Ваш тариф' : 'Включить для проверки'}</button></article>`).join('')}</div>
  ${hd('gift', 'Скидка 20% за торговлю')}<div class="box"><p>Откройте счёт на бирже по нашей ссылке и наторгуйте нужный объём за месяц. Следующий месяц подписки будет дешевле на 20%.</p><div class="bar"><i style="width:${k * 100}%"></i></div><div class="row"><span>${usd(v, 0)} из ${usd(need, 0)}</span><b>${k < 1 ? 'Осталось ' + usd(need - v, 0) : 'Скидка получена'}</b></div><small>Сейчас считается объём демо-счёта. Порог предварительный.</small></div>
  ${hd('profile', 'Пригласить друга')}<div class="box"><p>Друг получает 10% скидки на первый платёж, вы получаете 20% от его платежей в течение года.</p><div class="row"><b style="font-size:24px">ALPHA-DEMO</b><button data-act="copy" data-v="ALPHA-DEMO">Скопировать код</button></div><dl class="lv"><div><dt>Приглашено</dt><dd>0</dd></div><div><dt>Оплатили</dt><dd>0</dd></div><div><dt>Начислено</dt><dd>$0</dd></div></dl><small>Код пока для примера, проценты предварительные.</small></div>`;
}
function sum(s, o, c) {          // сколько задействовать, чтобы стоп стоил ровно заданный риск
  if (o || c === 'late') return '';
  const z = M.size(c === 'market' ? { ...s, entry: s.test ? s.px : price } : s, S.set, balance());
  return z.error ? `<p class="mut">${z.error}</p>` : `<p>Сумма сделки <b>${usd(z.notional, 0)}</b><br><small>На стопе −${num(z.r, 2)} R (${usd(z.loss)}), без комиссии</small></p>`;
}
function vAccount() {            // вход появится вместе с сервером: до этого почту и пароль не спрашиваем
  const n = S.orders.filter(o => o.st === 'closed').length;
  return `<div class="box zone"><h2 style="margin:0">Вход и регистрация</h2><p>С аккаунтом сделки, настройки и тариф будут одинаковыми на всех ваших устройствах.</p><button data-act="login" data-v="google">Продолжить с Google</button><button data-act="login" data-v="mail">Войти по электронной почте</button><small>Вход ещё не подключён. Сейчас всё хранится только на этом устройстве.</small></div>
  <h2>Ваши данные</h2><ul class="list">${[['Аккаунт', 'без регистрации'], ['Тариф', PLANS.find(p => p[0] === S.plan)[1], 'plans'], ['Биржа', S.ex ? S.ex + ', демо' : 'не выбрана', 'set'], ['Демо-счёт', `${usd(balance())}, закрыто сделок: ${n}`]].map(([k, v, to]) => `<li><div><small>${k}</small><b>${v}</b></div>${to ? `<button data-act="prof" data-v="${to}">Изменить</button>` : ''}</li>`).join('')}</ul>
  <h2>Демо-счёт</h2><p class="mut">Начальный баланс $10 000. Сброс удалит все сделки и уведомления, настройки останутся.</p><button data-act="reset">Начать демо-счёт заново</button>`;
}
function vProfile() {
  const t = S.prof || 'acc';
  return `<h1>Профиль</h1>${seg('prof', t, [['acc', 'Аккаунт'], ['plans', 'Тарифы'], ['set', 'Настройки']])}${{ acc: vAccount, plans: vPlans, set: vSettings }[t]()}`;
}
function vSettings() {
  const s = S.set, rl = s.rmode === 'usd' ? s.riskUsd : balance() * s.risk / 100, perm = APK ? APK.perm() : self.Notification ? Notification.permission : 'none';
  return `${hd('shield', 'Риск на сделку', 1)}${seg('rmode', s.rmode, [['pct', 'Процент депозита'], ['usd', 'Сумма в USDT']])}
  <div class="ctl">${s.rmode === 'usd' ? `<label>Убыток на сделку, USDT<input type="number" id="s-riskUsd" data-set="riskUsd" min="1" value="${s.riskUsd}"></label>` : `<label>Риск, %<input type="number" id="s-risk" data-set="risk" min="0.1" max="10" step="0.1" value="${s.risk}"></label>`}</div>
  <p class="mut">Если сработает стоп, потеря составит ${s.rmode === 'usd' ? num(rl, 2) + ' USDT в каждой сделке' : usd(rl)}, это ${num(rl / balance() * 100, 2)} R. 1 R равен 1% депозита. Для каждого сигнала приложение само считает сумму сделки по расстоянию до стопа. Комиссия биржи сюда не входит: у каждой биржи и у каждого счёта она своя.</p>
  ${hd('star', 'Стратегии и выход')}<p>В торговле: ${picked().map(no).join(', ') || 'ничего не выбрано'}.</p><button data-act="rate" style="margin-bottom:16px">Выбрать из рейтинга</button><div class="ctl"><label>Как фиксировать прибыль<select id="s-exit" data-set="exit">${opts([['v1', 'Две цели: 25% и 75%'], ['v2', 'Три цели: 25%, 25% и 50%']], s.exit)}</select></label></div>
  ${hd('auto', 'Автоматическая торговля')}${S.plan === 'auto' ? `<ul class="list"><li><label for="s-auto" style="font-size:16px;color:inherit">Открывать позиции без моего участия</label><input type="checkbox" id="s-auto" data-set="auto" ${s.auto ? 'checked' : ''}></li></ul><div class="ctl" style="margin-top:12px"><label>Сделок одновременно, не больше<input type="number" id="s-max" data-set="max" min="1" max="20" value="${s.max}"></label></div>` : '<div class="note">Доступна на автоматическом тарифе. <button data-act="go" data-v="plans">Посмотреть тарифы</button></div>'}
  ${hd('bank', 'Биржа')}<div class="grid">${EX.map(([n, t]) => `<div class="box"><div class="row n"><div><h3>${n}</h3><small>${t}</small></div><button data-act="ex" data-v="${n}">${S.ex === n ? 'Выбрана' : 'Подключить'}</button></div></div>`).join('')}</div>
  ${hd('bell', 'Уведомления')}<p class="mut">${perm === 'granted' ? 'Разрешены на этом устройстве.' : perm === 'denied' ? 'Запрещены в настройках браузера.' : 'Пока показываются только внутри приложения.'} Когда приложение полностью закрыто, они не приходят: для этого нужен сервер.</p>${perm === 'default' ? '<button data-act="perm">Разрешить уведомления</button>' : ''}
  <ul class="list">${Object.entries(NOTIF).map(([k, n]) => `<li><label for="n-${k}" style="font-size:16px;color:inherit">${n}</label><input type="checkbox" id="n-${k}" data-notif="${k}" ${S.notif[k] ? 'checked' : ''}></li>`).join('')}</ul>
  ${APK ? '' : `${hd('phone', 'Установить на телефон')}<div class="grid"><div class="box"><h3>Android: файлом</h3><p>Скачайте файл, откройте его и разрешите установку, если телефон спросит.</p><a class="btn go" href="volna.apk" download="AlphaTake.apk">Скачать файл</a></div><div class="box"><h3>Android: через браузер</h3><p>${installer ? 'Нажмите кнопку и подтвердите установку.' : 'В меню Chrome (три точки) выберите «Установить приложение».'}</p>${installer ? '<button class="go" data-act="install">Установить</button>' : ''}</div><div class="box"><h3>iPhone</h3><p>В Safari нажмите «Поделиться», затем «На экран Домой».</p></div></div>`}`;
}

/* ---------- окна ---------- */
function wave(s) {               // схема сигнала: пятёрка волн и уровни
  const W = Math.min(520, innerWidth - 32), H = 250, t = tg(s), px = s.test ? s.px : price, ys = [...s.five.map(p => p[1]), s.stop, s.entry, ...t, px], lo = Math.min(...ys), hi = Math.max(...ys);
  const y = v => 14 + (hi - v) / (hi - lo) * (H - 28), t0 = s.five[0][0], t1 = s.five.at(-1)[0], x = v => 14 + (v - t0) / (t1 - t0) * (W * .52), pts = s.five.map(p => [x(p[0]), y(p[1])]), up = s.dir === 'long' ? 1 : -1;
  let lab = [[s.entry, 'Вход', 'var(--mut)'], [s.stop, 'Стоп', 'var(--dn)'], ...t.map((v, i) => [v, 'Цель ' + (i + 1), 'var(--up)'])].map(l => [...l, y(l[0])]).sort((a, b) => a[3] - b[3]); lab.forEach((l, i) => { l[4] = Math.max(l[3], i ? lab[i - 1][4] + 16 : 0); });
  return `<div class="ch" style="padding:0"><svg viewBox="0 0 ${W} ${H}" style="height:${H}px" role="img" aria-label="Волны сигнала и уровни">${lab.map(l => `<line x1="14" x2="${W - 118}" y1="${l[3]}" y2="${l[3]}" stroke="${l[2]}" stroke-dasharray="5 4"/><text x="${W - 112}" y="${l[4] + 4}">${l[1]}: ${num(l[0], 0)}</text>`).join('')}
  <polyline points="${pts.map(p => p.join()).join(' ')} ${W * .52 + 60},${y(px)}" fill="none" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round"/>${pts.slice(1).map((p, i) => `<text x="${p[0]}" y="${p[1] + ((i % 2 ? 1 : -1) * up > 0 ? 17 : -8)}" text-anchor="middle">${i + 1}</text>`).join('')}<circle cx="${W * .52 + 60}" cy="${y(px)}" r="5" fill="var(--brand)" stroke="var(--bg)" stroke-width="2"/></svg></div>`;
}
function show(html) { sheet = document.activeElement; $('#card').innerHTML = html; $('#sheet').hidden = false; $('#card').focus(); }
function shut() { if ($('#sheet').hidden) return; $('#sheet').hidden = true; if (sheet && sheet.isConnected) sheet.focus(); }
function sigSheet(s) {
  const c = chance(s), o = ordered(s), use = c === 'market' ? { ...s, entry: price } : s, z = M.size(use, S.set, balance()), can = !o && c !== 'late';
  show(`<div class="row"><h2 style="margin:0" class="${s.dir === 'long' ? 'up' : 'dn'}">${DIR[s.dir]} ETH</h2><button data-act="shut">Закрыть</button></div><p class="mut">${c === 'market' ? 'Вход сразу по текущей цене.' : c === 'limit' ? 'Ордер сработает, когда цена дойдёт до входа.' : 'Цена ушла от входа, открывать поздно.'}</p>${wave(s)}${levels(use, tg(s))}
  ${can ? `<h2>Расчёт позиции</h2><div class="scroll"><table><tbody>${[['Сумма сделки', usd(z.notional)], ['Количество', num(z.qty, 4) + ' ETH'], ['На стопе', '<span class="dn">−' + usd(z.loss) + ' (' + num(z.r, 2) + ' R)</span>'], ['На всех целях', '<span class="up">+' + usd(z.win) + ' (' + num(z.win / z.unit, 2) + ' R)</span>']].map(r => `<tr><td>${r[0]}</td><td><b>${r[1]}</b></td></tr>`).join('')}</tbody></table></div><p class="mut"><small>Без комиссии биржи: у каждой биржи и у каждого счёта она своя.</small></p>${z.error ? `<div class="note warn" style="margin-top:12px">${z.error} <button data-act="go" data-v="profile">Изменить риск</button></div>` : ''}
  <button class="go wide" style="margin-top:16px" data-act="buy" data-v="${esc(s.key)}" ${z.error ? 'disabled' : ''}>Открыть позицию на демо-счёте</button>` : o ? '<p style="margin-top:16px">Этот сигнал уже есть в ваших сделках.</p>' : ''}`);
}
/* ---------- разбор закрытой сделки ---------- */
function dealSheet(i) {
  const { l, eq, dep, me } = deals, row = l[i], s = row && row[3]; if (!s) return;
  const a = S.a, k = me ? 1 : a.risk, gap = Math.abs(s.entry - s.stop), d = M.sign(s), before = i ? eq[i - 1] : dep, after = eq[i];
  const base = me || a.comp ? before : dep, loss = me ? M.risked(s) : base * a.risk / 100, qty = me ? s.qty : loss / gap, inR = me ? M.inR(s, loss) : a.risk;
  const t = me ? s.targets : tg(s), ev = me ? [] : M.story(s, S.set.exit), set = me ? (s.ids || []).map(id => { const j = id.indexOf(':'); return (D.setups[id.slice(0, j)] || []).find(x => x.key === id.slice(j + 1)); }).find(Boolean) : s;
  if (me) {                      // время каждой цели демо-счёт не хранит, только их число
    const sh = M.SHARES[s.exit] || M.SHARES.v1; let left = 1;
    for (let n = 0; n < s.next; n++) { ev.push({ kind: 'target', i: n, t: 0, px: t[n], part: sh[n], r: sh[n] * (t[n] - s.entry) * d / gap }); left -= sh[n]; }
    if (left > 1e-6) ev.push({ kind: s.why, i: -1, t: s.closedAt, px: s.why === 'hand' ? 0 : s.stopNow, part: left, r: M.inR(s, s.pnl) / inR - ev.reduce((x, e) => x + e.r, 0) }); else ev.at(-1).t = s.closedAt;
  }
  const entered = me ? s.opened : s.entered, end = ev.length ? ev.at(-1).t : row[0], won = new Set(ev.filter(e => e.kind === 'target').map(e => e.i)), fee = !me && a.fees ? 2 * M.FEE * s.entry * qty : 0;
  dealNow = { id: (me ? 'me' : S.set.strat) + s.key + entered, s, t, ev, entered, end, five: set ? set.five : [], test: !!s.test, from: set && set.five.length ? Math.min(set.five[0][0], entered) : entered };
  const li = (n, sub, p = '') => `<li><div><b>${n}</b><small>${sub}</small></div>${p}</li>`, pct = x => num(x * 100, 0) + '%', NAME = { stop: 'Сработал стоп-лосс', be: 'Закрыта в безубыток', hand: 'Закрыта вручную' };
  const lv = (n, v, c, sub) => `<div><dt>${n}</dt><dd class="${c}">${num(v)}</dd><small>${sub}</small></div>`;
  show(`<div class="row n"><div><h2 style="margin:0" class="${s.dir === 'long' ? 'up' : 'dn'}">${DIR[s.dir]} ETH</h2><small>${me ? 'Демо-счёт' : no(S.set.strat)}, ${when(entered)} – ${when(end)}</small></div><button data-act="shut">Закрыть</button></div>
  <div class="row n sumup" style="margin:14px 0"><b class="${cls(row[1])}">${R(row[1])}</b><small>${sg(after - before, usd)}<br>${ev.length ? won.size ? 'Взято целей: ' + won.size + ' из ' + t.length : 'Целей не достигла' : ''}</small></div>
  <div class="cdl deal" id="c-deal"><p class="mut">${s.test ? 'Пробная сделка: цену двигали вы, графика биржи для неё нет.' : 'Загружаем график…'}</p></div>
  <dl class="lv">${lv('Вход', s.entry, '', when(entered))}${lv('Стоп-лосс', s.stop, 'dn', num(gap / s.entry * 100, 2) + '% от входа')}${lv('Безубыток после', s.be, '', s.atBe ? 'стоп перенесён' : 'не дошла')}${t.map((v, n) => lv('Цель ' + (n + 1), v, 'up', R((v - s.entry) * d / gap * inR) + (won.has(n) ? ', взята' : ', не взята'))).join('')}</dl>
  <h2>Как шла сделка</h2><ul class="list">${li('Вход по ' + num(s.entry), when(entered))}${s.atBe ? li('Стоп перенесён на вход', 'Когда цена прошла ' + num(s.be)) : ''}${ev.map(e => li(e.kind === 'target' ? `Цель ${e.i + 1} взята: ${num(e.px)}` : NAME[e.kind] + (e.px ? ': ' + num(e.px) : ''), (e.t ? when(e.t) + ', закрыто ' : 'Закрыто ') + pct(e.part) + ' позиции', pill(e.r * inR))).join('')}</ul>
  <h2>Расчёт позиции</h2><div class="scroll"><table><tbody>${[['Депозит до сделки', usd(before)], ['Риск на стопе', usd(loss) + ' (' + num(inR, 2) + ' R)'], ['Количество', num(qty, 4) + ' ETH'], ['Сумма сделки', usd(qty * s.entry)], ...(fee ? [['Комиссия примерно', '−' + usd(fee)]] : []), ['Результат', `<span class="${cls(after - before)}">${sg(after - before, usd)}</span>`], ['Депозит после сделки', usd(after)]].map(r => `<tr><td>${r[0]}</td><td><b>${r[1]}</b></td></tr>`).join('')}</tbody></table></div>
  ${!me && row[0] - end > 6e4 ? `<p class="mut" style="margin-top:12px"><small>В таблице у этой сделки стоит ${when(row[0])}: до этого времени сайт следил за ценой для других целей.</small></p>` : ''}<p class="mut" style="margin-top:12px"><small>${me ? '' : 'Расчёт по прошлому сигналу. '}${fee ? '' : 'Без комиссии биржи.'}</small></p>`);
  $('#card').scrollTop = 0; dealCandles();
}
const dealK = new Map();
async function dealCandles() {
  const x = dealNow; if (!x || x.test) return; let k = dealK.get(x.id);
  if (!k) {
    const span = (x.end - x.from) / 6e4, [bar, len] = [['1m', 1], ['3m', 3], ['5m', 5], ['15m', 15], ['30m', 30], ['1H', 60], ['2H', 120], ['4H', 240]].find(b => span / b[1] <= 76) || ['1D', 1440];
    try { const j = await get(`${OKX}history-candles?instId=ETH-USDT&bar=${bar}&limit=${Math.min(100, Math.ceil(span / len) + 20)}&after=${Math.ceil(x.end + 10 * len * 6e4)}`); k = j.data.map(c => c.slice(0, 5).map(Number)).reverse(); if (k.length < 5) throw Error('candles'); dealK.set(x.id, k); } catch { k = null; }
  }
  const box = $('#c-deal'); if (!box || dealNow !== x || $('#sheet').hidden) return;
  if (k) dealChart(box, x, k); else box.innerHTML = '<p class="mut">График не загрузился. Проверьте интернет.</p><button data-act="dealretry">Загрузить ещё раз</button>';
}
function dealChart(box, x, k) {  // свечи, волны, зоны риска и прибыли, вход и выходы
  const { s, t, ev } = x, W = box.clientWidth, H = 340, P = 72, got = ev.filter(e => e.kind === 'target').length, hit = t.slice(0, Math.max(1, got)), all = [...k.flatMap(c => [c[2], c[3]]), s.entry, s.stop, ...hit], hi = Math.max(...all), lo = Math.min(...all), B = H - 46, len = k[1][0] - k[0][0];
  const Y = v => 20 + (hi - v) / (hi - lo) * (B - 20), w = (W - P) / k.length, X = i => w * (i + .5), at = v => X(Math.max(0, Math.min(k.length - 1, Math.floor((v - k[0][0]) / len)))), bw = Math.max(1.6, w * .64), x0 = at(x.entered), x1 = Math.max(x0 + 4, at(x.end)), up = s.dir === 'long' ? 1 : -1, far = Y(hit.at(-1)), e = Y(s.entry), st = Y(s.stop);
  const lab = [[s.entry, 'Вход', '--ink'], [s.stop, 'Стоп', '--dn'], ...hit.map((v, i) => [v, 'Цель ' + (i + 1), '--up'])].map(l => [...l, Y(l[0])]).sort((a, b) => a[3] - b[3]); lab.forEach((l, i) => { l[4] = Math.max(l[3], i ? lab[i - 1][4] + 34 : 14); });
  for (let i = lab.length - 1, m = B + 4; i >= 0; i--, m -= 34) lab[i][4] = Math.min(lab[i][4], m);
  const out = ev.filter(v => v.t && v.px);
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Свечи сделки: вход ${num(s.entry)}, стоп ${num(s.stop)}"><rect x="${x0}" width="${x1 - x0}" y="${Math.min(e, far)}" height="${Math.abs(far - e)}" fill="var(--up)" opacity=".13"/><rect x="${x0}" width="${x1 - x0}" y="${Math.min(e, st)}" height="${Math.abs(st - e)}" fill="var(--dn)" opacity=".16"/>
  ${lab.map(l => `<line x1="0" x2="${W - P + 2}" y1="${l[3]}" y2="${l[3]}" stroke="var(${l[2]})" stroke-dasharray="4 5" opacity=".6"/><text x="${W - P + 8}" y="${l[4] - 2}" fill="var(${l[2]})">${l[1]}</text><text x="${W - P + 8}" y="${l[4] + 13}" fill="var(${l[2]})">${num(l[0])}</text>`).join('')}
  ${k.map((c, i) => { const g = c[4] >= c[1] ? '--up' : '--dn', y = Y(Math.max(c[1], c[4])); return `<g fill="var(${g})"><rect x="${X(i) - .5}" y="${Y(c[2])}" width="1" height="${Math.max(1, Y(c[3]) - Y(c[2]))}"/><rect x="${X(i) - bw / 2}" y="${y}" width="${bw}" height="${Math.max(1.2, Y(Math.min(c[1], c[4])) - y)}"/></g>`; }).join('')}
  ${x.five.length > 1 ? `<polyline points="${x.five.map(p => at(p[0]) + ',' + Y(p[1])).join(' ')}" fill="none" stroke="var(--ink)" stroke-width="1.4" opacity=".75"/>${x.five.slice(1).map((p, i) => `<text x="${Math.max(5, at(p[0]))}" y="${Y(p[1]) + ((i % 2 ? 1 : -1) * up > 0 ? 16 : -7)}" text-anchor="middle" fill="var(--ink)">${i + 1}</text>`).join('')}` : ''}
  <circle cx="${x0}" cy="${e}" r="6" fill="var(--ink)" stroke="var(--bg)" stroke-width="2"/>${out.map(v => `<circle cx="${at(v.t)}" cy="${Y(v.px)}" r="6" fill="var(${v.kind === 'target' ? '--up' : v.kind === 'stop' ? '--dn' : '--mut'})" stroke="var(--bg)" stroke-width="2"/>`).join('')}
  <text x="0" y="${H - 24}" fill="var(--mut)">${when(k[0][0])}</text><text x="${W - P}" y="${H - 24}" text-anchor="end" fill="var(--mut)">${when(k.at(-1)[0])}</text><text x="0" y="${H - 5}" fill="var(--mut)" style="font-weight:400">Белая точка: вход, остальные: выходы</text></svg>`;
}
function testSignal() {
  const e = price * .998, st = e * .99, L = (e - st) / .382, t = Date.now(), h = 36e5, at = f => st + L * f;
  return { key: 'test-' + t, dir: 'long', st: 'potential', entry: e, stop: st, targets: [e + L, e + L * 1.618, e + L * 2.618], be: at(1), seen: t, px: price, test: true, hits: [], atBe: false, five: [[t - 9 * h, st], [t - 7 * h, at(.35)], [t - 6 * h, at(.18)], [t - 4 * h, at(.78)], [t - 3 * h, at(.55)], [t - 2 * h, at(1)]] };
}

/* ---------- графики ---------- */
function plot(box, pts, fmt, band) {
  if (!box || pts.length < 2) return; const W = box.clientWidth - 24, H = 240, L = 64, B = 24, T = 10, x0 = pts[0].x, x1 = pts.at(-1).x, all = band ? pts.flatMap(p => [p.lo, p.hi]) : pts.map(p => p.y);
  let lo = Math.min(...all), hi = Math.max(...all); const pad = (hi - lo) * .08 || 1; lo -= pad; hi += pad;
  const X = v => L + (v - x0) / (x1 - x0) * (W - L - 12), Y = v => T + (hi - v) / (hi - lo) * (H - T - B), line = pts.map(p => X(p.x) + ',' + Y(p.y)).join(' ');
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="График">${[0, 1, 2, 3].map(i => { const v = lo + (hi - lo) * (i + .5) / 4; return `<line x1="${L}" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${num(v, 0)}</text>`; }).join('')}
  <text x="${L}" y="${H - 4}">${fmt(x0)}</text><text x="${W}" y="${H - 4}" text-anchor="end">${fmt(x1)}</text>${band ? `<polygon points="${pts.map(p => X(p.x) + ',' + Y(p.hi)).join(' ')} ${[...pts].reverse().map(p => X(p.x) + ',' + Y(p.lo)).join(' ')}" fill="var(--act)" opacity=".16"/>` : ''}
  ${band ? "" : `<polygon points="${X(x0)},${H - B} ${line} ${X(x1)},${H - B}" fill="var(--act)" opacity=".14"/>`}<polyline points="${line}" fill="none" stroke="var(--act)" stroke-width="2" stroke-linejoin="round"/><g class="cur" visibility="hidden"><line y1="${T}" y2="${H - B}" stroke="var(--mut)"/><circle r="5" fill="var(--act)" stroke="var(--bg)" stroke-width="2"/></g></svg><div class="tip" hidden></div>`;
  hover(box, e => { const i = pts.reduce((b, p, k) => Math.abs(X(p.x) - e) < Math.abs(X(pts[b].x) - e) ? k : b, 0), p = pts[i], g = $('.cur', box); g.setAttribute('visibility', 'visible'); g.firstChild.setAttribute('x1', X(p.x)); g.firstChild.setAttribute('x2', X(p.x)); g.lastChild.setAttribute('cx', X(p.x)); g.lastChild.setAttribute('cy', Y(p.y)); return [X(p.x), band ? `${fmt(p.x)}: ${usd(p.lo, 0)} – ${usd(p.hi, 0)}, средний ${usd(p.mid, 0)}` : `${p.t}: ${usd(p.y)}`]; });
}
function growth(box, pts) {      // рост депозита на главной: рисуется один раз при открытии или смене стратегии
  if (!box || pts.length < 2) return; const W = box.clientWidth, H = 210, T = 26, B = 26, E = 10, x0 = pts[0].x, x1 = pts.at(-1).x, ys = pts.map(p => p.y), lo = Math.min(...ys), hi = Math.max(...ys), z = pts.at(-1), id = homeSel + z.x;
  const X = v => E + (v - x0) / (x1 - x0) * (W - 2 * E), Y = v => T + (hi - v) / (hi - lo || 1) * (H - T - B - 10), d = 'M' + pts.map(p => X(p.x).toFixed(1) + ' ' + Y(p.y).toFixed(1)).join('L'), c = z.y >= 1000 ? '--up' : '--dn', peak = pts.reduce((a, p) => p.y > a.y ? p : a), px = X(peak.x);
  box.classList.toggle('draw', homeDrawn !== id); homeDrawn = id;
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="height:${H}px;color:var(${c})" role="img" aria-label="Рост депозита с $1 000 до ${usd(z.y, 0)}"><defs><linearGradient id="gr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".42"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
  <path class="fill" d="${d}L${X(x1)} ${H - B}L${X(x0)} ${H - B}Z" fill="url(#gr)"/><line x1="${E}" x2="${W - E}" y1="${Y(1000)}" y2="${Y(1000)}" stroke="var(--mut)" stroke-dasharray="3 6" opacity=".7"/>
  <path class="ln" pathLength="1" d="${d}" fill="none" stroke="currentColor" stroke-width="9" opacity=".16" stroke-linejoin="round" stroke-linecap="round"/><path class="ln" pathLength="1" d="${d}" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
  <g class="end"><text x="${Math.max(24, Math.min(W - 24, px))}" y="${Y(peak.y) - 11}" text-anchor="middle" style="fill:var(--ink);font-weight:600">${usd(peak.y, 0)}</text><circle cx="${X(z.x)}" cy="${Y(z.y)}" r="10" fill="currentColor" opacity=".25"/><circle cx="${X(z.x)}" cy="${Y(z.y)}" r="5" fill="currentColor" stroke="var(--card)" stroke-width="2"/></g>
  <text x="${E}" y="${H - 5}">${day(x0)}</text><text x="${W - E}" y="${H - 5}" text-anchor="end">${day(x1)}</text><g class="cur" visibility="hidden"><line y1="${T}" y2="${H - B}" stroke="var(--mut)"/><circle r="5" fill="var(--ink)"/></g></svg><div class="tip" hidden></div>`;
  hover(box, e => { const p = pts.reduce((a, q) => Math.abs(X(q.x) - e) < Math.abs(X(a.x) - e) ? q : a), g = $('.cur', box); g.setAttribute('visibility', 'visible'); g.firstChild.setAttribute('x1', X(p.x)); g.firstChild.setAttribute('x2', X(p.x)); g.lastChild.setAttribute('cx', X(p.x)); g.lastChild.setAttribute('cy', Y(p.y)); return [X(p.x), `${p.t}: ${usd(p.y)}`]; });
}
function hover(box, f) {
  const svg = $('svg', box), tip = $('.tip', box); svg.onpointermove = svg.onpointerdown = e => { const [x, t] = f(e.clientX - svg.getBoundingClientRect().left); tip.hidden = false; tip.textContent = t; tip.style.left = Math.max(4, Math.min(box.clientWidth - tip.offsetWidth - 4, x + 12 - tip.offsetWidth / 2)) + 'px'; tip.style.top = '-14px'; };
  svg.onpointerleave = () => { tip.hidden = true; const g = $('.cur', box); if (g) g.setAttribute('visibility', 'hidden'); };
}
function bars(box, l) {
  if (!box) return; const W = box.clientWidth - 24, H = 240, L = 44, B = 24, m = Math.max(0, ...l.map(d => d[1])), n = Math.min(0, ...l.map(d => d[1])), k = (H - B - 34) / (m - n || 1), Y = v => 18 + (m - v) * k, w = (W - L) / l.length, bw = Math.min(24, w - 2), ev = Math.ceil(l.length / (W / 60));
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Результат по дням в R">${[m, 0, n].filter((v, i, a) => a.indexOf(v) === i).map(v => `<line x1="${L}" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${num(v, 1)}</text>`).join('')}${l.map((d, i) => { const c = L + w * (i + .5), h = Math.max(1, Math.abs(d[1]) * k); return `<rect x="${c - bw / 2}" y="${d[1] >= 0 ? Y(0) - h : Y(0)}" width="${bw}" height="${h}" rx="3" fill="var(${d[1] >= 0 ? '--up' : '--dn'})"/>${i % ev ? '' : `<text x="${c}" y="${H - 4}" text-anchor="middle">${d[0]}</text>`}`; }).join('')}</svg><div class="tip" hidden></div>`;
  hover(box, e => { const i = Math.max(0, Math.min(l.length - 1, Math.floor((e - L) / w))); return [L + w * (i + .5), l[i][0] + ': ' + R(l[i][1])]; });
}
function charts() {
  if (tab() === 'home' && homeData) { trade(); return growth($('#c-home'), homeData); }
  if (tab() !== 'stats' || !chartData) return; plot($('#c-eq'), chartData.eq, day); bars($('#c-day'), chartData.days);
  if (chartData.fc) plot($('#c-fc'), chartData.fc.points.map(p => ({ x: p.day, y: p.mid, ...p })), d => num(d, 0) + '-й день', true);
}

/* ---------- отрисовка и действия ---------- */
function paint(soft) {
  if (!ready) return; const t = tab(), f = document.activeElement;
  if (soft && f && $('#main').contains(f) && /INPUT|SELECT/.test(f.tagName)) return;
  $('#nav').innerHTML = TABS.map(([k, n]) => `<a href="#${k}" ${k === t ? 'aria-current="page"' : ''}>${svg(k)}${n}</a>`).join('');
  const id = f && f.id, act = f && f.dataset && f.dataset.act, v = f && f.dataset && f.dataset.v;
  $('#main').innerHTML = { home: vHome, signals: vSignals, trades: vTrades, stats: vStats, profile: vProfile }[t]();
  $('#dot').hidden = !S.unread; charts();
  const again = id && id !== 'main' && document.getElementById(id) || act && [...document.querySelectorAll('#main [data-act]')].find(e => e.dataset.act === act && e.dataset.v === v); if (again) again.focus({ preventScroll: true });
}
const ACT = {
  menu: () => { homeOpen = !homeOpen; if (homeOpen) setTimeout(() => { const m = $('#top10'); if (m) m.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 30); },
  pickhome: v => { homeSel = v; homeOpen = false; setTimeout(() => { const g = $('.grow'); if (g) g.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 30); },
  shut, go: v => { shut(); if (v === 'plans' || v === 'profile') { S.prof = v === 'plans' ? 'plans' : 'set'; v = 'profile'; } location.hash = v; scrollTo(0, 0); }, prof: v => { S.prof = v; if (location.hash === '#plans') history.replaceState(null, '', '#profile'); scrollTo(0, 0); },
  login: v => show(`<div class="row"><h2 style="margin:0">${v === 'google' ? 'Вход через Google' : 'Вход по почте'}</h2><button data-act="shut">Закрыть</button></div><p>Вход ещё не подключён, для него нужен сервер. Задуман такой путь:</p><ol>${(v === 'google' ? ['Нажать «Продолжить с Google»', 'Выбрать свой аккаунт в окне Google', 'Вернуться в приложение уже с аккаунтом'] : ['Ввести адрес почты', 'Получить письмо с кодом из шести цифр', 'Ввести код и войти, пароль придумывать не нужно']).map(x => `<li>${x}</li>`).join('')}</ol><p class="mut">Демо-сделки с этого устройства перенесутся в аккаунт.</p>`), sig: v => { S.sig = v; }, view: v => { S.a.view = v; }, per: v => { S.a.per = v; }, rper: v => { S.a.rper = v; }, rate: () => { S.sig = 'rate'; location.hash = 'signals'; }, days: v => { S.a.days = +v; }, rmode: v => { S.set.rmode = v; },
  sigopen: v => { const s = signals().find(x => x.key === v); if (s) sigSheet(s); },
  deal: v => { dealSheet(+v); return false; }, dealretry: () => { dealCandles(); return false; },
  buy: v => { const s = signals().find(x => x.key === v), e = s ? place(s) : 'Сигнал уже не действует.'; if (e) return toast(e); shut(); location.hash = 'trades'; },
  test: () => { const s = testSignal(); S.tests = [s]; note('signal', `Пробный сигнал: лонг ETH от ${num(s.entry)}`); auto(); },
  exit: v => { const o = S.orders.find(x => x.id === v); if (!o) return; if (o.st === 'pending') { o.st = 'cancelled'; o.closedAt = Date.now(); note('cancel', `${DIR[o.dir]} ETH: ордер снят вручную`); } else { M.close(o, pxOf(o), Date.now(), 'hand'); events(o, ['done']); } },
  plan: v => { S.plan = v; if (v !== 'auto') S.set.auto = false; note('app', `Включён тариф «${PLANS.find(p => p[0] === v)[1]}»`); },
  copy: v => { if (APK) { APK.copy(v); return toast('Код скопирован'); } navigator.clipboard.writeText(v).then(() => toast('Код скопирован'), () => toast('Скопировать не вышло, код: ' + v)); },
  perm: () => { if (APK) return APK.ask(); Notification.requestPermission().then(() => paint(), () => {}); }, install: () => { installer.prompt(); installer = null; },
  ex: v => { const dex = EX.find(e => e[0] === v)[1].startsWith('Де'); show(`<div class="row"><h2 style="margin:0">${esc(v)}</h2><button data-act="shut">Закрыть</button></div><p>Настоящее подключение ещё не сделано. Задуман такой путь:</p><ol>${(dex ? ['Нажать «Подключить кошелёк»', 'Подписать в кошельке разрешение только на торговлю', 'Проверить счёт и включить сигналы'] : ['Войти через биржу, если она это поддерживает', 'Если нет, создать на бирже API-ключ с правом торговли и без права вывода', 'Проверить счёт и включить сигналы']).map(x => `<li>${x}</li>`).join('')}</ol><div class="note warn">Не вводите и никому не присылайте ключи от биржи. Поля для них появятся только вместе с защищённым сервером.</div><button class="go wide" data-act="exset" data-v="${esc(v)}">Выбрать ${esc(v)} для демо-счёта</button>`); },
  exset: v => { S.ex = v; shut(); toast(v + ' выбрана для демо-счёта'); },
  reset: () => show('<h2 style="margin-top:0">Начать заново?</h2><p>Все демо-сделки и уведомления удалятся, баланс снова станет $10 000.</p><div class="row"><button data-act="shut">Оставить</button><button class="go" data-act="wipe">Удалить и начать</button></div>'),
  wipe: () => { S.orders = []; S.feed = []; S.tests = []; S.unread = 0; S.start = 10000; shut(); toast('Демо-счёт обновлён'); },
  feed: () => { S.unread = 0; show(`<div class="row"><h2 style="margin:0">Уведомления</h2><button data-act="shut">Закрыть</button></div><ul class="list">${S.feed.map(f => `<li><div>${esc(f.text)}<small>${when(f.t)}</small></div></li>`).join('') || '<li>Пока пусто.</li>'}</ul>`); }
};
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (!b || !ready) return; if (ACT[b.dataset.act](b.dataset.v) === false) return; save(); paint(); });
document.addEventListener('toggle', e => { if (e.target.id === 'deals' && e.target.isConnected) dealsOpen = e.target.open; }, true);
const closeMenu = () => { if (homeOpen) { homeOpen = false; paint(); } };
document.addEventListener('click', e => { if (homeOpen && !e.target.closest('.drop') && document.contains(e.target)) closeMenu(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { shut(); closeMenu(); } });
document.addEventListener('change', e => {
  const t = e.target, d = t.dataset; if (!ready) return;
  const val = t.type === 'checkbox' ? t.checked : t.type === 'number' ? Math.min(+t.max || 1e9, Math.max(+t.min || 0, +t.value || 0)) : t.value;
  if (d.pick) {
    if (val) S.set.picks[d.pick] = 1; else delete S.set.picks[d.pick];
    auto(); fresh();
  } else if (d.notif) S.notif[d.notif] = val; else if (d.a) S.a[d.a] = val; else if (d.set) { S.set[d.set] = val; if (d.set === 'strat') fresh(); if (d.set === 'auto') auto(); } else if (!d.slide) return;
  save(); paint();
});
document.addEventListener('input', e => { const id = e.target.dataset.slide; if (!id) return; const o = S.orders.find(x => x.id === id), was = o.st + o.left + o.atBe; slide(o, +e.target.value); const l = document.getElementById('sp-' + id); if (l) l.textContent = num(o.simPx); if (was !== o.st + o.left + o.atBe) paint(); });
addEventListener('hashchange', () => { homeOpen = false; paint(); scrollTo(0, 0); });
self.volnaPerm = () => paint();
document.addEventListener('visibilitychange', () => { if (APK && ready && !document.hidden && tab() === 'profile') paint(); });
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; paint(true); });
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { charts(); if (!$('#sheet').hidden && $('#c-deal')) dealCandles(); }, 150); });
if ('serviceWorker' in navigator) try {   // вышла новая версия: сразу после запуска перезагрузиться, позже — когда приложение свернут
  const t0 = Date.now(); let had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!had) { had = true; return; } const go = () => { try { sessionStorage.removeItem('intro'); } catch {} location.reload(); }; if (Date.now() - t0 < 15000 && $('#sheet').hidden) go(); else document.addEventListener('visibilitychange', () => { if (document.hidden) go(); }, { once: true }); });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); })).catch(() => {});
} catch {}

(async () => {
  try { D = await get('data/snapshot.json'); } catch { $('#main').innerHTML = '<h1>Не удалось загрузить сигналы</h1><p>Проверьте интернет и откройте приложение ещё раз.</p>'; return; }
  price = D.price; if (!M.STRATEGIES.some(s => s.k === S.set.strat)) S.set.strat = 's1';
  try { price = +(await get(OKX + 'ticker?instId=ETH-USDT')).data[0].last; live = true; } catch {}
  ready = true; paint(); await catchUp(); await quote(); fresh();
  setInterval(() => { if (!document.hidden) quote(); }, 5000); setInterval(() => { if (!document.hidden) fresh(); }, 120000);
  document.addEventListener('visibilitychange', async () => { if (!document.hidden) { await catchUp(); quote(); fresh(); } });
})();
}
