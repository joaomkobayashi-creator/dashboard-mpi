/* =====================================================================
   MPI · Dashboard de Vendas — interface
   Lê o modelo gerado por MPIPipeline e desenha as abas (SVG próprio, sem bibliotecas).
===================================================================== */
(function (root) {
  'use strict';

  /* ------------------------------------------------------------------
     Formatação
  ------------------------------------------------------------------ */
  const NF0 = new Intl.NumberFormat('pt-BR');
  const NF1 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const NF2 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const int = v => NF0.format(Math.round(v || 0));
  const one = v => NF1.format(v || 0);
  const brl = v => 'R$ ' + NF2.format(v || 0);
  const brl0 = v => 'R$ ' + NF0.format(Math.round(v || 0));
  const brlx = v => { v = +v || 0; return v > 0 && v < 10 ? brl(v) : brl0(v); };   // gasto pequeno com centavos
  const pct = v => NF1.format(v || 0) + '%';
  const rf = v => NF2.format(v || 0);
  const dv = (a, b) => (b > 0 ? a / b : 0);
  const clamp01 = x => Math.max(0, Math.min(1, x));
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const isISO = x => /^\d{4}-\d{2}-\d{2}$/.test(x);
  const ddmm = iso => (isISO(iso) ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : iso);
  const $ = id => document.getElementById(id);
  const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  const COL = { grn: '#23c286', grn2: '#5fe3b0', gold: '#e8b64a', gold2: '#f6d582', meta: '#5b9dff', goog: '#f4a93b', bad: '#f2637e', violet: '#a78bfa', warn: '#f0a93b' };

  /* ------------------------------------------------------------------
     Datas
  ------------------------------------------------------------------ */
  const pad2 = n => (n < 10 ? '0' : '') + n;
  const utc = iso => { const p = iso.split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]); };
  const addDays = (iso, n) => new Date(utc(iso) + n * 86400000).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 86400000);
  const todayISO = () => { const d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); };
  const weekday = iso => new Date(utc(iso)).getUTCDay();
  const inR = (d, r) => d >= r[0] && d <= r[1];
  const monthLabel = iso => MONTHS[+iso.slice(5, 7) - 1] + ' ' + iso.slice(0, 4);
  const monthShort = mo => MONTHS[+mo.slice(5, 7) - 1].slice(0, 3) + '/' + mo.slice(2, 4);
  const daysInMonth = iso => new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7), 0)).getUTCDate();

  /* ------------------------------------------------------------------
     Estado
  ------------------------------------------------------------------ */
  const ST = {
    // CA07 = conta CA07 da Meta (aba própria); OB7 = order bump, upsell e downsell dela. Ficam fora de META, GOOG e OB.
    model: null, META: null, GOOG: null, OB: [], CA07: null, OB7: [], C7: { tab: '', erro: '' }, minDate: '', maxDate: '',
    period: 'tudo', custom: null, tab: 'geral',
    tree: { meta: { sort: { k: 'rev', rev: false }, exp: {}, init: false }, google: { sort: { k: 'rev', rev: false }, exp: {}, init: false } },
    micro: { sel: { c: null, s: null, a: null }, exp: {} },
    v2: { sel: { c: null, s: null, a: null }, ch: 'geral', lm: 'roas', sort: { 0: { k: 'spend', rev: false }, 1: { k: 'spend', rev: false }, 2: { k: 'spend', rev: false } } },
    v2c7: { sel: { c: null, s: null, a: null }, ch: 'ca07', lm: 'roas', sort: { 0: { k: 'spend', rev: false }, 1: { k: 'spend', rev: false }, 2: { k: 'spend', rev: false } } },
    histWeeks: 8,
    cri: { ch: 'geral', sort: { k: 'spend', rev: false }, hsort: { k: 'hook', rev: false }, minImp: 1000 },
    // aba VSL: VSL escolhida ('all' = todas), ordenação e mínimo de plays do ranking de criativos
    vsl: { sel: 'all', sort: { k: 'cr', rev: false }, minPlays: 300 },
    VSL: null
  };
  const SEM = 'SEM_RASTREIO';
  const pretty = x => (x === SEM ? '— sem rastreio —' : x);
  const PRESETS = [['hoje', 'Hoje'], ['ontem', 'Ontem'], ['mes', 'Este mês'], ['7d', '7 dias'], ['30d', '30 dias'], ['90d', '90 dias'], ['tudo', 'Tudo']];
  const TABS = [
    ['geral', 'Visão Geral', ''], ['consolidado', 'Consolidado', '📊'], ['meta', 'Meta Ads', 'dot:' + COL.meta], ['ca07', 'CA07', 'dot:' + COL.violet], ['google', 'Google / YouTube', 'dot:' + COL.goog],
    ['v2', 'Otimização V2', '⚡'], ['v2c7', 'Otimização V2 · CA07', '⚡'], ['criativos', 'Criativos', '🎬'], ['vsl', 'VSL', '🎥'], ['micro', 'Otimização Micro', '🔬'], ['ciclo', 'Ciclo do Mês', '📉'], ['historico', 'Histórico', '📅']
  ];
  const METS = ['spend', 'spendRaw', 'impr', 'clicks', 'lpv', 'checkout', 'sales', 'rev', 'gross'];
  const INVEST_GOAL = 250000;
  const OB_LABEL = { combo3: 'Combo 3 em 1', exterior: 'Investimentos no Exterior', cripto: 'Criptomoedas', planilhas: 'Planilhas complementares MPI', lastro: 'Lastro · upsell', lastro_ds: 'Lastro · downsell' };
  const OB_KEYS = ['combo3', 'exterior', 'cripto', 'planilhas', 'lastro', 'lastro_ds'];
  const isUp = k => k === 'lastro' || k === 'lastro_ds';
  const isDs = k => k === 'lastro_ds';
  const BUMPS = OB_KEYS.filter(k => !isUp(k)), UPS = OB_KEYS.filter(isUp);

  function prepSource(src, channel) {
    src = src || {};
    const names = src.names || [];
    return {
      dateMin: src.dateMin || '', dateMax: src.dateMax || '', totals: src.totals || {},
      daily: (src.daily || []).slice(),
      // hook rate: imv só conta nas linhas com reprodução de 3 s; anúncio sem vídeo (K = 0) não puxa a média para baixo
      grain: (src.grain || []).map(g => ({
        date: g.d, campaign: names[g.c] || '', adset: names[g.s] || '', ad: names[g.a] || '',
        spend: +g.sp || 0, spendRaw: +g.spr || 0, impr: +g.im || 0, clicks: +g.ck || 0, lpv: +g.lp || 0,
        checkout: +g.chk || 0, sales: +g.vn || 0, rev: +g.rv || 0, gross: +g.gr || 0, vv: +g.vv || 0, imv: +g.vv > 0 ? +g.imv || 0 : 0,
        // up/ds = vendas do upsell e do downsell (Lastro) atribuídas pela UTM; upRev = faturamento líquido delas; obRev = order bump da linha
        up: +g.up || 0, ds: +g.ds || 0, upRev: +g.ur || 0, obRev: +g.or || 0, channel
      }))
    };
  }
  // snapshot gravado antes de existir o valor do upsell por linha (só as contagens): nº de upsells/downsells × preço médio do dia
  function fillUpRev() {
    if ([ST.META, ST.GOOG].some(S => S.grain.some(g => g.upRev))) return;
    const avg = {};
    ST.OB.forEach(x => { if (!isUp(x.k) || !(x.s > 0)) return; const k = x.d + '|' + x.src + '|' + (isDs(x.k) ? 'ds' : 'up'), o = avg[k] || (avg[k] = { s: 0, r: 0 }); o.s += x.s; o.r += x.r; });
    const per = (d, src, cat) => { const o = avg[d + '|' + src + '|' + cat]; return o ? o.r / o.s : 0; };
    [[ST.META, 'm'], [ST.GOOG, 'g']].forEach(p => p[0].grain.forEach(g => { if (g.up || g.ds) g.upRev = g.up * per(g.date, p[1], 'up') + g.ds * per(g.date, p[1], 'ds'); }));
  }
  // snapshot gravado antes de existir o order bump por linha: reparte o order bump de cada dia pelas vendas MPI do dia, no mesmo canal
  function fillObRev() {
    if ([ST.META, ST.GOOG].some(S => S.grain.some(g => g.obRev))) return;
    const ob = {}, vn = {}, SRC = [[ST.META, 'm'], [ST.GOOG, 'g']];
    ST.OB.forEach(x => { if (!isUp(x.k)) ob[x.d + '|' + x.src] = (ob[x.d + '|' + x.src] || 0) + x.r; });
    SRC.forEach(p => p[0].grain.forEach(g => { const k = g.date + '|' + p[1]; vn[k] = (vn[k] || 0) + g.sales; }));
    SRC.forEach(p => p[0].grain.forEach(g => { const k = g.date + '|' + p[1]; if (g.sales > 0 && ob[k]) g.obRev = g.sales * ob[k] / vn[k]; }));
  }
  function setModel(model) {
    ST.model = model;
    ST.META = prepSource(model.meta, 'meta');
    ST.GOOG = prepSource(model.google, 'google');
    ST.OB = ((model.ob && model.ob.daily) || []).slice();
    const c7 = model.ca07 || {};
    ST.CA07 = prepSource(c7, 'ca07');
    ST.OB7 = ((c7.ob && c7.ob.daily) || []).slice();
    ST.C7 = { tab: c7.tab || 'MPI | META | CA07', erro: c7.erro || '' };
    fillUpRev(); fillObRev();
    ST.VSL = prepVsl(model.vsl);                        // VSL (vturb): conector no claude.ai, API de Analytics no site
    ST.upStart = upStart(); ST.dsStart = dsStart();     // 1º dia de cada oferta (base do Tx Up e do Tx DS)
    const ds = [];
    [ST.META, ST.GOOG, ST.CA07].forEach(S => S.daily.forEach(d => { if (isISO(d.date)) ds.push(d.date); }));
    ds.sort();
    ST.minDate = ds[0] || ''; ST.maxDate = ds[ds.length - 1] || '';
    if (ST.custom) ST.custom = [ST.custom[0] < ST.minDate ? ST.minDate : ST.custom[0], ST.custom[1] > ST.maxDate ? ST.maxDate : ST.custom[1]];
  }

  /* ------------------------------------------------------------------
     Período
  ------------------------------------------------------------------ */
  function endRef() { const t = todayISO(); return ST.maxDate && ST.maxDate > t ? ST.maxDate : t; }
  function rangeOf(k) {
    if (k === 'custom' && ST.custom) return ST.custom;
    if (k === 'tudo') return [ST.minDate, ST.maxDate];
    const e = endRef();
    if (k === 'hoje') return [e, e];
    if (k === 'ontem') { const y = addDays(e, -1); return [y, y]; }
    if (k === 'mes') return [e.slice(0, 7) + '-01', e];
    if (k === '7d') return [addDays(e, -6), e];
    if (k === '30d') return [addDays(e, -29), e];
    if (k === '90d') return [addDays(e, -89), e];
    return [ST.minDate, ST.maxDate];
  }
  const curRange = () => rangeOf(ST.period);
  function prevOf(r) { if (!isISO(r[0]) || !isISO(r[1])) return r; const len = daysBetween(r[0], r[1]) + 1, e = addDays(r[0], -1); return [addDays(e, -(len - 1)), e]; }

  /* ------------------------------------------------------------------
     Agregações
  ------------------------------------------------------------------ */
  function sumDaily(S, r) { const o = {}; METS.forEach(k => { o[k] = 0; }); S.daily.forEach(d => { if (inR(d.date, r)) METS.forEach(k => { o[k] += d[k] || 0; }); }); return o; }
  const daysIn = (S, r) => S.daily.filter(d => isISO(d.date) && inR(d.date, r)).sort((a, b) => a.date.localeCompare(b.date));
  function median(xs) { const a = xs.filter(x => x != null && isFinite(x)).sort((x, y) => x - y); if (!a.length) return 0; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; }
  function cacCls(v, med) { if (v == null || !isFinite(v) || v <= 0 || med <= 0) return 'c-n'; const q = v / med; return q <= 0.85 ? 'c-g' : (q <= 1.3 ? 'c-a' : 'c-r'); }
  function roasCls(v) { if (v == null || !isFinite(v) || v <= 0) return 'r-n'; return v >= 1 ? 'r-g' : (v >= 0.8 ? 'r-a' : 'r-r'); }
  const pillR = v => '<span class="pill ' + roasCls(v) + '">' + rf(v) + '</span>';
  const pillC = (v, med) => '<span class="pill ' + cacCls(v, med) + '">' + brl0(v) + '</span>';
  function trend(cur, prev, higherBetter) {
    if (prev == null || !isFinite(prev) || prev === 0 || !isFinite(cur)) return '';
    const ch = (cur - prev) / Math.abs(prev) * 100;
    if (Math.abs(ch) < 0.1) return '';
    const up = ch > 0, good = higherBetter ? up : !up;
    return '<span class="trend ' + (good ? 'up' : 'down') + '">' + (up ? '▲' : '▼') + ' ' + one(Math.abs(ch)) + '%</span>';
  }
  function combineDaily(r) {
    const m = {};
    [ST.META, ST.GOOG].forEach(S => S.daily.forEach(d => {
      if (!isISO(d.date) || !inR(d.date, r)) return;
      const o = m[d.date] || (m[d.date] = { date: d.date, spend: 0, spendRaw: 0, sales: 0, rev: 0, impr: 0, clicks: 0, lpv: 0, checkout: 0, spendLp: 0 });
      ['spend', 'spendRaw', 'sales', 'rev', 'impr', 'clicks', 'lpv', 'checkout'].forEach(k => { o[k] += d[k] || 0; });
      if (S === ST.META) o.spendLp += d.spend || 0;   // gasto de quem mede LPV e checkout (só a Meta), base do Custo/LP e Custo/CHK
    }));
    return Object.keys(m).sort().map(k => m[k]);
  }
  // order bump + upsell + downsell no período; src: 'm' | 'g' | null (ambos) · list = ST.OB7 para a CA07
  function obAgg(r, src, list) {
    const o = { sales: 0, rev: 0, by: {}, byDay: {}, byCat: {}, obS: 0, obR: 0, upS: 0, upR: 0, dsS: 0, dsR: 0 };
    (list || ST.OB).forEach(x => {
      if (!isISO(x.d) || !inR(x.d, r) || (src && x.src !== src)) return;
      o.sales += x.s; o.rev += x.r;
      const b = o.by[x.k] || (o.by[x.k] = { s: 0, r: 0 }); b.s += x.s; b.r += x.r;
      const bd = o.byDay[x.d] || (o.byDay[x.d] = { s: 0, r: 0 }); bd.s += x.s; bd.r += x.r;
      const c = o.byCat[x.d] || (o.byCat[x.d] = { obS: 0, obR: 0, upS: 0, upR: 0, dsS: 0, dsR: 0 });
      if (isUp(x.k)) { o.upS += x.s; o.upR += x.r; c.upS += x.s; c.upR += x.r; } else { o.obS += x.s; o.obR += x.r; c.obS += x.s; c.obR += x.r; }
      if (isDs(x.k)) { o.dsS += x.s; o.dsR += x.r; c.dsS += x.s; c.dsR += x.r; }
    });
    return o;
  }
  const obDayRev = ob => { const m = {}; Object.keys(ob.byDay).forEach(d => { m[d] = ob.byDay[d].r || 0; }); return m; };
  // faturamento extra de uma linha: order bump + upsell + downsell, todos com o valor real da linha (atribuídos pela UTM)
  const extraOf = n => (n.obRev || 0) + (n.upRev || 0);
  function firstDate(pred) { let f = null; ST.OB.forEach(x => { if (pred(x.k) && isISO(x.d) && (!f || x.d < f)) f = x.d; }); return f; }
  const upStart = () => firstDate(isUp);
  const dsStart = () => firstDate(isDs);
  const scopeSources = scope => (scope === 'm' ? [ST.META] : scope === 'g' ? [ST.GOOG] : scope === 'c7' ? [ST.CA07] : [ST.META, ST.GOOG]);
  // vendas MPI que já podiam ver o upsell (desde o 1º dia da oferta)
  function upBaseOf(scope, r) {
    const f = upStart(); if (!f || !r) return null;
    const a = r[0] && r[0] > f ? r[0] : f, b = r[1]; if (b && a > b) return 0;
    return scopeSources(scope).reduce((t, S) => t + sumDaily(S, [a, b]).sales, 0);
  }
  // quem recusou o upsell desde que o downsell existe = vendas MPI − upsell
  function refusedOf(scope, r) {
    const f = dsStart(); if (!f || !r) return null;
    const a = r[0] && r[0] > f ? r[0] : f, b = r[1]; if (b && a > b) return 0;
    const mpi = scopeSources(scope).reduce((t, S) => t + sumDaily(S, [a, b]).sales, 0);
    let up = 0; (scope === 'c7' ? ST.OB7 : ST.OB).forEach(x => { if (x.k === 'lastro' && isISO(x.d) && x.d >= a && x.d <= b && (!scope || x.src === scope)) up += x.s; });
    return Math.max(0, mpi - up);
  }

  /* ------------------------------------------------------------------
     Tooltip e utilidades de gráfico
  ------------------------------------------------------------------ */
  let TIP = null;
  function tip(html, x, y) {
    if (!TIP) { TIP = document.createElement('div'); TIP.className = 'tip'; TIP.hidden = true; document.body.appendChild(TIP); }
    TIP.innerHTML = html; TIP.hidden = false;
    const w = TIP.offsetWidth, h = TIP.offsetHeight;
    let nx = x + 14, ny = y + 14;
    if (nx + w > innerWidth - 8) nx = x - w - 14;
    if (ny + h > innerHeight - 8) ny = y - h - 14;
    TIP.style.left = Math.max(6, nx) + 'px'; TIP.style.top = Math.max(6, ny) + 'px';
  }
  const untip = () => { if (TIP) TIP.hidden = true; };
  const tr = (label, color, value) => '<div class="r"><span style="color:' + color + '">' + label + '</span><b>' + value + '</b></div>';
  function xticks(n) { if (!n) return []; if (n === 1) return [0]; const step = Math.max(1, Math.round(n / 7)), t = []; for (let i = 0; i < n; i += step) t.push(i); if (t[t.length - 1] !== n - 1) t.push(n - 1); return t; }
  const f1 = x => x.toFixed(1);
  function gridLines(W, pl, pr, pt, ph, leftFmt, rightFmt) {
    let s = '';
    [0, 0.5, 1].forEach(f => {
      const y = pt + ph * (1 - f);
      s += '<line class="gl" x1="' + pl + '" y1="' + y + '" x2="' + (W - pr) + '" y2="' + y + '"/>';
      if (leftFmt) s += '<text class="ax" x="' + (pl - 4) + '" y="' + (y + 3) + '" text-anchor="end">' + leftFmt(f) + '</text>';
      if (rightFmt) s += '<text class="axr" x="' + (W - pr + 4) + '" y="' + (y + 3) + '" text-anchor="start">' + rightFmt(f) + '</text>';
    });
    return s;
  }
  function hitBands(n, pl, gw, pt, ph) { let s = ''; for (let i = 0; i < n; i++) s += '<rect class="hit" data-i="' + i + '" x="' + f1(pl + gw * i) + '" y="' + pt + '" width="' + f1(gw) + '" height="' + ph + '" fill="transparent" pointer-events="all"/>'; return s; }
  function bindHits(host, items, fmt) {
    if (!host) return;
    host.querySelectorAll('.hit').forEach(r => {
      r.addEventListener('mousemove', e => { const it = items[+r.getAttribute('data-i')]; if (it) tip(fmt(it), e.clientX, e.clientY); });
      r.addEventListener('mouseleave', untip);
    });
  }
  const pathOf = pts => 'M' + pts.map(p => f1(p[0]) + ' ' + f1(p[1])).join(' L');
  const legendHTML = (items, extra) => '<div class="clegend">' + items.map(i => '<span><span class="' + (i.line ? 'ln' : 'dot') + '" style="background:' + i.c + '"></span>' + i.t + '</span>').join('') + (extra || '') + '</div>';

  /* ------------------------------------------------------------------
     Componentes: KPIs, funil, gráficos diários
  ------------------------------------------------------------------ */
  const SRC = {
    meta: { key: 'meta', pfx: 'm', label: 'Meta Ads', taxed: true, hasCheckout: true, mid: 'Conjunto',
      stages: [
        { k: 'impr', l: 'Impressões', cost: 'CPM', cf: a => dv(a.spend, a.impr) * 1000, rate: 'CTR', rfn: a => dv(a.clicks, a.impr) },
        { k: 'clicks', l: 'Cliques', cost: 'CPC', cf: a => dv(a.spend, a.clicks), rate: 'Connect', rfn: a => dv(a.lpv, a.clicks) },
        { k: 'lpv', l: 'View LP', cost: 'Custo/LPV', cf: a => dv(a.spend, a.lpv), rate: 'Checkout', rfn: a => dv(a.checkout, a.lpv) },
        { k: 'checkout', l: 'Checkouts', cost: 'Custo/Chk', cf: a => dv(a.spend, a.checkout), rate: 'Compra', rfn: a => dv(a.sales, a.checkout) },
        { k: 'sales', l: 'Vendas', cost: 'CAC', cf: a => dv(a.spend, a.sales) }] },
    google: { key: 'google', pfx: 'g', label: 'Google / YouTube', taxed: false, hasCheckout: false, mid: 'Grupo',
      stages: [
        { k: 'impr', l: 'Impressões', cost: 'CPM', cf: a => dv(a.spend, a.impr) * 1000, rate: 'CTR', rfn: a => dv(a.clicks, a.impr) },
        { k: 'clicks', l: 'Cliques', cost: 'CPC', cf: a => dv(a.spend, a.clicks), rate: 'Conversão', rfn: a => dv(a.sales, a.clicks) },
        { k: 'sales', l: 'Vendas', cost: 'CAC', cf: a => dv(a.spend, a.sales) }] }
  };
  const srcData = cfg => (cfg.key === 'meta' ? ST.META : ST.GOOG);
  // a CA07 gastou e nenhuma venda chegou com a UTM das campanhas dela: rastreio a conferir (aviso no topo das duas abas da CA07)
  function c7Untracked() {
    let sp = 0, vn = 0, chk = 0; ((ST.CA07 && ST.CA07.daily) || []).forEach(d => { sp += d.spend || 0; vn += d.sales || 0; chk += d.checkout || 0; });
    return sp > 0 && vn === 0 ? { sp, chk } : null;
  }
  const subRow = (k, x, t) => '<div class="sr"><span class="k">' + k + '</span><span class="x">' + x + (t || '') + '</span></div>';
  const kcard = (cls, label, val, subs) => '<div class="kc' + (cls ? ' ' + cls : '') + '"><div class="main"><div class="l">' + label + '</div><div class="v">' + val + '</div></div><div class="subs">' + subs + '</div></div>';

  function goalData() {
    if (!ST.maxDate) return null;
    const md = ST.maxDate, mStart = md.slice(0, 7) + '-01', mDays = daysInMonth(md), dayN = +md.slice(8, 10);
    let inv = 0; [ST.META, ST.GOOG].forEach(S => S.daily.forEach(d => { if (isISO(d.date) && inR(d.date, [mStart, md])) inv += d.spendRaw || 0; }));
    const goal = INVEST_GOAL, falta = Math.max(0, goal - inv), p = dv(inv, goal), dr = mDays - dayN;
    const pace = dayN > 0 ? inv / dayN : 0, target = goal * (dayN / mDays);
    return { mDays, dayN, inv, goal, falta, pct: p, dr, perDay: dr > 0 ? falta / dr : falta, pace, proj: pace * mDays, target, ahead: inv - target, done: inv >= goal, onTrack: inv >= target };
  }
  function goalStrip() {
    const g = goalData(); if (!g) return '';
    const good = g.done || g.onTrack, col = good ? COL.grn : COL.warn;
    return '<div class="hgoal"><div class="t"><span>🎯 Meta do mês <b>' + brl0(g.goal) + '</b> <small>Meta+Google</small></span>' +
      '<span class="' + (good ? 'pos' : 'neg') + '">' + (g.done ? '✓ batida' : brl0(g.perDay) + '/dia · ' + g.dr + 'd') + '</span></div>' +
      '<div class="bar"><span style="width:' + (clamp01(g.pct) * 100).toFixed(1) + '%;background:' + col + '"></span></div>' +
      '<div class="s">Investido <b>' + brl0(g.inv) + '</b> · ' + NF0.format(g.pct * 100) + '% · falta ' + brl0(g.falta) + '</div></div>';
  }
  function kpiColumn(cfg, a, p, ob) {
    const roas = dv(a.rev, a.spend), cac = dv(a.spend, a.sales), ticket = dv(a.rev, a.sales);
    const fatTot = a.rev + ob.rev, roasAll = dv(fatTot, a.spend);
    const taxa = cfg.hasCheckout ? dv(a.sales, a.checkout) : dv(a.sales, a.clicks);
    const ptaxa = cfg.hasCheckout ? dv(p.sales, p.checkout) : dv(p.sales, p.clicks);
    const lucro = fatTot - a.spend;
    let h = '<div class="hero"><div class="l">Investimento' + (cfg.taxed ? ' com imposto' : '') + '</div><div class="v">' + brl(a.spend) + '</div>' +
      '<div class="f"><span>Gerenciador <b>' + brl0(a.spendRaw) + '</b></span><span>' + (cfg.taxed ? 'imposto <b>+13,85%</b>' : 'sem imposto') + '</span></div>' + goalStrip() + '</div>';
    h += kcard('hl', 'Faturamento', brl0(a.rev),
      subRow('Lucro c/ OB+Up', '<span class="' + (lucro >= 0 ? 'pos' : 'neg') + '">' + brl0(lucro) + '</span>') +
      subRow('Ticket médio', a.sales ? brl(ticket) : '—', trend(ticket, dv(p.rev, p.sales), true)));
    h += kcard('gold', 'Faturamento Total', brl0(fatTot),
      subRow('Só MPI', brl0(a.rev)) +
      subRow('Order bump', '<b style="color:var(--gold2)">' + brl0(ob.obR) + '</b>') +
      subRow('Upsell', '<b style="color:var(--gold2)">' + brl0(ob.upR) + '</b>') +
      subRow('ROAS c/ OB', '<b>' + rf(dv(a.rev + ob.obR, a.spend)) + '</b>') +
      subRow('ROAS c/ OB + Up', '<b>' + rf(roasAll) + '</b>'));
    h += kcard('hl', 'Vendas', int(a.sales),
      subRow('CAC', a.sales ? brl(cac) : '—', trend(cac, dv(p.spend, p.sales), false)) +
      subRow(cfg.hasCheckout ? 'Checkout → venda' : 'Clique → venda', pct(taxa * 100), trend(taxa, ptaxa, true)));
    const bw = clamp01(roas / 1.5) * 100, bc = roas >= 1 ? COL.grn : roas >= 0.8 ? COL.gold : COL.bad;
    h += kcard('gold', 'ROAS' + (cfg.taxed ? ' c/ imposto' : ''), rf(roas),
      subRow('Retorno por R$ 1', 'R$ ' + rf(roas), trend(roas, dv(p.rev, p.spend), true)) +
      subRow('até o break-even (1,00)', roas >= 1 ? '✓ lucro' : pct(roas * 100) + ' do ponto de equilíbrio') +
      '<div class="mbar"><span style="width:' + bw.toFixed(0) + '%;background:' + bc + '"></span></div>');
    return h;
  }
  function funnelHTML(cfg, a, p) {
    const st = cfg.stages, five = st.length === 5;
    const W = five ? [100, 85, 70, 54, 40] : [100, 66, 41];
    const C = five ? ['#5fe3b0', '#3fd6a3', '#23c286', '#18ac78', '#e8b64a'] : ['#5fe3b0', '#23c286', '#e8b64a'];
    let h = '<div class="fun">';
    st.forEach((s, i) => {
      const cost = s.cf(a), pc = s.cf(p);
      let rate = '';
      if (s.rate) { const rt = s.rfn(a), prt = s.rfn(p); rate = '<div class="x">' + pct(rt * 100) + '</div><div>' + s.rate + ' ' + trend(rt, prt, true) + '</div>'; }
      h += '<div class="fst"><div class="fside r"><div class="x">' + brl(cost) + '</div><div>' + s.cost + ' ' + trend(cost, pc, false) + '</div></div>' +
        '<div class="fbw"><div class="fb" style="width:' + W[i] + '%;background:linear-gradient(180deg,' + C[i] + ',rgba(0,0,0,.12))"><span class="n">' + int(a[s.k] || 0) + '</span><span class="t">' + s.l + '</span></div></div>' +
        '<div class="fside">' + rate + '</div></div>';
      if (i < st.length - 1) h += '<div class="farr">↓</div>';
    });
    return h + '</div>';
  }
  function chartSales(host, days) {
    const W = 560, H = 200, pl = 32, pr = 34, pt = 12, pb = 22, pw = W - pl - pr, ph = H - pt - pb, base = pt + ph;
    const maxV = Math.max(1, ...days.map(d => d.sales || 0)), maxR = Math.max(1, ...days.map(d => d.rev || 0));
    const n = days.length || 1, gw = pw / n, bw = Math.max(2, Math.min(14, gw * 0.5));
    let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Vendas e faturamento por dia">' + gridLines(W, pl, pr, pt, ph, f => Math.round(maxV * f), null);
    days.forEach((d, i) => { const xc = pl + gw * i + gw / 2, vh = ph * dv(d.sales, maxV); if (d.sales > 0) s += '<rect x="' + f1(xc - bw / 2) + '" y="' + f1(base - vh) + '" width="' + f1(bw) + '" height="' + f1(vh) + '" rx="1.5" fill="rgba(35,194,134,.55)"/>'; });
    const pts = days.map((d, i) => [pl + gw * i + gw / 2, base - ph * dv(d.rev, maxR)]);
    if (pts.length > 1) s += '<path d="' + pathOf(pts) + '" fill="none" stroke="' + COL.gold + '" stroke-width="2"/>';
    xticks(days.length).forEach(i => { s += '<text class="ax" x="' + f1(pl + gw * i + gw / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + ddmm(days[i].date) + '</text>'; });
    s += hitBands(days.length, pl, gw, pt, ph) + '</svg>';
    host.innerHTML = '<div class="chart">' + s + '</div>' + legendHTML([{ c: 'rgba(35,194,134,.6)', t: 'Vendas' }, { c: COL.gold, t: 'Faturamento', line: 1 }]);
    bindHits(host, days, d => '<div class="d">' + ddmm(d.date) + '</div>' + tr('Vendas', COL.grn2, int(d.sales)) + tr('Faturamento', COL.gold2, brl0(d.rev)) +
      '<div class="s">CAC ' + (d.sales ? brl(dv(d.spend, d.sales)) : '—') + ' · ROAS ' + rf(dv(d.rev, d.spend)) + '</div>');
  }
  function chartSpendRoas(host, days) {
    const W = 560, H = 200, pl = 34, pr = 30, pt = 12, pb = 22, pw = W - pl - pr, ph = H - pt - pb, base = pt + ph;
    const maxS = Math.max(1, ...days.map(d => d.spend || 0)), ro = days.map(d => dv(d.rev, d.spend)), maxR = Math.max(1, ...ro);
    const n = days.length || 1, gw = pw / n, bw = Math.max(2, Math.min(15, gw * 0.55));
    let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Investimento e ROAS por dia">' + gridLines(W, pl, pr, pt, ph, f => Math.round(maxS * f), f => one(maxR * f));
    const yb = base - ph * clamp01(1 / maxR); s += '<line class="be" x1="' + pl + '" y1="' + f1(yb) + '" x2="' + (W - pr) + '" y2="' + f1(yb) + '"/>';
    days.forEach((d, i) => { const xc = pl + gw * i + gw / 2, h = ph * dv(d.spend, maxS); if (d.spend > 0) s += '<rect x="' + f1(xc - bw / 2) + '" y="' + f1(base - h) + '" width="' + f1(bw) + '" height="' + f1(h) + '" rx="1.5" fill="rgba(91,157,255,.32)"/>'; });
    const pts = []; days.forEach((d, i) => { if (d.spend > 0) pts.push([pl + gw * i + gw / 2, base - ph * clamp01(ro[i] / maxR)]); });
    if (pts.length > 1) s += '<path d="' + pathOf(pts) + '" fill="none" stroke="' + COL.gold + '" stroke-width="2"/>';
    pts.forEach(p => { s += '<circle cx="' + f1(p[0]) + '" cy="' + f1(p[1]) + '" r="2.4" fill="' + COL.gold + '"/>'; });
    xticks(days.length).forEach(i => { s += '<text class="ax" x="' + f1(pl + gw * i + gw / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + ddmm(days[i].date) + '</text>'; });
    s += hitBands(days.length, pl, gw, pt, ph) + '</svg>';
    host.innerHTML = '<div class="chart">' + s + '</div>' + legendHTML([{ c: 'rgba(91,157,255,.6)', t: 'Investimento' }, { c: COL.gold, t: 'ROAS', line: 1 }], '<span style="color:var(--muted2)">tracejado = break-even</span>');
    bindHits(host, days, d => '<div class="d">' + ddmm(d.date) + '</div>' + tr('Investimento', COL.meta, brlx(d.spend)) + tr('ROAS', COL.gold2, rf(dv(d.rev, d.spend))) +
      '<div class="s">Vendas ' + int(d.sales) + ' · Fat. ' + brl0(d.rev) + '</div>');
  }
  // barras de investimento e faturamento lado a lado + linha de ROAS (Micro e V2)
  // opts.roasAll (Otimização V2): a linha é o ROAS c/OB+Up = (faturamento + order bump + upsell + downsell do dia) ÷ investimento;
  // as barras verdes continuam com o faturamento só do MPI
  function chartSpendRev(host, series, opts) {
    if (!series.length) { host.innerHTML = '<div class="empty">Sem dados no período pra este item.</div>'; return; }
    const all = !!(opts && opts.roasAll), rl = all ? 'ROAS c/OB+Up' : 'ROAS', roOf = b => dv(b.rev + (all ? b.extra || 0 : 0), b.spend);
    const W = 780, H = 250, pl = 48, pr = 44, pt = 14, pb = 28, pw = W - pl - pr, ph = H - pt - pb, base = pt + ph;
    const maxRS = Math.max(1, ...series.map(b => Math.max(b.spend, b.rev))), ro = series.map(roOf), maxRo = Math.max(1, ...ro);
    const n = series.length || 1, gw = pw / n, bw = Math.max(2, Math.min(16, gw * 0.34));
    let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Investimento, faturamento e ROAS">' + gridLines(W, pl, pr, pt, ph, f => brl0(maxRS * f), f => one(maxRo * f));
    const y1 = base - ph * clamp01(1 / maxRo); s += '<line class="be" x1="' + pl + '" y1="' + f1(y1) + '" x2="' + (W - pr) + '" y2="' + f1(y1) + '"/>';
    series.forEach((b, i) => {
      const xc = pl + gw * i + gw / 2, sh = ph * dv(b.spend, maxRS), rh = ph * dv(b.rev, maxRS);
      if (b.spend > 0) s += '<rect x="' + f1(xc - bw - 1) + '" y="' + f1(base - sh) + '" width="' + f1(bw) + '" height="' + f1(sh) + '" rx="1.5" fill="rgba(91,157,255,.55)"/>';
      if (b.rev > 0) s += '<rect x="' + f1(xc + 1) + '" y="' + f1(base - rh) + '" width="' + f1(bw) + '" height="' + f1(rh) + '" rx="1.5" fill="rgba(35,194,134,.6)"/>';
    });
    const pts = []; series.forEach((b, i) => { if (b.spend > 0) pts.push([pl + gw * i + gw / 2, base - ph * clamp01(ro[i] / maxRo)]); });
    if (pts.length > 1) s += '<path d="' + pathOf(pts) + '" fill="none" stroke="' + COL.gold + '" stroke-width="2.2"/>';
    pts.forEach(p => { s += '<circle cx="' + f1(p[0]) + '" cy="' + f1(p[1]) + '" r="2.6" fill="' + COL.gold + '"/>'; });
    xticks(series.length).forEach(i => { s += '<text class="ax" x="' + f1(pl + gw * i + gw / 2) + '" y="' + (H - 7) + '" text-anchor="middle">' + series[i].label + '</text>'; });
    s += hitBands(series.length, pl, gw, pt, ph) + '</svg>';
    host.innerHTML = '<div class="chart">' + s + '</div>' + legendHTML([{ c: 'rgba(91,157,255,.6)', t: 'Investimento' }, { c: 'rgba(35,194,134,.6)', t: all ? 'Faturamento (só MPI)' : 'Faturamento' }, { c: COL.gold, t: rl, line: 1 }], '<span style="color:var(--muted2)">tracejado = break-even</span>');
    bindHits(host, series, b => '<div class="d">' + b.label + '</div>' + tr('Investimento', COL.meta, brlx(b.spend)) + tr('Faturamento', COL.grn2, brl0(b.rev)) +
      (all ? tr('OB + upsell', COL.gold2, brl0(b.extra || 0)) + tr('ROAS c/OB+Up', COL.gold, rf(roOf(b))) : '') +
      '<div class="s">Vendas ' + int(b.sales) + ' · ROAS ' + (all ? 'só MPI ' : '') + rf(dv(b.rev, b.spend)) + '</div>');
  }

  /* ------------------------------------------------------------------
     Visão diária padronizada (14 colunas, igual em todas as abas)
  ------------------------------------------------------------------ */
  // custos = true acrescenta Custo/LP (depois do Connect) e Custo/CHK (depois da Conv. pág.); base = gasto da Meta (spendLp)
  // upds = true (Otimização V2) acrescenta Up e DS (depois de Vendas) e Tx Up e Tx DS (depois da Tx Compra)
  function dailyCells(r, ob, maxS, medCac, custos, upds) {
    const roas = dv(r.rev, r.spend), roasAll = dv(r.rev + (ob || 0), r.spend);
    const cac = r.sales > 0 && r.spend > 0 ? dv(r.spend, r.sales) : null, lucro = r.rev + (ob || 0) - r.spend;
    const a = 0.10 + 0.42 * clamp01(maxS > 0 ? r.spend / maxS : 0);
    return '<td><span class="heat" style="background:rgba(91,157,255,' + a.toFixed(3) + ')">' + brlx(r.spend) + '</span></td>' +
      '<td>' + brl0(r.rev) + '</td>' +
      '<td>' + (r.spend > 0 ? pillR(roas) : '—') + '</td>' +
      '<td>' + (r.spend > 0 ? pillR(roasAll) : '—') + '</td>' +
      '<td>' + int(r.sales) + '</td>' +
      (upds ? '<td>' + int(r.up || 0) + '</td><td>' + int(r.ds || 0) + '</td>' : '') +
      '<td>' + (cac != null ? pillC(cac, medCac) : '—') + '</td>' +
      '<td>' + ((r.impr || 0) > 0 ? brl0(dv(r.spend, r.impr) * 1000) : '—') + '</td>' +
      '<td>' + ((r.impr || 0) > 0 ? pct(dv(r.clicks, r.impr) * 100) : '—') + '</td>' +
      '<td>' + ((r.lpv || 0) > 0 && (r.clicks || 0) > 0 ? pct(dv(r.lpv, r.clicks) * 100) : '—') + '</td>' +
      (custos ? '<td>' + ((r.lpv || 0) > 0 && (r.spendLp || 0) > 0 ? brl(dv(r.spendLp, r.lpv)) : '—') + '</td>' : '') +
      '<td>' + ((r.clicks || 0) > 0 ? pct(dv(r.sales, r.clicks) * 100) : '—') + '</td>' +
      (custos ? '<td>' + ((r.checkout || 0) > 0 && (r.spendLp || 0) > 0 ? brl(dv(r.spendLp, r.checkout)) : '—') + '</td>' : '') +
      '<td>' + ((r.lpv || 0) > 0 ? pct(dv(r.checkout, r.lpv) * 100) : '—') + '</td>' +
      '<td>' + ((r.checkout || 0) > 0 ? pct(dv(r.sales, r.checkout) * 100) : '—') + '</td>' +
      (upds ? '<td>' + pctOr(txUpOf(r)) + '</td><td>' + pctOr(txDsOf(r)) + '</td>' : '') +
      '<td class="' + (lucro >= 0 ? 'pos' : 'neg') + '">' + brl0(lucro) + '</td>';
  }
  function dailyTable(host, rows, obByDay, opts) {
    if (!host) return;
    obByDay = obByDay || {};
    const custos = !!(opts && opts.custos), upds = !!(opts && opts.upds);
    rows = rows.slice().sort((a, b) => b.date.localeCompare(a.date));
    const maxS = Math.max(1, ...rows.map(r => r.spend || 0));
    const medCac = median(rows.map(r => (r.sales > 0 && r.spend > 0 ? r.spend / r.sales : null)).filter(x => x != null));
    const th = c => '<th title="' + esc(c[4]) + '">' + c[1] + '</th>';
    const head = '<thead><tr><th>Dia</th><th>Investimento</th><th>Faturamento</th><th>ROAS</th><th>ROAS c/OB+Up</th><th>Vendas</th>' + (upds ? th(COL_UP) + th(COL_DS) : '') + '<th>CAC</th><th>CPM</th><th>CTR</th><th>Connect</th>' +
      (custos ? '<th>Custo/LP</th>' : '') + '<th>Conv. pág.</th>' + (custos ? '<th>Custo/CHK</th>' : '') + '<th>Tx Chk</th><th>Tx Compra</th>' + (upds ? th(COL_TXUP) + th(COL_TXDS) : '') + '<th>Lucro c/ OB+Up</th></tr></thead>';
    let body = rows.map(r => '<tr><td>' + ddmm(r.date) + '</td>' + dailyCells(r, obByDay[r.date] || 0, maxS, medCac, custos, upds) + '</tr>').join('');
    if (!rows.length) body = '<tr><td colspan="' + (14 + (custos ? 2 : 0) + (upds ? 4 : 0)) + '" class="empty">Sem dados no período.</td></tr>';
    const t = Object.assign({ spend: 0, rev: 0, sales: 0, impr: 0, clicks: 0, lpv: 0, checkout: 0, spendLp: 0 }, UPS0()); let tob = 0;
    rows.forEach(r => { Object.keys(t).forEach(k => { t[k] += r[k] || 0; }); tob += obByDay[r.date] || 0; });
    host.innerHTML = head + '<tbody>' + body + '</tbody><tfoot><tr><td>Total</td>' + dailyCells(t, tob, 0, 0, custos, upds) + '</tr></tfoot>';
  }

  /* ------------------------------------------------------------------
     Order bump / upsell / downsell (cartão reutilizado nas abas)
  ------------------------------------------------------------------ */
  const otile = (big, l, v, s) => '<div class="ot' + (big ? ' big' : '') + '"><div class="l">' + l + '</div><div class="v">' + v + '</div><div class="s">' + s + '</div></div>';
  function obCard(statsEl, breakEl, ob, mpiSales, mpiRev, spend, r, scope, noTax) {
    const obS = ob.obS, obR = ob.obR, dsS = ob.dsS, dsR = ob.dsR, upS = ob.upS - dsS, upR = ob.upR - dsR;
    const pb = upBaseOf(scope, r), upBase = pb != null ? pb : mpiSales, pS = upStart();
    const rf0 = refusedOf(scope, r), dS = dsStart(), refused = rf0 != null ? rf0 : Math.max(0, upBase - upS);
    const roasBase = dv(mpiRev, spend), fatTot = mpiRev + ob.rev, roasAll = dv(fatTot, spend), roasOB = dv(mpiRev + obR, spend);
    statsEl.innerHTML =
      otile(false, 'Vendas Order Bump', int(obS), 'take rate <b>' + pct(dv(obS, mpiSales) * 100) + '</b> · de ' + int(mpiSales) + ' MPI') +
      otile(false, 'Vendas Upsell', int(upS), 'conv. <b>' + pct(dv(upS, upBase) * 100) + '</b> · de ' + int(upBase) + ' vendas MPI' + (pS && upBase !== mpiSales ? ' (desde ' + ddmm(pS) + ')' : '')) +
      otile(false, 'Vendas Downsell', int(dsS), 'conv. <b>' + pct(dv(dsS, refused) * 100) + '</b> · de ' + int(refused) + ' que recusaram o upsell' + (dS ? ' (desde ' + ddmm(dS) + ')' : '')) +
      otile(false, 'Faturamento extra', brl0(ob.rev), 'OB <b>' + brl0(obR) + '</b> · upsell <b>' + brl0(upR) + '</b> · downsell <b>' + brl0(dsR) + '</b>') +
      otile(true, 'Faturamento Total', brl0(fatTot), 'MPI + OB + upsell') +
      otile(true, 'ROAS c/ OB', rf(roasOB), 'só order bump') +
      otile(true, 'ROAS c/ OB + Up', rf(roasAll), roasAll >= 1 ? '✓ no lucro' : 'sobe de ' + rf(roasBase));
    const maxR = Math.max(1, ...OB_KEYS.map(k => (ob.by[k] ? ob.by[k].r : 0))), tot = ob.rev || 1;
    const row = k => {
      const b = ob.by[k] || { s: 0, r: 0 }, w = maxR > 0 ? Math.max(2, b.r / maxR * 100) : 0;
      return '<div class="obrow"><div class="top"><span class="nm">' + esc(OB_LABEL[k]) + '</span><span class="nums">' + int(b.s) + ' vendas · <b>' + brl0(b.r) + '</b> · ' + pct(dv(b.r, tot) * 100) + '</span></div><div class="track"><span style="width:' + w.toFixed(1) + '%"></span></div></div>';
    };
    const step = (l, v, s, cls) => '<div class="fstep' + (cls ? ' ' + cls : '') + '"><div class="l">' + l + '</div><div class="v">' + v + '</div><div class="s">' + s + '</div></div>';
    const arw = '<div class="arw">›</div>';
    const flow = '<div class="flow">' +
      step('Compraram o MPI', int(upBase), pS && upBase !== mpiSales ? 'desde ' + ddmm(pS) + ' (início do upsell)' : 'base do funil pós-compra') + arw +
      step('Aceitaram o upsell', int(upS), 'conv. <b>' + pct(dv(upS, upBase) * 100) + '</b> das vendas MPI', 'up') + arw +
      step('Recusaram o upsell', int(refused), dS ? 'desde ' + ddmm(dS) + ' (início do downsell)' : 'viram o downsell') + arw +
      step('Aceitaram o downsell', int(dsS), 'conv. <b>' + pct(dv(dsS, refused) * 100) + '</b> de quem recusou', 'ds') + arw +
      step('Pós-compra total', int(upS + dsS), '<b>' + pct(dv(upS + dsS, upBase) * 100) + '</b> das vendas MPI') + '</div>';
    breakEl.innerHTML = '<div class="grp">Funil pós-compra (upsell → downsell)</div>' + flow +
      '<div class="grp">Order bump (checkout)</div>' + BUMPS.map(row).join('') +
      '<div class="grp">Upsell e downsell (pós-compra)</div>' + UPS.map(row).join('') +
      '<div class="foot-note">Order bump = produto levado no checkout do MPI. Upsell = oferta pós-compra (Lastro). Downsell = o mesmo Lastro mais barato, para quem recusou o upsell. Com o MPI a R$ 92: upsell R$ 197 e downsell R$ 97. Com o MPI a R$ 147: upsell R$ 297 e downsell R$ 197 (o ticket sai da venda do MPI no mesmo anúncio e dia). Conversão do downsell = downsell ÷ (vendas MPI − upsell). Faturamento líquido. ROAS c/ OB = só order bump; ROAS c/ OB + Up = order bump + upsell + downsell, divididos pelo investimento' + (noTax ? '' : ' com imposto') + '.</div>';
  }

  /* ------------------------------------------------------------------
     Árvore Campanha › Conjunto › Anúncio (abas Meta e Google)
  ------------------------------------------------------------------ */
  const node = (name, full) => ({ name, full, spend: 0, impr: 0, clicks: 0, lpv: 0, checkout: 0, sales: 0, rev: 0, vv: 0, imv: 0, spendLp: 0, ...UPS0(), kids: {} });
  // spendLp = gasto de quem mede LPV e checkout (Meta); o Google não tem esses dados e fica fora do Custo/LP e do Custo/CHK
  const spendLpOf = r => (r.spendLp != null ? r.spendLp : r.channel === 'google' ? 0 : r.spend || 0);
  function add(n, r) { n.spend += r.spend || 0; n.impr += r.impr || 0; n.clicks += r.clicks || 0; n.lpv += r.lpv || 0; n.checkout += r.checkout || 0; n.sales += r.sales || 0; n.rev += r.rev || 0; n.vv += r.vv || 0; n.imv += r.imv || 0; n.spendLp += spendLpOf(r); addUps(n, r); }
  // order bump, upsell e downsell de um grupo de linhas, com as bases das conversões (mesma regra do funil pós-compra):
  // Tx Up = upsell ÷ vendas MPI desde o início do upsell · Tx DS = downsell ÷ (vendas MPI − upsell) desde o início do downsell
  function UPS0() { return { up: 0, ds: 0, upRev: 0, obRev: 0, upBase: 0, dsMpi: 0, dsUp: 0 }; }
  function addUps(n, r) {
    n.up += r.up || 0; n.ds += r.ds || 0; n.upRev += r.upRev || 0; n.obRev += r.obRev || 0;
    if (ST.upStart && r.date >= ST.upStart) n.upBase += r.sales || 0;
    if (ST.dsStart && r.date >= ST.dsStart) { n.dsMpi += r.sales || 0; n.dsUp += r.up || 0; }
  }
  const txUpOf = n => (n.upBase > 0 ? n.up / n.upBase * 100 : null);
  const txDsOf = n => { const rec = n.dsMpi - n.dsUp; return rec > 0 ? n.ds / rec * 100 : null; };
  const pctOr = v => (v != null ? pct(v) : '—');
  // nota das colunas Up, DS, Tx Up e Tx DS (Otimização V2 e Criativos)
  const upsNote = () => 'Up e DS = vendas do upsell e do downsell (Lastro), atribuídas pela UTM da venda, como as vendas do MPI. Tx Up = Up ÷ vendas' +
    (ST.upStart ? ' desde ' + ddmm(ST.upStart) + ' (início do upsell)' : '') + '. Tx DS = DS ÷ (vendas − Up)' + (ST.dsStart ? ' desde ' + ddmm(ST.dsStart) + ' (início do downsell)' : '') + '.' +
    ' ROAS c/OB (só order bump), ROAS c/OB+Up e Lucro c/ OB+Up usam o valor real do order bump, do upsell e do downsell de cada linha, atribuído pela UTM da venda.';
  function buildTree(rows) {
    const c = {};
    rows.forEach(r => {
      const cn = c[r.campaign] || (c[r.campaign] = node(pretty(r.campaign), r.campaign)); add(cn, r);
      const sn = cn.kids[r.adset] || (cn.kids[r.adset] = node(pretty(r.adset), r.adset)); add(sn, r);
      const an = sn.kids[r.ad] || (sn.kids[r.ad] = node(pretty(r.ad), r.ad)); add(an, r);
    });
    return c;
  }
  function action(n, medR) {
    if (n.spend === 0 && n.sales > 0) return ['s/ gasto', 'a-ins'];
    if (n.spend > 0 && n.sales === 0) return ['Pausar', 'a-pause'];
    if (n.sales < 3) return ['Dado insuf.', 'a-ins'];
    if (medR <= 0) return ['—', 'a-ins'];
    const q = dv(n.rev, n.spend) / medR;
    return q >= 1.2 ? ['Acelerar', 'a-acel'] : q <= 0.6 ? ['Revisar', 'a-rev'] : ['Manter', 'a-mant'];
  }
  const ACT_RANK = { 'Acelerar': 0, 'Manter': 1, 'Revisar': 2, 'Pausar': 3, 's/ gasto': 4, 'Dado insuf.': 5 };
  function treeCols(cfg) {
    const c = [['name'], ['spend', 'Gasto'], ['cpm', 'CPM'], ['ctr', 'CTR'], ['cpc', 'CPC']];
    if (cfg.hasCheckout) c.push(['txchk', 'Tx Chk'], ['txcpr', 'Tx Compra']);
    c.push(['sales', 'Vendas'], ['cac', 'CAC'], ['rev', 'Faturamento'], ['roas', 'ROAS'], ['roasob', 'ROAS c/OB'], ['roasobup', 'ROAS c/OB+Up'], ['act', 'Ação']);
    return c;
  }
  function treeCell(k, n, medR, medC) {
    switch (k) {
      case 'spend': return brlx(n.spend);
      case 'cpm': return n.impr > 0 ? brl(dv(n.spend, n.impr) * 1000) : '—';
      case 'ctr': return n.impr > 0 ? pct(dv(n.clicks, n.impr) * 100) : '—';
      case 'cpc': return n.clicks > 0 ? brl(dv(n.spend, n.clicks)) : '—';
      case 'txchk': return n.lpv > 0 ? pct(dv(n.checkout, n.lpv) * 100) : '—';
      case 'txcpr': return n.checkout > 0 ? pct(dv(n.sales, n.checkout) * 100) : '—';
      case 'sales': return int(n.sales);
      case 'cac': return n.sales > 0 && n.spend > 0 ? pillC(dv(n.spend, n.sales), medC) : '—';
      case 'rev': return brl0(n.rev);
      case 'roas': return n.spend > 0 ? pillR(dv(n.rev, n.spend)) : '—';
      case 'roasob': return n.spend > 0 ? pillR(dv(n.rev + n.obRev, n.spend)) : '—';
      case 'roasobup': return n.spend > 0 ? pillR(dv(n.rev + extraOf(n), n.spend)) : '—';
      case 'act': { const t = action(n, medR); return '<span class="act ' + t[1] + '">' + t[0] + '</span>'; }
    }
    return '';
  }
  // valor de ordenação: menor = melhor (1º clique ordena do melhor para o pior)
  function treeSortVal(k, n, medR) {
    switch (k) {
      case 'spend': return -n.spend; case 'sales': return -n.sales; case 'rev': return -n.rev;
      case 'cpm': return n.impr > 0 ? dv(n.spend, n.impr) * 1000 : Infinity;
      case 'ctr': return n.impr > 0 ? -dv(n.clicks, n.impr) : Infinity;
      case 'cpc': return n.clicks > 0 ? dv(n.spend, n.clicks) : Infinity;
      case 'txchk': return n.lpv > 0 ? -dv(n.checkout, n.lpv) : Infinity;
      case 'txcpr': return n.checkout > 0 ? -dv(n.sales, n.checkout) : Infinity;
      case 'cac': return n.sales > 0 && n.spend > 0 ? dv(n.spend, n.sales) : Infinity;
      case 'roas': return n.spend > 0 ? -dv(n.rev, n.spend) : Infinity;
      case 'roasob': return n.spend > 0 ? -dv(n.rev + n.obRev, n.spend) : Infinity;
      case 'roasobup': return n.spend > 0 ? -dv(n.rev + extraOf(n), n.spend) : Infinity;
      case 'act': { const q = ACT_RANK[action(n, medR)[0]]; return q == null ? 9 : q; }
    }
    return 0;
  }
  function renderTree(cfg, r) {
    const T = ST.tree[cfg.key], S = srcData(cfg), host = $(cfg.pfx + '-tree');
    const camps = buildTree(S.grain.filter(x => inR(x.date, r)));
    const lr = [], lc = [];
    Object.keys(camps).forEach(ck => { if (ck === SEM) return; const c = camps[ck];
      Object.keys(c.kids).forEach(sk => { const sn = c.kids[sk]; Object.keys(sn.kids).forEach(ak => { const an = sn.kids[ak]; if (an.spend > 0 && an.sales > 0) { lr.push(dv(an.rev, an.spend)); lc.push(dv(an.spend, an.sales)); } }); }); });
    const medR = median(lr), medC = median(lc), ss = T.sort;
    const cmp = (a, b) => {
      if (ss.k === 'name') { const q = String(a.name).localeCompare(String(b.name), 'pt', { numeric: true }); return ss.rev ? -q : q; }
      const va = treeSortVal(ss.k, a, medR), vb = treeSortVal(ss.k, b, medR), na = !isFinite(va), nb = !isFinite(vb);
      if (na && nb) return (b.rev || 0) - (a.rev || 0);
      if (na) return 1; if (nb) return -1;
      let q = va - vb; if (q === 0) q = (b.rev || 0) - (a.rev || 0);
      return ss.rev ? -q : q;
    };
    const keys = obj => Object.keys(obj).sort((x, y) => cmp(obj[x], obj[y]));
    const order = keys(camps);
    if (!T.init) { order.slice(0, 3).forEach(ck => { T.exp['c:' + ck] = true; }); T.init = true; }
    const cols = treeCols(cfg);
    const head = '<thead><tr>' + cols.map(c => { const on = ss.k === c[0], lab = c[0] === 'name' ? 'Campanha › ' + cfg.mid + ' › Anúncio' : c[1];
      return '<th class="sort' + (on ? ' sorton' : '') + '" data-col="' + c[0] + '">' + lab + (on ? ' <span class="arr">' + (ss.rev ? '▲' : '▼') + '</span>' : '') + '</th>'; }).join('') + '</tr></thead>';
    const rowHTML = (n, lvl, key, kids) => '<tr class="lv' + lvl + (kids ? ' par' : '') + '" data-key="' + encodeURIComponent(key) + '"><td><span title="' + esc(n.full || n.name) + '"><span class="car' + (kids ? (T.exp[key] ? ' open' : '') : ' leaf') + '">' + (kids ? '▶' : '•') + '</span> ' + esc(n.name) + '</span></td>' +
      cols.slice(1).map(c => '<td>' + treeCell(c[0], n, medR, medC) + '</td>').join('') + '</tr>';
    const out = [];
    order.forEach(ck => { const c = camps[ck], k0 = 'c:' + ck; out.push(rowHTML(c, 0, k0, Object.keys(c.kids).length > 0));
      if (T.exp[k0]) keys(c.kids).forEach(sk => { const sn = c.kids[sk], k1 = k0 + '|s:' + sk; out.push(rowHTML(sn, 1, k1, Object.keys(sn.kids).length > 0));
        if (T.exp[k1]) keys(sn.kids).forEach(ak => out.push(rowHTML(sn.kids[ak], 2, k1 + '|a:' + ak, false))); }); });
    if (!out.length) out.push('<tr><td colspan="' + cols.length + '" class="empty">Sem dados no período.</td></tr>');
    host.innerHTML = head + '<tbody>' + out.join('') + '</tbody>';
    $(cfg.pfx + '-tlegend').innerHTML = '<span><span class="act a-acel">Acelerar</span> ROAS ≥ 1,2× a mediana</span><span><span class="act a-rev">Revisar</span> ROAS ≤ 0,6×</span><span><span class="act a-pause">Pausar</span> gastou e não vendeu</span>' +
      '<span style="color:var(--muted2)">clique num cabeçalho p/ ordenar (melhor→pior); clique de novo p/ inverter</span><span style="color:var(--muted2)">ROAS c/OB = só order bump · ROAS c/OB+Up = order bump + upsell + downsell · valores reais de cada linha, atribuídos pela UTM da venda</span>';
    host.querySelectorAll('th.sort').forEach(th => th.addEventListener('click', () => { const k = th.getAttribute('data-col'); if (ss.k === k) ss.rev = !ss.rev; else { ss.k = k; ss.rev = false; } renderTree(cfg, curRange()); }));
    host.querySelectorAll('tr.par').forEach(tr0 => tr0.addEventListener('click', () => { const k = decodeURIComponent(tr0.getAttribute('data-key')); T.exp[k] = !T.exp[k]; renderTree(cfg, curRange()); }));
  }

  /* ------------------------------------------------------------------
     Insights (acelerar / pausar)
  ------------------------------------------------------------------ */
  function groupBy(rows, kf) { const m = {}; rows.forEach(r => { const k = kf(r); if (k == null) return; const n = m[k] || (m[k] = { key: k, spend: 0, sales: 0, rev: 0, clicks: 0 }); n.spend += r.spend || 0; n.sales += r.sales || 0; n.rev += r.rev || 0; n.clicks += r.clicks || 0; }); return Object.keys(m).map(k => m[k]); }
  const insCard = (kind, icon, tag, title, desc) => '<div class="ins ' + kind + '"><div class="ic">' + icon + '</div><div><div class="it">' + title + '</div><div class="id">' + desc + '</div><span class="tag">' + tag + '</span></div></div>';
  const cut52 = s => (s.length > 52 ? s.slice(0, 52) + '…' : s);
  function renderInsights(cfg, r) {
    const S = srcData(cfg), rows = S.grain.filter(x => inR(x.date, r)), a = sumDaily(S, r), acc = dv(a.rev, a.spend), out = [];
    const camps = groupBy(rows, x => (x.campaign === SEM ? null : x.campaign)).filter(n => n.spend > 0);
    const ads = groupBy(rows, x => (x.ad === SEM || x.campaign === SEM ? null : x.ad + ' ⟨' + x.campaign + '⟩')).filter(n => n.spend > 0);
    const rz = n => dv(n.rev, n.spend);
    camps.filter(n => n.sales >= 8 && rz(n) >= Math.max(1, acc * 1.15)).sort((x, y) => rz(y) - rz(x)).slice(0, 2).forEach(n => out.push(insCard('acel', '🚀', 'Escalar', esc(cut52(n.key)),
      'ROAS <b>' + rf(rz(n)) + '</b> (' + pct((rz(n) / acc - 1) * 100) + ' acima da média) · <b>' + int(n.sales) + '</b> vendas · CAC <b>' + brl0(dv(n.spend, n.sales)) + '</b> · gasto ' + brl0(n.spend) + '. Tem espaço p/ aumentar orçamento.')));
    const good = ads.filter(n => n.sales >= 6).sort((x, y) => rz(y) - rz(x));
    if (good.length && rz(good[0]) >= acc * 1.1) { const g = good[0]; out.push(insCard('acel', '🎯', 'Criativo campeão', esc(g.key.split(' ⟨')[0]),
      'Melhor ROAS entre os anúncios: <b>' + rf(rz(g)) + '</b> · ' + int(g.sales) + ' vendas · CAC ' + brl0(dv(g.spend, g.sales)) + '. Vale duplicar em novos conjuntos/públicos.')); }
    camps.filter(n => n.sales === 0 && n.spend >= a.spend * 0.01).sort((x, y) => y.spend - x.spend).slice(0, 2).forEach(n => out.push(insCard('pause', '⛔', 'Pausar', esc(cut52(n.key)),
      'Gastou <b>' + brl0(n.spend) + '</b> e <b>não gerou venda</b> no período. Candidata a pausa imediata.')));
    camps.filter(n => n.sales > 0 && rz(n) <= acc * 0.6 && n.spend >= a.spend * 0.03).sort((x, y) => (x.rev - x.spend) - (y.rev - y.spend)).slice(0, 2).forEach(n => out.push(insCard('pause', '⚠️', 'Revisar', esc(cut52(n.key)),
      'ROAS <b>' + rf(rz(n)) + '</b> (bem abaixo da média ' + rf(acc) + ') · gasto ' + brl0(n.spend) + ' p/ ' + brl0(n.rev) + ' · prejuízo ' + brl0(n.spend - n.rev) + '. Reveja criativo/público ou corte.')));
    out.push(insCard('info', '📊', 'Panorama do período', acc >= 1 ? 'Operação no lucro (ROAS ' + rf(acc) + ')' : 'Break-even em ROAS 1,00 — falta ' + pct((1 - acc) * 100) + ' p/ empatar',
      '<b>' + int(a.sales) + '</b> vendas · faturamento <b>' + brl0(a.rev) + '</b> · investimento ' + brl0(a.spend) + ' · CAC médio ' + brl0(dv(a.spend, a.sales)) + ' · ticket ' + brl(dv(a.rev, a.sales)) + '. ' + (cfg.taxed ? 'Lembrando: front-end de baixo ticket — o lucro real aparece com order bump/upsell.' : '')));
    $(cfg.pfx + '-ins').innerHTML = out.join('');
  }

  /* ------------------------------------------------------------------
     Abas Meta e Google
  ------------------------------------------------------------------ */
  // topo da aba CA07: de onde vêm os números e os avisos (aba do extrator não lida, nenhuma venda rastreada)
  function renderCa07Info() {
    const host = $('c7-info'); if (!host) return;
    const S = ST.CA07, tab = esc(ST.C7.tab), d0 = S.dateMin ? ddmm(S.dateMin) + '/' + S.dateMin.slice(0, 4) : '', u = c7Untracked(), out = [];
    if (ST.C7.erro) out.push(insCard('pause', '⚠️', 'Leitura', 'A aba ' + tab + ' não foi lida nesta atualização',
      esc(ST.C7.erro) + '. Os números da CA07 voltam na próxima atualização. Até lá, as vendas dela ficam como sem rastreio na aba Meta Ads.'));
    else if (!S.daily.length) out.push(insCard('info', 'ℹ️', 'Sem dados', 'Ainda não há dados da CA07', 'A aba ' + tab + ' do extrator ainda não tem linhas com gasto.'));
    if (u) out.push(insCard('pause', '🔎', 'Rastreio', 'Nenhuma venda da planilha veio com a UTM destas campanhas',
      'Desde ' + d0 + ' a CA07 gastou <b>' + brl0(u.sp) + '</b> (com imposto) e teve <b>' + int(u.chk) + '</b> checkouts iniciados. Mesmo assim, nenhuma venda chegou com o nome de uma campanha desta conta no utm_campaign. ' +
      'Confira os parâmetros de URL dos anúncios da CA07: utm_campaign, utm_term e utm_content precisam trazer os nomes da campanha, do conjunto e do anúncio. As vendas novas aparecem aqui sozinhas.'));
    host.innerHTML = '<div class="ttl">🗂️ Conta CA07 · Meta Ads <span class="hint">investimento e métricas da aba <b>' + tab + '</b> do extrator' + (d0 ? ' (desde ' + d0 + ')' : '') +
      ', com o imposto de 13,85% · vendas, order bump e upsell da planilha de vendas, atribuídos pela UTM às campanhas desta conta · estes números ficam só nesta aba e na Otimização V2 · CA07; as outras abas continuam com a conta principal e o Google</span></div>' +
      (out.length ? '<div class="ins-grid">' + out.join('') + '</div>' : '');
  }
  function renderSource(cfg, r, p) {
    const S = srcData(cfg), a = sumDaily(S, r), pa = sumDaily(S, p), days = daysIn(S, r), ob = obAgg(r, cfg.pfx);
    $(cfg.pfx + '-kpi').innerHTML = kpiColumn(cfg, a, pa, ob);
    $(cfg.pfx + '-fun').innerHTML = funnelHTML(cfg, a, pa);
    chartSales($(cfg.pfx + '-cs'), days);
    chartSpendRoas($(cfg.pfx + '-cr'), days);
    obCard($(cfg.pfx + '-obs'), $(cfg.pfx + '-obb'), ob, a.sales, a.rev, a.spend, r, cfg.pfx, !cfg.taxed);
    renderInsights(cfg, r);
    // Custo/LP e Custo/CHK: base = gasto de quem mede LPV e checkout (Meta); no Google ficam com "—"
    dailyTable($(cfg.pfx + '-daily'), days.map(d => Object.assign({}, d, { spendLp: cfg.hasCheckout ? d.spend || 0 : 0 })), obDayRev(ob), { custos: true });
    renderTree(cfg, r);
  }

  /* ------------------------------------------------------------------
     Visão Geral (a principal, Meta + Google, e a da CA07, na aba CA07)
  ------------------------------------------------------------------ */
  const qcard = (cls, l, v, s) => '<div class="q' + (cls ? ' ' + cls : '') + '"><div class="l">' + l + '</div><div class="v">' + v + '</div>' + (s ? '<div class="s">' + s + '</div>' : '') + '</div>';
  const gtile = (hero, l, v, s, cls) => '<div class="gt' + (hero ? ' hero' : '') + '"><div class="l">' + l + '</div><div class="v' + (cls ? ' ' + cls : '') + '">' + v + '</div><div class="s">' + s + '</div></div>';
  function renderGoal() {
    const host = $('geral-goal'), g = goalData(); if (!host || !g) return;
    const fill = g.done || g.onTrack ? COL.grn : COL.warn;
    const projCls = g.proj >= g.goal ? 'pos' : 'neg', projSub = g.proj >= g.goal ? 'bate a meta no ritmo atual' : brl0(g.goal - g.proj) + ' abaixo da meta';
    let sv, sc, ssub;
    if (g.done) { sv = 'Meta batida 🎉'; sc = 'pos'; ssub = 'investimento do mês completo'; }
    else if (g.onTrack) { sv = 'No ritmo'; sc = 'pos'; ssub = brl0(g.ahead) + ' adiantado vs. ideal de hoje'; }
    else { sv = 'Atrasado'; sc = 'neg'; ssub = brl0(-g.ahead) + ' atrás do ideal de hoje'; }
    host.innerHTML = '<div class="gl-head"><span class="gl-month">' + monthLabel(ST.maxDate) + ' · dia ' + g.dayN + ' de ' + g.mDays + '</span><span class="gl-pct"><b>' + one(g.pct * 100) + '%</b> da meta</span></div>' +
      '<div class="gl-bar"><span class="gl-fill" style="width:' + (clamp01(g.pct) * 100).toFixed(1) + '%;background:' + fill + '"></span><span class="gl-mark" style="left:' + (clamp01(g.dayN / g.mDays) * 100).toFixed(1) + '%" title="onde deveria estar hoje"></span></div>' +
      '<div class="gl-scale"><span>Investido <b>' + brl0(g.inv) + '</b></span><span class="gm">▲ ideal hoje ' + brl0(g.target) + '</span><span>Meta <b>' + brl0(g.goal) + '</b></span></div>' +
      '<div class="gl-tiles">' +
      gtile(true, 'Necessário por dia', g.done ? '✓ meta batida' : brl0(g.perDay), g.done ? 'sobra ' + brl0(g.inv - g.goal) : 'nos próximos <b>' + g.dr + '</b> dia' + (g.dr === 1 ? '' : 's') + ' · falta ' + brl0(g.falta)) +
      gtile(false, 'Ritmo atual', brl0(g.pace) + '/dia', 'média dos ' + g.dayN + ' dias do mês') +
      gtile(false, 'Projeção do mês', brl0(g.proj), projSub, projCls) +
      gtile(false, 'Status', sv, ssub, sc) + '</div>';
  }
  // aba CA07, no lugar da meta (a de R$ 250 mil/mês é da conta principal + Google): investimento da CA07 no mês, ritmo e projeção
  function renderGoalC7() {
    const host = $('c7-goal'); if (!host || !ST.maxDate) return;
    const md = ST.maxDate, mStart = md.slice(0, 7) + '-01', mDays = daysInMonth(md), dayN = +md.slice(8, 10), dr = mDays - dayN;
    let inv = 0, invTax = 0, first = '', today = 0;
    ST.CA07.daily.forEach(d => {
      if (!isISO(d.date) || !inR(d.date, [mStart, md])) return;
      inv += d.spendRaw || 0; invTax += d.spend || 0;
      if (d.spendRaw > 0 && (!first || d.date < first)) first = d.date;
      if (d.date === md) today = d.spendRaw || 0;
    });
    // ritmo = média por dia desde o 1º dia com gasto no mês (a CA07 pode ter começado no meio do mês)
    const nd = first ? dayN - +first.slice(8, 10) + 1 : 0, pace = nd > 0 ? inv / nd : 0, proj = inv + pace * dr;
    host.innerHTML = '<div class="gl-head"><span class="gl-month">' + monthLabel(md) + ' · dia ' + dayN + ' de ' + mDays + '</span><span class="gl-pct"><b>' + brl0(inv) + '</b> investidos no mês</span></div>' +
      '<div class="gl-tiles">' +
      gtile(true, 'Investido no mês', brl0(inv), 'gerenciador, sem imposto · com imposto <b>' + brl0(invTax) + '</b>') +
      gtile(false, 'Ritmo atual', brl0(pace) + '/dia', first ? 'média dos ' + nd + ' dia' + (nd === 1 ? '' : 's') + ' desde ' + ddmm(first) : 'sem gasto neste mês') +
      gtile(false, 'Projeção do mês', brl0(proj), dr > 0 ? 'no ritmo atual, com mais ' + dr + ' dia' + (dr === 1 ? '' : 's') : 'último dia do mês') +
      gtile(false, 'Hoje', brlx(today), ddmm(md) + ' · gerenciador, sem imposto') + '</div>';
  }
  // days = linhas diárias com as vendas MPI (combineDaily na Visão Geral; os dias da CA07 na aba CA07)
  function obSeries(ob, days) {
    const mpi = {}; days.forEach(d => { mpi[d.date] = (mpi[d.date] || 0) + (d.sales || 0); });
    const dates = {}; Object.keys(mpi).forEach(d => { dates[d] = 1; }); Object.keys(ob.byCat).forEach(d => { dates[d] = 1; });
    return Object.keys(dates).filter(isISO).sort().map(d => {
      const c = ob.byCat[d] || { obS: 0, obR: 0, upS: 0, upR: 0, dsS: 0, dsR: 0 }, ms = mpi[d] || 0;
      const upS = c.upS - c.dsS, upR = c.upR - c.dsR, rec = Math.max(0, ms - upS);
      return { date: d, label: ddmm(d), mpiS: ms, obS: c.obS, obR: c.obR, upS, upR, dsS: c.dsS, dsR: c.dsR, rec,
        obConv: ms > 0 ? c.obS / ms * 100 : 0, upConv: ms > 0 ? upS / ms * 100 : 0, dsConv: rec > 0 ? c.dsS / rec * 100 : 0 };
    });
  }
  function obChart(host, series) {
    if (series.length < 2) { host.innerHTML = '<div class="empty">Histórico insuficiente no período.</div>'; return; }
    const W = 840, H = 250, pl = 34, pr = 46, pt = 14, pb = 26, pw = W - pl - pr, ph = H - pt - pb, bs = pt + ph;
    let maxT = Math.max(1, ...series.map(o => o.obS + o.upS + o.dsS)); if (maxT < 10 && maxT % 2) maxT += 1;   // poucas vendas: meio do eixo inteiro
    const maxC = Math.max(1, ...series.map(o => Math.max(o.obConv, o.upConv, o.dsConv)));
    const n = series.length, gw = pw / n, bw = Math.max(3, Math.min(16, gw * 0.5)), x = i => pl + gw * i + gw / 2;
    let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Order bump, upsell e downsell por dia">' + gridLines(W, pl, pr, pt, ph, f => Math.round(maxT * f), f => NF0.format(Math.round(maxC * f)) + '%');
    series.forEach((o, i) => {
      const hob = ph * dv(o.obS, maxT), hup = ph * dv(o.upS, maxT), hds = ph * dv(o.dsS, maxT), xc = x(i);
      if (o.obS > 0) s += '<rect x="' + f1(xc - bw / 2) + '" y="' + f1(bs - hob) + '" width="' + f1(bw) + '" height="' + f1(hob) + '" rx="1.5" fill="rgba(232,182,74,.5)"/>';
      if (o.upS > 0) s += '<rect x="' + f1(xc - bw / 2) + '" y="' + f1(bs - hob - hup) + '" width="' + f1(bw) + '" height="' + f1(Math.max(1.5, hup)) + '" rx="1.5" fill="rgba(95,227,176,.85)"/>';
      if (o.dsS > 0) s += '<rect x="' + f1(xc - bw / 2) + '" y="' + f1(bs - hob - hup - hds) + '" width="' + f1(bw) + '" height="' + f1(Math.max(1.5, hds)) + '" rx="1.5" fill="rgba(167,139,250,.85)"/>';
    });
    const line = (k, c) => { const pts = series.map((o, i) => [x(i), bs - ph * clamp01(o[k] / maxC)]); return '<path d="' + pathOf(pts) + '" fill="none" stroke="' + c + '" stroke-width="2.2"/>' + pts.map(p => '<circle cx="' + f1(p[0]) + '" cy="' + f1(p[1]) + '" r="2.1" fill="' + c + '"/>').join(''); };
    s += line('obConv', COL.gold) + line('upConv', COL.grn2) + line('dsConv', COL.violet);
    const step = Math.max(1, Math.ceil(n / 12));
    series.forEach((o, i) => { if (i % step === 0 || i === n - 1) s += '<text class="ax" x="' + f1(x(i)) + '" y="' + (H - 7) + '" text-anchor="middle">' + o.label + '</text>'; });
    s += hitBands(n, pl, gw, pt, ph) + '</svg>';
    host.innerHTML = '<div class="chart">' + s + '</div>' + legendHTML([
      { c: 'rgba(232,182,74,.7)', t: 'Vendas order bump' }, { c: 'rgba(95,227,176,.9)', t: 'Vendas upsell' }, { c: COL.gold, t: 'Conv. OB %', line: 1 }, { c: COL.grn2, t: 'Conv. upsell %', line: 1 },
      { c: 'rgba(167,139,250,.9)', t: 'Vendas downsell' }, { c: COL.violet, t: 'Conv. downsell %', line: 1 }], '<span style="color:var(--muted2)">OB e upsell = ÷ vendas MPI · downsell = ÷ quem recusou o upsell</span>');
    bindHits(host, series, o => '<div class="d">' + o.label + '</div>' + tr('Order bump', COL.gold2, int(o.obS) + ' vendas · ' + pct(o.obConv)) + tr('Upsell', COL.grn2, int(o.upS) + ' vendas · ' + pct(o.upConv)) +
      tr('Downsell', COL.violet, int(o.dsS) + ' vendas · ' + pct(o.dsConv) + ' de ' + int(o.rec)) + '<div class="s">Vendas MPI ' + int(o.mpiS) + ' · Fat OB ' + brl0(o.obR) + ' · upsell ' + brl0(o.upR) + ' · downsell ' + brl0(o.dsR) + '</div>');
  }
  // p = prefixo dos ids ('geral' ou 'c7')
  function renderObDaily(ob, days, p) {
    const series = obSeries(ob, days), nd = series.length || 1;
    let totMpi = 0; series.forEach(o => { totMpi += o.mpiS; });
    const last = series.length ? series[series.length - 1] : { obS: 0, upS: 0, dsS: 0, obConv: 0, upConv: 0, dsConv: 0 };
    const pS = upStart(), dS = dsStart(); let tUp = 0, tDs = 0, tRec = 0, tMpiUp = 0, ndUp = 0, ndDs = 0;
    series.forEach(o => { tUp += o.upS; tDs += o.dsS; if (pS && o.date >= pS) { tMpiUp += o.mpiS; ndUp++; } if (dS && o.date >= dS) { tRec += o.rec; ndDs++; } });
    ndUp = ndUp || 1; ndDs = ndDs || 1;
    const hj = ST.maxDate ? ddmm(ST.maxDate) : '—';
    $(p + '-obus').innerHTML =
      otile(false, 'Order bump · hoje', int(last.obS), 'conv <b>' + pct(last.obConv) + '</b> · ' + hj) +
      otile(false, 'Upsell · hoje', int(last.upS), 'conv <b>' + pct(last.upConv) + '</b> · ' + hj) +
      otile(false, 'Downsell · hoje', int(last.dsS || 0), 'conv <b>' + pct(last.dsConv || 0) + '</b> de quem recusou · ' + hj) +
      otile(false, 'Order bump · média/dia', one(ob.obS / nd), 'take rate médio <b>' + pct(dv(ob.obS, totMpi) * 100) + '</b>') +
      otile(false, 'Upsell · média/dia', one(tUp / ndUp), 'conv. média <b>' + pct(dv(tUp, tMpiUp) * 100) + '</b>' + (pS ? ' · desde ' + ddmm(pS) : '')) +
      otile(false, 'Downsell · média/dia', one(tDs / ndDs), 'conv. média <b>' + pct(dv(tDs, tRec) * 100) + '</b> de quem recusou' + (dS ? ' · desde ' + ddmm(dS) : ''));
    obChart($(p + '-obuc'), series);
    const head = '<thead><tr><th>Dia</th><th>Vendas MPI</th><th>Vendas OB</th><th>Conv. OB</th><th>Vendas Upsell</th><th>Conv. Upsell</th><th>Vendas Downsell</th><th>Conv. Downsell</th><th>Fat. OB</th><th>Fat. Upsell</th><th>Fat. Downsell</th></tr></thead>';
    const body = series.slice().reverse().map(o => '<tr><td>' + o.label + '</td><td>' + int(o.mpiS) + '</td><td>' + int(o.obS) + '</td><td>' + (o.mpiS > 0 ? pct(o.obConv) : '—') + '</td><td>' + int(o.upS) + '</td><td>' + (o.mpiS > 0 ? pct(o.upConv) : '—') + '</td><td>' + int(o.dsS) + '</td><td>' + (o.rec > 0 ? pct(o.dsConv) : '—') + '</td><td>' + brl0(o.obR) + '</td><td>' + brl0(o.upR) + '</td><td>' + brl0(o.dsR) + '</td></tr>').join('');
    let tM = 0, tOB = 0, tUP = 0, tOBr = 0, tUPr = 0, tDS = 0, tDSr = 0, tREC = 0, tMU = 0;
    series.forEach(o => { tM += o.mpiS; tOB += o.obS; tUP += o.upS; tOBr += o.obR; tUPr += o.upR; tDS += o.dsS; tDSr += o.dsR; if (!pS || o.date >= pS) tMU += o.mpiS; if (!dS || o.date >= dS) tREC += o.rec; });
    const foot = '<tfoot><tr><td>Total</td><td>' + int(tM) + '</td><td>' + int(tOB) + '</td><td>' + (tM > 0 ? pct(tOB / tM * 100) : '—') + '</td><td>' + int(tUP) + '</td><td>' + (tMU > 0 ? pct(tUP / tMU * 100) : '—') + '</td><td>' + int(tDS) + '</td><td>' + (tREC > 0 ? pct(tDS / tREC * 100) : '—') + '</td><td>' + brl0(tOBr) + '</td><td>' + brl0(tUPr) + '</td><td>' + brl0(tDSr) + '</td></tr></tfoot>';
    $(p + '-obut').innerHTML = head + '<tbody>' + body + '</tbody>' + foot;
  }
  // os 10 primeiros cartões das duas Visões Gerais (investimento, faturamento, vendas, ROAS e lucro); a = totais do período, ob = obAgg
  function quadCards(a, ob) {
    const roas = dv(a.rev, a.spend), cac = dv(a.spend, a.sales), ticket = dv(a.rev, a.sales);
    const fatTot = a.rev + ob.rev, lucro = fatTot - a.spend, roasAll = dv(fatTot, a.spend), roasOB = dv(a.rev + ob.obR, a.spend);
    return qcard('', 'Investimento Gerenciador', brl0(a.spendRaw), 'sem imposto') +
      qcard('', 'Investimento c/ Imposto', brl0(a.spend), 'imposto Meta +13,85%') +
      qcard('', 'Faturamento', brl0(a.rev), 'só MPI · ticket <b>' + brl(ticket) + '</b>') +
      qcard('gold', 'Faturamento Total', brl0(fatTot), 'MPI + order bump + upsell (<b>' + brl0(ob.obR) + '</b> OB · <b>' + brl0(ob.upR) + '</b> up)') +
      qcard('', 'Vendas', int(a.sales), 'só MPI · CAC <b>' + brl0(cac) + '</b>') +
      qcard('gold', 'Vendas Totais', int(a.sales + ob.sales), 'MPI + order bump + upsell (<b>' + int(ob.obS) + '</b> OB · <b>' + int(ob.upS) + '</b> up)') +
      qcard('big', 'ROAS c/ Imposto', rf(roas), 'só MPI') +
      qcard('gold', 'ROAS c/ OB', rf(roasOB), 'com order bump') +
      qcard('gold', 'ROAS c/ OB + Up', rf(roasAll), 'com order bump + upsell') +
      qcard('', 'Lucro', brl0(lucro), (lucro >= 0 ? '<span class="pos">positivo</span>' : '<span class="neg">negativo</span>') + ' · fat. total − invest');
  }
  function renderGeral(r) {
    const am = sumDaily(ST.META, r), ag = sumDaily(ST.GOOG, r);
    const spend = am.spend + ag.spend, spendRaw = am.spendRaw + ag.spendRaw, sales = am.sales + ag.sales, rev = am.rev + ag.rev;
    const roas = dv(rev, spend), lucroMpi = rev - spend, cac = dv(spend, sales), ticket = dv(rev, sales);
    const ob = obAgg(r, null);
    $('geral-quad').innerHTML = quadCards({ spend, spendRaw, sales, rev }, ob) +
      qcard('', 'Meta', int(am.sales) + ' vendas', 'ROAS ' + rf(dv(am.rev, am.spend)) + ' · ' + brl0(am.rev)) +
      qcard('', 'Google / YouTube', int(ag.sales) + ' vendas', 'ROAS ' + rf(dv(ag.rev, ag.spend)) + ' · ' + brl0(ag.rev));
    const split = (t, vm, vg) => { let tot = vm + vg; if (tot <= 0) tot = 1; const wm = vm / tot * 100, wg = vg / tot * 100;
      return '<div class="split-t">' + t + '</div><div class="split">' + (wm > 0 ? '<span style="width:' + wm.toFixed(1) + '%;background:' + COL.meta + '" title="Meta">' + (wm > 10 ? NF0.format(Math.round(wm)) + '%' : '') + '</span>' : '') +
        (wg > 0 ? '<span style="width:' + wg.toFixed(1) + '%;background:' + COL.goog + '" title="Google">' + (wg > 10 ? NF0.format(Math.round(wg)) + '%' : '') + '</span>' : '') + '</div>'; };
    $('geral-split').innerHTML = split('Faturamento', am.rev, ag.rev) + split('Investimento', am.spend, ag.spend) + split('Vendas', am.sales, ag.sales) +
      '<div class="legend"><span><span class="dot" style="background:' + COL.meta + '"></span>Meta Ads</span><span><span class="dot" style="background:' + COL.goog + '"></span>Google / YouTube</span></div>';
    const row = (name, dot, x) => { const z = dv(x.rev, x.spend), lu = x.rev - x.spend;
      return '<tr><td><span class="src"><i style="background:' + dot + '"></i>' + name + '</span></td><td>' + brl0(x.spend) + '</td><td>' + int(x.sales) + '</td><td>' + brl0(x.rev) + '</td><td>' + (x.sales ? brl(dv(x.rev, x.sales)) : '—') + '</td><td>' + (x.sales ? brl0(dv(x.spend, x.sales)) : '—') + '</td><td>' + (x.spend > 0 ? pillR(z) : '—') + '</td><td class="' + (lu >= 0 ? 'pos' : 'neg') + '">' + brl0(lu) + '</td></tr>'; };
    $('geral-cmp').innerHTML = '<thead><tr><th>Origem</th><th>Investimento</th><th>Vendas</th><th>Faturamento</th><th>Ticket</th><th>CAC</th><th>ROAS</th><th>Lucro</th></tr></thead><tbody>' +
      row('Meta Ads', COL.meta, am) + row('Google / YouTube', COL.goog, ag) + '</tbody><tfoot><tr><td>Total</td><td>' + brl0(spend) + '</td><td>' + int(sales) + '</td><td>' + brl0(rev) + '</td><td>' + (sales ? brl(ticket) : '—') + '</td><td>' + (sales ? brl0(cac) : '—') + '</td><td>' + (spend > 0 ? pillR(roas) : '—') + '</td><td class="' + (lucroMpi >= 0 ? 'pos' : 'neg') + '">' + brl0(lucroMpi) + '</td></tr></tfoot>';
    obCard($('geral-obs'), $('geral-obb'), ob, sales, rev, spend, r, null, false);
    renderObDaily(ob, combineDaily(r), 'geral');
    dailyTable($('geral-daily'), combineDaily(r), obDayRev(ob), { custos: true });
  }
  // nome curto da campanha: o que vem depois da data no padrão "MPI | … | 2026-11-26 | Nome" (o nome inteiro fica no title)
  function campLabels(names) {
    const short = names.map(n => { if (n === SEM) return pretty(n); const q = String(n).split('|').map(x => x.trim()).filter(Boolean), l = q[q.length - 1], d = q[q.length - 2];
      return q.length > 2 ? l + (isISO(d) ? ' · ' + ddmm(d) : '') : String(n); });
    // dois nomes curtos iguais: esses ficam com o nome inteiro
    return short.map((x, i) => (short.indexOf(x) !== short.lastIndexOf(x) ? pretty(names[i]) : x));
  }
  // aba CA07: a mesma Visão Geral, só com as campanhas da conta CA07 (investimento e métricas da aba dela no extrator;
  // vendas, order bump e upsell da planilha de vendas, pela UTM). No lugar de Meta × Google: as campanhas da CA07.
  function renderGeralC7(r) {
    if (!$('c7-quad')) return;
    renderCa07Info();
    const S = ST.CA07, a = sumDaily(S, r), days = daysIn(S, r), ob = obAgg(r, null, ST.OB7);
    $('c7-quad').innerHTML = quadCards(a, ob) +
      qcard('', 'View LP', int(a.lpv), 'Custo/LP <b>' + (a.lpv > 0 ? brl(dv(a.spend, a.lpv)) : '—') + '</b> · Connect <b>' + (a.clicks > 0 ? pct(dv(a.lpv, a.clicks) * 100) : '—') + '</b>') +
      qcard('', 'Checkouts', int(a.checkout), 'Custo/CHK <b>' + (a.checkout > 0 ? brl(dv(a.spend, a.checkout)) : '—') + '</b> · Tx Compra <b>' + (a.checkout > 0 ? pct(dv(a.sales, a.checkout) * 100) : '—') + '</b>');
    // campanhas no período, da que mais gastou para a que menos gastou (extra = order bump + upsell + downsell de cada uma, pela UTM)
    const cm = {};
    S.grain.forEach(x => { if (!isISO(x.date) || !inR(x.date, r)) return; const o = cm[x.campaign] || (cm[x.campaign] = { name: x.campaign, spend: 0, sales: 0, rev: 0, extra: 0 }); o.spend += x.spend; o.sales += x.sales; o.rev += x.rev; o.extra += extraOf(x); });
    const list = Object.keys(cm).map(k => cm[k]).filter(o => o.spend > 0 || o.sales > 0 || o.extra > 0).sort((x, y) => y.spend - x.spend || y.rev - x.rev);
    const lab = campLabels(list.map(o => o.name)), col = i => (i < 6 ? V2PAL[i] : '#587567');
    const sum = xs => xs.reduce((t, o) => ({ spend: t.spend + o.spend, sales: t.sales + o.sales, rev: t.rev + o.rev, extra: t.extra + o.extra }), { spend: 0, sales: 0, rev: 0, extra: 0 });
    // participação: as 6 que mais gastaram e o resto junto em "Outras"
    const parts = list.slice(0, 6).map((o, i) => ({ t: lab[i], full: o.name, c: col(i), o }));
    if (list.length > 6) parts.push({ t: 'Outras (' + (list.length - 6) + ')', full: list.slice(6).map(o => o.name).join('\n'), c: col(6), o: sum(list.slice(6)) });
    const split = (t, k) => { let tot = 0; parts.forEach(q => { tot += q.o[k] || 0; });
      return '<div class="split-t">' + t + '</div><div class="split">' + (tot > 0 ? parts.map(q => { const w = (q.o[k] || 0) / tot * 100;
        return w > 0 ? '<span style="width:' + w.toFixed(1) + '%;min-width:0;background:' + q.c + '" title="' + esc(q.t) + '">' + (w > 10 ? NF0.format(Math.round(w)) + '%' : '') + '</span>' : ''; }).join('') : '') + '</div>'; };
    $('c7-split').innerHTML = list.length ? split('Faturamento', 'rev') + split('Investimento', 'spend') + split('Vendas', 'sales') +
      '<div class="legend">' + parts.map(q => '<span title="' + esc(q.full) + '"><span class="dot" style="background:' + q.c + '"></span>' + esc(q.t) + '</span>').join('') + '</div>' : '<div class="empty">Sem dados no período.</div>';
    // comparativo por campanha (no lugar do comparativo por origem), com o ROAS e o lucro com order bump + upsell
    const cells = x => { const lu = x.rev + x.extra - x.spend;
      return '<td>' + brl0(x.spend) + '</td><td>' + int(x.sales) + '</td><td>' + brl0(x.rev) + '</td><td>' + (x.sales ? brl(dv(x.rev, x.sales)) : '—') + '</td><td>' + (x.sales ? brl0(dv(x.spend, x.sales)) : '—') + '</td>' +
        '<td>' + (x.spend > 0 ? pillR(dv(x.rev, x.spend)) : '—') + '</td><td>' + (x.spend > 0 ? pillR(dv(x.rev + x.extra, x.spend)) : '—') + '</td><td class="' + (lu >= 0 ? 'pos' : 'neg') + '">' + brl0(lu) + '</td>'; };
    const body = list.map((o, i) => '<tr><td><span class="src" title="' + esc(o.name) + '"><i style="background:' + col(i) + '"></i>' + esc(lab[i]) + '</span></td>' + cells(o) + '</tr>').join('');
    $('c7-cmp').innerHTML = '<thead><tr><th>Campanha</th><th>Investimento</th><th>Vendas</th><th>Faturamento</th><th>Ticket</th><th>CAC</th><th>ROAS</th><th>ROAS c/OB+Up</th><th>Lucro c/ OB+Up</th></tr></thead><tbody>' +
      (body || '<tr><td colspan="9" class="empty">Sem dados no período.</td></tr>') + '</tbody><tfoot><tr><td>Total</td>' + cells(sum(list)) + '</tr></tfoot>';
    obCard($('c7-obs'), $('c7-obb'), ob, a.sales, a.rev, a.spend, r, 'c7', false);
    renderObDaily(ob, days, 'c7');
    // Custo/LP e Custo/CHK: a CA07 é Meta, então o gasto inteiro mede LPV e checkout
    dailyTable($('c7-daily'), days.map(d => Object.assign({}, d, { spendLp: d.spend || 0 })), obDayRev(ob), { custos: true });
  }

  /* ------------------------------------------------------------------
     Consolidado
  ------------------------------------------------------------------ */
  const ccard = (l, v, s, cls) => '<div class="cc' + (cls ? ' ' + cls : '') + '"><div class="l">' + l + '</div><div class="v">' + v + '</div>' + (s ? '<div class="s">' + s + '</div>' : '') + '</div>';
  function renderConsolidado(r) {
    const am = sumDaily(ST.META, r), ag = sumDaily(ST.GOOG, r), ob = obAgg(r, null);
    const spend = am.spend + ag.spend, impr = am.impr + ag.impr, clicks = am.clicks + ag.clicks, lpv = am.lpv + ag.lpv, chk = am.checkout + ag.checkout, sales = am.sales + ag.sales, rev = am.rev + ag.rev;
    const fatTot = rev + ob.rev, conv = dv(sales, clicks), ar = '<div class="cons-arw">›</div>';
    $('cons-fun').innerHTML = ccard('Impressões', int(impr), 'CPM ' + brl(dv(spend, impr) * 1000)) + ar + ccard('Cliques', int(clicks), 'CTR ' + pct(dv(clicks, impr) * 100)) + ar +
      ccard('View LP', int(lpv), 'só Meta') + ar + ccard('Checkouts', int(chk), 'só Meta') + ar + ccard('Vendas', int(sales), 'conv. ' + pct(conv * 100), 'goal');
    $('cons-res').innerHTML = ccard('Investimento total', brl0(spend), 'c/ imposto (Meta)') + ccard('Faturamento', brl0(fatTot), 'MPI + order bump + upsell') +
      ccard('ROAS', rf(dv(fatTot, spend)), 'c/ order bump + upsell', 'goal') + ccard('CAC', brl0(dv(spend, sales)), 'custo por venda') +
      ccard('Ticket médio', brl(dv(rev, sales)), 'líquido (MPI)') + ccard('Taxa de conversão', pct(conv * 100), 'venda ÷ clique');
  }

  /* ------------------------------------------------------------------
     Otimização Micro (tendência de alta/queda)
  ------------------------------------------------------------------ */
  const selKey = (c, s, a) => (c || '') + '\u0001' + (s || '') + '\u0001' + (a || '');
  function microMatch(x) { const m = ST.micro.sel; if (m.c == null) return true; if (x.campaign !== m.c) return false; if (m.s != null && x.adset !== m.s) return false; if (m.a != null && x.ad !== m.a) return false; return true; }
  function bucket(rows) {
    const bd = {}; rows.forEach(x => { const o = bd[x.date] || (bd[x.date] = { spend: 0, rev: 0, sales: 0 }); o.spend += x.spend; o.rev += x.rev; o.sales += x.sales; });
    const days = Object.keys(bd).sort(); if (!days.length) return [];
    if (daysBetween(days[0], days[days.length - 1]) + 1 <= 56) return days.map(d => ({ date: d, label: ddmm(d), spend: bd[d].spend, rev: bd[d].rev, sales: bd[d].sales }));
    const bk = {}; days.forEach(d => { const wi = Math.floor(daysBetween(days[0], d) / 7), o = bk[wi] || (bk[wi] = { first: d, spend: 0, rev: 0, sales: 0 }); o.spend += bd[d].spend; o.rev += bd[d].rev; o.sales += bd[d].sales; });
    return Object.keys(bk).map(Number).sort((a, b) => a - b).map(k => ({ date: bk[k].first, label: ddmm(bk[k].first), spend: bk[k].spend, rev: bk[k].rev, sales: bk[k].sales }));
  }
  function seriesSum(ser, m) { let sp = 0, rv = 0, sl = 0; ser.forEach(b => { sp += b.spend; rv += b.rev; sl += b.sales; }); return m === 'spend' ? sp : m === 'rev' ? rv : m === 'sales' ? sl : dv(rv, sp); }
  function trendPct(ser, m) { if (ser.length < 2) return null; const mid = ser.length >> 1, a = seriesSum(ser.slice(0, mid), m), b = seriesSum(ser.slice(mid), m); if (!a || !isFinite(a)) return null; return (b - a) / Math.abs(a) * 100; }
  function badge(p, dir) {
    if (p == null) return '<span class="t-na">—</span>';
    const v = NF0.format(Math.round(Math.abs(p))) + '%';
    if (Math.abs(p) < 8) return '<span class="t-eq">➡ ' + v + '</span>';
    const up = p > 0; if (dir === 'neutral') return '<span class="t-neu">' + (up ? '▲' : '▼') + ' ' + v + '</span>';
    return '<span class="' + ((dir === 'high' ? up : !up) ? 't-up' : 't-down') + '">' + (up ? '▲' : '▼') + ' ' + v + '</span>';
  }
  function rowTrend(rows, c, s, a) {
    const bd = {}; rows.forEach(x => { if (x.date === ST.maxDate || x.campaign !== c || (s != null && x.adset !== s) || (a != null && x.ad !== a)) return; const o = bd[x.date] || (bd[x.date] = { spend: 0, rev: 0 }); o.spend += x.spend; o.rev += x.rev; });
    const days = Object.keys(bd).sort(); if (days.length < 4) return '<span class="t-na">·</span>';
    const mid = days.length >> 1, ag = ds => { let sp = 0, rv = 0; ds.forEach(d => { sp += bd[d].spend; rv += bd[d].rev; }); return dv(rv, sp); };
    const x0 = ag(days.slice(0, mid)), x1 = ag(days.slice(mid)); if (x0 === 0) return '<span class="t-na">·</span>';
    return badge((x1 - x0) / Math.abs(x0) * 100, 'high');
  }
  function renderMicro(r) {
    const host = $('micro-tree'); if (!host) return;
    const M = ST.micro, rows = ST.META.grain.concat(ST.GOOG.grain).filter(x => inR(x.date, r));
    const camps = buildTree(rows);
    const byRev = obj => Object.keys(obj).sort((a, b) => obj[b].rev - obj[a].rev);
    const sk = selKey(M.sel.c, M.sel.s, M.sel.a);
    const rowHTML = (n, lvl, c, s, a, kids) => { const key = selKey(c, s, a), z = dv(n.rev, n.spend), zo = dv(n.rev + n.obRev, n.spend), zu = dv(n.rev + extraOf(n), n.spend);
      return '<tr class="lv' + lvl + (kids ? ' par' : '') + (sk === key ? ' sel' : '') + '" data-key="' + esc(key) + '" data-c="' + encodeURIComponent(c) + '" data-s="' + encodeURIComponent(s || '') + '" data-a="' + encodeURIComponent(a || '') + '" data-lvl="' + lvl + '">' +
        '<td><span title="' + esc(n.full || n.name) + '"><span class="car' + (kids ? (M.exp[key] ? ' open' : '') : ' leaf') + '">' + (kids ? '▶' : '•') + '</span> ' + esc(n.name) + '</span></td>' +
        '<td>' + brl0(n.spend) + '</td><td>' + int(n.sales) + '</td><td>' + (n.spend > 0 ? pillR(z) : '—') + '</td><td>' + (n.spend > 0 ? pillR(zo) : '—') + '</td><td>' + (n.spend > 0 ? pillR(zu) : '—') + '</td><td>' + rowTrend(rows, c, s, a) + '</td></tr>'; };
    const out = [];
    byRev(camps).forEach(ck => { const c = camps[ck]; out.push(rowHTML(c, 0, ck, null, null, Object.keys(c.kids).length > 0));
      if (M.exp[selKey(ck, null, null)]) byRev(c.kids).forEach(sk2 => { const sn = c.kids[sk2]; out.push(rowHTML(sn, 1, ck, sk2, null, Object.keys(sn.kids).length > 0));
        if (M.exp[selKey(ck, sk2, null)]) byRev(sn.kids).forEach(ak => out.push(rowHTML(sn.kids[ak], 2, ck, sk2, ak, false))); }); });
    if (!out.length) out.push('<tr><td colspan="7" class="empty">Sem dados no período.</td></tr>');
    host.innerHTML = '<thead><tr><th>Campanha › Conjunto › Anúncio</th><th>Gasto</th><th>Vendas</th><th>ROAS</th><th>ROAS c/OB</th><th>ROAS c/OB+Up</th><th>Tendência (ROAS)</th></tr></thead><tbody>' + out.join('') + '</tbody>';
    const all = rows.filter(microMatch); let forChart = all.filter(x => x.date !== ST.maxDate); if (!forChart.length) forChart = all;
    const ser = bucket(forChart), rp = trendPct(ser, 'roas');
    const lb = M.sel.c == null ? { t: 'Todas as campanhas', s: 'conta inteira · Meta + Google' } : M.sel.a != null ? { t: pretty(M.sel.a), s: 'anúncio · ' + pretty(M.sel.c) } : M.sel.s != null ? { t: pretty(M.sel.s), s: 'conjunto · ' + pretty(M.sel.c) } : { t: pretty(M.sel.c), s: 'campanha' };
    const bdg = ser.length < 2 || rp == null ? '' : '<span class="badge ' + (Math.abs(rp) < 8 ? 'flat' : rp > 0 ? 'up' : 'down') + '">' + (Math.abs(rp) < 8 ? '➡ Estável' : rp > 0 ? '📈 Em ALTA' : '📉 Em QUEDA') + '</span>';
    $('micro-head').innerHTML = '<div><div class="nm">' + esc(lb.t) + '</div><div class="sb">' + esc(lb.s) + '</div></div>' + bdg + (M.sel.c != null ? '<button class="mreset" id="micro-reset" type="button">‹ conta inteira</button>' : '');
    const mt = (l, v, p, dir) => '<div class="mt"><div class="l">' + l + '</div><div class="v">' + v + '</div><div class="t">' + badge(p, dir) + '</div></div>';
    $('micro-tiles').innerHTML = mt('Investimento', brl0(seriesSum(ser, 'spend')), trendPct(ser, 'spend'), 'neutral') + mt('Faturamento', brl0(seriesSum(ser, 'rev')), trendPct(ser, 'rev'), 'high') +
      mt('Vendas', int(seriesSum(ser, 'sales')), trendPct(ser, 'sales'), 'high') + mt('ROAS', rf(seriesSum(ser, 'roas')), rp, 'high');
    chartSpendRev($('micro-chart'), ser);
    host.querySelectorAll('tbody tr[data-lvl]').forEach(tr0 => tr0.addEventListener('click', e => {
      const lvl = +tr0.getAttribute('data-lvl'), key = tr0.getAttribute('data-key');
      if (e.target.closest && e.target.closest('.car')) { if (tr0.classList.contains('par')) { M.exp[key] = !M.exp[key]; renderMicro(curRange()); } return; }
      const c = decodeURIComponent(tr0.getAttribute('data-c')), s = decodeURIComponent(tr0.getAttribute('data-s') || ''), a = decodeURIComponent(tr0.getAttribute('data-a') || '');
      M.sel = { c, s: lvl >= 1 ? s : null, a: lvl >= 2 ? a : null };
      if (tr0.classList.contains('par')) M.exp[key] = true;
      renderMicro(curRange());
    }));
    const rs = $('micro-reset'); if (rs) rs.addEventListener('click', () => { M.sel = { c: null, s: null, a: null }; renderMicro(curRange()); });
  }

  /* ------------------------------------------------------------------
     Otimização V2 (100% filtrável)
  ------------------------------------------------------------------ */
  const V2PAL = ['#5fe3b0', '#e8b64a', '#5b9dff', '#f2637e', '#a99bf7', '#f4a93b', '#34d399', '#67e8f9', '#fb923c', '#c084fc'];
  // linhas por dia: ROAS c/OB+Up = (faturamento + order bump + upsell + downsell do dia) ÷ gasto, que é como as campanhas são otimizadas
  const V2LM = [['roas', 'ROAS c/OB+Up'], ['sales', 'Vendas'], ['rev', 'Faturamento']];
  const v2Val = (V, d) => { if (!(d.spend > 0)) return null; const m = V.lm; return m === 'sales' ? d.sales : m === 'rev' ? d.rev : (d.rev + (d.extra || 0)) / d.spend; };
  const v2Fmt = (V, v) => { if (v == null) return '—'; const m = V.lm; return m === 'sales' ? int(v) : m === 'rev' ? brl0(v) : rf(v); };
  const v2Axis = (V, v) => { const m = V.lm; return m === 'sales' ? int(Math.round(v)) : m === 'rev' ? brl0(v) : one(v); };
  const v2Label = V => (V.lm === 'sales' ? 'Vendas' : V.lm === 'rev' ? 'Faturamento' : 'ROAS c/OB+Up');
  // duas Otimizações V2 com as mesmas telas: a principal (conta principal da Meta + Google) e a da CA07.
  // Cada uma tem o próprio estado (V: filtro, seletor de linhas, ordenação) e os próprios elementos (p = prefixo dos ids).
  const V2I = {
    main: { p: 'v2', V: ST.v2, canal: true, inv: 'Meta c/ imposto + Google s/', rows: () => ST.META.grain.concat(ST.GOOG.grain) },
    c7: { p: 'v7', V: ST.v2c7, canal: false, inv: 'CA07 · Meta c/ imposto', rows: () => ST.CA07.grain }
  };
  // hook rate = reproduções de vídeo de 3 s ÷ impressões (só onde há dado de vídeo; sem reprodução = criativo sem vídeo)
  const hookOf = (vv, imv) => (imv > 0 && vv > 0 ? vv / imv * 100 : null);
  function v2Metrics(n) { return adMetrics(n); }
  // order bump (n.obRev), upsell e downsell (n.upRev) = valor real da linha, atribuído pela UTM
  function adMetrics(n) {
    const extra = extraOf(n);
    return { spend: n.spend, sales: n.sales, rev: n.rev, hook: hookOf(n.vv, n.imv),
      cpm: n.impr > 0 ? n.spend / n.impr * 1000 : null, ctr: n.impr > 0 ? n.clicks / n.impr * 100 : null, cpc: n.clicks > 0 ? n.spend / n.clicks : null,
      connect: n.lpv > 0 && n.clicks > 0 ? n.lpv / n.clicks * 100 : null, txchk: n.lpv > 0 ? n.checkout / n.lpv * 100 : null, txcpr: n.checkout > 0 ? n.sales / n.checkout * 100 : null,
      cpl: n.lpv > 0 && n.spendLp > 0 ? n.spendLp / n.lpv : null, cpchk: n.checkout > 0 && n.spendLp > 0 ? n.spendLp / n.checkout : null,
      convPag: n.clicks > 0 ? n.sales / n.clicks * 100 : null, cac: n.sales > 0 && n.spend > 0 ? n.spend / n.sales : null, ticket: n.sales > 0 ? n.rev / n.sales : null,
      up: n.up || 0, ds: n.ds || 0, txup: txUpOf(n), txds: txDsOf(n),
      roas: n.spend > 0 ? n.rev / n.spend : null, roasob: n.spend > 0 ? (n.rev + (n.obRev || 0)) / n.spend : null, roasobup: n.spend > 0 ? (n.rev + extra) / n.spend : null,
      lucro: n.rev + extra - n.spend };
  }
  function v2Group(rows, lvl) {
    const g = {};
    rows.forEach(x => { const key = lvl === 0 ? x.campaign : lvl === 1 ? x.campaign + '\u0001' + x.adset : x.campaign + '\u0001' + x.adset + '\u0001' + x.ad;
      let o = g[key]; if (!o) { o = g[key] = node(pretty(lvl === 0 ? x.campaign : lvl === 1 ? x.adset : x.ad), key); o.key = key; o.c = x.campaign; o.s = x.adset; o.a = x.ad; o.rows = []; }
      add(o, x); o.rows.push(x); });
    return Object.keys(g).map(k => g[k]).sort((a, b) => b.spend - a.spend);
  }
  const v2IsSel = (V, o, lvl) => { const s = V.sel; return lvl === 0 ? s.c === o.c : lvl === 1 ? s.c === o.c && s.s === o.s : s.c === o.c && s.s === o.s && s.a === o.a; };
  function v2Pick(I, lvl, o) {
    const V = I.V, s = V.sel;
    if (lvl === 0) V.sel = s.c === o.c ? { c: null, s: null, a: null } : { c: o.c, s: null, a: null };
    else if (lvl === 1) V.sel = s.c === o.c && s.s === o.s ? { c: o.c, s: null, a: null } : { c: o.c, s: o.s, a: null };
    else V.sel = s.c === o.c && s.s === o.s && s.a === o.a ? { c: o.c, s: o.s, a: null } : { c: o.c, s: o.s, a: o.a };
    renderV2(I, curRange());
  }
  function v2Kpis(I, m) {
    const lucro = m.lucro;
    let h = '<div class="hero"><div class="l">Investimento <small>(' + I.inv + ')</small></div><div class="v">' + brl(m.spend) + '</div><div class="f"><span>ROAS <b>' + (m.roas != null ? rf(m.roas) : '—') + '</b></span><span>Vendas <b>' + int(m.sales) + '</b></span></div></div>';
    h += kcard('', 'CPM', m.cpm != null ? brl(m.cpm) : '—', subRow('CTR', m.ctr != null ? pct(m.ctr) : '—') + subRow('CPC', m.cpc != null ? brl(m.cpc) : '—'));
    h += kcard('', 'Conv. página <small>(clique→venda)</small>', m.convPag != null ? pct(m.convPag) : '—', subRow('Connect <small>(LPV/clique)</small>', m.connect != null ? pct(m.connect) : '—') + subRow('Tx checkout <small>(LPV→chk)</small>', m.txchk != null ? pct(m.txchk) : '—'));
    h += kcard('hl', 'Faturamento', brl0(m.rev), subRow('Ticket médio', m.ticket != null ? brl(m.ticket) : '—') + subRow('Lucro c/ OB+Up', '<span class="' + (lucro >= 0 ? 'pos' : 'neg') + '">' + brl0(lucro) + '</span>'));
    h += kcard('hl', 'Vendas', int(m.sales), subRow('<b>CAC</b>', m.cac != null ? brl(m.cac) : '—') + subRow('Checkout→venda <small>(Meta)</small>', m.txcpr != null ? pct(m.txcpr) : '—'));
    const bw = clamp01((m.roas || 0) / 1.5) * 100, bc = m.roas >= 1 ? COL.grn : m.roas >= 0.8 ? COL.gold : COL.bad;
    h += kcard('gold', 'ROAS', m.roas != null ? rf(m.roas) : '—',
      subRow('ROAS c/ order bump', '<b style="color:var(--gold2)">' + (m.roasob != null ? rf(m.roasob) : '—') + '</b>') +
      subRow('ROAS c/ OB + upsell', '<b style="color:var(--gold2)">' + (m.roasobup != null ? rf(m.roasobup) : '—') + '</b>') +
      subRow('até o break-even (1,00)', m.roas >= 1 ? '✓ lucro' : m.roas != null ? pct(m.roas * 100) + ' do equilíbrio' : '—') +
      '<div class="mbar"><span style="width:' + bw.toFixed(0) + '%;background:' + bc + '"></span></div>');
    return h;
  }
  // extra = order bump + upsell + downsell do dia (valores reais das linhas, pela UTM): base do ROAS c/OB+Up das linhas
  const byDate = rows => { const bd = {}; rows.forEach(x => { const o = bd[x.date] || (bd[x.date] = { date: x.date, spend: 0, rev: 0, sales: 0, extra: 0 }); o.spend += x.spend; o.rev += x.rev; o.sales += x.sales; o.extra += extraOf(x); }); return Object.keys(bd).sort().map(d => bd[d]); };
  function v2Lines(I, host, groups, lvl) {
    if (!host) return;
    const V = I.V, s0 = V.sel, isRoas = V.lm === 'roas';
    let sub = groups;
    if (lvl === 0 && s0.c != null) sub = groups.filter(g => g.c === s0.c);
    else if (lvl === 1 && s0.s != null) sub = groups.filter(g => g.c === s0.c && g.s === s0.s);
    else if (lvl === 2 && s0.a != null) sub = groups.filter(g => g.c === s0.c && g.s === s0.s && g.a === s0.a);
    const top = sub.slice(0, 8), solo = top.length === 1;
    top.forEach(g => { g.series = byDate(g.rows); g.map = {}; g.series.forEach(d => { g.map[d.date] = d; }); });
    const dset = {}; top.forEach(g => g.series.forEach(d => { if (d.spend > 0) dset[d.date] = 1; }));
    const dates = Object.keys(dset).sort();
    if (!dates.length) { host.innerHTML = '<div class="empty">Sem dados no período p/ traçar as linhas.</div>'; return; }
    let maxV = isRoas ? 1 : 0; top.forEach(g => g.series.forEach(d => { const v = v2Val(V, d); if (v != null && v > maxV) maxV = v; })); if (maxV <= 0) maxV = 1;
    const W = 820, H = 240, pl = V.lm === 'rev' ? 56 : 44, pr = 14, pt = 14, pb = 26, pw = W - pl - pr, ph = H - pt - pb, base = pt + ph, n = dates.length;
    const xf = i => pl + (n > 1 ? pw / (n - 1) * i : pw / 2), yf = v => base - ph * clamp01(v / maxV);
    let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="' + v2Label(V) + ' por dia">' + gridLines(W, pl, pr, pt, ph, f => v2Axis(V, maxV * f), null);
    if (isRoas && maxV >= 1) { const yb = base - ph * (1 / maxV); s += '<line class="be" x1="' + pl + '" y1="' + f1(yb) + '" x2="' + (W - pr) + '" y2="' + f1(yb) + '"/>'; }
    top.forEach((g, gi) => { const c = V2PAL[gi % V2PAL.length], pts = [];
      dates.forEach((dt, i) => { const d = g.map[dt], v = d ? v2Val(V, d) : null; if (v != null) pts.push([xf(i), yf(v)]); });
      if (pts.length > 1) s += '<path d="' + pathOf(pts) + '" fill="none" stroke="' + c + '" stroke-width="2" opacity=".92"/>';
      pts.forEach(p => { s += '<circle cx="' + f1(p[0]) + '" cy="' + f1(p[1]) + '" r="2.1" fill="' + c + '"/>'; }); });
    xticks(n).forEach(i => { s += '<text class="ax" x="' + f1(xf(i)) + '" y="' + (H - 8) + '" text-anchor="middle">' + ddmm(dates[i]) + '</text>'; });
    const band = n > 1 ? pw / (n - 1) : pw;
    dates.forEach((dt, i) => { let x0 = xf(i) - band / 2; if (x0 < pl) x0 = pl; s += '<rect class="hit" data-i="' + i + '" x="' + f1(x0) + '" y="' + pt + '" width="' + f1(band) + '" height="' + ph + '" fill="transparent" pointer-events="all"/>'; });
    s += '</svg>';
    // nomes longos mostram o fim (o começo costuma ser igual em todas as campanhas: MPI | E4-VEN | ALL | …); o nome inteiro fica no título
    const legend = top.map((g, gi) => { const nm = !solo && g.name.length > 36 ? '…' + g.name.slice(-34) : g.name;
      return '<button type="button" class="leg' + (v2IsSel(V, g, lvl) ? ' on' : '') + '" data-key="' + encodeURIComponent(g.key) + '" title="' + esc(g.name) + '"><span class="dot" style="background:' + V2PAL[gi % V2PAL.length] + '"></span>' + esc(nm) + '</button>'; }).join('');
    host.innerHTML = '<div class="chart">' + s + '</div><div class="clegend left"><span class="metnote">linha = <b>' + v2Label(V) + '/dia</b></span>' + legend + '</div>';
    const byKey = {}; top.forEach(g => { byKey[g.key] = g; });
    host.querySelectorAll('.leg').forEach(b => b.addEventListener('click', () => { const g = byKey[decodeURIComponent(b.getAttribute('data-key'))]; if (g) v2Pick(I, lvl, g); }));
    host.querySelectorAll('.hit').forEach(rc => {
      rc.addEventListener('mousemove', e => { const dt = dates[+rc.getAttribute('data-i')], items = [];
        top.forEach((g, gi) => { const d = g.map[dt]; if (d && d.spend > 0) items.push({ nm: g.name, val: v2Val(V, d), spend: d.spend, roas: d.rev / d.spend, roasAll: (d.rev + d.extra) / d.spend, sales: d.sales, rev: d.rev, extra: d.extra, col: V2PAL[gi % V2PAL.length] }); });
        items.sort((a, b) => (b.val == null ? -1 : b.val) - (a.val == null ? -1 : a.val));
        let h = '<div class="d">' + ddmm(dt) + ' · ' + v2Label(V) + '</div>';
        if (!items.length) h += '<div class="s">sem gasto nesse dia</div>';
        else items.forEach(it => { const nm = it.nm.length > 30 ? '…' + it.nm.slice(-28) : it.nm;
          h += tr(esc(nm), it.col, v2Fmt(V, it.val)) + '<div class="m">gasto ' + brlx(it.spend) + ' · ROAS c/OB+Up ' + rf(it.roasAll) + ' · só MPI ' + rf(it.roas) + ' · ' + int(it.sales) + ' vd · fat ' + brl0(it.rev) + (it.extra ? ' + OB/Up ' + brl0(it.extra) : '') + '</div>'; });
        tip(h, e.clientX, e.clientY); });
      rc.addEventListener('mouseleave', untip); });
  }
  // colunas de upsell/downsell (as mesmas na Otimização V2 e na tabela Anúncios dos Criativos); 5º item = dica do cabeçalho
  const COL_UP = ['up', 'Up', 'hi', (o) => o.up, 'vendas do upsell (Lastro) atribuídas pela UTM'];
  const COL_DS = ['ds', 'DS', 'hi', (o) => o.ds, 'vendas do downsell (Lastro com desconto, para quem recusou o upsell)'];
  const COL_TXUP = ['txup', 'Tx Up', 'hi', (o, m) => m.txup, 'Up ÷ vendas, desde o início do upsell'];
  const COL_TXDS = ['txds', 'Tx DS', 'hi', (o, m) => m.txds, 'DS ÷ (vendas − Up), desde o início do downsell'];
  // ROAS e lucro com os extras: order bump, upsell e downsell reais da linha (atribuídos pela UTM)
  const COL_ROASOB = ['roasob', 'ROAS c/OB', 'hi', (o, m) => m.roasob, '(faturamento + order bump da linha) ÷ gasto'];
  const COL_ROASOBUP = ['roasobup', 'ROAS c/OB+Up', 'hi', (o, m) => m.roasobup, '(faturamento + order bump + upsell + downsell da linha) ÷ gasto'];
  const COL_LUCRO = ['lucro', 'Lucro c/ OB+Up', 'hi', (o, m) => m.lucro, 'faturamento + order bump + upsell + downsell da linha − gasto'];
  const thTitle = c => (c[4] ? c[4] + ' · ' : '') + 'clique p/ ordenar (melhor→pior) · de novo p/ inverter';
  const V2COLS = [
    ['name', null, 'az'], ['spend', 'Gasto', 'hi', (o) => o.spend], ['rev', 'Faturamento', 'hi', (o) => o.rev], ['roas', 'ROAS', 'hi', (o, m) => m.roas],
    COL_ROASOB, COL_ROASOBUP, ['sales', 'Vendas', 'hi', (o) => o.sales],
    COL_UP, COL_DS,
    ['cac', 'CAC', 'lo', (o, m) => m.cac], ['cpm', 'CPM', 'lo', (o, m) => m.cpm], ['ctr', 'CTR', 'hi', (o, m) => m.ctr], ['connect', 'Connect', 'hi', (o, m) => m.connect],
    ['cpl', 'Custo/LP', 'lo', (o, m) => m.cpl], ['convPag', 'Conv. pág.', 'hi', (o, m) => m.convPag], ['cpchk', 'Custo/CHK', 'lo', (o, m) => m.cpchk],
    ['txchk', 'Tx Chk', 'hi', (o, m) => m.txchk], ['txcpr', 'Tx Compra', 'hi', (o, m) => m.txcpr], COL_TXUP, COL_TXDS,
    COL_LUCRO
  ];
  // VSL (vturb) da linha, pela UTM: campanha = utm_campaign, conjunto = utm_term, anúncio = utm_content (só com dados da vturb)
  const vOf = o => o.vsl || {};
  const V2VSL = [
    ['vpr', 'Play rate', 'hi', (o) => vOf(o).pr, 'VSL (vturb): plays ÷ visitas da página da VSL'],
    ['vr1', 'Ret. 1 min', 'hi', (o) => vOf(o).r1, 'VSL (vturb): % de quem deu play que passou de 1:00'],
    ['vrp', 'Ret. pitch', 'hi', (o) => vOf(o).rp, 'VSL (vturb): % de quem deu play que chegou ao pitch'],
    ['vcv', 'Conv. VSL', 'hi', (o) => vOf(o).cr, 'VSL (vturb): conversões ÷ plays']
  ];
  const v2Cols = () => (ST.VSL && ST.VSL.ok ? V2COLS.concat(V2VSL) : V2COLS);
  function v2Sorted(V, list, lvl) {
    const s = V.sort[lvl], col = v2Cols().find(c => c[0] === s.k); if (!col) return list.slice();
    const rows = list.map(o => { const m = v2Metrics(o); let v = col[2] === 'az' ? String(o.name || '').toLowerCase() : col[3](o, m); if (typeof v === 'number' && !isFinite(v)) v = null; return { o, v }; });
    rows.sort((a, b) => {
      if (a.v == null && b.v == null) return (b.o.spend || 0) - (a.o.spend || 0);
      if (a.v == null) return 1; if (b.v == null) return -1;
      let q = col[2] === 'az' ? (a.v < b.v ? -1 : a.v > b.v ? 1 : 0) : col[2] === 'hi' ? b.v - a.v : a.v - b.v;
      if (s.rev) q = -q;
      return q !== 0 ? q : (b.o.spend || 0) - (a.o.spend || 0);
    });
    return rows.map(x => x.o);
  }
  function v2Table(I, host, title, hint, list, lvl) {
    if (!host) return;
    if (!list.length) { host.innerHTML = '<div class="card"><div class="ttl">' + title + '</div><div class="empty">Sem dados no período.</div></div>'; return; }
    const V = I.V, ss = V.sort[lvl], shown = v2Sorted(V, list, lvl).slice(0, 80), COLS = v2Cols(), hasV = COLS !== V2COLS;
    const medC = median(shown.map(o => (o.sales > 0 ? o.spend / o.sales : null)).filter(x => x != null));
    const lvLab = ['Campanha', 'Conjunto / Grupo', 'Anúncio'][lvl];
    const head = '<thead><tr>' + COLS.map(c => { const on = ss.k === c[0], lab = c[0] === 'name' ? lvLab : c[1];
      return '<th class="sort' + (on ? ' sorton' : '') + (V2VSL.indexOf(c) >= 0 ? ' vth' : '') + '" data-col="' + c[0] + '" title="' + esc(thTitle(c)) + '">' + lab + (on ? ' <span class="arr">' + (ss.rev ? '▲' : '▼') + '</span>' : '') + '</th>'; }).join('') + '</tr></thead>';
    const sortLab = ss.k === 'name' ? 'nome' : (COLS.find(c => c[0] === ss.k) || [, ''])[1];
    const ref = hasV ? list.vslRef : null;
    const body = shown.map(o => { const m = v2Metrics(o), sel = v2IsSel(V, o, lvl), lucro = m.lucro;
      return '<tr class="' + (sel ? 'sel' : '') + '" data-key="' + encodeURIComponent(o.key) + '"><td><span title="' + esc(o.name) + '">' + (sel ? '● ' : '') + esc(o.name) + '</span></td>' +
        '<td>' + brlx(o.spend) + '</td><td>' + brl0(o.rev) + '</td><td>' + (m.roas != null ? pillR(m.roas) : '—') + '</td><td>' + (m.roasob != null ? pillR(m.roasob) : '—') + '</td><td>' + (m.roasobup != null ? pillR(m.roasobup) : '—') + '</td>' +
        '<td>' + int(o.sales) + '</td><td>' + int(m.up) + '</td><td>' + int(m.ds) + '</td>' +
        '<td>' + (m.cac != null ? pillC(m.cac, medC) : '—') + '</td><td>' + (m.cpm != null ? brl0(m.cpm) : '—') + '</td><td>' + (m.ctr != null ? pct(m.ctr) : '—') + '</td>' +
        '<td>' + (m.connect != null ? pct(m.connect) : '—') + '</td><td>' + (m.cpl != null ? brl(m.cpl) : '—') + '</td><td>' + (m.convPag != null ? pct(m.convPag) : '—') + '</td>' +
        '<td>' + (m.cpchk != null ? brl(m.cpchk) : '—') + '</td><td>' + (m.txchk != null ? pct(m.txchk) : '—') + '</td><td>' + (m.txcpr != null ? pct(m.txcpr) : '—') + '</td>' +
        '<td>' + pctOr(m.txup) + '</td><td>' + pctOr(m.txds) + '</td>' +
        '<td class="' + (lucro >= 0 ? 'pos' : 'neg') + '">' + brl0(lucro) + '</td>' + (hasV ? vslCells(o.vsl, ref, lvl) : '') + '</tr>'; }).join('');
    const more = list.length > shown.length ? ' <span class="hint">· top ' + shown.length + ' de ' + list.length + ' por ' + sortLab + '</span>' : '';
    const note = (lvl === 0 ? '<div class="foot-note">' + esc(upsNote()) + '</div>' : '') + (hasV ? '<div class="foot-note">' + vslV2Note(lvl) + '</div>' : '');
    host.innerHTML = '<div class="card"><div class="ttl">' + title + ' <span class="hint">' + hint + '</span>' + more + '</div><div class="scroll"><table class="tbl v2tbl">' + head + '<tbody>' + body + '</tbody></table></div>' + note + '</div>';
    const byKey = {}; shown.forEach(o => { byKey[o.key] = o; });
    host.querySelectorAll('tbody tr').forEach(tr0 => tr0.addEventListener('click', () => { const o = byKey[decodeURIComponent(tr0.getAttribute('data-key'))]; if (o) v2Pick(I, lvl, o); }));
    host.querySelectorAll('th.sort').forEach(th => th.addEventListener('click', () => { const k = th.getAttribute('data-col'), s = V.sort[lvl]; if (s.k === k) s.rev = !s.rev; else { s.k = k; s.rev = false; } v2Table(I, host, title, hint, list, lvl); }));
  }
  // avisos no topo da Otimização V2 da CA07 (os mesmos da aba CA07)
  function renderV7Note() {
    const host = $('v7-note'); if (!host) return;
    const u = c7Untracked(), out = [];
    if (ST.C7.erro) out.push(insCard('pause', '⚠️', 'Leitura', 'A aba ' + esc(ST.C7.tab) + ' não foi lida nesta atualização', esc(ST.C7.erro) + '. Os números da CA07 voltam na próxima atualização.'));
    if (u) out.push(insCard('pause', '🔎', 'Rastreio', 'Nenhuma venda da planilha veio com a UTM destas campanhas',
      'A CA07 já gastou <b>' + brl0(u.sp) + '</b> e teve <b>' + int(u.chk) + '</b> checkouts iniciados, mas as vendas ainda não chegaram com o nome das campanhas dela. Veja o aviso na aba CA07.'));
    host.innerHTML = out.length ? '<div class="ins-grid" style="margin-bottom:16px">' + out.join('') + '</div>' : '';
  }
  function renderV2(I, r) {
    const P = id => $(I.p + '-' + id);
    if (!P('wrap')) return;
    const V = I.V, base = I.rows().filter(x => isISO(x.date) && inR(x.date, r) && (!I.canal || V.ch === 'geral' || x.channel === V.ch));
    if (V.sel.c != null && !base.some(x => x.campaign === V.sel.c)) V.sel = { c: null, s: null, a: null };
    else {
      if (V.sel.s != null && !base.some(x => x.campaign === V.sel.c && x.adset === V.sel.s)) { V.sel.s = null; V.sel.a = null; }
      if (V.sel.a != null && !base.some(x => x.campaign === V.sel.c && x.adset === V.sel.s && x.ad === V.sel.a)) V.sel.a = null;
    }
    const CH = [['geral', 'Geral'], ['meta', 'Meta'], ['google', 'Google']], again = () => renderV2(I, curRange());
    const pl = ST.period === 'custom' ? 'Personalizado' : (PRESETS.find(p => p[0] === ST.period) || [, 'Personalizado'])[1];
    const hasSel = V.sel.c != null || V.sel.s != null || V.sel.a != null;
    P('filters').innerHTML = '<span class="h">Período <small>(filtro do topo ↑)</small>:</span><span class="v2per">' + pl + '</span>' +
      (I.canal ? '<span class="h sep">Canal:</span>' + CH.map(c => '<button type="button" class="pbtn' + (V.ch === c[0] ? ' on' : '') + '" data-ch="' + c[0] + '">' + c[1] + '</button>').join('') : '') +
      '<span class="h sep">Linhas:</span>' + V2LM.map(x => '<button type="button" class="pbtn' + (V.lm === x[0] ? ' on' : '') + '" data-lm="' + x[0] + '">' + x[1] + '</button>').join('') +
      (hasSel ? '<button type="button" class="v2clr" id="' + I.p + '-clear">✕ limpar filtro</button>' : '');
    P('filters').querySelectorAll('[data-ch]').forEach(b => b.addEventListener('click', () => { V.ch = b.getAttribute('data-ch'); again(); }));
    P('filters').querySelectorAll('[data-lm]').forEach(b => b.addEventListener('click', () => { V.lm = b.getAttribute('data-lm'); again(); }));
    if (P('clear')) P('clear').addEventListener('click', () => { V.sel = { c: null, s: null, a: null }; again(); });
    const crumbs = ['<button type="button" class="crumb' + (V.sel.c == null ? ' cur' : '') + '" data-lvl="0">📊 Todas as campanhas</button>'];
    if (V.sel.c != null) crumbs.push('<button type="button" class="crumb' + (V.sel.s == null ? ' cur' : '') + '" data-lvl="1">' + esc(pretty(V.sel.c)) + '</button>');
    if (V.sel.s != null) crumbs.push('<button type="button" class="crumb' + (V.sel.a == null ? ' cur' : '') + '" data-lvl="2">' + esc(pretty(V.sel.s)) + '</button>');
    if (V.sel.a != null) crumbs.push('<span class="crumb cur">' + esc(pretty(V.sel.a)) + '</span>');
    P('crumb').innerHTML = crumbs.join(' <span style="color:var(--muted2)">›</span> ');
    P('crumb').querySelectorAll('button.crumb').forEach(b => b.addEventListener('click', () => { const l = +b.getAttribute('data-lvl');
      V.sel = l === 0 ? { c: null, s: null, a: null } : l === 1 ? { c: V.sel.c, s: null, a: null } : { c: V.sel.c, s: V.sel.s, a: null }; again(); }));
    if (I === V2I.c7) renderV7Note();
    const scope = base.filter(x => (V.sel.c == null || x.campaign === V.sel.c) && (V.sel.s == null || x.adset === V.sel.s) && (V.sel.a == null || x.ad === V.sel.a));
    const agg = node('', ''); scope.forEach(x => add(agg, x));
    P('kpi').innerHTML = v2Kpis(I, v2Metrics(agg));
    const days = byDate(scope).map(d => ({ date: d.date, label: ddmm(d.date), spend: d.spend, rev: d.rev, sales: d.sales, extra: d.extra }));
    if (days.length) chartSpendRev(P('daily'), days, { roasAll: true }); else P('daily').innerHTML = '<div class="empty">Sem dados no período.</div>';
    const campG = v2Group(base, 0);
    attachVsl(campG, 0, r);
    v2Table(I, P('tc'), 'Campanhas', 'clique numa linha p/ filtrar tudo · clique de novo p/ limpar', campG, 0);
    v2Lines(I, P('lc'), campG, 0);
    const conjG = v2Group(V.sel.c != null ? base.filter(x => x.campaign === V.sel.c) : base, 1);
    attachVsl(conjG, 1, r);
    v2Table(I, P('ts'), 'Conjuntos / Grupos', V.sel.c != null ? 'da campanha selecionada' : 'todos · selecione uma campanha p/ focar', conjG, 1);
    v2Lines(I, P('ls'), conjG, 1);
    const adRows = V.sel.s != null ? base.filter(x => x.campaign === V.sel.c && x.adset === V.sel.s) : V.sel.c != null ? base.filter(x => x.campaign === V.sel.c) : base;
    const adG = v2Group(adRows, 2);
    attachVsl(adG, 2, r);
    v2Table(I, P('ta'), 'Anúncios', V.sel.s != null ? 'do conjunto selecionado' : V.sel.c != null ? 'da campanha selecionada' : 'todos', adG, 2);
    v2Lines(I, P('la'), adG, 2);
    const vd = {}; scope.forEach(x => { const o = vd[x.date] || (vd[x.date] = Object.assign({ date: x.date, spend: 0, rev: 0, sales: 0, impr: 0, clicks: 0, lpv: 0, checkout: 0, spendLp: 0 }, UPS0())); ['spend', 'rev', 'sales', 'impr', 'clicks', 'lpv', 'checkout'].forEach(k => { o[k] += x[k]; }); o.spendLp += spendLpOf(x); addUps(o, x); });
    const vdRows = Object.keys(vd).map(k => vd[k]), vdOB = {}; vdRows.forEach(x => { vdOB[x.date] = extraOf(x); });
    dailyTable(P('dt'), vdRows, vdOB, { custos: true, upds: true });
  }

  /* ------------------------------------------------------------------
     Criativos: hook rate dos últimos 7 dias + tabela de anúncios com hook rate
  ------------------------------------------------------------------ */
  // o mesmo criativo com nomes levemente diferentes (".mp4", "— Cópia") conta como um só
  const cleanCreative = name => String(name || '').replace(/[\s=_.,;:—–-]+$/, '').replace(/\s*[—–-]+\s*c[oó]pia(\s*\d+)?\s*$/i, '')
    .replace(/\.(mp4|mov|m4v|webm|jpe?g|png|gif)\s*$/i, '').replace(/[\s=_.,;:—–-]+$/, '').replace(/\s+/g, ' ').trim();
  const creativeKey = name => cleanCreative(name).toLowerCase();
  function hookCls(h, avg) { if (h == null || !(avg > 0)) return 'r-n'; const q = h / avg; return q >= 1.1 ? 'r-g' : q >= 0.9 ? 'r-a' : 'r-r'; }
  function hookHeat(h, avg) {
    if (h == null || !(avg > 0)) return '';
    const q = h / avg - 1, a = (0.10 + 0.42 * clamp01(Math.abs(q) / 0.4)).toFixed(3);
    return 'background:' + (q >= 0 ? 'rgba(35,194,134,' : 'rgba(242,99,126,') + a + ')';
  }
  const pp = v => (v > 0 ? '+' : v < 0 ? '−' : '') + NF1.format(Math.abs(v)) + ' p.p.';
  function trendPP(v) {
    if (v == null) return '<span class="t-na">—</span>';
    if (Math.abs(v) < 0.3) return '<span class="t-eq">➡ ' + pp(v) + '</span>';
    return '<span class="' + (v > 0 ? 't-up' : 't-down') + '">' + (v > 0 ? '▲ ' : '▼ ') + pp(v) + '</span>';
  }
  const MIN_IMP = [[0, 'Todos'], [1000, '1 mil+'], [5000, '5 mil+'], [20000, '20 mil+']];
  // últimos 7 dias (inclui hoje), por criativo, só Meta
  function hookWeek() {
    const end = endRef(), days = []; for (let i = 6; i >= 0; i--) days.push(addDays(end, -i));
    const w = [days[0], days[6]], map = Object.create(null), dayAcc = {};   // sem protótipo: anúncio chamado "constructor" não colide
    let accV = 0, accI = 0, accImpr = 0, accSp = 0, accS = 0, accR = 0;
    days.forEach(d => { dayAcc[d] = { vv: 0, imv: 0 }; });
    ST.META.grain.forEach(x => {
      if (!inR(x.date, w)) return;
      // conta inteira = tudo da Meta na janela, inclusive vendas sem rastreio (que não entram em nenhum criativo)
      accV += x.vv; accI += x.imv; accImpr += x.impr; accSp += x.spend; accS += x.sales; accR += x.rev;
      dayAcc[x.date].vv += x.vv; dayAcc[x.date].imv += x.imv;
      if (!x.ad || x.ad === SEM) return;
      const k = creativeKey(x.ad); if (!k) return;
      const o = map[k] || (map[k] = { key: k, names: Object.create(null), camps: Object.create(null), impr: 0, vv: 0, imv: 0, spend: 0, sales: 0, rev: 0, d: {} });
      o.names[x.ad] = (o.names[x.ad] || 0) + x.impr + 1; o.camps[x.campaign] = 1;
      o.impr += x.impr; o.vv += x.vv; o.imv += x.imv; o.spend += x.spend; o.sales += x.sales; o.rev += x.rev;
      const q = o.d[x.date] || (o.d[x.date] = { vv: 0, imv: 0 }); q.vv += x.vv; q.imv += x.imv;
    });
    const part = (dmap, ds) => { let v = 0, i = 0; ds.forEach(d => { const q = dmap[d]; if (q) { v += q.vv; i += q.imv; } }); return hookOf(v, i); };
    const trendOf = dmap => { const a = part(dmap, days.slice(0, 4)), b = part(dmap, days.slice(4)); return a != null && b != null ? b - a : null; };
    const list = Object.keys(map).map(k => {
      const o = map[k];
      o.variants = Object.keys(o.names).sort((a, b) => o.names[b] - o.names[a]);
      o.name = cleanCreative(o.variants[0]);
      o.hook = hookOf(o.vv, o.imv); o.trend = trendOf(o.d); o.roas = o.spend > 0 ? o.rev / o.spend : null;
      o.daily = days.map(d => (o.d[d] ? hookOf(o.d[d].vv, o.d[d].imv) : null));
      return o;
    });
    const acc = { name: 'Conta inteira (média)', hook: hookOf(accV, accI), trend: trendOf(dayAcc), daily: days.map(d => hookOf(dayAcc[d].vv, dayAcc[d].imv)),
      impr: accImpr, spend: accSp, sales: accS, rev: accR, roas: accSp > 0 ? accR / accSp : null, imv: accI };
    return { days, list, acc };
  }
  function hookSortVal(o, k) {
    if (k === 'name') return String(o.name || '').toLowerCase();
    if (/^d[0-6]$/.test(k)) return o.daily[+k[1]];
    return o[k];
  }
  function renderHookWeek() {
    const C = ST.cri, H = hookWeek(), A = H.acc, today = todayISO();
    $('cri-vol').innerHTML = '<span class="h">Volume mínimo <small>(impressões em 7 dias)</small>:</span>' +
      MIN_IMP.map(x => '<button type="button" class="pbtn' + (C.minImp === x[0] ? ' on' : '') + '" data-min="' + x[0] + '">' + x[1] + '</button>').join('');
    $('cri-vol').querySelectorAll('[data-min]').forEach(b => b.addEventListener('click', () => { C.minImp = +b.getAttribute('data-min'); renderHookWeek(); }));
    const host = $('cri-hook'), tiles = $('cri-tiles');
    if (!(A.imv > 0)) {
      tiles.hidden = true;
      host.innerHTML = '<div class="empty">Ainda não há reproduções de vídeo de 3 segundos nos últimos 7 dias. Elas vêm da coluna K ("Action Video View (3s)") da aba MPI | META, gravada pelo extrator. Depois que o extrator gravar essa coluna, clique em Atualizar dados.</div>';
      return;
    }
    const vol = H.list.filter(o => o.impr >= C.minImp && o.hook != null);
    const best = vol.slice().sort((a, b) => b.hook - a.hook)[0];
    const moves = vol.filter(o => o.trend != null), rise = moves.slice().sort((a, b) => b.trend - a.trend)[0], fall = moves.slice().sort((a, b) => a.trend - b.trend)[0];
    const tile = (l, v, sub) => '<div class="mt"><div class="l">' + l + '</div><div class="v">' + v + '</div><div class="t">' + sub + '</div></div>';
    tiles.hidden = false;
    tiles.innerHTML =
      tile('Hook rate da conta · 7 dias', A.hook != null ? pct(A.hook) : '—', ddmm(H.days[0]) + ' a ' + ddmm(H.days[6]) + ' · ' + trendPP(A.trend)) +
      tile('Melhor hook da semana', best ? pct(best.hook) : '—', best ? '<span title="' + esc(best.name) + '">' + esc(best.name) + '</span>' : 'nenhum criativo com esse volume') +
      tile('Maior alta na semana', rise && rise.trend > 0 ? '<span class="t-up">' + pp(rise.trend) + '</span>' : '—', rise && rise.trend > 0 ? esc(rise.name) : 'nenhum subindo') +
      tile('Maior queda na semana', fall && fall.trend < 0 ? '<span class="t-down">' + pp(fall.trend) + '</span>' : '—', fall && fall.trend < 0 ? esc(fall.name) : 'nenhum caindo');
    const ss = C.hsort, rows = H.list.filter(o => o.impr >= C.minImp);
    rows.sort((a, b) => {
      const va = hookSortVal(a, ss.k), vb = hookSortVal(b, ss.k);
      if (va == null && vb == null) return b.impr - a.impr;
      if (va == null) return 1; if (vb == null) return -1;
      let q = ss.k === 'name' ? (va < vb ? -1 : va > vb ? 1 : 0) : vb - va;
      if (ss.rev) q = -q;
      return q !== 0 ? q : b.impr - a.impr;
    });
    const cols = [['name', 'Criativo'], ['hook', 'Hook 7 dias']].concat(H.days.map((d, i) => ['d' + i, d === today ? 'Hoje' : ddmm(d)]))
      .concat([['trend', 'Tendência'], ['impr', 'Impressões'], ['spend', 'Gasto'], ['sales', 'Vendas'], ['roas', 'ROAS']]);
    const head = '<thead><tr>' + cols.map(c => { const on = ss.k === c[0];
      return '<th class="sort' + (on ? ' sorton' : '') + '" data-col="' + c[0] + '" title="clique p/ ordenar (melhor→pior) · de novo p/ inverter">' + c[1] + (on ? ' <span class="arr">' + (ss.rev ? '▲' : '▼') + '</span>' : '') + '</th>'; }).join('') + '</tr></thead>';
    const line = (o, isAcc) => '<td>' + (isAcc ? '<b>' + esc(o.name) + '</b>' : '<span title="' + esc((o.variants || [o.name]).join(' / ') + ' · campanhas: ' + Object.keys(o.camps).join(' | ')) + '">' + esc(o.name) + '</span>') + '</td>' +
      '<td>' + (o.hook != null ? '<span class="pill ' + (isAcc ? 'r-n' : hookCls(o.hook, A.hook)) + '">' + pct(o.hook) + '</span>' : '—') + '</td>' +
      o.daily.map((h, i) => '<td><span class="heat hk" style="' + (isAcc ? '' : hookHeat(h, A.daily[i])) + '">' + (h != null ? pct(h) : '—') + '</span></td>').join('') +
      '<td>' + trendPP(o.trend) + '</td><td>' + int(o.impr) + '</td><td>' + brlx(o.spend) + '</td><td>' + int(o.sales) + '</td><td>' + (o.roas != null ? pillR(o.roas) : '—') + '</td>';
    const body = rows.length ? rows.map(o => '<tr>' + line(o, false) + '</tr>').join('') : '<tr><td colspan="' + cols.length + '" class="empty">Nenhum criativo com esse volume de impressões nos últimos 7 dias.</td></tr>';
    host.innerHTML = '<div class="hint-line">' + int(rows.length) + ' criativo' + (rows.length === 1 ? '' : 's') + (C.minImp ? ' com ' + int(C.minImp) + '+ impressões' : '') + ' · ' + int(H.list.filter(o => o.hook != null).length) + ' com vídeo na semana</div>' +
      '<div class="scroll"><table class="tbl hooktbl">' + head + '<tbody>' + body + '</tbody><tfoot><tr>' + line(A, true) + '</tr></tfoot></table></div>';
    host.querySelectorAll('th.sort').forEach(th => th.addEventListener('click', () => { const k = th.getAttribute('data-col'); if (ss.k === k) ss.rev = !ss.rev; else { ss.k = k; ss.rev = false; } renderHookWeek(); }));
  }
  // tabela "Anúncios" da Otimização V2, com o hook rate entre o CTR e o Connect
  const CRCOLS = [
    ['name', 'Anúncio', 'az'], ['spend', 'Gasto', 'hi', (o) => o.spend], ['rev', 'Faturamento', 'hi', (o) => o.rev], ['roas', 'ROAS', 'hi', (o, m) => m.roas],
    COL_ROASOB, COL_ROASOBUP, ['sales', 'Vendas', 'hi', (o) => o.sales],
    COL_UP, COL_DS,
    ['cac', 'CAC', 'lo', (o, m) => m.cac], ['cpm', 'CPM', 'lo', (o, m) => m.cpm], ['ctr', 'CTR', 'hi', (o, m) => m.ctr], ['hook', 'Hook rate', 'hi', (o, m) => m.hook],
    ['connect', 'Connect', 'hi', (o, m) => m.connect], ['cpl', 'Custo/LP', 'lo', (o, m) => m.cpl], ['convPag', 'Conv. pág.', 'hi', (o, m) => m.convPag],
    ['cpchk', 'Custo/CHK', 'lo', (o, m) => m.cpchk], ['txchk', 'Tx Chk', 'hi', (o, m) => m.txchk],
    ['txcpr', 'Tx Compra', 'hi', (o, m) => m.txcpr], COL_TXUP, COL_TXDS, COL_LUCRO
  ];
  function renderCriAds(r) {
    const C = ST.cri, host = $('cri-ads'); if (!host) return;
    const CH = [['geral', 'Geral'], ['meta', 'Meta'], ['google', 'Google']];
    $('cri-ch').innerHTML = '<span class="h">Canal:</span>' + CH.map(c => '<button type="button" class="pbtn' + (C.ch === c[0] ? ' on' : '') + '" data-ch="' + c[0] + '">' + c[1] + '</button>').join('');
    $('cri-ch').querySelectorAll('[data-ch]').forEach(b => b.addEventListener('click', () => { C.ch = b.getAttribute('data-ch'); renderCriAds(curRange()); }));
    const base = ST.META.grain.concat(ST.GOOG.grain).filter(x => isISO(x.date) && inR(x.date, r) && (C.ch === 'geral' || x.channel === C.ch));
    let accV = 0, accI = 0; base.forEach(x => { accV += x.vv; accI += x.imv; });
    const accHook = hookOf(accV, accI), list = v2Group(base, 2);
    if (!list.length) { host.innerHTML = '<div class="empty">Sem dados no período.</div>'; $('cri-ads-more').innerHTML = ''; return; }
    const ss = C.sort, col = CRCOLS.find(c => c[0] === ss.k) || CRCOLS[1];
    const rows = list.map(o => { const m = adMetrics(o); let v = col[2] === 'az' ? String(o.name || '').toLowerCase() : col[3](o, m); if (typeof v === 'number' && !isFinite(v)) v = null; return { o, m, v }; });
    rows.sort((a, b) => {
      if (a.v == null && b.v == null) return (b.o.spend || 0) - (a.o.spend || 0);
      if (a.v == null) return 1; if (b.v == null) return -1;
      let q = col[2] === 'az' ? (a.v < b.v ? -1 : a.v > b.v ? 1 : 0) : col[2] === 'hi' ? b.v - a.v : a.v - b.v;
      if (ss.rev) q = -q;
      return q !== 0 ? q : (b.o.spend || 0) - (a.o.spend || 0);
    });
    const shown = rows.slice(0, 80);
    const medC = median(shown.map(x => (x.o.sales > 0 ? x.o.spend / x.o.sales : null)).filter(x => x != null));
    const head = '<thead><tr>' + CRCOLS.map(c => { const on = ss.k === c[0];
      return '<th class="sort' + (on ? ' sorton' : '') + '" data-col="' + c[0] + '" title="' + esc(thTitle(c)) + '">' + c[1] + (on ? ' <span class="arr">' + (ss.rev ? '▲' : '▼') + '</span>' : '') + '</th>'; }).join('') + '</tr></thead>';
    const body = shown.map(x => { const o = x.o, m = x.m, lucro = m.lucro;
      return '<tr><td><span title="' + esc(o.name + ' · ' + pretty(o.c) + ' › ' + pretty(o.s)) + '">' + esc(o.name) + '</span></td>' +
        '<td>' + brlx(o.spend) + '</td><td>' + brl0(o.rev) + '</td><td>' + (m.roas != null ? pillR(m.roas) : '—') + '</td><td>' + (m.roasob != null ? pillR(m.roasob) : '—') + '</td><td>' + (m.roasobup != null ? pillR(m.roasobup) : '—') + '</td>' +
        '<td>' + int(o.sales) + '</td><td>' + int(m.up) + '</td><td>' + int(m.ds) + '</td>' +
        '<td>' + (m.cac != null ? pillC(m.cac, medC) : '—') + '</td><td>' + (m.cpm != null ? brl0(m.cpm) : '—') + '</td><td>' + (m.ctr != null ? pct(m.ctr) : '—') + '</td>' +
        '<td>' + (m.hook != null ? '<span class="pill ' + hookCls(m.hook, accHook) + '">' + pct(m.hook) + '</span>' : '—') + '</td>' +
        '<td>' + (m.connect != null ? pct(m.connect) : '—') + '</td><td>' + (m.cpl != null ? brl(m.cpl) : '—') + '</td><td>' + (m.convPag != null ? pct(m.convPag) : '—') + '</td>' +
        '<td>' + (m.cpchk != null ? brl(m.cpchk) : '—') + '</td><td>' + (m.txchk != null ? pct(m.txchk) : '—') + '</td><td>' + (m.txcpr != null ? pct(m.txcpr) : '—') + '</td>' +
        '<td>' + pctOr(m.txup) + '</td><td>' + pctOr(m.txds) + '</td>' +
        '<td class="' + (lucro >= 0 ? 'pos' : 'neg') + '">' + brl0(lucro) + '</td></tr>'; }).join('');
    const sortLab = ss.k === 'name' ? 'nome' : col[1];
    $('cri-ads-more').innerHTML = list.length > shown.length ? '· top ' + shown.length + ' de ' + list.length + ' por ' + sortLab : '· ' + list.length + ' anúncios';
    host.innerHTML = '<div class="scroll"><table class="tbl crtbl">' + head + '<tbody>' + body + '</tbody></table></div><div class="foot-note">' + esc(upsNote()) + '</div>';
    host.querySelectorAll('th.sort').forEach(th => th.addEventListener('click', () => { const k = th.getAttribute('data-col'); if (ss.k === k) ss.rev = !ss.rev; else { ss.k = k; ss.rev = false; } renderCriAds(curRange()); }));
  }
  function renderCriativos(r) { if (!$('cri-hook')) return; renderHookWeek(); renderCriAds(r); }

  /* ------------------------------------------------------------------
     VSL (vturb): curva de retenção, métricas por dia, ranking de criativos e leituras
     Os números vêm de model.vsl (src/vturb.js): no claude.ai, lido pelo conector VTurb; no site do GitHub, pela
     API de Analytics da vturb a cada publicação (scripts/vturb-api.js, segredo VTURB_TOKEN).
     Visitas e plays = sessões únicas · play rate = plays ÷ visitas · ret. 1 min = % de quem deu play que passou de 1:00 ·
     ret. pitch = % de quem deu play que chegou ao pitch · conv. VSL = conversões ÷ plays (vturb, pelo xcod da Hotmart)
  ------------------------------------------------------------------ */
  const normK = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toLowerCase();
  const mmss = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + pad2(s % 60); };
  const pt1 = v => (v >= 0 ? '+' : '−') + one(Math.abs(v)) + ' pt';
  const pctS = v => (Math.abs(v - Math.round(v)) < 0.05 ? int(v) : one(v)) + '%';
  const VPAL = ['#5fe3b0', '#e8b64a', '#5b9dff', '#f2637e', '#a99bf7', '#f4a93b'];
  const vColor = p => VPAL[p.i % VPAL.length];          // cor fixa por VSL (não muda com o período)
  // "VSL MPI V26 [LEAD 3] [$147].mp4" -> "V26 · Lead 3 · R$ 147"
  function vslShort(n) {
    const s = String(n || '').replace(/\.(mp4|mov|m4v|webm)\s*$/i, '').trim(), out = [];
    const ver = s.match(/\bV\d+\b/i); if (ver) out.push(ver[0].toUpperCase());
    (s.match(/\[[^\]]+\]/g) || []).forEach(b => { const x = b.slice(1, -1).trim(); if (!x) return;
      if (/^\$\s*\d/.test(x)) out.push('R$ ' + x.replace(/^\$\s*/, '')); else if (/^lead\s*\d+$/i.test(x)) out.push('Lead ' + x.replace(/\D+/g, '')); else out.push(x); });
    return out.length ? out.join(' · ') : (s || 'VSL');
  }
  function prepVsl(m) {
    const V = { ok: false, players: [], byDay: {}, dates: [], idx: [{}, {}, {}], at: '', atBR: '', de: '', ate: '' };
    if (!m || !Array.isArray(m.days) || !Array.isArray(m.players) || !m.days.length) return V;
    V.players = m.players.map((p, i) => ({ i, id: p.id, n: p.n || p.id, short: vslShort(p.n), dur: +p.dur || 0, pitch: p.pitch != null && isFinite(+p.pitch) ? +p.pitch : null,
      t: p.t || '', pct: p.pct != null ? +p.pct : null, on: !!p.on }));
    m.days.forEach(x => { if (!isISO(x.d) || !V.players[x.p]) return; (V.byDay[x.d] || (V.byDay[x.d] = [])).push(x); });
    V.dates = Object.keys(V.byDay).sort();
    const names = m.names || [];
    // linhas por UTM: [dia, VSL, campo (0 campanha, 1 conjunto, 2 anúncio), nome, visitas, plays, pitch, abaixo do pitch, conversões, receita, passaram de 1 min, base de 1 min]
    (m.keys || []).forEach(k => { const nm = names[k[3]], M = V.idx[k[2]]; if (nm == null || !M || !isISO(k[0])) return;
      const key = normK(nm); (M[key] || (M[key] = { name: nm, rows: [] })).rows.push(k); });
    V.ok = V.dates.length > 0; V.at = m.at || ''; V.atBR = m.atBR || ''; V.de = V.dates[0] || ''; V.ate = V.dates[V.dates.length - 1] || '';
    V.janela = +m.janela || 0;                          // dias da janela da leitura (src/vturb.js, CFG.DAYS)
    V.src = m.src || 'mcp';                             // 'mcp' = conector do claude.ai · 'api' = API de Analytics (site)
    return V;
  }
  const VZ = () => ({ uv: 0, up: 0, cv: 0, rv: 0, pa: 0, pd: 0, r60: 0, rd: 0, cvd: 0, n: 0 });
  // dia de uma VSL; curva e pitch só dos dias com detalhe (det), e a conversão desses dias em cvd
  function addDay(o, x) {
    o.uv += x.uv || 0; o.up += x.up || 0; o.cv += x.cv || 0; o.rv += x.rv || 0; o.n++;
    if (x.det && x.rd > 0) { o.pa += x.pa || 0; o.pd += x.rd; o.r60 += x.r60 || 0; o.rd += x.rd; o.cvd += x.cv || 0; }
  }
  function vslTot(r, ps) { const o = VZ(); ST.VSL.dates.forEach(d => { if (inR(d, r)) ST.VSL.byDay[d].forEach(x => { if (!ps || ps.has(x.p)) addDay(o, x); }); }); return o; }
  function addKey(o, k) { o.uv += k[4]; o.up += k[5]; o.pa += k[6]; o.pd += k[6] + k[7]; o.cv += k[8]; o.rv += k[9]; o.r60 += k[10]; o.rd += k[11]; o.n++; }
  function keyAgg(f, name, r, ps) { const e = ST.VSL.idx[f][normK(name)]; if (!e) return null; const o = VZ(); e.rows.forEach(k => { if (inR(k[0], r) && (!ps || ps.has(k[1]))) addKey(o, k); }); return o.n ? o : null; }
  function fieldTot(f, r, ps) { const o = VZ(), M = ST.VSL.idx[f]; Object.keys(M).forEach(key => M[key].rows.forEach(k => { if (inR(k[0], r) && (!ps || ps.has(k[1]))) addKey(o, k); })); return o; }
  // métricas em % e os números por trás de cada uma (para o teste de diferença)
  function vMet(o) {
    if (!o) return null;
    return { uv: o.uv, up: o.up, cv: o.cv, rv: o.rv, pa: o.pa, pd: o.pd, r60: o.r60, rd: o.rd, cvd: o.cvd,
      pr: o.uv > 0 ? o.up / o.uv * 100 : null, r1: o.rd > 0 ? o.r60 / o.rd * 100 : null, rp: o.pd > 0 ? o.pa / o.pd * 100 : null, cr: o.up > 0 ? o.cv / o.up * 100 : null };
  }
  const VND = { pr: ['up', 'uv'], r1: ['r60', 'rd'], rp: ['pa', 'pd'], cr: ['cv', 'up'] };
  // teste de duas proporções: z de (x1 de n1) contra (x2 de n2)
  function zTwo(x1, n1, x2, n2) { if (!(n1 > 0) || !(n2 > 0)) return 0; const p = (x1 + x2) / (n1 + n2), se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2)); return se > 0 ? (x1 / n1 - x2 / n2) / se : 0; }
  // verde/vermelho só quando a linha difere do resto com 95% de confiança e por mais de 5% do valor
  function vSig(m, tot, k) {
    if (!m || !tot || m[k] == null || tot[k] == null) return '';
    const nd = VND[k], x1 = m[nd[0]], n1 = m[nd[1]], x2 = tot[nd[0]] - x1, n2 = tot[nd[1]] - n1;
    if (!(n1 >= 30) || !(n2 > 0) || !(x2 >= 0)) return '';
    const p2 = x2 / n2; if (!(p2 > 0) || Math.abs((x1 / n1) / p2 - 1) < 0.05) return '';
    const z = zTwo(x1, n1, x2, n2);
    return z >= 1.96 ? 'vg' : z <= -1.96 ? 'vr' : '';
  }
  // Otimização V2: VSL de cada campanha (utm_campaign), conjunto (utm_term) ou anúncio (utm_content), no período
  function attachVsl(list, lvl, r) {
    if (!ST.VSL || !ST.VSL.ok) return;
    list.vslRef = vMet(fieldTot(lvl, r, null));
    list.forEach(o => { const nm = lvl === 0 ? o.c : lvl === 1 ? o.s : o.a; o.vsl = nm && nm !== SEM ? vMet(keyAgg(lvl, nm, r, null)) : null; });
  }
  function vslCells(m, ref) {
    if (!m) return '<td>—</td><td>—</td><td>—</td><td>—</td>';
    const cell = (k, label) => { const v = m[k]; if (v == null) return '<td>—</td>'; const cls = vSig(m, ref, k);
      return '<td' + (cls ? ' class="' + cls + '"' : '') + ' title="' + esc(label) + '">' + pct(v) + '</td>'; };
    return cell('pr', int(m.up) + ' plays de ' + int(m.uv) + ' visitas') + cell('r1', int(m.r60) + ' de ' + int(m.rd) + ' plays passaram de 1:00') +
      cell('rp', int(m.pa) + ' de ' + int(m.pd) + ' plays chegaram ao pitch') + cell('cr', int(m.cv) + ' conversões em ' + int(m.up) + ' plays');
  }
  function vslV2Note(lvl) {
    const V = ST.VSL, lv = ['da campanha (utm_campaign)', 'do conjunto (utm_term)', 'do anúncio (utm_content)'][lvl];
    return '<b>Play rate, Ret. 1 min, Ret. pitch e Conv. VSL</b> vêm da vturb (VSLs do MPI), pelo nome ' + lv + ', com dados de ' + ddmm(V.de) + ' a ' + ddmm(V.ate) + (V.janela ? ', só os últimos ' + V.janela + ' dias' : '') + ' (lidos em ' + esc(V.atBR || '—') + ')' +
      (lvl === 1 ? ' · a vturb não cruza conjunto com campanha: conjuntos com o mesmo nome em campanhas diferentes mostram a soma' : lvl === 2 ? ' · a vturb não cruza anúncio com conjunto: o anúncio mostra a soma de todos os conjuntos em que rodou' : '') +
      ' · verde/vermelho = acima/abaixo do resto com 95% de confiança · passe o mouse num número p/ ver a base';
  }
  function vslEmpty() {
    const inArt = !!(root.claude && typeof root.claude.use === 'function'), er = ST.model && ST.model.vslErro;
    return card('🎥 VSL', '', '<div class="vsl-empty">' + (er ? '<p class="warn">A última leitura da vturb não deu certo: ' + esc(er) + '.</p>' : '') +
      (inArt ? 'Os números da VSL vêm da vturb. Clique em <b>Atualizar dados</b> (no alto, à direita): além das planilhas, o dashboard lê a vturb pelo conector <b>VTurb</b> da sua conta do claude.ai. Na primeira vez o claude.ai pede permissão para usar a vturb e a leitura leva 1 a 2 minutos; depois, poucos segundos.'
        : 'Os números da VSL vêm da vturb. Esta versão lê a vturb sozinha a cada atualização, pela API de Analytics da vturb, quando a chave da API está salva no GitHub (segredo <b>VTURB_TOKEN</b>). Enquanto ela não estiver lá, a VSL só aparece no dashboard do claude.ai.') + '</div>');
  }
  function vslPlayersIn(r) {
    const acc = {};
    ST.VSL.dates.forEach(d => { if (inR(d, r)) ST.VSL.byDay[d].forEach(x => { const o = acc[x.p] || (acc[x.p] = { p: ST.VSL.players[x.p], up: 0, uv: 0 }); o.up += x.up || 0; o.uv += x.uv || 0; }); });
    return Object.keys(acc).map(k => acc[k]).filter(o => o.up > 0).sort((a, b) => b.up - a.up);
  }
  // curva de retenção de uma VSL no período: soma as saídas de cada dia (a cada 5 s) e refaz a curva
  function vslCurve(pi, r) {
    const acc = {}; let n = 0;
    ST.VSL.dates.forEach(d => { if (!inR(d, r)) return; ST.VSL.byDay[d].forEach(x => { if (x.p !== pi || !x.det || !Array.isArray(x.cu)) return;
      for (let i = 0; i + 1 < x.cu.length; i += 2) { const s = +x.cu[i], k = +x.cu[i + 1]; if (k > 0) { acc[s] = (acc[s] || 0) + k; n += k; } } }); });
    if (!n) return null;
    const secs = Object.keys(acc).map(Number).sort((a, b) => a - b), end = secs[secs.length - 1], pts = [];
    let j = 0, gone = 0;
    for (let s = 0; ; s += 5) { const t = Math.min(s, end); while (j < secs.length && secs[j] < t) { gone += acc[secs[j]]; j++; } pts.push([t, (1 - gone / n) * 100]); if (t >= end) break; }
    return { n, pts, end };
  }
  const retAt = (c, s) => { let v = 100; for (let i = 0; i < c.pts.length && c.pts[i][0] <= s; i++) v = c.pts[i][1]; return v; };
  function vslChart(host, lines) {
    if (!lines.length) { host.innerHTML = '<div class="empty">Sem curva de retenção no período (a curva vem dos dias com pelo menos 20 plays).</div>'; return; }
    const W = 820, H = 290, pl = 42, pr = 14, pt = 16, pb = 30, pw = W - pl - pr, ph = H - pt - pb, base = pt + ph;
    const maxX = Math.max(60, ...lines.map(l => l.c.end)), xf = s => pl + pw * s / maxX, yf = v => base - ph * clamp01(v / 100);
    let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Curva de retenção da VSL">';
    [0, 25, 50, 75, 100].forEach(v => { const y = yf(v); s += '<line class="gl" x1="' + pl + '" y1="' + f1(y) + '" x2="' + (W - pr) + '" y2="' + f1(y) + '"/><text class="ax" x="' + (pl - 5) + '" y="' + f1(y + 3) + '" text-anchor="end">' + v + '%</text>'; });
    const step = maxX > 1500 ? 300 : maxX > 900 ? 120 : 60;
    for (let t = 0; t <= maxX; t += step) s += '<text class="ax" x="' + f1(xf(t)) + '" y="' + (H - 10) + '" text-anchor="middle">' + mmss(t) + '</text>';
    s += '<line class="vm" x1="' + f1(xf(60)) + '" y1="' + pt + '" x2="' + f1(xf(60)) + '" y2="' + base + '"/><text class="vml" x="' + f1(xf(60) + 4) + '" y="' + (pt + 9) + '">1 min</text>';
    lines.forEach((l, i) => { if (l.p.pitch == null) return; const x = xf(l.p.pitch);
      s += '<line class="vp" x1="' + f1(x) + '" y1="' + pt + '" x2="' + f1(x) + '" y2="' + base + '" stroke="' + l.col + '"/><text class="vml" x="' + f1(x - 4) + '" y="' + (pt + 9 + 11 * i) + '" text-anchor="end">pitch ' + mmss(l.p.pitch) + '</text>'; });
    lines.forEach(l => { s += '<path d="' + pathOf(l.c.pts.map(p => [xf(p[0]), yf(p[1])])) + '" fill="none" stroke="' + l.col + '" stroke-width="2" stroke-linejoin="round"/>'; });
    const NB = 160, bw = pw / NB;
    for (let i = 0; i < NB; i++) s += '<rect class="hit" data-i="' + i + '" x="' + f1(pl + bw * i) + '" y="' + pt + '" width="' + f1(bw + 0.3) + '" height="' + ph + '" fill="transparent" pointer-events="all"/>';
    s += '</svg>';
    host.innerHTML = '<div class="chart">' + s + '</div>' + legendHTML(lines.map(l => ({ c: l.col, t: esc(l.p.short) + ' · ' + int(l.c.n) + ' plays com curva', line: 1 })));
    host.querySelectorAll('.hit').forEach(rc => {
      rc.addEventListener('mousemove', e => {
        const sec = Math.min(maxX, Math.round((+rc.getAttribute('data-i') + 0.5) / NB * maxX / 5) * 5);
        let h = '<div class="d">' + mmss(sec) + '</div>';
        lines.forEach(l => { if (sec > l.c.end) { h += tr(esc(l.p.short), l.col, 'fim do vídeo'); return; }
          const v = retAt(l.c, sec), v30 = retAt(l.c, Math.max(0, sec - 30));
          h += tr(esc(l.p.short), l.col, pct(v)) + '<div class="m">' + (sec >= 30 ? 'saíram ' + one(v30 - v) + ' pt nos 30 s anteriores' : 'começo do vídeo') + (l.p.pitch != null && Math.abs(sec - l.p.pitch) <= 5 ? ' · pitch' : '') + '</div>'; });
        tip(h, e.clientX, e.clientY); });
      rc.addEventListener('mouseleave', untip); });
  }
  function vslDailyTable(host, r, ps) {
    const V = ST.VSL, rows = [];
    V.dates.forEach(d => { if (!inR(d, r)) return; const o = VZ(); V.byDay[d].forEach(x => { if (!ps || ps.has(x.p)) addDay(o, x); }); if (o.uv > 0 || o.up > 0) rows.push({ d, m: vMet(o) }); });
    if (!rows.length) { host.innerHTML = '<div class="empty">Sem dados da VSL no período.</div>'; return; }
    const T = vMet(vslTot(r, ps)), hoje = todayISO();
    const cell = (m, k) => { const v = m[k]; if (v == null) return '<td>—</td>'; const c = vSig(m, T, k); return '<td' + (c ? ' class="' + c + '"' : '') + '>' + pct(v) + '</td>'; };
    const head = '<thead><tr><th>Dia</th><th>Visitas</th><th>Plays</th><th>Play rate</th><th>Ret. 1 min</th><th>Ret. pitch</th><th>Conversões</th><th>Conv. VSL</th><th>Receita / play</th></tr></thead>';
    const body = rows.reverse().map(x => { const m = x.m;
      return '<tr><td>' + ddmm(x.d) + ' <small class="wd">' + WDS[weekday(x.d)] + (x.d === hoje ? ' · parcial' : '') + '</small></td><td>' + int(m.uv) + '</td><td>' + int(m.up) + '</td>' +
        cell(m, 'pr') + cell(m, 'r1') + cell(m, 'rp') + '<td>' + int(m.cv) + '</td>' + cell(m, 'cr') + '<td>' + (m.up > 0 ? brl(m.rv / m.up) : '—') + '</td></tr>'; }).join('');
    const foot = '<tfoot><tr><td>Período</td><td>' + int(T.uv) + '</td><td>' + int(T.up) + '</td><td>' + pctOr(T.pr) + '</td><td>' + pctOr(T.r1) + '</td><td>' + pctOr(T.rp) + '</td><td>' + int(T.cv) + '</td><td>' + pctOr(T.cr) + '</td><td>' + (T.up > 0 ? brl(T.rv / T.up) : '—') + '</td></tr></tfoot>';
    host.innerHTML = '<div class="scroll"><table class="tbl vsltbl">' + head + '<tbody>' + body + '</tbody>' + foot + '</table></div>';
  }
  // criativos (utm_content) com as métricas da VSL; gasto do mesmo criativo nas planilhas (Meta, CA07 e Google), no período
  function vslCreatives(r, ps) {
    const M = ST.VSL.idx[2], by = {};
    Object.keys(M).forEach(key => { const e = M[key], ck = creativeKey(e.name); e.rows.forEach(k => { if (!inR(k[0], r) || (ps && !ps.has(k[1]))) return;
      const o = by[ck] || (by[ck] = Object.assign(VZ(), { name: cleanCreative(e.name) || e.name, alias: {}, spend: 0 }));
      o.alias[e.name] = 1; addKey(o, k); }); });
    ST.META.grain.concat(ST.CA07.grain, ST.GOOG.grain).forEach(x => { if (!isISO(x.date) || !inR(x.date, r) || !x.ad || x.ad === SEM) return; const o = by[creativeKey(x.ad)]; if (o) o.spend += x.spend || 0; });
    return Object.keys(by).map(k => { const o = by[k], m = vMet(o);
      return Object.assign(m, { key: k, name: o.name, alias: Object.keys(o.alias), spend: o.spend, cpp: o.up > 0 && o.spend > 0 ? o.spend / o.up : null, cpc: o.cv > 0 && o.spend > 0 ? o.spend / o.cv : null }); });
  }
  const VRK = [['rank', '#', null], ['name', 'Criativo', 'az'], ['spend', 'Gasto', 'hi'], ['up', 'Plays', 'hi'], ['cpp', 'Custo/play', 'lo'], ['pr', 'Play rate', 'hi'], ['r1', 'Ret. 1 min', 'hi'],
    ['rp', 'Ret. pitch', 'hi'], ['cr', 'Conv. VSL', 'hi'], ['cv', 'Conversões', 'hi'], ['cpc', 'Custo/conv.', 'lo']];
  function vslRankTable(host, ctl, r, ps, all, T) {
    const S = ST.vsl, again = () => vslRankTable(host, ctl, r, ps, all, T);
    ctl.innerHTML = '<span class="h">Mínimo de plays no período:</span>' + [100, 300, 1000].map(n => '<button type="button" class="pbtn' + (S.minPlays === n ? ' on' : '') + '" data-mp="' + n + '">' + int(n) + '</button>').join('') +
      '<span class="h sep">' + int(all.filter(m => m.up >= S.minPlays).length) + ' de ' + int(all.length) + ' criativos</span>';
    ctl.querySelectorAll('[data-mp]').forEach(b => b.addEventListener('click', () => { S.minPlays = +b.getAttribute('data-mp'); again(); }));
    const list = all.filter(m => m.up >= S.minPlays);
    if (!list.length) { host.innerHTML = '<div class="empty">Nenhum criativo com ' + int(S.minPlays) + ' plays ou mais no período. Diminua o mínimo acima.</div>'; return; }
    const ss = S.sort, col = VRK.find(c => c[0] === ss.k && c[2]) || VRK[8], val = (m, k) => (k === 'name' ? String(m.name).toLowerCase() : m[k]);
    list.sort((a, b) => { const x = val(a, col[0]), y = val(b, col[0]); if (x == null && y == null) return b.up - a.up; if (x == null) return 1; if (y == null) return -1;
      let q = col[2] === 'az' ? (x < y ? -1 : x > y ? 1 : 0) : col[2] === 'hi' ? y - x : x - y; if (ss.rev) q = -q; return q || b.up - a.up; });
    const medPp = median(list.map(m => m.cpp)), medPc = median(list.map(m => m.cpc));
    const cost = (v, med) => (ps || v == null ? '<td>—</td>' : '<td' + (med > 0 && v <= med * 0.85 ? ' class="vg"' : med > 0 && v >= med * 1.3 ? ' class="vr"' : '') + '>' + brl(v) + '</td>');
    const pc = (m, k) => { const v = m[k]; if (v == null) return '<td>—</td>'; const c = vSig(m, T, k); return '<td' + (c ? ' class="' + c + '"' : '') + '>' + pct(v) + '</td>'; };
    const head = '<thead><tr>' + VRK.map(c => (c[2] ? '<th class="sort' + (ss.k === c[0] ? ' sorton' : '') + '" data-col="' + c[0] + '" title="clique p/ ordenar (melhor→pior) · de novo p/ inverter">' + c[1] + (ss.k === c[0] ? ' <span class="arr">' + (ss.rev ? '▲' : '▼') + '</span>' : '') + '</th>' : '<th>' + c[1] + '</th>')).join('') + '</tr></thead>';
    const body = list.slice(0, 60).map((m, i) => '<tr><td>' + (i + 1) + '</td><td class="nm"><span title="' + esc(m.alias.join(' · ')) + '">' + esc(m.name) + '</span>' + (m.alias.length > 1 ? ' <small class="wd">' + m.alias.length + ' nomes</small>' : '') + '</td>' +
      '<td>' + (ps ? '—' : brlx(m.spend)) + '</td><td>' + int(m.up) + '</td>' + cost(m.cpp, medPp) + pc(m, 'pr') + pc(m, 'r1') + pc(m, 'rp') + pc(m, 'cr') + '<td>' + int(m.cv) + '</td>' + cost(m.cpc, medPc) + '</tr>').join('');
    host.innerHTML = '<div class="scroll"><table class="tbl vslrank">' + head + '<tbody>' + body + '</tbody></table></div>' +
      '<div class="foot-note">Conversões = compras que a vturb ligou a um play (xcod da Hotmart). Custo/play e Custo/conv. = gasto do criativo ÷ plays e ÷ conversões da VSL' + (ps ? '; ficam com — quando uma só VSL está escolhida, porque o gasto do anúncio não se divide por VSL' : '') +
      '. Cores: proporções comparadas com os outros criativos (95% de confiança); custos comparados com a mediana da tabela.' + (list.length > 60 ? ' Mostrando 60 de ' + int(list.length) + '.' : '') + '</div>';
    host.querySelectorAll('th.sort').forEach(th => th.addEventListener('click', () => { const k = th.getAttribute('data-col'); if (ss.k === k) ss.rev = !ss.rev; else { ss.k = k; ss.rev = false; } again(); }));
  }
  // quantos plays por versão um teste precisaria para confirmar a diferença de conversão observada (95%, poder de 80%)
  function needTxt(a, b) {
    const p1 = a.cr / 100, p2 = b.cr / 100, d = Math.abs(p1 - p2);
    if (!(d > 0)) return 'as versões convertem igual até aqui';
    return 'para confirmar uma diferença desse tamanho seriam precisos cerca de ' + int(Math.ceil(7.84 * (p1 * (1 - p1) + p2 * (1 - p2)) / (d * d))) + ' plays em cada versão';
  }
  function vslInsights(host, r, ps, inP, tot, prv, cre, T) {
    const out = [], V = ST.VSL;
    // 1) funil da VSL por 100 visitas
    if (tot.uv > 0 && tot.pr != null) {
      const per = k => (tot[k] != null ? tot.pr * tot[k] / 100 : null), parts = ['<b>' + one(tot.pr) + '</b> dão play'];
      if (tot.r1 != null) parts.push('<b>' + one(per('r1')) + '</b> passam de 1 minuto');
      if (tot.rp != null) parts.push('<b>' + one(per('rp')) + '</b> chegam ao pitch');
      if (tot.cr != null) parts.push('<b>' + one(per('cr')) + '</b> compram');
      let cmp = '';
      if (prv && prv.up >= 200) { const dd = (k, lab) => (tot[k] != null && prv[k] != null ? lab + ' ' + pt1(tot[k] - prv[k]) : ''); cmp = ' Contra o período anterior: ' + [dd('pr', 'play rate'), dd('r1', 'ret. 1 min'), dd('rp', 'pitch'), dd('cr', 'conversão')].filter(Boolean).join(' · ') + '.'; }
      out.push(insCard('info', '📊', 'Funil da VSL', 'De cada 100 visitas, ' + one(tot.pr) + ' dão play e ' + (tot.cr != null ? one(per('cr')) : '—') + ' compram', 'De cada 100 pessoas que abrem a página: ' + parts.join(', ') + '.' + cmp));
    }
    // 2) onde a VSL principal do recorte perde mais gente
    const main = inP.filter(o => !ps || ps.has(o.p.i))[0], mc = main && vslCurve(main.p.i, r);
    if (mc && mc.end > 150) {
      const lim = main.p.pitch != null ? main.p.pitch : mc.end;
      let best = null;
      for (let s = 60; s + 30 <= lim; s += 5) { const d = retAt(mc, s) - retAt(mc, s + 30); if (!best || d > best.d) best = { s, d }; }
      let desc = '<b>' + one(100 - retAt(mc, 60)) + '%</b> de quem dá play sai no primeiro minuto.';
      if (best && best.d > 0) desc += ' Depois disso, a maior queda é entre <b>' + mmss(best.s) + '</b> e <b>' + mmss(best.s + 30) + '</b>: saem <b>' + one(best.d) + ' pt</b> em 30 segundos. Vale rever esse trecho da VSL.';
      if (main.p.pitch != null) desc += ' No pitch (' + mmss(main.p.pitch) + ') ficam <b>' + one(retAt(mc, main.p.pitch)) + '%</b>.';
      out.push(insCard('info', '📉', 'Curva', 'Onde a ' + esc(main.p.short) + ' perde mais gente', desc));
    }
    // 3) quanto vale um ponto a mais de retenção no pitch (só dias com curva)
    if (tot.rp != null && tot.pa > 0 && tot.cvd > 0) {
      const cpp = tot.cvd / tot.pa * 100, extra = tot.pd * 0.01 * tot.cvd / tot.pa;
      out.push(insCard('info', '🎯', 'Pitch', 'Quem chega ao pitch compra ' + one(cpp) + '% das vezes',
        '<b>' + one(tot.rp) + '%</b> de quem dá play chega ao pitch, e desses <b>' + one(cpp) + '%</b> compram. Cada ponto a mais de retenção no pitch vale cerca de <b>' + int(extra) + '</b> conversões no período' +
        (cpp >= 8 && tot.rp < 35 ? ': o gargalo é chegar ao pitch, então segurar mais gente até ele (cortar ou acelerar o miolo) tende a render mais que mexer na oferta.' : '.')));
    }
    // 4) teste A/B: VSLs do mesmo teste com tráfego no período
    const tests = {};
    inP.forEach(o => { if (o.p.t && (!ps || ps.has(o.p.i))) (tests[o.p.t] || (tests[o.p.t] = [])).push(o.p); });
    Object.keys(tests).forEach(t => {
      const ms = tests[t].map(p => ({ p, m: vMet(vslTot(r, new Set([p.i]))) })).filter(x => x.m.up >= 200 && x.m.cr != null).sort((a, b) => b.m.cr - a.m.cr);
      if (ms.length < 2) return;
      const a = ms[0], b = ms[1], clear = zTwo(a.m.cv, a.m.up, b.m.cv, b.m.up) >= 1.96;
      const desc = ms.map(x => '<b>' + esc(x.p.short) + '</b>' + (x.p.pct != null && x.p.on ? ' (' + pctS(x.p.pct) + ' do tráfego)' : '') + ': conversão <b>' + pctOr(x.m.cr) + '</b> em ' + int(x.m.up) + ' plays · 1 min ' + pctOr(x.m.r1) + ' · pitch ' + pctOr(x.m.rp)).join('<br>') +
        '<br>' + (clear ? 'A diferença de conversão entre as duas primeiras é clara (95% de confiança).' : 'A diferença de conversão ainda pode ser acaso: ' + needTxt(a.m, b.m) + '.');
      out.push(insCard(clear ? 'acel' : 'info', '🧪', 'Teste A/B', esc(cut52(t)) + ': ' + (clear ? esc(a.p.short) + ' converte mais' : 'sem diferença clara ainda'), desc));
    });
    // 5) criativos: o que a VSL converte melhor, o que traz quem sai cedo, play rate baixo, assiste e não compra
    const big = cre.filter(m => m.up >= 300), spendAll = cre.reduce((s, m) => s + (m.spend || 0), 0), sig = (m, k) => vSig(m, T, k);
    big.filter(m => sig(m, 'cr') === 'vg').sort((a, b) => b.cr - a.cr).slice(0, 2).forEach(m => out.push(insCard('acel', '🚀', 'Escalar', esc(cut52(m.name)),
      'A VSL converte <b>' + pct(m.cr) + '</b> de quem vem desse criativo (média: ' + pctOr(T.cr) + ') em ' + int(m.up) + ' plays' + (!ps && m.cpc != null ? ', a <b>' + brl0(m.cpc) + '</b> por conversão' : '') +
      '. Ret. 1 min ' + pctOr(m.r1) + ' · pitch ' + pctOr(m.rp) + '. Candidato a mais verba.')));
    big.filter(m => sig(m, 'r1') === 'vr' && (ps || m.spend >= spendAll * 0.03)).sort((a, b) => (b.spend || 0) - (a.spend || 0)).slice(0, 1).forEach(m => out.push(insCard('pause', '🧲', 'Revisar', esc(cut52(m.name)) + ': o público sai no primeiro minuto',
      'Ret. 1 min <b>' + pct(m.r1) + '</b> (média: ' + pctOr(T.r1) + ')' + (!ps ? ', com ' + brl0(m.spend) + ' de gasto no período' : '') + '. A promessa do anúncio não conversa com o começo da VSL: vale revisar o gancho do criativo ou testar esse público com outro lead.')));
    cre.filter(m => m.uv >= 500 && sig(m, 'pr') === 'vr').sort((a, b) => b.uv - a.uv).slice(0, 1).forEach(m => out.push(insCard('pause', '🖱️', 'Play rate baixo', esc(cut52(m.name)),
      'Só <b>' + pct(m.pr) + '</b> de quem chega por esse anúncio dá play (média: ' + pctOr(T.pr) + '; ' + int(m.uv) + ' visitas). O clique não vira interesse na página: curiosidade sem intenção de compra, ou o anúncio promete algo que a página não mostra logo de cara.')));
    big.filter(m => sig(m, 'cr') === 'vr' && m.rp != null && T.rp != null && m.rp >= T.rp).sort((a, b) => b.up - a.up).slice(0, 1).forEach(m => out.push(insCard('info', '🤔', 'Assiste e não compra', esc(cut52(m.name)),
      'Chegam ao pitch <b>' + pct(m.rp) + '</b> (média: ' + pctOr(T.rp) + '), mas só <b>' + pct(m.cr) + '</b> compram (média: ' + pctOr(T.cr) + '). A VSL segura esse público; a trava está na oferta (preço, confiança ou momento). Vale testar criativos que já antecipem o preço ou a garantia.')));
    // 6) tendência: últimos 3 dias contra os 7 anteriores (só mudanças claras)
    const ds = V.dates.filter(d => inR(d, r));
    if (ds.length >= 8) {
      const n = ds.length, a = vMet(vslTot([ds[n - 3], ds[n - 1]], ps)), b = vMet(vslTot([ds[Math.max(0, n - 10)], ds[n - 4]], ps));
      const lab = { pr: 'play rate', r1: 'ret. 1 min', rp: 'ret. no pitch', cr: 'conversão' };
      const ch = ['pr', 'r1', 'rp', 'cr'].map(k => { if (a[k] == null || b[k] == null) return null; const nd = VND[k]; return Math.abs(zTwo(a[nd[0]], a[nd[1]], b[nd[0]], b[nd[1]])) >= 1.96 ? { k, d: a[k] - b[k] } : null; }).filter(Boolean);
      if (ch.length) { const dn = ch.filter(x => x.d < 0).length;
        out.push(insCard(dn * 2 > ch.length ? 'pause' : 'acel', '📅', 'Tendência', 'Últimos 3 dias contra os 7 anteriores', ch.map(x => lab[x.k] + ' <b>' + pt1(x.d) + '</b>').join(' · ') + ' (só as mudanças com diferença clara).' +
          (ch.some(x => x.k === 'pr' && x.d < 0) ? ' Play rate caindo costuma ser criativo novo trazendo clique menos qualificado, ou a página carregando mais devagar.' : ''))); }
    }
    host.innerHTML = out.length ? out.slice(0, 8).join('') : '<div class="empty">Ainda não há dados suficientes no período para tirar conclusões.</div>';
  }
  function renderVsl(r) {
    const host = $('vsl-body'); if (!host) return;
    const V = ST.VSL, S = ST.vsl;
    if (!V || !V.ok) { host.innerHTML = vslEmpty(); return; }
    const inP = vslPlayersIn(r);
    if (S.sel !== 'all' && !inP.some(o => o.p.id === S.sel)) S.sel = 'all';
    const solo = S.sel === 'all' ? null : V.players.find(p => p.id === S.sel) || null, ps = solo ? new Set([solo.i]) : null;
    const warn = [];
    if (isISO(r[0]) && r[0] < V.de) warn.push('o período do topo começa antes de ' + ddmm(V.de) + ': a VSL só conta desse dia em diante');
    if (ST.model && ST.model.vslErro) warn.push('a última leitura da vturb falhou (' + esc(ST.model.vslErro) + '); estes números são da leitura anterior');
    const cov = '<div class="vsl-cov">Dados da vturb de <b>' + ddmm(V.de) + '</b> a <b>' + ddmm(V.ate) + '</b>' + (V.janela ? ' (só os últimos ' + V.janela + ' dias)' : '') + ' · lidos em <b>' + esc(V.atBR || '—') + '</b>' + (V.src === 'api' ? ' pela API da vturb (o site relê sozinho a cada atualização)' : ' pelo botão Atualizar dados') + warn.map(w => ' · <span class="warn">' + w + '</span>').join('') + '</div>';
    if (!inP.length) { host.innerHTML = cov + '<div class="card"><div class="empty">Nenhum play nas VSLs do MPI no período escolhido.</div></div>'; return; }
    const chips = '<div class="v2f vsl-bar"><span class="h">VSL:</span><button type="button" class="pbtn' + (S.sel === 'all' ? ' on' : '') + '" data-vsl="all">Todas</button>' +
      inP.map(o => '<button type="button" class="pbtn' + (S.sel === o.p.id ? ' on' : '') + '" data-vsl="' + esc(o.p.id) + '" title="' + esc(o.p.n + (o.p.t ? ' · teste A/B: ' + o.p.t : '')) + '"><span class="dot" style="background:' + vColor(o.p) + '"></span>' +
        esc(o.p.short) + (o.p.on && o.p.pct != null ? ' <small>' + pctS(o.p.pct) + ' do teste</small>' : '') + ' <small>' + int(o.up) + ' plays</small></button>').join('') + '</div>';
    const tot = vMet(vslTot(r, ps)), prv = vMet(vslTot(prevOf(r), ps));
    const tdl = k => (prv && prv.up >= 200 && prv[k] != null && tot[k] != null ? ' · <span class="trend ' + (tot[k] >= prv[k] ? 'up' : 'down') + '">' + (tot[k] >= prv[k] ? '▲' : '▼') + ' ' + one(Math.abs(tot[k] - prv[k])) + ' pt</span> vs. período anterior' : '');
    const top = solo || inP[0].p;
    const quad = qcard('big', 'Play rate', pctOr(tot.pr), '<b>' + int(tot.up) + '</b> plays de <b>' + int(tot.uv) + '</b> visitas' + tdl('pr')) +
      qcard('', 'Retenção de 1 minuto', pctOr(tot.r1), 'de quem deu play passou de 1:00' + tdl('r1')) +
      qcard('', 'Retenção no pitch', pctOr(tot.rp), (top.pitch != null ? 'pitch em <b>' + mmss(top.pitch) + '</b>' + (solo ? '' : ' na ' + esc(top.short)) : 'de quem deu play chegou ao pitch') + tdl('rp')) +
      qcard('gold', 'Conversão da VSL', pctOr(tot.cr), '<b>' + int(tot.cv) + '</b> conversões · ' + (tot.up > 0 ? brl(tot.rv / tot.up) : '—') + ' de receita por play' + tdl('cr'));
    host.innerHTML = cov + chips + '<div class="quad">' + quad + '</div>' +
      card('📈 Curva de retenção', '% de quem deu play que ainda está assistindo em cada momento · período do topo · tracejado = 1 min e o pitch de cada VSL · passe o mouse', '<div id="vsl-curve"></div>') +
      card('💡 Leituras da VSL', 'calculadas com os números do período e da VSL escolhida · verde = escalar · vermelho = revisar · diferenças testadas com 95% de confiança', '<div class="ins-grid" id="vsl-ins"></div>') +
      card('📅 Métricas por dia', 'da VSL escolhida acima · visitas e plays = sessões únicas · verde/vermelho = dia acima/abaixo do resto do período com 95% de confiança · hoje fica parcial', '<div id="vsl-daily"></div>') +
      card('🏆 Ranking de criativos na VSL', 'criativo = utm_content do play (cópias do mesmo criativo contam juntas) · gasto = Meta + CA07 do período, com imposto · ordene por qualquer coluna', '<div class="v2f" id="vsl-rk-ctl" style="margin-bottom:12px"></div><div id="vsl-rank"></div>');
    host.querySelectorAll('[data-vsl]').forEach(b => b.addEventListener('click', () => { S.sel = b.getAttribute('data-vsl'); renderVsl(curRange()); }));
    const lines = (solo ? [solo] : inP.slice(0, 6).map(o => o.p)).map(p => ({ p, col: vColor(p), c: vslCurve(p.i, r) })).filter(l => l.c);
    vslChart($('vsl-curve'), lines);
    const cre = vslCreatives(r, ps), T = vMet(fieldTot(2, r, ps));
    vslInsights($('vsl-ins'), r, ps, inP, tot, prv, cre, T);
    vslDailyTable($('vsl-daily'), r, ps);
    vslRankTable($('vsl-rank'), $('vsl-rk-ctl'), r, ps, cre, T);
  }

  /* ------------------------------------------------------------------
     Histórico por dia da semana e Ciclo do mês
  ------------------------------------------------------------------ */
  const WD_ORDER = [1, 2, 3, 4, 5, 6, 0], WD = { 0: 'Domingo', 1: 'Segunda', 2: 'Terça', 3: 'Quarta', 4: 'Quinta', 5: 'Sexta', 6: 'Sábado' }, WDS = { 0: 'Dom', 1: 'Seg', 2: 'Ter', 3: 'Qua', 4: 'Qui', 5: 'Sex', 6: 'Sáb' };
  const RANK_COL = ['#23c286', '#4dd39a', '#86d979', '#c9d24a', '#f0c043', '#ef9a4a', '#f2637e'];
  // dias completos (exclui hoje) com ROAS incluindo order bump + upsell
  function histDays() {
    const m = {};
    [ST.META, ST.GOOG].forEach(S => S.daily.forEach(d => { if (!isISO(d.date)) return; const o = m[d.date] || (m[d.date] = { date: d.date, sales: 0, spend: 0, rev: 0 }); o.sales += d.sales || 0; o.spend += d.spend || 0; o.rev += d.rev || 0; }));
    ST.OB.forEach(x => { if (m[x.d]) m[x.d].rev += x.r || 0; });
    return Object.keys(m).map(k => m[k]).filter(d => d.date !== ST.maxDate).sort((a, b) => a.date.localeCompare(b.date));
  }
  function wdStats(days) {
    const w = {}; for (let i = 0; i < 7; i++) w[i] = { w: i, n: 0, sales: 0, spend: 0, rev: 0 };
    days.forEach(d => { const o = w[weekday(d.date)]; o.n++; o.sales += d.sales; o.spend += d.spend; o.rev += d.rev; });
    for (let j = 0; j < 7; j++) { const o = w[j]; o.vd = o.n ? o.sales / o.n : 0; o.roas = dv(o.rev, o.spend); o.cac = o.sales ? dv(o.spend, o.sales) : 0; }
    return w;
  }
  const rankVol = st => [0, 1, 2, 3, 4, 5, 6].sort((a, b) => st[b].vd - st[a].vd);
  function rankBars(st, order, cmp) {
    const mx = Math.max(1, ...order.map(w => st[w].vd));
    return order.map((w, i) => { const o = st[w], medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : (i + 1) + 'º';
      let mv = ''; if (cmp) { const d = cmp.indexOf(w) - i; mv = d > 0 ? ' <span class="mv-up">▲' + d + '</span>' : d < 0 ? ' <span class="mv-down">▼' + (-d) + '</span>' : ' <span class="mv-eq">=</span>'; }
      return '<div class="hbr"><span class="rk">' + medal + '</span><span class="nm">' + WD[w] + mv + '</span><span class="bar"><span style="width:' + Math.max(6, o.vd / mx * 100).toFixed(0) + '%;background:' + RANK_COL[i] + '"></span></span><span class="v">' + one(o.vd) + '<small>/dia</small></span><span class="ro">ROAS ' + rf(o.roas) + '</span></div>'; }).join('');
  }
  function histHeat(days) {
    const months = [], wm = {};
    days.forEach(d => { const mo = d.date.slice(0, 7); if (months.indexOf(mo) < 0) months.push(mo); const k = weekday(d.date) + '|' + mo, o = wm[k] || (wm[k] = { s: 0, n: 0 }); o.s += d.sales; o.n++; });
    months.sort(); let mx = 1; Object.keys(wm).forEach(k => { const a = wm[k].s / wm[k].n; if (a > mx) mx = a; });
    return '<table class="heatmap"><tr><th>Dia</th>' + months.map(mo => '<th>' + monthShort(mo) + '</th>').join('') + '</tr>' +
      WD_ORDER.map(w => '<tr><td class="rowh">' + WDS[w] + '</td>' + months.map(mo => { const o = wm[w + '|' + mo]; if (!o) return '<td class="c na">·</td>'; const a = o.s / o.n;
        return '<td class="c" style="background:rgba(35,194,134,' + (0.06 + 0.6 * clamp01(a / mx)).toFixed(3) + ')">' + NF0.format(Math.round(a)) + '</td>'; }).join('') + '</tr>').join('') + '</table>';
  }
  function renderHistorico() {
    const all = histDays(); if (!$('hist-verdict')) return;
    $('hist-win').querySelectorAll('[data-w]').forEach(b => b.classList.toggle('on', +b.getAttribute('data-w') === ST.histWeeks));
    if (all.length < 7) { $('hist-verdict').innerHTML = '<div class="empty">Ainda sem histórico suficiente.</div>'; return; }
    const last = all[all.length - 1].date, start = addDays(last, -(ST.histWeeks * 7 - 1)), rec = all.filter(d => d.date >= start);
    const sA = wdStats(all), sR = wdStats(rec), kA = rankVol(sA), kR = rankVol(sR), cR = kR[0], cA = kA[0], wR = kR[6], changed = cR !== cA;
    $('hist-verdict').innerHTML = '<div class="verdict3 hist">' +
      '<div class="vb champ"><div class="l">🏆 Melhor dia agora</div><div class="big">' + WD[cR] + '</div><div class="s"><b>' + one(sR[cR].vd) + '</b> vendas/dia · ROAS <b>' + rf(sR[cR].roas) + '</b> · CAC ' + brl0(sR[cR].cac) + '</div></div>' +
      '<div class="vb ' + (changed ? 'warn' : 'ok') + '"><div class="l">' + (changed ? '⚠️ O padrão mudou!' : '✓ Padrão consistente') + '</div><div class="msg">' + (changed
        ? 'O melhor dia no histórico geral é <b>' + WD[cA] + '</b>, mas nas últimas <b>' + ST.histWeeks + ' semanas</b> quem lidera é <b>' + WD[cR] + '</b>. Vale mover orçamento pro novo campeão.'
        : '<b>' + WD[cR] + '</b> lidera tanto nas últimas ' + ST.histWeeks + ' semanas quanto no histórico geral. Segue firme como melhor dia.') + '</div></div>' +
      '<div class="vb bad"><div class="l">🔻 Pior dia agora</div><div class="big sm">' + WD[wR] + '</div><div class="s"><b>' + one(sR[wR].vd) + '</b> vendas/dia · ROAS ' + rf(sR[wR].roas) + '</div></div></div>';
    $('hist-reclbl').textContent = 'últimas ' + ST.histWeeks + ' semanas · ' + rec.length + ' dias';
    $('hist-rec').innerHTML = rankBars(sR, kR, kA);
    $('hist-all').innerHTML = rankBars(sA, kA, null);
    $('hist-heat').innerHTML = histHeat(all);
    const rk = kR[0];
    $('hist-table').innerHTML = '<thead><tr><th>Dia da semana</th><th>Vnd/dia (rec.)</th><th>ROAS (rec.)</th><th>CAC (rec.)</th><th>Vnd/dia (hist.)</th><th>ROAS (hist.)</th><th>CAC (hist.)</th></tr></thead><tbody>' +
      WD_ORDER.map(w => { const r0 = sR[w], a0 = sA[w]; return '<tr' + (w === rk ? ' class="champ-row"' : '') + '><td>' + WD[w] + (w === rk ? ' 🥇' : '') + '</td><td>' + one(r0.vd) + '</td><td>' + rf(r0.roas) + '</td><td>' + (r0.cac ? brl0(r0.cac) : '—') + '</td><td>' + one(a0.vd) + '</td><td>' + rf(a0.roas) + '</td><td>' + (a0.cac ? brl0(a0.cac) : '—') + '</td></tr>'; }).join('') + '</tbody>';
  }
  function domStats() {
    const days = histDays(), byDom = {}, bmd = {}, months = [];
    for (let d = 1; d <= 31; d++) byDom[d] = { dom: d, n: 0, spend: 0, rev: 0, sales: 0 };
    days.forEach(x => { const dom = +x.date.slice(8, 10), mo = x.date.slice(0, 7), o = byDom[dom]; o.n++; o.spend += x.spend; o.rev += x.rev; o.sales += x.sales;
      if (months.indexOf(mo) < 0) months.push(mo); const k = mo + '|' + dom, mm = bmd[k] || (bmd[k] = { spend: 0, rev: 0, sales: 0 }); mm.spend += x.spend; mm.rev += x.rev; mm.sales += x.sales; });
    for (let d = 1; d <= 31; d++) { const o = byDom[d]; o.roas = dv(o.rev, o.spend); o.vd = o.n ? o.sales / o.n : 0; o.inv = o.n ? o.spend / o.n : 0; }
    months.sort();
    return { byDom, months, bmd };
  }
  function phase(byDom, a, b) { let sp = 0, rv = 0, sl = 0, nd = 0; for (let d = a; d <= b; d++) { const o = byDom[d]; sp += o.spend; rv += o.rev; sl += o.sales; nd += o.n; } return { roas: dv(rv, sp), vd: nd ? sl / nd : 0, cac: sl ? dv(sp, sl) : 0, inv: nd ? sp / nd : 0 }; }
  function declineDay(byDom) {
    const base = phase(byDom, 1, 20).roas;
    for (let d = 21; d <= 31; d++) { const o = byDom[d]; if (o.n >= 2 && o.roas > 0 && o.roas < base * 0.9) return { day: d, base }; }
    for (let d = 16; d <= 31; d++) { const o = byDom[d]; if (o.n >= 2 && o.roas > 0 && o.roas < base * 0.9) return { day: d, base }; }
    return { day: null, base };
  }
  function roasHeat(z) { if (z == null || !isFinite(z)) return ''; return z >= 0.8 ? 'background:rgba(35,194,134,' + (0.12 + 0.55 * clamp01((z - 0.8) / 0.5)).toFixed(3) + ')' : 'background:rgba(242,99,126,' + (0.12 + 0.55 * clamp01((0.8 - z) / 0.45)).toFixed(3) + ')'; }
  function cicloChart(host, ser, dec, base) {
    if (ser.length < 3) { host.innerHTML = '<div class="empty">Histórico insuficiente.</div>'; return; }
    const W = 840, H = 270, pl = 44, pr = 46, pt = 14, pb = 26, pw = W - pl - pr, ph = H - pt - pb, bs = pt + ph;
    const maxV = Math.max(1, ...ser.map(o => o.vd)), maxR = Math.max(base, 1, ...ser.map(o => o.roas));
    const n = ser.length, gw = pw / n, bw = Math.max(3, Math.min(15, gw * 0.5)), x = i => pl + gw * i + gw / 2;
    let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="ROAS e vendas por dia do mês">' + gridLines(W, pl, pr, pt, ph, f => Math.round(maxV * f), f => one(maxR * f));
    const yb = bs - ph * clamp01(base / maxR);
    s += '<line x1="' + pl + '" y1="' + f1(yb) + '" x2="' + (W - pr) + '" y2="' + f1(yb) + '" stroke="rgba(35,194,134,.45)" stroke-dasharray="4 3"/><text class="lbl-g" x="' + (pl + 3) + '" y="' + f1(yb - 4) + '">média dias 1-20: ' + rf(base) + '</text>';
    ser.forEach((o, i) => { const h = ph * dv(o.vd, maxV); if (o.vd > 0) s += '<rect x="' + f1(x(i) - bw / 2) + '" y="' + f1(bs - h) + '" width="' + f1(bw) + '" height="' + f1(h) + '" rx="1.5" fill="rgba(35,194,134,.28)"/>'; });
    const pts = ser.map((o, i) => [x(i), bs - ph * clamp01(o.roas / maxR)]);
    s += '<path d="' + pathOf(pts) + '" fill="none" stroke="' + COL.gold + '" stroke-width="2.4"/>' + pts.map(p => '<circle cx="' + f1(p[0]) + '" cy="' + f1(p[1]) + '" r="2.6" fill="' + COL.gold + '"/>').join('');
    if (dec) { const di = ser.findIndex(o => o.dom === dec); if (di >= 0) { const xx = x(di); s += '<line x1="' + f1(xx) + '" y1="' + pt + '" x2="' + f1(xx) + '" y2="' + bs + '" stroke="rgba(242,99,126,.7)" stroke-dasharray="3 3" stroke-width="1.5"/><text class="lbl-r" x="' + f1(xx + 4) + '" y="' + (pt + 11) + '">dia ' + dec + ' ↓</text>'; } }
    ser.forEach((o, i) => { if (o.dom % 5 === 0 || o.dom === 1 || i === n - 1) s += '<text class="ax" x="' + f1(x(i)) + '" y="' + (H - 7) + '" text-anchor="middle">' + o.dom + '</text>'; });
    s += hitBands(n, pl, gw, pt, ph) + '</svg>';
    host.innerHTML = '<div class="chart">' + s + '</div>' + legendHTML([{ c: 'rgba(35,194,134,.4)', t: 'Vendas/dia' }, { c: COL.gold, t: 'ROAS médio', line: 1 }], '<span style="color:var(--bad)">tracejado vermelho = começa a cair</span>');
    bindHits(host, ser, o => '<div class="d">Dia ' + o.dom + ' do mês</div>' + tr('ROAS médio', COL.gold2, rf(o.roas)) + tr('Vendas/dia', COL.grn2, one(o.vd)) + '<div class="s">' + o.n + ' meses · invest/dia ' + brl0(o.inv) + '</div>');
  }
  function renderCiclo() {
    if (!$('ciclo-chart')) return;
    const st = domStats(), byDom = st.byDom;
    if (!st.months.length) { $('ciclo-verdict').innerHTML = '<div class="empty">Sem dados.</div>'; return; }
    const dec = declineDay(byDom), base = dec.base, ser = []; for (let d = 1; d <= 31; d++) if (byDom[d].n > 0) ser.push(byDom[d]);
    let worst = dec.day || 29, worstR = byDom[worst] ? byDom[worst].roas : 0;
    for (let d = 21; d <= 31; d++) { const o = byDom[d]; if (o.n >= 3 && o.roas > 0 && o.roas < worstR) { worstR = o.roas; worst = d; } }
    const ini = phase(byDom, 1, 5), fim = phase(byDom, 26, 31), pre = phase(byDom, 1, 25);
    const drop = base > 0 ? (base - fim.roas) / base * 100 : 0, vdrop = pre.vd > 0 ? (pre.vd - fim.vd) / pre.vd * 100 : 0;
    $('ciclo-verdict').innerHTML = '<div class="verdict3">' +
      '<div class="vb alert"><div class="l">📉 ROAS mais fraco no fim</div><div class="big">dia ' + worst + '</div><div class="s">ROAS <b>' + rf(worstR) + '</b> (o pior do mês) · o fim (26–31) fica só <b>' + NF0.format(Math.round(drop)) + '% abaixo</b> da média — a queda de ROAS é leve</div></div>' +
      '<div class="vb ok"><div class="l">🔥 Início do mês é o mais forte</div><div class="big">' + rf(ini.roas) + '</div><div class="s">ROAS médio dos dias 1–5 (vs ' + rf(base) + ' de 1-20) · vale concentrar budget no começo</div></div>' +
      '<div class="vb bad"><div class="l">📊 O que cai mesmo é o VOLUME</div><div class="big">−' + NF0.format(Math.round(vdrop)) + '%</div><div class="s"><b>' + one(fim.vd) + '</b> vendas/dia no fim (26–31) vs <b>' + one(pre.vd) + '</b> no resto · é isso que dá a sensação de "cair no fim"</div></div></div>';
    cicloChart($('ciclo-chart'), ser, dec.day, base);
    let hh = '<table class="heatmap dense"><tr><th>Mês</th>'; for (let d = 1; d <= 31; d++) hh += '<th>' + d + '</th>'; hh += '</tr>';
    hh += st.months.map(mo => { let r0 = '<tr><td class="rowh">' + monthShort(mo) + '</td>'; for (let d = 1; d <= 31; d++) { const mm = st.bmd[mo + '|' + d]; if (!mm || mm.spend <= 0) { r0 += '<td class="c na">·</td>'; continue; } const z = dv(mm.rev, mm.spend); r0 += '<td class="c" style="' + roasHeat(z) + '">' + rf(z) + '</td>'; } return r0 + '</tr>'; }).join('');
    $('ciclo-heat').innerHTML = hh + '</table>';
    $('ciclo-table').innerHTML = '<thead><tr><th>Fase do mês</th><th>Vendas/dia</th><th>Investimento/dia</th><th>ROAS</th><th>CAC</th></tr></thead><tbody>' +
      [['Início (dias 1–10)', 1, 10], ['Meio (dias 11–20)', 11, 20], ['Fim (dias 21–31)', 21, 31]].map(f => { const a = phase(byDom, f[1], f[2]), ini0 = f[1] === 1;
        return '<tr' + (ini0 ? ' class="champ-row"' : '') + '><td>' + f[0] + (ini0 ? ' 🔥' : '') + '</td><td>' + one(a.vd) + '</td><td>' + brl0(a.inv) + '</td><td>' + pillR(a.roas) + '</td><td>' + (a.cac ? brl0(a.cac) : '—') + '</td></tr>'; }).join('') + '</tbody>';
  }

  /* ------------------------------------------------------------------
     Estrutura da página
  ------------------------------------------------------------------ */
  const card = (title, hint, inner, cls, id) => '<div class="card' + (cls ? ' ' + cls : '') + '"' + (id ? ' id="' + id + '"' : '') + '><div class="ttl">' + title + (hint ? ' <span class="hint">' + hint + '</span>' : '') + '</div>' + inner + '</div>';
  const tbl = (id, cls) => '<div class="scroll"><table class="tbl' + (cls ? ' ' + cls : '') + '" id="' + id + '"></table></div>';
  const LOGO = '<svg class="mark" viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="mk" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#12a874"/><stop offset="1" stop-color="#5fe3b0"/></linearGradient></defs>' +
    '<rect x="5" y="5" width="54" height="54" rx="15" fill="#0d1c16" stroke="url(#mk)" stroke-width="2.5"/><rect x="15" y="36" width="7" height="14" rx="2" fill="url(#mk)" opacity=".55"/><rect x="28" y="28" width="7" height="22" rx="2" fill="url(#mk)" opacity=".75"/><rect x="41" y="20" width="7" height="30" rx="2" fill="url(#mk)"/>' +
    '<path d="M14 30 L30 19 L40 24 L51 13" fill="none" stroke="#e8b64a" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="51" cy="13" r="3.6" fill="#f6d582"/></svg>';
  function sourceSection(cfg) {
    const p = cfg.pfx, taxNote = cfg.taxed ? 'imposto incluso' : 'sem imposto';
    return '<section class="panel" id="tab-' + cfg.key + '" hidden>' +
      '<div class="fgrid"><div class="kcol" id="' + p + '-kpi"></div>' + card('Funil de venda', cfg.label + ' · ' + taxNote + ' · seta = vs. período anterior', '<div id="' + p + '-fun"></div>', '', '') + '</div>' +
      card('🎁 Order Bumps + Upsell — ' + cfg.label, 'faturamento e vendas extras do MPI · order bump + upsell · ' + taxNote, '<div class="obstats" id="' + p + '-obs"></div><div class="obbreak"><div class="obbreak-h">Faturamento por item extra</div><div id="' + p + '-obb"></div></div>', 'obc') +
      '<div class="g2">' + card('Vendas × Faturamento por dia', '', '<div id="' + p + '-cs"></div>') + card('Investimento × ROAS por dia', 'barras = gasto' + (cfg.taxed ? ' c/ imposto' : '') + ' · linha = ROAS', '<div id="' + p + '-cr"></div>') + '</div>' +
      card('💡 Insights — acelerar &amp; pausar', 'campanhas e anúncios que puxam ou derrubam o retorno no período', '<div class="ins-grid" id="' + p + '-ins"></div>') +
      card('Visão diária', cfg.taxed ? 'CAC e ROAS coloridos · Custo/LP (gasto ÷ LPV) e Custo/CHK (gasto ÷ checkout) · Tx Chk (checkout ÷ LPV) e Tx Compra (venda ÷ checkout) do funil VSL' : 'CAC e ROAS coloridos vs. mediana do período · Custo/LP e Custo/CHK ficam com — (o Google não mede LPV nem checkout)', tbl(p + '-daily')) +
      card('Otimização — Campanha › ' + cfg.mid + ' › Anúncio', 'métricas de funil por criativo (CTR · CPM · CPC · CAC · ROAS) · clique numa <b>campanha</b> p/ abrir os ' + (cfg.mid === 'Grupo' ? 'grupos' : 'conjuntos') + ' e num <b>' + cfg.mid.toLowerCase() + '</b> p/ ver os anúncios · ordene por qualquer coluna',
        '<div class="tlegend" id="' + p + '-tlegend"></div>' + tbl(p + '-tree', 'tree')) +
      '</section>';
  }
  // Visão Geral: a principal (Meta + Google) e a da CA07 (aba CA07) têm a mesma estrutura, com prefixos de id diferentes (G.p)
  const GERAL = {
    main: { p: 'geral', tab: 'geral', goal: ['🎯 Meta de Investimento', 'R$ 250 mil/mês · investimento do gerenciador (sem imposto) · mês atual'],
      ob: 'faturamento extra do MPI · order bump (checkout) + upsell e downsell (pós-compra) · no período · imposto no Meta',
      split: 'Meta × Google', cmp: ['Comparativo por origem', 'imposto (+13,85%) só no Meta'],
      daily: 'Meta + Google · mais recente no topo · ROAS/CAC coloridos · <b>Connect</b> = LPV ÷ clique · <b>Custo/LP</b> = gasto ÷ LPV · <b>Conv. pág.</b> = venda ÷ clique · <b>Custo/CHK</b> = gasto ÷ checkout · <b>Tx Chk</b> = checkout ÷ LPV · <b>Tx Compra</b> = venda ÷ checkout · imposto no Meta · Custo/LP e Custo/CHK só com o gasto da Meta (o Google não mede LPV nem checkout)' },
    c7: { p: 'c7', tab: 'ca07', intro: '<div class="card" id="c7-info"></div>',
      goal: ['🗓️ Investimento do mês · CA07', 'investimento do gerenciador (sem imposto) · mês atual · a CA07 não tem meta própria; a meta de R$ 250 mil/mês é da conta principal + Google'],
      ob: 'faturamento extra do MPI nas campanhas da CA07 · order bump (checkout) + upsell e downsell (pós-compra), atribuídos pela UTM · no período · imposto Meta',
      stack: true, split: 'Campanhas da CA07', cmp: ['Comparativo por campanha', 'imposto (+13,85%) incluso · ROAS c/OB+Up e Lucro com o order bump, o upsell e o downsell de cada campanha · passe o mouse no nome p/ ver o nome inteiro'],
      daily: 'só CA07 · mais recente no topo · ROAS/CAC coloridos · <b>Connect</b> = LPV ÷ clique · <b>Custo/LP</b> = gasto ÷ LPV · <b>Conv. pág.</b> = venda ÷ clique · <b>Custo/CHK</b> = gasto ÷ checkout · <b>Tx Chk</b> = checkout ÷ LPV · <b>Tx Compra</b> = venda ÷ checkout · imposto Meta incluso' }
  };
  // G.stack: participação e comparativo um embaixo do outro, em largura cheia (na CA07, o comparativo tem os nomes das campanhas)
  function geralSection(G) {
    const p = G.p;
    return '<section class="panel" id="tab-' + G.tab + '" hidden>' + (G.intro || '') + '<div class="quad" id="' + p + '-quad"></div>' +
      card(G.goal[0], G.goal[1], '<div id="' + p + '-goal"></div>', 'goal', p + '-goalcard') +
      card('🎁 Order Bumps, Upsell e Downsell', G.ob, '<div class="obstats" id="' + p + '-obs"></div><div class="obbreak"><div class="obbreak-h">Faturamento por item extra</div><div id="' + p + '-obb"></div></div>', 'obc') +
      card('📈 Order Bump, Upsell e Downsell — por dia', 'nº de vendas/dia + conversão diária · OB e upsell = ÷ vendas MPI · downsell = ÷ quem recusou o upsell · no período', '<div class="obstats" id="' + p + '-obus"></div><div id="' + p + '-obuc" style="margin:6px 0 10px"></div>' + tbl(p + '-obut'), 'obc') +
      (G.stack ? '' : '<div class="g2">') + card(G.split, 'participação no período', '<div id="' + p + '-split"></div>') + card(G.cmp[0], G.cmp[1], tbl(p + '-cmp')) + (G.stack ? '' : '</div>') +
      card('Visão Diária', G.daily, tbl(p + '-daily')) +
      '</section>';
  }
  // Otimização V2: a principal e a da CA07 têm a mesma estrutura, com prefixos de id diferentes (I.p)
  function v2Section(I, tabId, intro) {
    const p = I.p, lin = 'métrica no seletor <b>Linhas</b> acima (ROAS c/OB+Up · Vendas · Faturamento) · top 8 por gasto · clique na legenda p/ filtrar';
    return '<section class="panel" id="tab-' + tabId + '" hidden><div id="' + p + '-wrap">' + (intro || '') + '<div class="v2bar"><div class="v2f" id="' + p + '-filters"></div><div class="crumbs"><span class="lab">Filtro ativo:</span> <span id="' + p + '-crumb"></span></div></div>' +
      '<div class="fgrid"><div class="kcol" id="' + p + '-kpi"></div><div class="ccol">' + card('Combinação diária', 'barras = investimento (azul) + faturamento só do MPI (verde) · linha dourada = <b>ROAS c/OB+Up</b> (faturamento + order bump + upsell + downsell ÷ investimento) · reage 100% ao item filtrado · inclui hoje', '<div id="' + p + '-daily"></div>') + '</div></div>' +
      '<div id="' + p + '-tc"></div>' + card('Evolução diária · por campanha', lin + ' · passe o mouse p/ ver todas as métricas do dia · inclui hoje · <b>ROAS c/OB+Up</b> = (faturamento + order bump + upsell + downsell do dia) ÷ gasto', '<div id="' + p + '-lc"></div>') +
      '<div id="' + p + '-ts"></div>' + card('Evolução diária · por conjunto/grupo', lin, '<div id="' + p + '-ls"></div>') +
      '<div id="' + p + '-ta"></div>' + card('Evolução diária · por anúncio', lin, '<div id="' + p + '-la"></div>') +
      card('Visão Diária', (I.canal ? 'reage ao canal + item selecionado acima' : 'reage ao item selecionado acima') + ' · dia a dia · ROAS c/OB+Up = com order bump, upsell e downsell reais (pela UTM) · Connect/Conv.pág/Tx Chk/Tx Compra do funil · Custo/LP = gasto ÷ LPV e Custo/CHK = gasto ÷ checkout, só com o gasto da Meta · Up/DS e Tx Up/Tx DS como na tabela Campanhas', tbl(p + '-dt')) + '</div></section>';
  }
  function shellHTML() {
    const tabs = TABS.map(t => { const ic = t[2].indexOf('dot:') === 0 ? '<span class="tdot" style="background:' + t[2].slice(4) + '"></span>' : (t[2] ? t[2] + ' ' : '');
      return '<button type="button" class="tab" data-tab="' + t[0] + '">' + ic + t[1] + '</button>'; }).join('');
    return '<div class="wrap">' +
      '<div class="band">Funil de Venda Direta · Produto MPI · Meta &amp; Google Ads</div>' +
      '<header class="hdr"><div class="brand">' + LOGO + '<div><div class="word"><span class="w1">M</span><span class="w2">PI</span><span class="w3">· Vendas</span></div><div class="tagline">Mapa do Primeiro Investimento · funil de venda direta</div></div></div>' +
      '<div class="hdr-side"><div class="upd"><span>Atualizado <b id="upd-at">—</b></span><span class="mode" id="upd-mode">● atualização manual</span>' +
      '<button type="button" class="refresh" id="refresh-btn" title="Lê agora as planilhas de tráfego e vendas (e a vturb, no claude.ai) e recalcula tudo"><span class="ico">↻</span><span id="refresh-lbl">Atualizar dados</span></button></div>' +
      '<div class="rbar" id="refresh-bar" hidden><span></span></div><div class="rstatus" id="refresh-status" hidden></div>' +
      '<div class="periods" id="periods"></div></div></header>' +
      '<div class="coverage" id="coverage"></div>' +
      '<div class="funnels"><span class="lab">Funil</span><span class="fnl on">MPI</span><span class="fnl soon" title="O funil MPD entra numa próxima etapa">MPD<small>em breve</small></span></div>' +
      '<nav class="tabs" id="tabs">' + tabs + '</nav>' +
      // Visão Geral
      geralSection(GERAL.main) +
      // Consolidado
      '<section class="panel" id="tab-consolidado" hidden><div class="cons-t">Funil consolidado <span>MPI · Meta + Google · no período selecionado</span></div><div class="cons-fun" id="cons-fun"></div><div class="cons-res" id="cons-res"></div></section>' +
      // Meta Ads, CA07 (a Visão Geral só com a CA07) e Google
      sourceSection(SRC.meta) + geralSection(GERAL.c7) + sourceSection(SRC.google) +
      // V2 (principal) e V2 da CA07
      v2Section(V2I.main, 'v2') + v2Section(V2I.c7, 'v2c7', '<div id="v7-note"></div>') +
      // Criativos
      '<section class="panel" id="tab-criativos" hidden><div class="sec-h"><div class="sec-t">🎬 Performance de criativos <span class="hint">hook rate = reproduções de vídeo de 3 s ÷ impressões × 100 · só Meta (anúncios com vídeo) · média ponderada pelas impressões</span></div></div>' +
      '<div class="mtiles" id="cri-tiles"></div>' +
      card('Hook rate por criativo — últimos 7 dias', 'inclui hoje · não depende do período do topo · criativo = anúncio com o mesmo nome em todas as campanhas e conjuntos · cor de cada dia: verde acima e vermelho abaixo do hook da conta naquele dia · tendência = últimos 3 dias vs. 4 anteriores, em pontos percentuais',
        '<div class="v2f" id="cri-vol" style="margin-bottom:12px"></div><div id="cri-hook"></div>') +
      card('Anúncios', 'métricas do funil por anúncio (campanha › conjunto › anúncio), como na Otimização V2, com o hook rate entre o CTR e o Connect · reage ao período do topo · hook colorido vs. a média do período · clique num cabeçalho p/ ordenar (melhor→pior) · de novo p/ inverter <span id="cri-ads-more"></span>',
        '<div class="v2f" id="cri-ch" style="margin-bottom:12px"></div><div id="cri-ads"></div>') + '</section>' +
      // VSL (vturb)
      '<section class="panel" id="tab-vsl" hidden><div class="sec-h"><div class="sec-t">🎥 VSL: retenção e conversão <span class="hint">vturb · VSLs do MPI · reage ao período do topo · play rate = plays ÷ visitas · ret. 1 min e ret. no pitch = % de quem deu play · conv. VSL = conversões ÷ plays</span></div></div>' +
      '<div id="vsl-body"></div></section>' +
      // Micro
      '<section class="panel" id="tab-micro" hidden><div class="card"><div class="mhead" id="micro-head"></div><div class="mtiles" id="micro-tiles"></div><div id="micro-chart"></div></div>' +
      card('Filtrar a visão micro — clique numa campanha › conjunto › anúncio', 'o painel acima mostra a tendência (alta/queda) do item selecionado · clique no ▶ p/ abrir os filhos · ▲ verde = subindo, ▼ vermelho = caindo', tbl('micro-tree', 'micro')) + '</section>' +
      // Ciclo
      '<section class="panel" id="tab-ciclo" hidden><div class="sec-h"><div class="sec-t">📉 Ciclo do mês — quando o ROAS cai <span class="hint">soma de todos os meses por dia do mês (1→31) · ROAS inclui order bump + upsell · exclui o dia de hoje (parcial)</span></div></div>' +
      '<div class="card"><div id="ciclo-verdict"></div></div>' +
      card('ROAS e vendas por dia do mês', 'linha dourada = ROAS médio · barras = vendas/dia · tracejado verde = média dos dias 1-20 · tracejado vermelho = onde começa a cair', '<div id="ciclo-chart"></div>') +
      card('Consistência mês a mês', 'ROAS por dia do mês em cada mês · verde = alto, vermelho = baixo · veja se o fim do mês esfria todo mês', '<div class="scroll" id="ciclo-heat"></div>') +
      card('Fases do mês', 'início · meio · fim', tbl('ciclo-table')) + '</section>' +
      // Histórico
      '<section class="panel" id="tab-historico" hidden><div class="sec-h"><div class="sec-t">📅 Histórico por dia da semana <span class="hint">vendas = MPI · ROAS inclui order bump + upsell · exclui o dia de hoje (parcial)</span></div>' +
      '<div class="wbtns" id="hist-win">' + [4, 8, 12].map(w => '<button type="button" class="pbtn" data-w="' + w + '">' + w + ' sem</button>').join('') + '</div></div>' +
      '<div class="card"><div id="hist-verdict"></div></div>' +
      '<div class="g2">' + card('🔥 Ranking recente', '<span id="hist-reclbl"></span>', '<div id="hist-rec"></div>') + card('📚 Ranking histórico', 'todo o período · seta = posição vs. histórico', '<div id="hist-all"></div>') + '</div>' +
      card('Evolução mês a mês', 'vendas/dia por dia da semana · quanto mais verde, mais vende · veja se o padrão muda ao longo do tempo', '<div class="scroll" id="hist-heat"></div>') +
      card('Detalhe por dia da semana', 'recente (janela escolhida) vs. histórico completo', tbl('hist-table')) + '</section>' +
      '<footer class="foot" id="foot"></footer></div>';
  }
  function renderPeriods() {
    const r = curRange();
    $('periods').innerHTML = PRESETS.map(p => '<button type="button" class="pbtn' + (ST.period === p[0] ? ' on' : '') + '" data-k="' + p[0] + '">' + p[1] + '</button>').join('') +
      '<span class="drange' + (ST.period === 'custom' ? ' on' : '') + '"><label for="dt-de">De</label><input type="date" id="dt-de" min="' + ST.minDate + '" max="' + ST.maxDate + '" value="' + (r[0] || '') + '">' +
      '<label for="dt-ate">até</label><input type="date" id="dt-ate" min="' + ST.minDate + '" max="' + ST.maxDate + '" value="' + (r[1] || '') + '"></span>';
    $('periods').querySelectorAll('[data-k]').forEach(b => b.addEventListener('click', () => { ST.period = b.getAttribute('data-k'); ST.custom = null; renderPeriods(); renderAll(); }));
    const de = $('dt-de'), at = $('dt-ate');
    // só aplica datas completas e plausíveis; não redesenha os campos (o cursor continua onde está)
    const onDate = () => {
      let s = de.value, e = at.value; const y0 = (ST.minDate || '2000').slice(0, 4);
      if (!isISO(s) || !isISO(e) || s.slice(0, 4) < y0 || e.slice(0, 4) < y0) return;
      if (s > e) { const t = s; s = e; e = t; }
      if (s < ST.minDate) s = ST.minDate; if (e > ST.maxDate) e = ST.maxDate;
      ST.custom = [s, e]; ST.period = 'custom';
      $('periods').querySelectorAll('[data-k]').forEach(b => b.classList.remove('on'));
      const dr = $('periods').querySelector('.drange'); if (dr) dr.classList.add('on');
      renderAll();
    };
    de.addEventListener('change', onDate); at.addEventListener('change', onDate);
  }
  function renderHeader() {
    const m = ST.model, tm = ST.META.totals || {}, tg = ST.GOOG.totals || {};
    $('upd-at').textContent = m.generatedAtBR || '—';
    const g = ST.GOOG.daily.length ? 'Google ' + ddmm(ST.GOOG.dateMin) + ' → ' + ddmm(ST.GOOG.dateMax) : 'Google: sem dados';
    const c7 = ST.CA07.daily.length ? ' · CA07 ' + ddmm(ST.CA07.dateMin) + ' → ' + ddmm(ST.CA07.dateMax) + ' (só nas abas da CA07)' : '';
    $('coverage').innerHTML = 'Funil <b>' + esc(m.product || 'MPI') + '</b> · Meta ' + ddmm(ST.META.dateMin) + ' → ' + ddmm(ST.META.dateMax) + ' · ' + g + c7 +
      ' · <b>' + int((tm.sales || 0) + (tg.sales || 0)) + '</b> vendas atribuídas ao tráfego pago (' + int(tm.sales || 0) + ' Meta · ' + int(tg.sales || 0) + ' Google).';
    $('foot').innerHTML = 'MPI · dados agregados das planilhas de tráfego e vendas, somente leitura · imposto Meta ×<b>' + String((m.taxMultiplier || 1.1385).toFixed(4)).replace('.', ',') + '</b> incluso no investimento e nas métricas · Google sem imposto · faturamento = valor líquido da venda (após taxas do gateway) · vendas atribuídas por UTM (origem, campanha e criativo) · conta CA07 da Meta: só nas duas abas da CA07 · tráfego do Google: histórico fixo até ' + (ST.GOOG.dateMax ? ddmm(ST.GOOG.dateMax) + '/' + ST.GOOG.dateMax.slice(0, 4) : '—');
  }
  function activate(id) {
    if (!TABS.some(t => t[0] === id)) id = 'geral';
    ST.tab = id;
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.getAttribute('data-tab') === id));
    TABS.forEach(t => { const e = $('tab-' + t[0]); if (e) e.hidden = t[0] !== id; });
  }
  function renderAll() {
    const r = curRange(), p = prevOf(r);
    const safe = (name, fn) => { try { fn(); } catch (e) { console.error('[MPI] falha ao desenhar ' + name, e); } };
    safe('geral', () => renderGeral(r));
    safe('meta', () => renderSource(SRC.meta, r, p));
    safe('ca07', () => renderGeralC7(r));
    safe('google', () => renderSource(SRC.google, r, p));
    safe('consolidado', () => renderConsolidado(r));
    safe('micro', () => renderMicro(r));
    safe('v2', () => renderV2(V2I.main, r));
    safe('v2c7', () => renderV2(V2I.c7, r));
    safe('criativos', () => renderCriativos(r));
    safe('vsl', () => renderVsl(r));
  }
  function renderStatic() {
    const safe = (name, fn) => { try { fn(); } catch (e) { console.error('[MPI] falha ao desenhar ' + name, e); } };
    safe('meta-mensal', renderGoal); safe('ca07-mes', renderGoalC7); safe('historico', renderHistorico); safe('ciclo', renderCiclo);
  }
  let mounted = false;
  function mount(host, model) {
    setModel(model);
    if (!mounted) {
      host.innerHTML = shellHTML(); mounted = true;
      document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => { const id = t.getAttribute('data-tab'); activate(id); try { if (history.replaceState) history.replaceState(null, '', '#' + id); } catch (e) { location.hash = id; } }));
      addEventListener('hashchange', () => { const k = (location.hash || '').slice(1); if (TABS.some(t => t[0] === k)) activate(k); });
      $('hist-win').querySelectorAll('[data-w]').forEach(b => b.addEventListener('click', () => { ST.histWeeks = +b.getAttribute('data-w'); renderHistorico(); }));
      const h = (location.hash || '').slice(1); activate(TABS.some(t => t[0] === h) ? h : 'geral');
    }
    renderHeader(); renderPeriods(); renderAll(); renderStatic();
  }
  // números-chave de uma aba/período (usado na conferência automática com o dashboard de referência)
  function snapshotNumbers(period) {
    const keep = ST.period, keepC = ST.custom;
    if (period) { if (Array.isArray(period)) { ST.period = 'custom'; ST.custom = period; } else { ST.period = period; ST.custom = null; } }
    const r = curRange(), am = sumDaily(ST.META, r), ag = sumDaily(ST.GOOG, r), ob = obAgg(r, null);
    const out = { range: r, meta: am, google: ag, ob: { sales: ob.sales, rev: ob.rev, obS: ob.obS, obR: ob.obR, upS: ob.upS, upR: ob.upR, dsS: ob.dsS, dsR: ob.dsR } };
    ST.period = keep; ST.custom = keepC;
    return out;
  }
  root.MPIApp = { mount, setModel: m => { mount(document.getElementById('app'), m); }, state: ST, snapshotNumbers, activate, renderAll };
})(typeof window !== 'undefined' ? window : this);
