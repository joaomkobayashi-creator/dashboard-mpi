/* =====================================================================
   MPI · VSL (vturb)
   No claude.ai, o botão "Atualizar dados" também lê a vturb pelo conector "VTurb" de quem clica.
   Só leitura: pasta de vídeos, testes A/B, estatísticas por dia e quebras por UTM (campanha, conjunto
   e anúncio). O resultado vai para model.vsl, que a aba VSL e as colunas de VSL da Otimização V2 leem.
   Janela fixa: só os últimos DAYS dias (hoje incluso) entram nas análises. A primeira leitura busca a janela
   inteira; as seguintes só os dias que faltam, mais hoje e ontem (que ainda mudam). Os dias lidos ficam
   guardados no próprio dashboard (data/snapshot.json) e os que saem da janela são apagados.
   No site do GitHub não há conector: scripts/publicar.js roda esta mesma leitura pela API de Analytics
   da vturb (scripts/vturb-api.js, chave no segredo VTURB_TOKEN). Sem a chave, a aba VSL do site explica isso.
===================================================================== */
(function (root) {
  'use strict';

  var CFG = {
    SERVER: 'VTurb',               // nome do conector no claude.ai
    FOLDER: 'MPI',                 // pasta de players da vturb com as VSLs do MPI (só os players direto nela)
    TZ: 'America/Sao_Paulo',
    DAYS: 15,                      // janela da VSL: a leitura busca e o dashboard guarda só os últimos 15 dias (hoje incluso)
    REFRESH_DAYS: 2,               // hoje e ontem são lidos de novo a cada atualização
    MIN_PLAYS_WINDOW: 50,          // VSL com menos plays que isso na janela fica de fora (testes internos)
    MIN_PLAYS_DAY: 20,             // VSL-dia com menos plays fica só com os totais do dia (sem curva nem UTMs)
    MIN_PLAYS_CURVE: 8,            // UTM com menos plays no dia fica sem a retenção de 1 minuto
    MAX_CURVE_VALUES: 50,          // retenção de 1 minuto: até 50 UTMs por campo e dia (25 por chamada)
    MAX_SECS: 150,                 // tempo máximo de uma leitura; os dias que sobrarem vêm na próxima atualização
    FIELDS: ['utm_campaign', 'utm_term', 'utm_content'],   // campanha, conjunto e anúncio (como nas vendas)
    POOL: 4                        // chamadas em paralelo
  };
  // erros que nenhuma nova tentativa resolve: param a leitura inteira
  var FATAL = { needs_reauth: 1, server_not_connected: 1, not_in_manifest: 1, approval_required: 1, blocked_by_policy: 1, selection_required: 1,
    consent_required: 1, not_granted: 1, capability_disabled: 1, capability_removed: 1, held_export: 1, user_changed: 1, server_not_found: 1,
    quota_exceeded: 1 };

  /* ---------------- utilidades ---------------- */
  function txt(x) { return x == null ? '' : String(x); }
  function norm(s) { return txt(s).replace(/\s+/g, ' ').trim().toLowerCase(); }
  function num(x) { var v = +x; return isFinite(v) ? v : 0; }
  function round2(v) { return Math.round(v * 100) / 100; }
  function isISO(x) { return /^\d{4}-\d{2}-\d{2}$/.test(x); }
  function addDays(iso, n) { var p = iso.split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]) + n * 864e5).toISOString().slice(0, 10); }
  function todayBR(now) {
    var d = now || new Date();
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: CFG.TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); }
    catch (e) { var p = function (n) { return (n < 10 ? '0' : '') + n; }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
  }
  function stampBR(d) {
    try { return new Intl.DateTimeFormat('pt-BR', { timeZone: CFG.TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d).replace(',', ''); }
    catch (e) { return d.toISOString().slice(0, 16).replace('T', ' '); }
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function err(msg, code) { var e = new Error(msg); if (code) e.code = code; return e; }
  // resposta de callTool -> objeto JSON da vturb
  function unwrap(res) {
    var p = res && res.payload !== undefined ? res.payload : res;
    for (var i = 0; i < 4 && p != null; i++) {
      if (typeof p === 'string') { try { p = JSON.parse(p); continue; } catch (e) { return null; } }
      if (typeof p !== 'object') return null;
      if (Array.isArray(p.content) && p.content.length && p.content[0] && p.content[0].type) {
        var t = null; for (var j = 0; j < p.content.length; j++) if (p.content[j] && p.content[j].type === 'text') { t = p.content[j].text; break; }
        if (t == null) return null; p = t; continue;
      }
      if (p.structuredContent && typeof p.structuredContent === 'object' && !Array.isArray(p.structuredContent)) { p = p.structuredContent; continue; }
      return p;
    }
    return p;
  }
  // executa as tarefas com n em paralelo; um erro FATAL para tudo, os outros ficam com a própria tarefa
  async function pool(tasks, n, onTick) {
    var next = 0, done = 0, stop = null;
    async function worker() {
      while (!stop && next < tasks.length) {
        var i = next++;
        try { await tasks[i](); }
        catch (e) { if (e && FATAL[e.code]) { stop = e; break; } }
        done++; if (onTick && !stop) onTick(done, tasks.length);
      }
    }
    var ws = []; for (var w = 0; w < Math.min(n, tasks.length); w++) ws.push(worker());
    await Promise.all(ws);
    if (stop) throw stop;
  }

  /* ---------------- nomes: os mesmos ajustes das vendas (pipeline.js) ---------------- */
  // campanha renomeada (CAMPANHA_RENOMEADA) e nomes que são o mesmo anúncio (MESMO_ANUNCIO)
  function canonizer() {
    var P = (root && root.MPIPipeline && root.MPIPipeline.CFG) || {}, camp = {}, sets = {}, ads = {};
    (P.CAMPANHA_RENOMEADA || []).forEach(function (x) {
      if (x && x.antes && x.depois) camp[norm(x.antes)] = x.depois;
      ((x && x.conjuntos) || []).forEach(function (p) { if (p && p[0] && p[1]) sets[norm(p[0])] = p[1]; });
    });
    (P.MESMO_ANUNCIO || []).forEach(function (g) { (g || []).forEach(function (nm) { ads[norm(nm)] = g[0]; }); });
    var maps = [camp, sets, ads];
    return function (f, v) { var k = norm(v), m = maps[f]; return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : txt(v).replace(/\s+/g, ' ').trim(); };
  }
  // valor de UTM vindo cru da URL (traffic_keys): "MPI+|+E4-VEN" -> "MPI | E4-VEN"
  function decodeUtm(v) { var s = txt(v).replace(/\+/g, ' '); try { s = decodeURIComponent(s); } catch (e) { /* fica como veio */ } return s.trim(); }

  /* ---------------- leitura ---------------- */
  function caller(mcp, count) {
    async function once(tool, input) { var r = await mcp.callTool(CFG.SERVER, tool, input, { cache: false }); count.n++; return unwrap(r); }
    return async function call(tool, input) {
      try { return await once(tool, input); }
      catch (e) {
        if (!e || !e.retryable) throw e;
        await sleep(Math.min(60000, e.retryAfterMs || (800 + Math.floor(Math.random() * 1200))));
        return once(tool, input);
      }
    };
  }
  async function allPages(call, tool, input, key) {
    var out = [], cursor = null;
    for (var i = 0; i < 20; i++) {
      var inp = Object.assign({}, input); if (cursor) inp.cursor = cursor;
      var r = await call(tool, inp) || {};
      out = out.concat(r[key] || []);
      cursor = r.next_cursor; if (!cursor) break;
    }
    return out;
  }
  async function findIds(call, known) {
    if (known && known.company && known.folder) return known;
    var r = await call('list_companies', {}) || {}, cs = r.companies || [];
    if (!cs.length) throw err('a conta da vturb conectada não tem nenhuma empresa');
    for (var i = 0; i < cs.length; i++) {
      var company = cs[i].company_id, queue = [null], seen = 0;
      while (queue.length && seen < 40) {
        var parent = queue.shift(); seen++;
        var input = { company_id: company, kind: 'players' }; if (parent) input.folder_id = parent;
        var fs = await allPages(call, 'list_folders', input, 'folders');
        for (var j = 0; j < fs.length; j++) if (norm(fs[j].name) === norm(CFG.FOLDER)) return { company: company, folder: fs[j].id };
        fs.forEach(function (f) { queue.push(f.id); });
      }
    }
    throw err('não achei a pasta "' + CFG.FOLDER + '" na vturb');
  }
  async function listTests(call, company) {
    var out = {};
    for (var page = 1; page <= 10; page++) {
      var r = await call('list_ab_tests', { company_id: company, page: page }) || {};
      (r.tests || []).forEach(function (t) {
        (t.variants || []).forEach(function (v) { if (v && v.player_id) out[v.player_id] = { t: txt(t.name), pct: num(v.traffic_percentage), on: t.status === 'running' }; });
      });
      var pg = r.pagination || {}; if (!pg.last || page >= pg.last) break;
    }
    return out;
  }
  // segundo do pitch: o ponto da curva cuja retenção é a "retenção no pitch" informada pela vturb
  function pitchSecond(curve, pr) {
    if (!(pr > 0) || !curve.length) return null;
    var best = null, bd = Infinity;
    curve.forEach(function (pt) { var d = Math.abs(num(pt.retention) - pr); if (d < bd - 1e-9) { bd = d; best = num(pt.second); } });
    return bd <= 0.6 ? best : null;
  }
  function blank() { return { v: 0, uv: 0, pl: 0, up: 0, cv: 0, rv: 0, fi: 0, ck: 0 }; }

  // quebra por UTM de um player-dia: visitas, plays, pitch e conversões de cada valor
  async function breakdownStats(call, base, field) {
    var r = await call('get_player_analytics', Object.assign({ section: 'breakdown', field: field, metric: 'stats', values: ['-'] }, base)) || {};
    var rows = r.rows || [];
    // a vturb devolve todos os valores nesta métrica; se um dia passar a filtrar, lê pela lista paginada
    if (rows.length === 1 && txt(rows[0].value) === '-') rows = [];
    if (rows.length || r.rows) return rows.map(function (x) { return [txt(x.value).trim(), x]; });
    return [];
  }
  async function trafficKeys(call, base, field) {
    var out = {}, page = 1, total = Infinity;
    while ((page - 1) * 100 < total && page <= 20) {
      var r = await call('get_player_analytics', Object.assign({ section: 'traffic_keys', query_key: field, per_page: 100, page: page }, base)) || {};
      total = num(r.pagination && r.pagination.total) || 0;
      (r.rows || []).forEach(function (x) {
        var v = decodeUtm(x.value), o = out[v];
        if (!o) { out[v] = x; return; }
        // o mesmo valor com codificações diferentes na URL: soma
        ['views', 'plays', 'conversions'].forEach(function (k) { o[k] = { unique_sessions: num(o[k] && o[k].unique_sessions) + num(x[k] && x[k].unique_sessions) }; });
        o.pitch_audience = num(o.pitch_audience) + num(x.pitch_audience);
        o.pitch_under_audience = num(o.pitch_under_audience) + num(x.pitch_under_audience);
        o.revenue = { brl: num(o.revenue && o.revenue.brl) + num(x.revenue && x.revenue.brl) };
      });
      if (!(r.rows || []).length) break;
      page++;
    }
    return Object.keys(out).map(function (v) { return [v, out[v]]; });
  }
  // retenção de 1 minuto por valor de UTM (curva de saídas por segundo), até 25 valores por chamada
  async function histograms(call, base, field, list) {
    if (!list.length) return;
    try {
      var r = await call('get_player_analytics', Object.assign({ section: 'breakdown', field: field, metric: 'engagement', values: list.map(function (x) { return x.v; }) }, base)) || {};
      var by = {}, byN = {};
      list.forEach(function (x) { by[x.v] = x; byN[norm(x.v)] = x; });
      (r.rows || []).forEach(function (row) {
        var v = txt(row.value).trim(), x = by[v] || byN[norm(v)]; if (!x) return;
        var n = 0, a = 0;
        (row.by_second || []).forEach(function (b) { var k = num(b.sessions); n += k; if (num(b.second) >= 60) a += k; });
        x.r60 = a; x.rd = n;
      });
    } catch (e) {
      if (e && e.code === 'response_too_large' && list.length > 1) {
        var m = list.length >> 1;
        await histograms(call, base, field, list.slice(0, m));
        await histograms(call, base, field, list.slice(m));
        return;
      }
      throw e;
    }
  }
  // um player num dia: curva de retenção, pitch e as quebras por campanha, conjunto e anúncio
  async function dayDetail(call, ids, pid, day, rec, canon) {
    var base = { company_id: ids.company, player_id: pid, start_date: day, end_date: day, timezone: CFG.TZ };
    var s = await call('get_player_stats', base) || {};
    var cu = [], n = 0, a60 = 0;
    (s.retention_curve || []).forEach(function (pt) {
      var sec = num(pt.second), k = num(pt.dropped_here);
      if (k > 0) { cu.push(sec, k); n += k; if (sec >= 60) a60 += k; }
    });
    var keys = [];
    for (var f = 0; f < CFG.FIELDS.length; f++) {
      var field = CFG.FIELDS[f], rows = await breakdownStats(call, base, field);
      if (!rows.length && num(s.plays) > 0) rows = await trafficKeys(call, base, field);
      var agg = {};
      rows.forEach(function (p) {
        var raw = p[0], x = p[1] || {};
        if (!raw || raw === 'No attribution' || /^\{\{.*\}\}$/.test(raw)) return;
        var uv = num(x.views && x.views.unique_sessions), up = num(x.plays && x.plays.unique_sessions);
        if (uv < 3 && up < 2) return;
        var v = canon(f, raw), o = agg[v] || (agg[v] = { f: f, v: v, raws: [], uv: 0, up: 0, pa: 0, pu: 0, cv: 0, rv: 0, r60: 0, rd: 0 });
        o.raws.push({ v: raw, up: up });
        o.uv += uv; o.up += up; o.pa += num(x.pitch_audience); o.pu += num(x.pitch_under_audience);
        o.cv += num(x.conversions && x.conversions.unique_sessions); o.rv += num(x.revenue && x.revenue.brl) / 100;
      });
      // curva por valor cru (é o que a vturb conhece), somada no nome ajustado
      var raws = [];
      Object.keys(agg).forEach(function (k) { agg[k].raws.forEach(function (rw) { if (rw.up >= CFG.MIN_PLAYS_CURVE) raws.push({ v: rw.v, up: rw.up, owner: agg[k] }); }); });
      raws.sort(function (x, y) { return y.up - x.up; });
      raws = raws.slice(0, CFG.MAX_CURVE_VALUES);
      for (var i = 0; i < raws.length; i += 25) await histograms(call, base, field, raws.slice(i, i + 25));
      raws.forEach(function (rw) { if (rw.rd > 0) { rw.owner.r60 += rw.r60; rw.owner.rd += rw.rd; } });
      Object.keys(agg).forEach(function (k) { var o = agg[k]; delete o.raws; o.rv = round2(o.rv); keys.push(o); });
    }
    rec.cu = cu; rec.rd = n; rec.r60 = a60; rec.pa = num(s.pitch_audience); rec.det = 1;
    return keys;
  }

  /* ---------------- formato guardado no snapshot ---------------- */
  // vsl = { v, at, atBR, de, ate, ids, players: [{id, n, dur, pitch, t, pct}], days: [{d, p, ...}], names: [...], keys: [[d, p, f, nome, uv, up, pa, pu, cv, rv, r60, rd]] }
  function decode(prev) {
    var st = { ids: null, players: {}, days: {}, keys: {} };
    if (!prev || !Array.isArray(prev.days)) return st;
    st.ids = prev.ids || null;
    var plist = (prev.players || []).map(function (p) { return p && p.id; });
    (prev.players || []).forEach(function (p) { if (p && p.id) st.players[p.id] = { n: p.n, dur: p.dur, pitch: p.pitch, t: p.t, pct: p.pct, on: p.on }; });
    prev.days.forEach(function (r) {
      var pid = plist[r.p]; if (!pid || !isISO(r.d)) return;
      var x = Object.assign({}, r); delete x.d; delete x.p;
      (st.days[r.d] || (st.days[r.d] = {}))[pid] = x;
    });
    var names = prev.names || [];
    (prev.keys || []).forEach(function (k) {
      var pid = plist[k[1]]; if (!pid || !isISO(k[0])) return;
      var d = (st.keys[k[0]] || (st.keys[k[0]] = {}));
      (d[pid] || (d[pid] = [])).push({ f: k[2], v: names[k[3]], uv: k[4], up: k[5], pa: k[6], pu: k[7], cv: k[8], rv: k[9], r60: k[10], rd: k[11] });
    });
    return st;
  }
  function encode(st, meta) {
    var pids = Object.keys(st.players), pix = {}, names = [], nix = {}, days = [], keys = [];
    var dates = Object.keys(st.days).sort();
    var used = {}; dates.forEach(function (d) { Object.keys(st.days[d]).forEach(function (pid) { used[pid] = 1; }); });
    pids = pids.filter(function (pid) { return used[pid]; });
    pids.forEach(function (pid, i) { pix[pid] = i; });
    dates.forEach(function (d) {
      Object.keys(st.days[d]).forEach(function (pid) {
        if (!(pid in pix)) return;
        days.push(Object.assign({ d: d, p: pix[pid] }, st.days[d][pid]));
      });
      var kd = st.keys[d] || {};
      Object.keys(kd).forEach(function (pid) {
        if (!(pid in pix)) return;
        kd[pid].forEach(function (o) {
          if (!(o.v in nix)) { nix[o.v] = names.length; names.push(o.v); }
          keys.push([d, pix[pid], o.f, nix[o.v], o.uv, o.up, o.pa, o.pu, o.cv, o.rv, o.r60 || 0, o.rd || 0]);
        });
      });
    });
    return Object.assign({ v: 1, players: pids.map(function (pid) { var p = st.players[pid]; return { id: pid, n: p.n, dur: p.dur, pitch: p.pitch, t: p.t, pct: p.pct, on: p.on }; }),
      days: days, names: names, keys: keys, de: dates[0] || '', ate: dates[dates.length - 1] || '' }, meta);
  }

  /* ---------------- atualização ---------------- */
  // prev = model.vsl da última atualização (ou null). onProgress(feitos, total, texto)
  // mcp = conector do claude.ai, ou scripts/vturb-api.js no site (source 'api'), que responde no mesmo formato
  async function update(mcp, prev, onProgress) {
    var t0 = Date.now(), count = { n: 0 }, call = caller(mcp, count), canon = canonizer(), src = (mcp && mcp.source) || 'mcp';
    var today = todayBR(), start = addDays(today, -(CFG.DAYS - 1)), fresh = addDays(today, -(CFG.REFRESH_DAYS - 1));
    var st = decode(prev), tick = function (d, n, t) { if (onProgress) onProgress(d, n, t); };
    if (prev && (prev.src || 'mcp') !== src) st.ids = null;   // ids de empresa e pasta de outra fonte (conector x API) não servem
    tick(0, 1, 'procurando as VSLs do MPI');
    var ids = await findIds(call, st.ids);
    var videos = await allPages(call, 'list_videos', { company_id: ids.company, folder_id: ids.folder, per_page: 100 }, 'videos');
    if (!videos.length) throw err('a pasta "' + CFG.FOLDER + '" da vturb não tem vídeos');
    var names = {}; videos.forEach(function (v) { names[v.id] = txt(v.name); });
    var tests = await listTests(call, ids.company).catch(function (e) { if (e && FATAL[e.code]) throw e; return {}; });
    // ranking de plays da janela: só para escolher as VSLs com tráfego (o fim da janela pode não contar o dia de hoje inteiro)
    var lbIn = { company_id: ids.company, player_ids: videos.map(function (v) { return v.id; }).slice(0, 100), start_date: start, end_date: addDays(today, 1), limit: 50, timezone: CFG.TZ };
    var lb = await call('leaderboard', lbIn).catch(function (e) {
      if (!e || e.code !== 'tool_error') throw e;
      lbIn.end_date = today; return call('leaderboard', lbIn);
    }) || {};
    var cand = (lb.videos || []).filter(function (v) { return num(v.plays) >= CFG.MIN_PLAYS_WINDOW && names[v.player_id] != null; }).map(function (v) { return v.player_id; });
    var falhas = 0, adiados = 0, deadline = t0 + CFG.MAX_SECS * 1000;
    // 1) totais por dia e segundo do pitch de cada VSL (uma chamada por VSL)
    tick(0, 1, 'lendo os totais de ' + cand.length + ' VSLs');
    await pool(cand.map(function (pid) {
      return async function () {
        var s = await call('get_player_stats', { company_id: ids.company, player_id: pid, start_date: start, end_date: today, timezone: CFG.TZ }) || {};
        var curve = s.retention_curve || [], t = tests[pid] || {};
        var p = st.players[pid] || (st.players[pid] = {});
        p.n = names[pid]; p.t = t.t || ''; p.pct = t.pct != null ? t.pct : null; p.on = !!t.on;
        if (curve.length) p.dur = num(curve[curve.length - 1].second);
        // a API informa o segundo do pitch; o conector, não (vem da curva)
        var ps = s.pitch_second != null ? num(s.pitch_second) : num(s.pitch_audience) > 0 ? pitchSecond(curve, num(s.pitch_retention)) : null;
        if (ps != null) p.pitch = ps;
        (s.daily || []).forEach(function (d) {
          if (!isISO(d.day)) return;
          var day = st.days[d.day] || (st.days[d.day] = {}), rec = day[pid] || (day[pid] = blank());
          rec.v = num(d.views); rec.uv = num(d.unique_views); rec.pl = num(d.plays); rec.up = num(d.unique_plays);
          rec.cv = num(d.conversions); rec.rv = round2(num(d.revenue)); rec.fi = num(d.finishes); rec.ck = num(d.button_clicks);
        });
      };
    }), CFG.POOL);
    // 2) detalhe dos dias que faltam (e de hoje e ontem): curva, pitch e quebras por UTM
    var jobs = [];
    cand.forEach(function (pid) {
      for (var d = start; d <= today; d = addDays(d, 1)) {
        var rec = st.days[d] && st.days[d][pid];
        if (!rec || rec.up < CFG.MIN_PLAYS_DAY) continue;
        if (rec.det && d < fresh) continue;
        jobs.push({ pid: pid, d: d });
      }
    });
    var first = !prev || !Array.isArray(prev.days) || !prev.days.length;
    tick(0, jobs.length, first ? 'primeira leitura: ' + jobs.length + ' dias de VSL' : jobs.length + ' dias de VSL');
    await pool(jobs.map(function (j) {
      return async function () {
        var rec = st.days[j.d][j.pid], keep = rec.det;
        if (Date.now() > deadline) { adiados++; return; }      // passou do tempo: fica para a próxima atualização
        try {
          var keys = await dayDetail(call, ids, j.pid, j.d, rec, canon);
          (st.keys[j.d] || (st.keys[j.d] = {}))[j.pid] = keys;
        } catch (e) {
          if (e && FATAL[e.code]) throw e;
          falhas++; if (!keep) rec.det = 0;
          if (root.console) console.warn('[MPI] vturb ' + j.pid + ' ' + j.d, e);
          throw e;
        }
      };
    }), CFG.POOL, function (d, n) { tick(d, n, (first ? 'primeira leitura: ' : '') + d + ' de ' + n + ' dias de VSL'); });
    // 3) guarda só a janela: dias antigos (de leituras anteriores) saem das análises
    Object.keys(st.days).forEach(function (d) { if (d < start) { delete st.days[d]; delete st.keys[d]; } });
    Object.keys(st.keys).forEach(function (d) { if (d < start) delete st.keys[d]; });
    var now = new Date();
    return encode(st, { src: src, at: now.toISOString(), atBR: stampBR(now), ids: ids, calls: count.n, secs: Math.round((Date.now() - t0) / 1000), falhas: falhas, adiados: adiados, janela: CFG.DAYS });
  }

  // mensagem para o status do botão, por código de erro do conector
  function errorText(e) {
    var c = e && e.code, m = (e && e.message) || String(e);
    if (e && e.api) return m;      // erros da API de Analytics (site do GitHub) já vêm explicados
    if (c === 'quota_exceeded') return 'a cota da vturb acabou por hoje';
    if (c === 'server_not_connected' || c === 'server_not_found') return 'o conector VTurb não está no seu claude.ai (Configurações → Conectores)';
    if (c === 'not_in_manifest') return 'a vturb está desligada nas permissões deste dashboard';
    if (c === 'approval_required' || c === 'consent_required' || c === 'not_granted') return 'o acesso à vturb não foi permitido (clique em Atualizar e escolha Permitir)';
    if (c === 'needs_reauth') return 'o conector VTurb precisa ser reconectado (Configurações → Conectores)';
    if (c === 'selection_required') return 'há mais de uma conta da vturb conectada; escolha uma no aviso do claude.ai';
    if (c === 'blocked_by_policy') return 'a vturb não está disponível para este dashboard';
    if (c === 'held_export') return m || 'nenhum conector pode rodar neste dashboard aqui';
    if (c === 'server_unavailable' || c === 'upstream_error' || c === 'rate_limited') return 'a vturb não respondeu agora';
    if (c === 'response_too_large') return 'a vturb devolveu uma resposta grande demais';
    if (c === 'tool_error') return 'a vturb recusou a leitura: ' + m;
    return m;
  }

  root.MPIVturb = { CFG: CFG, update: update, errorText: errorText,
    _test: { unwrap: unwrap, pitchSecond: pitchSecond, decode: decode, encode: encode, decodeUtm: decodeUtm, canonizer: canonizer, todayBR: todayBR } };
})(typeof window !== 'undefined' ? window : this);
