/* =====================================================================
   MPI · pipeline de dados
   Planilhas (tráfego Meta + vendas) -> modelo agregado que o dashboard lê.
   Roda no navegador, sem bibliotecas. As regras abaixo foram calibradas
   contra o dashboard de referência (vendas, atribuição, OB, upsell).
===================================================================== */
(function (root) {
  'use strict';

  // IDs das planilhas: nunca ficam neste código (ele é público no GitHub). O build.py põe os IDs na
  // versão do computador e na do claude.ai (arquivo config.local.json); o GitHub usa os Secrets.
  var PLAN = (root && root.MPI_PLANILHAS) || {};

  var CFG = {
    TAX: 1.1385,                                   // imposto Meta (13,85%) sobre o gasto do gerenciador
    TRAFFIC_ID: PLAN.trafego || '',
    TRAFFIC_TAB: 'MPI | META',
    // conta CA07 (Meta, desde 23/11/2026): aba própria na mesma planilha do extrator, no mesmo formato da MPI | META.
    // Aparece só na aba CA07 do dashboard; as vendas com a UTM das campanhas dela saem da Meta das outras abas.
    CA07_TAB: 'MPI | META | CA07',
    SALES_ID: PLAN.vendas || '',
    SALES_TAB: 'vendas',
    // leituras pelo Google Visualization: só as colunas sem dados pessoais (vendas: B a D ficam de fora)
    GVIZ_TRAFFIC: 'select A,B,C,D,E,F,G,H,I,K where A is not null',
    GVIZ_TRAFFIC_SEM_K: 'select A,B,C,D,E,F,G,H,I where A is not null',
    GVIZ_SALES: "select A,E,F,H,J,K,L,M,N,O where lower(J) = 'facebook-ads' or lower(J) = 'google-ads'",
    SALES_START_ROW: 12000,                        // linhas antes disso são de 2024/2025 (antes do funil atual); a guarda abaixo recua se preciso
    SALES_GUARD_DATE: '2025-11-15',                // a 1ª linha lida precisa ser anterior a esta data
    MPI_PRODUCTS: { 'MPI': 1, 'MAPA DO PRIMEIRO INVESTIMENTO (MPI)': 1 },
    OB_PRODUCTS: {
      'Combo 3 em 1': 'combo3',
      'Investimentos no Exterior': 'exterior',
      'Criptomoedas': 'cripto',
      'Planilhas complementares MPI - Orçamentária + Controle de Ações': 'planilhas',
      'Lastro': 'lastro'
    },
    CHANNELS: { 'facebook-ads': 'meta', 'google-ads': 'google' },
    PAID_MEDIUM: 'trafego-pago',                   // informativo: a referência classifica só pelo utm_source
    // Lastro (oferta pós-compra do MPI). Os preços dependem do ticket do MPI que o aluno acabou de comprar:
    //   MPI a R$ 92 (até 02/12/2026): upsell R$ 197 e downsell R$ 97
    //   MPI a R$ 147 (desde 21/11/2026; o único desde 03/12/2026): upsell R$ 297 e downsell R$ 197
    // Pelo valor bruto: de R$ 60 a R$ 150 = downsell (R$ 97). Acima de R$ 150 e abaixo de R$ 250 (R$ 197) = downsell
    // quando o aluno veio do MPI a R$ 147, senão upsell. O resto (R$ 297 ou mais e parcelas abaixo de R$ 60) = upsell.
    DOWNSELL_MIN: 60, DOWNSELL_MAX: 150,
    LASTRO_197: [150, 250],
    // Ticket do MPI de quem comprou o Lastro de R$ 197: o das vendas do MPI com a mesma UTM (campanha, conjunto e
    // anúncio) no mesmo dia, ou na véspera se não houver. MPI de R$ 125 a R$ 200 = R$ 147; de R$ 85 a R$ 125 = R$ 92
    // (abaixo de R$ 85 são parcelas de compras antigas e não contam). Vale o ticket com mais vendas; sem venda do MPI
    // ou com empate, vale a data: R$ 147 desde MPI_147_DESDE.
    MPI_92: [85, 125], MPI_147: [125, 200],
    MPI_147_DESDE: '2026-12-03',
    // Nomes que são o MESMO anúncio. Se a UTM da venda (utm_content) chega com um desses nomes e esse nome
    // exato não existe na campanha › conjunto do tráfego, a venda vai para o anúncio que tiver um dos outros
    // nomes do grupo, na mesma campanha e no mesmo conjunto. O nome exato sempre tem prioridade.
    MESMO_ANUNCIO: [
      // 25/11/2026: nas campanhas "… | Ticket 147 AD 116" e "… | TICKET 97 AD 116" a UTM chegou cortada
      ['AD_116_CAP_VID_STORIES_40-anos-300-na-pratica', 'AD_116_CAP_VID_STORIES_40-anos-300', 'AD_116_CAP_VID_STORIES_40-anos-300-'],
      // 09/11/2026: no remarketing ("… | REMRKETING | ABO | 09-11-2026 …") a UTM veio com "— Cópia" no fim
      ['AD_739_CAR_EST_FEED-4x5_rmkt-1', 'AD_739_CAR_EST_FEED-4x5_rmkt-1 — Cópia']
    ],
    // Campanhas renomeadas no gerenciador (Meta). O extrator guarda os dias antigos com o nome antigo e as vendas
    // continuam chegando com a UTM antiga (parâmetros fixos nos anúncios). Tudo o que tem o nome antigo (gasto e
    // métricas do tráfego, vendas do MPI, order bump, upsell e downsell do Lastro) conta na campanha com o nome novo.
    // conjuntos: [nome antigo, nome novo] dos conjuntos renomeados junto, só dentro dessa campanha.
    // Os nomes são comparados sem diferença de maiúsculas e de espaços duplos.
    CAMPANHA_RENOMEADA: [
      // 02/12/2026: "… | TICKET 147 AD 116" virou "… | TICKET 147 PQUENTE" e o conjunto "… | AD_116_" virou "… |".
      // As vendas seguem chegando com a UTM antiga (campanha e conjunto antigos)
      { antes: 'MPI | E4-VEN | ALL | P-QUENTE | CONV | CBO | 26-11-2026 | VSL 26 | | TICKET 147 AD 116',
        depois: 'MPI | E4-VEN | ALL | P-QUENTE | CONV | CBO | 26-11-2026 | VSL 26 |  | TICKET 147 PQUENTE',
        conjuntos: [['20 | IG | MIX QUENTE TICKET 147 | AD_116_', '20 | IG | MIX QUENTE TICKET 147 |']] }
    ]
  };
  var SEM = 'SEM_RASTREIO';

  /* ---------------- utilidades ---------------- */
  function pad2(n) { n = +n; return (n < 10 ? '0' : '') + n; }
  // arredondamento igual ao do build de referência (.NET Math.Round: meio-para-par sobre v*100)
  function round2(v) {
    var x = v * 100, f = Math.floor(x), d = x - f;
    if (d > 0.5 || (d === 0.5 && f % 2 !== 0)) f += 1;
    return f / 100;
  }
  // número em qualquer formato que as planilhas devolvem: 0,26 · 1.234,56 · R$ 97,00 · 16 · 1975.5
  function num(x) {
    if (typeof x === 'number') return isFinite(x) ? x : 0;
    if (x == null) return 0;
    var s = String(x).replace(/R\$/g, '').replace(/[ \s]/g, '');
    if (!s) return 0;
    var neg = false;
    if (s.charAt(0) === '-') { neg = true; s = s.slice(1); }
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    var v = parseFloat(s);
    if (!isFinite(v)) return 0;
    return neg ? -v : v;
  }
  // data em ISO (aaaa-mm-dd) a partir de: 2026-01-01 · 2026-1-1 · 26/11/2025, 14:17:48 · 3/1/2026 · Date(2026,0,1)
  function isoDate(x) {
    if (x == null) return '';
    var s = String(x).trim(), m;
    if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s))) return m[1] + '-' + pad2(m[2]) + '-' + pad2(m[3]);
    if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s))) return m[3] + '-' + pad2(m[2]) + '-' + pad2(m[1]);
    if ((m = /^Date\((\d{4}),\s*(\d{1,2}),\s*(\d{1,2})/.exec(s))) return m[1] + '-' + pad2(+m[2] + 1) + '-' + pad2(m[3]);
    return '';
  }
  function txt(x) { return x == null ? '' : String(x); }
  function norm(s) { return txt(s).replace(/\s+/g, ' ').trim().toLowerCase(); }
  // parte do nome da campanha antes do token de data (estrutura da campanha)
  function preDate(c) {
    var toks = norm(c).split('|'), out = [];
    for (var i = 0; i < toks.length; i++) {
      var t = toks[i].trim();
      if (/^\d{2}-\d{2}-\d{4}$/.test(t) || /^\d{4}-\d{2}-\d{2}$/.test(t)) break;
      out.push(t);
    }
    return out.join('|');
  }
  function cmpStr(a, b) { return a < b ? -1 : (a > b ? 1 : 0); }

  /* ---------------- índice de nomes do tráfego (para atribuir vendas por UTM) ---------------- */
  function buildIndex(triples) {
    var list = triples.slice().sort(function (x, y) {
      return (y.spend - x.spend) || cmpStr(x.c, y.c) || cmpStr(x.s, y.s) || cmpStr(x.a, y.a);
    });
    var ix = { camp: {}, cs: {}, csa: {}, ca: {}, sa: {} };
    list.forEach(function (t) {
      var nc = norm(t.c), ns = norm(t.s), na = norm(t.a), k2 = nc + '\u0001' + ns, k3 = k2 + '\u0001' + na, k4 = ns + '\u0001' + na;
      if (!ix.camp.hasOwnProperty(nc)) ix.camp[nc] = t.c;
      if (!ix.cs.hasOwnProperty(k2)) ix.cs[k2] = t.s;
      if (!ix.csa.hasOwnProperty(k3)) ix.csa[k3] = t.a;
      (ix.ca[nc] || (ix.ca[nc] = [])).push({ s: t.s, a: t.a, na: na });
      (ix.sa[k4] || (ix.sa[k4] = [])).push(t);
    });
    return ix;
  }
  // grupos de CFG.MESMO_ANUNCIO, normalizados: nome -> outros nomes do mesmo anúncio
  var SAME = {};
  CFG.MESMO_ANUNCIO.forEach(function (grupo) {
    var ns = grupo.map(norm);
    ns.forEach(function (n) { SAME[n] = ns.filter(function (m) { return m !== n; }); });
  });
  function sameAd(na) { return Object.prototype.hasOwnProperty.call(SAME, na) ? SAME[na] : []; }
  // venda (utm_campaign, utm_term, utm_content) -> [campanha, conjunto, anúncio] do tráfego
  function attribute(ix, c, s, a) {
    var nc = norm(c), ns = norm(s), na = norm(a), alt = sameAd(na);
    if (ix.camp.hasOwnProperty(nc)) {
      var C = ix.camp[nc], k2 = nc + '\u0001' + ns;
      if (ix.cs.hasOwnProperty(k2)) {
        var k3 = k2 + '\u0001' + na;
        if (ix.csa.hasOwnProperty(k3)) return [C, ix.cs[k2], ix.csa[k3]];
        for (var x = 0; x < alt.length; x++) { var k3b = k2 + '\u0001' + alt[x]; if (ix.csa.hasOwnProperty(k3b)) return [C, ix.cs[k2], ix.csa[k3b]]; }
        return [C, ix.cs[k2], SEM];
      }
      var kids = ix.ca[nc] || [];
      for (var i = 0; i < kids.length; i++) if (kids[i].na === na) return [C, kids[i].s, kids[i].a];
      for (var i2 = 0; i2 < kids.length; i2++) if (alt.indexOf(kids[i2].na) >= 0) return [C, kids[i2].s, kids[i2].a];
      return [C, SEM, SEM];
    }
    // campanha renomeada: mesmo conjunto + anúncio numa campanha de mesma estrutura (antes da data)
    var pd = preDate(c), nomes = [na].concat(alt);
    for (var n = 0; n < nomes.length; n++) {
      var cands = ix.sa[ns + '\u0001' + nomes[n]];
      if (cands) for (var j = 0; j < cands.length; j++) if (preDate(cands[j].c) === pd) return [cands[j].c, cands[j].s, cands[j].a];
    }
    return [SEM, SEM, SEM];
  }
  // CFG.CAMPANHA_RENOMEADA -> fn(campanha, conjunto) = [campanha nova, conjunto novo] quando a campanha é um nome antigo, senão null.
  // lists = linhas de tráfego da Meta: os nomes novos ficam com a grafia delas (espaços), para os dias não virarem outra linha.
  function renomeadas(lists) {
    var has = Object.prototype.hasOwnProperty, regras = {}, gc = {}, gs = {};
    lists.forEach(function (rows) {
      rows.forEach(function (r) {
        var nc = norm(r.c), k = nc + '\u0001' + norm(r.s);
        if (!has.call(gc, nc)) gc[nc] = r.c;
        if (!has.call(gs, k)) gs[k] = r.s;
      });
    });
    (CFG.CAMPANHA_RENOMEADA || []).forEach(function (x) {
      var nd = norm(x.depois), sets = {};
      (x.conjuntos || []).forEach(function (p) { var k = nd + '\u0001' + norm(p[1]); sets[norm(p[0])] = has.call(gs, k) ? gs[k] : p[1]; });
      regras[norm(x.antes)] = { c: has.call(gc, nd) ? gc[nd] : x.depois, sets: sets };
    });
    return function (c, s) {
      var nc = norm(c);
      if (!has.call(regras, nc)) return null;
      var R = regras[nc], ns = norm(s);
      return [R.c, has.call(R.sets, ns) ? R.sets[ns] : s];
    };
  }

  /* ---------------- classificação das vendas ---------------- */
  function isMpiLastro(campaign) {
    var c = txt(campaign).trim();
    if (!c || c.indexOf('{{') >= 0) return true;            // origem desconhecida fica no MPI
    return c.toUpperCase().indexOf('MPI') === 0;              // MDP / MPD / FDI são de outros funis
  }
  // linha de venda canônica: {prod, date, gross, net, src, med, content, term, campaign}
  // ticket (opcional) = ticketIndex(vendas): diz de qual MPI veio quem comprou o Lastro de R$ 197; sem ele, vale a data
  var own = function (obj, key) { return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : null; };
  function classify(v, ticket) {
    var prod = txt(v.prod).trim(), ch = own(CFG.CHANNELS, txt(v.src).trim().toLowerCase());
    if (!ch || !v.date) return null;
    if (own(CFG.MPI_PRODUCTS, prod)) return { kind: 'mpi', ch: ch };
    var k = own(CFG.OB_PRODUCTS, prod);
    if (!k) return null;
    if (k === 'lastro') {
      if (!isMpiLastro(v.campaign)) return null;
      var g = v.gross;
      if (g >= CFG.DOWNSELL_MIN && g <= CFG.DOWNSELL_MAX) k = 'lastro_ds';
      // R$ 197: downsell de quem veio do MPI a R$ 147, upsell de quem veio do MPI a R$ 92
      else if (g > CFG.LASTRO_197[0] && g < CFG.LASTRO_197[1] && (ticket ? ticket(v) : ticketByDate(v.date)) === 147) k = 'lastro_ds';
    }
    return { kind: 'ob', ch: ch, k: k };
  }
  // ticket do MPI (92 ou 147) pelo valor bruto da venda; parcelas e outros valores = 0
  function mpiTicket(gross) {
    if (gross >= CFG.MPI_147[0] && gross < CFG.MPI_147[1]) return 147;
    if (gross >= CFG.MPI_92[0] && gross < CFG.MPI_92[1]) return 92;
    return 0;
  }
  function ticketByDate(date) { return date >= CFG.MPI_147_DESDE ? 147 : 92; }
  function prevDay(iso) { var t = Date.parse(iso + 'T12:00:00Z'); return isNaN(t) ? '' : new Date(t - 864e5).toISOString().slice(0, 10); }
  function utmKey(v) { return norm(v.campaign) + '\u0001' + norm(v.term) + '\u0001' + norm(v.content); }
  // vendas -> fn(venda do Lastro) = ticket do MPI de quem comprou (92 ou 147): o das vendas do MPI com a mesma UTM
  // no mesmo dia (senão na véspera), pela maioria; sem venda do MPI ou com empate, pela data (CFG.MPI_147_DESDE)
  function ticketIndex(sales) {
    var m = {};
    (sales || []).forEach(function (v) {
      var c = classify(v), t = c && c.kind === 'mpi' ? mpiTicket(v.gross) : 0;
      if (!t) return;
      var k = v.date + '\u0002' + utmKey(v), o = m[k] || (m[k] = { 92: 0, 147: 0 });
      o[t] += 1;
    });
    return function (v) {
      var k = utmKey(v), days = [v.date, prevDay(v.date)];
      for (var i = 0; i < days.length; i++) {
        var o = m[days[i] + '\u0002' + k];
        if (o) return o[147] > o[92] ? 147 : o[92] > o[147] ? 92 : ticketByDate(v.date);
      }
      return ticketByDate(v.date);
    };
  }

  /* ---------------- montagem por origem (Meta / Google) ---------------- */
  function emptySource() {
    return { dateMin: '', dateMax: '', salesDateMin: '', salesDateMax: '',
      totals: { spendRaw: 0, spend: 0, impr: 0, clicks: 0, lpv: 0, checkout: 0, sales: 0, rev: 0, gross: 0, salesAttr: 0 },
      names: [], daily: [], grain: [] };
  }
  // traffic: [{d,c,s,a,spr,im,ck,lp,chk}] · dailyTraffic (opcional): {date:{spr,im,ck,lp,chk}} · sales: [{date,c,s,a,net,gross}]
  // ups (opcional): [{date,c,s,a,ds,r}] = vendas do Lastro (upsell; ds = downsell; r = valor líquido), atribuídas pela UTM como as vendas do MPI
  // bumps (opcional): [{date,c,s,a,r}] = order bumps (r = valor líquido), atribuídos pela UTM da mesma forma
  function buildSource(traffic, dailyTraffic, sales, taxed, ups, bumps) {
    var S = emptySource(), tax = taxed ? CFG.TAX : 1;
    var grain = {}, order = [], triples = {}, days = {};
    function gkey(d, c, s, a) {
      var k = d + '\u0001' + c + '\u0001' + s + '\u0001' + a, g = grain[k];
      if (!g) { g = grain[k] = { d: d, c: c, s: s, a: a, spr: 0, im: 0, ck: 0, lp: 0, chk: 0, vn: 0, rv: 0, gr: 0, vv: 0, imv: 0, up: 0, ds: 0, ur: 0, ob: 0, or: 0 }; order.push(k); }
      return g;
    }
    function day(d) { return days[d] || (days[d] = { date: d, spendRaw: 0, impr: 0, clicks: 0, lpv: 0, checkout: 0, sales: 0, rev: 0, gross: 0, vv: 0, imv: 0 }); }
    var tMin = '', tMax = '';
    traffic.forEach(function (r) {
      if (!r.d) return;
      var g = gkey(r.d, r.c, r.s, r.a);
      g.spr += r.spr; g.im += r.im; g.ck += r.ck; g.lp += r.lp; g.chk += r.chk; g.vv += r.vv || 0; g.imv += r.imv || 0;
      var tk = r.c + '\u0001' + r.s + '\u0001' + r.a;
      (triples[tk] || (triples[tk] = { c: r.c, s: r.s, a: r.a, spend: 0 })).spend += r.spr;
      if (!dailyTraffic) { var o = day(r.d); o.spendRaw += r.spr; o.impr += r.im; o.clicks += r.ck; o.lpv += r.lp; o.checkout += r.chk; o.vv += r.vv || 0; o.imv += r.imv || 0; }
      if (!tMin || r.d < tMin) tMin = r.d; if (!tMax || r.d > tMax) tMax = r.d;
    });
    if (dailyTraffic) Object.keys(dailyTraffic).forEach(function (d) {
      var t = dailyTraffic[d], o = day(d);
      o.spendRaw += t.spr || 0; o.impr += t.im || 0; o.clicks += t.ck || 0; o.lpv += t.lp || 0; o.checkout += t.chk || 0;
      if (!tMin || d < tMin) tMin = d; if (!tMax || d > tMax) tMax = d;
    });
    var ix = buildIndex(Object.keys(triples).map(function (k) { return triples[k]; }));
    var sMin = '', sMax = '';
    sales.forEach(function (v) {
      var t = attribute(ix, v.c, v.s, v.a), g = gkey(v.date, t[0], t[1], t[2]);
      g.vn += 1; g.rv += v.net; g.gr += v.gross;
      var o = day(v.date); o.sales += 1; o.rev += v.net; o.gross += v.gross;
      if (!sMin || v.date < sMin) sMin = v.date; if (!sMax || v.date > sMax) sMax = v.date;
    });
    (ups || []).forEach(function (v) {
      var t = attribute(ix, v.c, v.s, v.a), g = gkey(v.date, t[0], t[1], t[2]);
      if (v.ds) g.ds += 1; else g.up += 1;
      g.ur += v.r || 0;
    });
    (bumps || []).forEach(function (v) {
      var t = attribute(ix, v.c, v.s, v.a), g = gkey(v.date, t[0], t[1], t[2]);
      g.ob += 1; g.or += v.r || 0;
    });
    // nomes internados + grão (descarta linhas sem gasto, sem venda e sem order bump, upsell ou downsell)
    var nidx = {};
    function intern(n) { if (!nidx.hasOwnProperty(n)) { nidx[n] = S.names.length; S.names.push(n); } return nidx[n]; }
    var attr = 0;
    order.forEach(function (k) {
      var g = grain[k];
      if (!(g.spr > 0) && !(g.vn > 0) && !(g.up > 0) && !(g.ds > 0) && !(g.ob > 0)) return;
      var spr = round2(g.spr);
      var row = { d: g.d, c: intern(g.c), s: intern(g.s), a: intern(g.a),
        sp: taxed ? round2(g.spr * tax) : spr, spr: spr, im: g.im, ck: g.ck, lp: g.lp, chk: g.chk,
        vn: g.vn, rv: round2(g.rv), gr: round2(g.gr) };
      if (g.imv > 0) { row.vv = g.vv; row.imv = g.imv; }     // vídeo 3 s e as impressões que têm esse dado
      if (g.up > 0) row.up = g.up;                             // vendas do upsell (Lastro) atribuídas a esta linha
      if (g.ds > 0) row.ds = g.ds;                             // vendas do downsell
      if (g.ur) row.ur = round2(g.ur);                         // faturamento líquido do upsell + downsell desta linha
      if (g.or) row.or = round2(g.or);                         // faturamento líquido do order bump desta linha
      S.grain.push(row);
      if (g.c !== SEM) attr += g.vn;
    });
    var T = S.totals;
    S.daily = Object.keys(days).sort().map(function (d) {
      var o = days[d], spr = round2(o.spendRaw);
      var row = { date: d, spend: taxed ? round2(o.spendRaw * tax) : spr, spendRaw: spr, impr: o.impr, clicks: o.clicks,
        lpv: o.lpv, checkout: o.checkout, sales: o.sales, rev: round2(o.rev), gross: round2(o.gross) };
      if (o.imv > 0) { row.video3s = o.vv; row.imprVideo = o.imv; T.video3s = (T.video3s || 0) + o.vv; T.imprVideo = (T.imprVideo || 0) + o.imv; }
      T.spendRaw += row.spendRaw; T.impr += row.impr; T.clicks += row.clicks; T.lpv += row.lpv; T.checkout += row.checkout;
      T.sales += row.sales; T.rev += row.rev; T.gross += row.gross;
      return row;
    });
    T.spend = T.spendRaw * tax; T.salesAttr = attr;
    S.dateMin = tMin; S.dateMax = tMax; S.salesDateMin = sMin; S.salesDateMax = sMax;
    return S;
  }

  /* ---------------- modelo completo ---------------- */
  // linhas de tráfego da Meta (abas do extrator: MPI | META e MPI | META | CA07) -> {d,c,s,a,spr,im,lp,ck,chk,vv,imv}
  function metaRows(rows) {
    var out = [];
    (rows || []).forEach(function (r) {
      var d = isoDate(r[8]);
      if (!d || !txt(r[0]).trim()) return;
      // coluna K (posição 9 aqui) = reproduções de vídeo de 3 s; vazia = linha gravada antes de o extrator ter a coluna
      var vr = r[9], hasV = vr != null && String(vr).trim() !== '';
      out.push({ d: d, c: txt(r[0]), s: txt(r[1]), a: txt(r[2]), spr: num(r[3]), im: num(r[4]), lp: num(r[5]), ck: num(r[6]), chk: num(r[7]),
        vv: hasV ? num(vr) : 0, imv: hasV ? num(r[4]) : 0 });
    });
    return out;
  }
  // índice de nomes (campanha › conjunto › anúncio) de um tráfego, para atribuir as vendas pela UTM
  function trafficIndex(traffic) {
    var triples = {};
    traffic.forEach(function (r) { var tk = r.c + '\u0001' + r.s + '\u0001' + r.a; (triples[tk] || (triples[tk] = { c: r.c, s: r.s, a: r.a, spend: 0 })).spend += r.spr; });
    return buildIndex(Object.keys(triples).map(function (k) { return triples[k]; }));
  }
  // input: { traffic: [ [campanha, conjunto, anúncio, gasto, impressões, LPV, cliques, checkout, data, vídeo 3 s], ... ],
  //          ca07:    linhas da aba MPI | META | CA07, no mesmo formato (opcional) · ca07Error: por que ela não foi lida (opcional)
  //          sales:   [ {prod, date, gross, net, src, med, content, term, campaign}, ... ],
  //          google:  conteúdo de google-historico.json, now: Date }
  function build(input) {
    var now = input.now || new Date();
    var metaTraffic = metaRows(input.traffic), ca07Traffic = metaRows(input.ca07);
    // campanha renomeada (CFG.CAMPANHA_RENOMEADA): os dias gravados com o nome antigo passam para o nome novo; as vendas, mais abaixo
    var renomeia = renomeadas([metaTraffic, ca07Traffic]);
    [metaTraffic, ca07Traffic].forEach(function (rows) {
      rows.forEach(function (r) { var x = renomeia(r.c, r.s); if (x) { r.c = x[0]; r.s = x[1]; } });
    });
    // venda da Meta -> conta. Vale primeiro o nome exato da campanha (conta principal, depois CA07); depois a campanha
    // renomeada (mesmo conjunto + anúncio), na mesma ordem. O que não casa com nenhuma fica na conta principal (sem rastreio).
    var hasCa07 = ca07Traffic.length > 0, ixMeta = hasCa07 ? trafficIndex(metaTraffic) : null, ixCa07 = hasCa07 ? trafficIndex(ca07Traffic) : null;
    var hasOwn = Object.prototype.hasOwnProperty;
    function metaAccount(c, s, a) {
      if (!hasCa07) return 'meta';
      var nc = norm(c);
      if (hasOwn.call(ixMeta.camp, nc)) return 'meta';
      if (hasOwn.call(ixCa07.camp, nc)) return 'ca07';
      if (attribute(ixMeta, c, s, a)[0] !== SEM) return 'meta';
      if (attribute(ixCa07, c, s, a)[0] !== SEM) return 'ca07';
      return 'meta';
    }
    var gH = input.google || { names: [], rows: [], daily: [] }, gN = gH.names || [];
    var googleTraffic = (gH.rows || []).map(function (r) {
      return { d: r[0], c: gN[r[1]], s: gN[r[2]], a: gN[r[3]], spr: +r[4] || 0, im: +r[5] || 0, ck: +r[6] || 0, lp: 0, chk: 0 };
    });
    var googleDaily = null;
    if (gH.daily && gH.daily.length) {
      googleDaily = {};
      gH.daily.forEach(function (r) { googleDaily[r[0]] = { spr: +r[1] || 0, im: +r[2] || 0, ck: +r[3] || 0 }; });
    }
    var salesBy = { meta: [], google: [], ca07: [] }, upsBy = { meta: [], google: [], ca07: [] }, bumpsBy = { meta: [], google: [], ca07: [] };
    var ob = {}, ob7 = {};                                   // ob7 = order bump, upsell e downsell das campanhas da CA07
    var ticket = ticketIndex(input.sales);                   // Lastro de R$ 197: upsell ou downsell conforme o ticket do MPI
    (input.sales || []).forEach(function (v) {
      var cl = classify(v, ticket);
      if (!cl) return;
      // venda com a UTM antiga de uma campanha renomeada: conta na campanha (e no conjunto) com o nome novo
      var vc = v.campaign, vs = v.term, rn = cl.ch === 'meta' ? renomeia(vc, vs) : null;
      if (rn) { vc = rn[0]; vs = rn[1]; }
      var acc = cl.ch === 'meta' ? metaAccount(vc, vs, v.content) : cl.ch;
      if (cl.kind === 'mpi') {
        salesBy[acc].push({ date: v.date, c: vc, s: vs, a: v.content, net: v.net, gross: v.gross });
      } else {
        var src = acc === 'ca07' ? 'c7' : cl.ch === 'meta' ? 'm' : 'g', k = v.date + '\u0001' + cl.k + '\u0001' + src, box = acc === 'ca07' ? ob7 : ob;
        var o = box[k] || (box[k] = { d: v.date, k: cl.k, src: src, s: 0, r: 0, g: 0 });
        o.s += 1; o.r += v.net; o.g += v.gross;
        // order bump, upsell e downsell vêm com a mesma UTM da compra do MPI: vão também para a campanha › conjunto › anúncio
        if (cl.k === 'lastro' || cl.k === 'lastro_ds') upsBy[acc].push({ date: v.date, c: vc, s: vs, a: v.content, ds: cl.k === 'lastro_ds', r: v.net });
        else bumpsBy[acc].push({ date: v.date, c: vc, s: vs, a: v.content, r: v.net });
      }
    });
    function obList(m) { return Object.keys(m).sort().map(function (k) { var o = m[k]; return { d: o.d, k: o.k, src: o.src, s: o.s, r: round2(o.r), g: round2(o.g) }; }); }
    // CA07: mesmo cálculo da Meta (imposto, atribuição pela UTM, order bump e upsell por linha), em separado
    var ca07 = buildSource(ca07Traffic, null, salesBy.ca07, true, upsBy.ca07, bumpsBy.ca07);
    ca07.ob = { daily: obList(ob7) };
    ca07.tab = CFG.CA07_TAB;
    if (input.ca07Error) ca07.erro = String(input.ca07Error).slice(0, 300);
    return {
      generatedAt: now.toISOString().replace(/\.\d{3}Z$/, 'Z'),
      generatedAtBR: fmtBRDateTime(now),
      taxMultiplier: CFG.TAX,
      product: 'MPI',
      meta: buildSource(metaTraffic, null, salesBy.meta, true, upsBy.meta, bumpsBy.meta),
      google: buildSource(googleTraffic, googleDaily, salesBy.google, false, upsBy.google, bumpsBy.google),
      ob: { daily: obList(ob) },
      ca07: ca07
    };
  }
  function fmtBRDateTime(d) {
    try {
      var p = {};
      new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
        .formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
      return p.day + '/' + p.month + '/' + p.year + ' ' + p.hour + ':' + p.minute;
    } catch (e) { return d.toISOString().slice(0, 16).replace('T', ' '); }
  }

  /* ---------------- leitura das planilhas: canal 1 = conector Google Sheets (artifact) ---------------- */
  // resultado do conector -> objeto JSON (aceita payload, structuredContent, blocos de texto e o envelope "content")
  function unwrap(res) {
    var p = res && res.payload !== undefined ? res.payload : res;
    for (var i = 0; i < 4 && p; i++) {
      if (typeof p === 'string') { try { p = JSON.parse(p); continue; } catch (e) { return null; } }
      if (typeof p !== 'object') return null;
      if (p.values || p.sheets) return p;
      if (p.structuredContent && typeof p.structuredContent === 'object') { p = p.structuredContent; continue; }
      if (Array.isArray(p.content)) {
        var t = null; for (var j = 0; j < p.content.length; j++) if (p.content[j] && p.content[j].type === 'text') { t = p.content[j].text; break; }
        if (t != null) { p = t; continue; }
        return null;
      }
      if (p.content && typeof p.content === 'object') { p = p.content; continue; }
      return p;
    }
    return p;
  }
  function payloadValues(res) { var p = unwrap(res); return (p && p.values) || []; }
  function payloadSheets(res) { var p = unwrap(res); return (p && p.sheets) || []; }
  function q(tab) { return "'" + String(tab).replace(/'/g, "''") + "'"; }
  // executa as tarefas com n em paralelo; na primeira falha, ninguém pega tarefa nova
  async function pool(tasks, n, onTick) {
    var out = new Array(tasks.length), next = 0, done = 0, failed = false;
    async function worker() {
      while (!failed && next < tasks.length) {
        var i = next++;
        try { out[i] = await tasks[i](); }
        catch (e) { failed = true; throw e; }
        done++; if (onTick && !failed) onTick(done, tasks.length);
      }
    }
    var ws = []; for (var w = 0; w < Math.min(n, tasks.length); w++) ws.push(worker());
    await Promise.all(ws);
    return out;
  }
  async function viaConnector(mcp, onProgress) {
    needIds();
    var SERVER = 'Google Sheets';
    // uma nova tentativa só para erros marcados como temporários (leitura; nunca em loop)
    async function call(tool, input) {
      try { return await mcp.callTool(SERVER, tool, input, { cache: false }); }
      catch (e) {
        if (!e || !e.retryable) throw e;
        var wait = Math.min(60000, e.retryAfterMs || (800 + Math.floor(Math.random() * 1200)));
        await new Promise(function (r) { setTimeout(r, wait); });
        return mcp.callTool(SERVER, tool, input, { cache: false });
      }
    }
    async function values(id, range) { return payloadValues(await call('get_values', { spreadsheetId: id, range: range })); }
    // lê um intervalo de linhas em blocos; se um bloco falhar, divide ao meio (até 500 linhas)
    var FATAL = { needs_reauth: 1, server_not_connected: 1, not_in_manifest: 1, approval_required: 1, blocked_by_policy: 1, selection_required: 1, consent_required: 1, not_granted: 1, capability_disabled: 1 };
    async function rowsOf(id, tab, colA, colB, r0, r1) {
      async function chunk(a, b) {
        try { return await values(id, q(tab) + '!' + colA + a + ':' + colB + b); }
        catch (e) {
          if (b - a < 500 || (e && FATAL[e.code])) throw e;
          var m = Math.floor((a + b) / 2), left = await chunk(a, m);
          while (left.length < m - a + 1) left.push([]);            // mantém o alinhamento das linhas
          return left.concat(await chunk(m + 1, b));
        }
      }
      return chunk(r0, r1);
    }
    var meta = payloadSheets(await call('get_spreadsheet', { spreadsheetId: CFG.TRAFFIC_ID, fields: ['sheets.properties.title', 'sheets.properties.gridProperties.rowCount'] }));
    var tRows = 0, cRows = 0;
    meta.forEach(function (s) {
      if (!s.properties) return;
      if (s.properties.title === CFG.TRAFFIC_TAB) tRows = s.properties.gridProperties.rowCount;
      if (s.properties.title === CFG.CA07_TAB) cRows = s.properties.gridProperties.rowCount;
    });
    var sm = payloadSheets(await call('get_spreadsheet', { spreadsheetId: CFG.SALES_ID, fields: ['sheets.properties.title', 'sheets.properties.gridProperties.rowCount'] }));
    var sRows = 0; sm.forEach(function (s) { if (s.properties && s.properties.title === CFG.SALES_TAB) sRows = s.properties.gridProperties.rowCount; });
    if (!tRows) throw new Error('Aba "' + CFG.TRAFFIC_TAB + '" não encontrada na planilha de tráfego.');
    if (!sRows) throw new Error('Aba "' + CFG.SALES_TAB + '" não encontrada na planilha de vendas.');
    var TCH = 2500, SCH = 4000, tasks = [], tParts = [], sParts = [];
    for (var a = 2; a <= tRows; a += TCH) (function (a, b) { tasks.push(function () { return rowsOf(CFG.TRAFFIC_ID, CFG.TRAFFIC_TAB, 'A', 'K', a, b).then(function (v) { tParts.push({ a: a, v: v }); }); }); })(a, Math.min(tRows, a + TCH - 1));
    // aba da CA07 (com o cabeçalho, para conferir o formato). Opcional: se faltar ou falhar, o resto segue e a aba CA07 avisa
    var cParts = [], ca07Error = cRows ? '' : 'a aba "' + CFG.CA07_TAB + '" não existe na planilha de tráfego';
    for (var c = 1; c <= cRows; c += TCH) (function (a, b) { tasks.push(function () {
      return rowsOf(CFG.TRAFFIC_ID, CFG.CA07_TAB, 'A', 'K', a, b).then(function (v) { cParts.push({ a: a, v: v }); })
        .catch(function (e) { if (e && FATAL[e.code]) throw e; ca07Error = (e && e.message) || String(e); });
    }); })(c, Math.min(cRows, c + TCH - 1));
    var start = Math.max(2, Math.min(CFG.SALES_START_ROW, sRows));
    // cada bloco lê as colunas E..O (data, valores, UTMs) e logo em seguida a coluna A (produto) das MESMAS linhas,
    // para o produto ficar com a venda certa; nome/e-mail/WhatsApp (B..D) nunca são lidos
    async function salesBlock(a, b) {
      var E = await rowsOf(CFG.SALES_ID, CFG.SALES_TAB, 'E', 'O', a, b);
      var A = await rowsOf(CFG.SALES_ID, CFG.SALES_TAB, 'A', 'A', a, b);
      sParts.push({ a: a, E: E, A: A });
    }
    for (var s = start; s <= sRows; s += SCH) (function (a, b) { tasks.push(function () { return salesBlock(a, b); }); })(s, Math.min(sRows, s + SCH - 1));
    await pool(tasks, 4, function (d, n) { if (onProgress) onProgress(d, n); });
    // garante que a leitura começou antes do funil atual (se linhas antigas foram apagadas, lê mais para trás)
    function firstDate(E) { for (var i = 0; i < E.length; i++) { var r = E[i] || [], d = isoDate(r[0]) || isoDate(r[10]); if (d) return d; } return ''; }
    sParts.sort(function (x, y) { return x.a - y.a; });
    var first = sParts.length ? firstDate(sParts[0].E) : '';
    var back = start;
    while ((first === '' || first >= CFG.SALES_GUARD_DATE) && back > 2) {
      var b2 = back - 1, a2 = Math.max(2, back - SCH);
      await salesBlock(a2, b2); back = a2;
      sParts.sort(function (x, y) { return x.a - y.a; });
      first = firstDate(sParts[0].E);
    }
    tParts.sort(function (x, y) { return x.a - y.a; });
    var traffic = [];
    tParts.forEach(function (p) { p.v.forEach(function (r) { if (r && r.length) traffic.push(r.slice(0, 9).concat([r[10] == null ? '' : r[10]])); }); });
    var sales = [];
    sParts.forEach(function (p) {
      for (var i = 0; i < p.E.length; i++) {
        var E = p.E[i] || [], A = p.A[i] || [];
        // E..O = Data, Valor, Taxas, Faturamento, Pagamento, utm_source, utm_medium, utm_content, utm_term, utm_campaign, data auxiliar
        var date = isoDate(E[0]) || isoDate(E[10]);
        sales.push({ prod: A[0], date: date, gross: num(E[1]), net: num(E[3]), src: E[5], med: E[6], content: txt(E[7]), term: txt(E[8]), campaign: txt(E[9]) });
      }
    });
    var ca07 = null;
    if (!ca07Error) {
      cParts.sort(function (x, y) { return x.a - y.a; });
      var cRowsAll = []; cParts.forEach(function (p) { p.v.forEach(function (r) { cRowsAll.push(r); }); });
      var head = cRowsAll.shift() || [];
      if (cRowsAll.length && !(/campaign/i.test(txt(head[0])) && /date|data/i.test(txt(head[8])))) ca07Error = 'a aba "' + CFG.CA07_TAB + '" não está no formato do extrator';
      else { ca07 = []; cRowsAll.forEach(function (r) { if (r && r.length) ca07.push(r.slice(0, 9).concat([r[10] == null ? '' : r[10]])); }); }
    }
    return { traffic: traffic, sales: sales, ca07: ca07, ca07Error: ca07Error, via: 'conector Google Sheets' };
  }

  /* ---------------- canal 2 = Google Visualization (navegador com login Google) ---------------- */
  var _cb = 0;
  function gviz(id, sheet, tq, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var name = '__mpiGviz' + (++_cb) + '_' + Date.now(), done = false, s = document.createElement('script');
      var timer = setTimeout(function () { finish(new Error('tempo esgotado lendo "' + sheet + '"')); }, timeoutMs || 90000);
      function finish(err, data) {
        if (done) return; done = true; clearTimeout(timer);
        try { delete root[name]; } catch (e) { root[name] = undefined; }
        if (s.parentNode) s.parentNode.removeChild(s);
        if (err) reject(err); else resolve(data);
      }
      root[name] = function (resp) {
        if (!resp || resp.status === 'error') {
          var m = resp && resp.errors && resp.errors[0] ? (resp.errors[0].detailed_message || resp.errors[0].message) : 'erro';
          finish(new Error('Google respondeu com erro em "' + sheet + '": ' + m)); return;
        }
        finish(null, resp.table);
      };
      s.onerror = function () { finish(new Error('não foi possível acessar "' + sheet + '" (faça login no Google neste navegador)')); };
      s.src = 'https://docs.google.com/spreadsheets/d/' + id + '/gviz/tq?tqx=out:json;responseHandler:' + name +
        '&headers=1&sheet=' + encodeURIComponent(sheet) + '&tq=' + encodeURIComponent(tq);
      document.head.appendChild(s);
    });
  }
  function cellVal(c, preferF) { if (!c) return ''; if (preferF && c.f != null) return c.f; return c.v == null ? (c.f == null ? '' : c.f) : c.v; }
  function needIds() {
    if (!CFG.TRAFFIC_ID || !CFG.SALES_ID) throw new Error('esta cópia do dashboard não tem os IDs das planilhas (config.local.json). Monte de novo com o build.py');
  }
  function trafficRows(t) {
    return ((t && t.rows) || []).map(function (r) {
      var c = r.c || [];
      return [cellVal(c[0]), cellVal(c[1]), cellVal(c[2]), cellVal(c[3]), cellVal(c[4]), cellVal(c[5]), cellVal(c[6]), cellVal(c[7]), cellVal(c[8], true), cellVal(c[9])];
    });
  }
  // quando a aba pedida não existe, o Google Visualization devolve a 1ª aba da planilha: confere o cabeçalho do extrator
  function isTrafficTable(t) {
    var c = (t && t.cols) || [];
    return c.length >= 9 && /campaign/i.test(txt(c[0] && c[0].label)) && /date|data/i.test(txt(c[8] && c[8].label));
  }
  // tabelas do Google Visualization (tráfego, vendas e, se veio, a aba da CA07) -> linhas que o build() lê.
  // Usado aqui e no GitHub (scripts/publicar.js). ct = tabela da CA07 ou { erro } quando a leitura dela falhou.
  function fromGviz(tt, st, ct) {
    var traffic = trafficRows(tt);
    var sales = (st.rows || []).map(function (r) {
      var c = r.c || [];
      var date = isoDate(cellVal(c[1], true)) || isoDate(cellVal(c[9], true));
      return { prod: cellVal(c[0]), date: date, gross: num(cellVal(c[2])), net: num(cellVal(c[3])), src: cellVal(c[4]), med: cellVal(c[5]),
        content: txt(cellVal(c[6])), term: txt(cellVal(c[7])), campaign: txt(cellVal(c[8])) };
    });
    var out = { traffic: traffic, sales: sales };
    if (ct !== undefined) {
      if (ct && ct.erro) { out.ca07 = null; out.ca07Error = String(ct.erro); }
      else if (!isTrafficTable(ct)) { out.ca07 = null; out.ca07Error = 'a aba "' + CFG.CA07_TAB + '" não foi encontrada na planilha de tráfego'; }
      else out.ca07 = trafficRows(ct);
    }
    return out;
  }
  // consulta de uma aba de tráfego do extrator; a coluna K (vídeo 3 s) só existe depois que o extrator passa a gravá-la, sem ela lê A..I
  function gvizTraffic(tab) {
    return gviz(CFG.TRAFFIC_ID, tab, CFG.GVIZ_TRAFFIC)
      .catch(function (e) { if (!/NO_COLUMN/.test(String(e && e.message))) throw e; return gviz(CFG.TRAFFIC_ID, tab, CFG.GVIZ_TRAFFIC_SEM_K); });
  }
  async function viaGviz(onProgress) {
    needIds();
    var step = 0; function tick() { step++; if (onProgress) onProgress(step, 3); }
    var tT = gvizTraffic(CFG.TRAFFIC_TAB).then(function (t) { tick(); return t; });
    var sT = gviz(CFG.SALES_ID, CFG.SALES_TAB, CFG.GVIZ_SALES).then(function (t) { tick(); return t; });
    // a CA07 é opcional: se a leitura dela falhar, o resto da atualização segue e a aba CA07 mostra o motivo
    var cT = gvizTraffic(CFG.CA07_TAB).then(function (t) { tick(); return t; }, function (e) { tick(); return { erro: (e && e.message) || String(e) }; });
    var tt = await tT, st = await sT, ct = await cT;
    var out = fromGviz(tt, st, ct);
    out.via = 'Google Planilhas (login do navegador)';
    return out;
  }

  root.MPIPipeline = {
    CFG: CFG, build: build, viaConnector: viaConnector, viaGviz: viaGviz, fromGviz: fromGviz,
    _test: { num: num, isoDate: isoDate, round2: round2, norm: norm, preDate: preDate, attribute: attribute, buildIndex: buildIndex, classify: classify, sameAd: sameAd, mpiTicket: mpiTicket, ticketIndex: ticketIndex }
  };
})(typeof window !== 'undefined' ? window : this);
