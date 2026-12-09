/* =====================================================================
   MPI · vturb pela API de Analytics (só no site do GitHub)
   O site não tem o conector VTurb do claude.ai. Com o segredo VTURB_TOKEN (chave da API de Analytics
   da vturb), scripts/publicar.js lê a vturb por aqui. As respostas saem no mesmo formato das
   ferramentas do conector que src/vturb.js usa, então o site e o dashboard do claude.ai calculam
   a VSL com a mesma lógica.
   Só leitura: nenhuma chamada muda nada na vturb. A chave nunca é escrita em log nem no site.
   Documentação da API: https://vturb.gitbook.io/analytics-api
===================================================================== */
'use strict';

const BASE = 'https://analytics.vturb.net';
const NOME = 'VSL MPI';     // a API não tem pastas: os players da pasta MPI são os que têm "VSL MPI" no nome
const FAIXA = 5;            // curva de retenção em faixas de 5 segundos, como o conector entrega
const UV = 'total_viewed_session_uniq', UP = 'total_started_session_uniq';   // visitas e plays: sessões únicas

const n = x => { const v = +x; return isFinite(v) ? v : 0; };
const r2 = v => Math.round(v * 100) / 100;
const ini = d => String(d).slice(0, 10) + ' 00:00:00';
const fim = d => String(d).slice(0, 10) + ' 23:59:59';
// valor de UTM guardado cru (da URL): "MPI+%7C+E4-VEN" -> "MPI | E4-VEN"
function decod(v) {
  let s = String(v == null ? '' : v);
  if (/%[0-9a-f]{2}/i.test(s) || (/\+/.test(s) && !/\s/.test(s))) { s = s.replace(/\+/g, ' '); try { s = decodeURIComponent(s); } catch (e) { /* fica como veio */ } }
  return s.replace(/\s+/g, ' ').trim();
}
// a lista de uma resposta (a documentação mostra listas puras; aceita também { data: [...] } e parecidos)
function lista(j, chaves) {
  if (Array.isArray(j)) return j;
  if (j && typeof j === 'object') for (const k of chaves) if (Array.isArray(j[k])) return j[k];
  return [];
}
// grouped_timed (quantos chegaram a cada segundo) -> função R(t) = quantos chegaram ao segundo t
function alcance(gt) {
  const pts = lista(gt, ['grouped_timed', 'group_values', 'data']).map(x => [n(x.timed), n(x.total_users)]).filter(x => x[0] >= 0).sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < pts.length; i++) if (pts[i][1] > pts[i - 1][1]) pts[i][1] = pts[i - 1][1];   // quem chegou mais longe também passou antes
  return t => { for (let i = 0; i < pts.length; i++) if (pts[i][0] >= t) return pts[i][1]; return 0; };
}
// curva no formato do conector: [{ second, dropped_here, retention }] em faixas de 5 s, mais o ponto do fim do vídeo
function curva(R, dur) {
  const N = R(0), grade = [];
  for (let s = 0; s < dur; s += FAIXA) grade.push(s);
  grade.push(dur);
  return { N, pts: grade.map((s, i) => ({ second: s, dropped_here: Math.max(0, R(s) - (i + 1 < grade.length ? R(grade[i + 1]) : 0)), retention: N ? r2(R(s) / N * 100) : 0 })) };
}

module.exports = function vturbApi(token, opts) {
  opts = opts || {};
  const base = String(opts.base || BASE).replace(/\/+$/, '');
  const doFetch = opts.fetch || ((u, o) => fetch(u, o));
  const sleep = opts.sleep || (ms => new Promise(ok => setTimeout(ok, ms)));
  const now = opts.now || (() => Date.now());
  const TZ = opts.tz || 'America/Sao_Paulo';
  let porMinuto = opts.perMinute || 50, enviados = [], fila = Promise.resolve(), chamadas = 0;
  let players = null, campoCampanha = null;
  const crus = {};   // "player|campo|período" -> nome decodificado -> valores crus que a vturb guardou
  const chaveCrus = i => [i.player_id, i.field, i.start_date, i.end_date || i.start_date].join('|');

  function erro(msg, code) { const e = new Error(msg); e.code = code; e.api = true; return e; }
  function texto(j, t) { return String((j && (j.message || j.error || j.detail)) || t || '').replace(/\s+/g, ' ').slice(0, 200); }

  // no máximo porMinuto chamadas por minuto (a API conta a cota por minuto e por dia)
  function vez() {
    const p = fila.then(async () => {
      for (;;) {
        const t = now(); enviados = enviados.filter(x => t - x < 60000);
        if (enviados.length < porMinuto) { enviados.push(t); return; }
        await sleep(60000 - (t - enviados[0]) + 100);
      }
    });
    fila = p.catch(() => {});
    return p;
  }
  async function http(metodo, caminho, corpo, semCota) {
    let espera429 = 0;
    for (let tentativa = 1; ; tentativa++) {
      if (!semCota) await vez();
      chamadas++;
      let r, t;
      try {
        r = await doFetch(base + caminho, { method: metodo, body: corpo ? JSON.stringify(corpo) : undefined, signal: AbortSignal.timeout(90000),
          headers: { 'X-Api-Token': token, 'X-Api-Version': 'v1', 'Content-Type': 'application/json', Accept: 'application/json' } });
        t = await r.text();
      } catch (e) {
        if (tentativa < 3) { await sleep(4000 * tentativa); continue; }
        throw erro('a API da vturb não respondeu (' + ((e && e.message) || e) + ')', 'server_unavailable');
      }
      let j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { j = null; }
      if (r.status === 401 || r.status === 403) throw erro('a API da vturb recusou a chave (confira o segredo VTURB_TOKEN no GitHub)', 'not_granted');
      if (r.status === 429) {
        if (semCota || ++espera429 > 5) throw erro('a API da vturb pediu para esperar (limite de chamadas)', 'rate_limited');
        const q = await cota().catch(() => null);
        if (q && q.diaAcabou) throw erro('a cota diária da API da vturb acabou (' + q.texto + '); a VSL volta na próxima rodada', 'quota_exceeded');
        const ra = n(r.headers && r.headers.get && r.headers.get('retry-after'));
        await sleep(ra > 0 ? ra * 1000 : q && q.minutoVolta > 0 ? q.minutoVolta + 500 : 61000);
        continue;
      }
      if (r.status >= 500) {
        if (tentativa < 3) { await sleep(5000 * tentativa); continue; }
        throw erro('a API da vturb deu erro ' + r.status + ' em ' + caminho, 'server_unavailable');
      }
      if (!r.ok) { const e = erro('a API da vturb recusou ' + caminho + ' (' + r.status + ': ' + texto(j, t) + ')', 'tool_error'); e.status = r.status; throw e; }
      if (t && j == null) throw erro('a API da vturb devolveu uma resposta que não é JSON em ' + caminho, 'tool_error');
      return j;
    }
  }

  // cota da chave: { texto, diaAcabou, diaRestante, minutoVolta }; também ajusta o ritmo ao limite por minuto
  async function cota() {
    const j = await http('GET', '/quota/usage', null, true);
    const qs = lista(j, ['quotas']), partes = [];
    let diaAcabou = false, diaRestante = null, minutoVolta = 0;
    qs.forEach(q => {
      const s = n(q.interval_seconds), c = q.queries || {}, lim = c.limit == null ? null : n(c.limit), usado = n(c.used);
      const rest = c.remaining == null ? (lim == null ? null : Math.max(0, lim - usado)) : n(c.remaining);
      partes.push((s <= 60 ? 'por minuto' : s >= 86400 ? 'por dia' : 'a cada ' + s + ' s') + ' ' + usado + (lim == null ? ' (sem limite)' : ' de ' + lim));
      if (s <= 60 && lim > 0) { porMinuto = Math.max(5, Math.min(opts.perMinute || 200, Math.floor(lim * 0.8))); minutoVolta = Math.max(0, Date.parse(q.interval_ends_at) - Date.now()) || 0; }
      if (s >= 3600 && lim != null) { if (rest <= 0) diaAcabou = true; diaRestante = diaRestante == null ? rest : Math.min(diaRestante, rest); }
    });
    return { texto: partes.join(' · ') || 'sem dados', diaAcabou, diaRestante, minutoVolta };
  }

  async function listaPlayers() {
    if (players) return players;
    const j = await http('GET', '/players/list?name=' + encodeURIComponent(NOME));
    players = {};
    lista(j, ['players', 'data', 'items']).forEach(p => {
      if (p && p.id && String(p.name || '').toLowerCase().includes(NOME.toLowerCase()))
        players[String(p.id)] = { id: String(p.id), name: String(p.name || ''), pitch: n(p.pitch_time), dur: n(p.duration) };
    });
    return players;
  }
  async function player(pid) { const p = (await listaPlayers())[pid] || {}; return { pitch: p.pitch || 0, dur: p.dur || 1800 }; }
  function periodo(i) { return { start_date: ini(i.start_date), end_date: fim(i.end_date || i.start_date), timezone: i.timezone || TZ }; }

  // get_player_stats: série diária (só em períodos de mais de um dia), curva de retenção e público do pitch
  async function playerStats(i) {
    const pid = i.player_id, p = await player(pid), per = periodo(i);
    const eng = await http('POST', '/times/user_engagement', Object.assign({ player_id: pid, video_duration: p.dur }, per));
    const R = alcance(eng), c = curva(R, p.dur);
    const out = { retention_curve: c.pts, plays: c.N, unique_plays: c.N, pitch_audience: 0, pitch_retention: 0 };
    if (p.pitch > 0 && p.pitch <= p.dur && c.N > 0) { out.pitch_audience = R(p.pitch); out.pitch_retention = r2(out.pitch_audience / c.N * 100); out.pitch_second = p.pitch; }
    if (String(i.start_date) !== String(i.end_date || i.start_date)) {
      const corpo = Object.assign({ player_id: pid, video_duration: p.dur }, per); if (p.pitch > 0) corpo.pitch_time = p.pitch;
      out.daily = lista(await http('POST', '/sessions/stats_by_day', corpo), ['data', 'days', 'rows']).map(r => ({
        day: String(r.date_key || r.day || '').slice(0, 10), views: n(r.total_viewed), unique_views: n(r[UV]), plays: n(r.total_started), unique_plays: n(r[UP]),
        conversions: n(r.total_conversions), revenue: n(r.total_amount_brl) / 100, finishes: n(r.total_finished), button_clicks: n(r.total_clicked) }));
    }
    return out;
  }

  // uma linha por valor de UTM no formato do conector (receita em centavos, como lá)
  function linha(r, valor) {
    return { value: valor, play_rate: n(r.play_rate),
      views: { total: n(r.total_viewed), unique_sessions: n(r[UV]), unique_devices: n(r.total_viewed_device_uniq) },
      plays: { total: n(r.total_started), unique_sessions: n(r[UP]), unique_devices: n(r.total_started_device_uniq) },
      pitch_audience: n(r.total_over_pitch), pitch_under_audience: n(r.total_under_pitch),
      conversions: { unique_sessions: n(r.total_conversions) }, revenue: { brl: n(r.total_amount_brl) } };
  }
  function soma(a, b) {
    Object.keys(b).forEach(k => { if (k === 'value') return;
      if (b[k] && typeof b[k] === 'object') { a[k] = a[k] || {}; Object.keys(b[k]).forEach(x => { a[k][x] = n(a[k][x]) + n(b[k][x]); }); }
      else if (k !== 'play_rate') a[k] = n(a[k]) + n(b[k]); });
    return a;
  }
  async function porCampo(i, caminho, chave) {
    const p = await player(i.player_id), corpo = Object.assign({ player_id: i.player_id, video_duration: p.dur }, periodo(i));
    corpo[chave] = i.field || i.query_key; if (p.pitch > 0) corpo.pitch_time = p.pitch;
    const j = await http('POST', caminho, corpo);
    return j && !Array.isArray(j) && j.grouped_field !== undefined ? [j] : lista(j, ['data', 'rows', 'groups']);
  }
  // breakdown / stats: todos os valores do campo no período, com o nome já decodificado
  async function quebra(i) {
    const mapa = crus[chaveCrus(i)] = {}, por = {};
    (await porCampo(i, '/sessions/stats_by_field', 'field')).forEach(r => {
      const cru = r.grouped_field == null ? '' : String(r.grouped_field), v = decod(cru), x = linha(r, v);
      (mapa[v] || (mapa[v] = [])).push(cru);
      if (por[v]) soma(por[v], x); else por[v] = x;
    });
    return { rows: Object.keys(por).map(v => por[v]) };
  }
  // breakdown / engagement: quantos passaram de cada segundo, por valor (o que src/vturb.js usa é o total e quem passou de 1 min)
  async function retencaoPorValor(i) {
    const mapa = crus[chaveCrus(i)] || {}, de = {}, valores = [];
    (i.values || []).forEach(v => { (mapa[v] || [v]).forEach(c => { if (!(c in de)) { de[c] = v; valores.push(c); } }); });
    if (!valores.length) return { rows: [] };
    const corpo = c => Object.assign({ player_id: i.player_id, field: c, values: valores }, periodo(i));
    let campo = i.field === 'utm_campaign' ? campoCampanha || 'utm_campaign' : i.field, j;
    try { j = await http('POST', '/times/user_engagement_by_field', corpo(campo)); }
    catch (e) {
      // a documentação escreve "utm_campain"; se a API só aceitar assim, passa a usar esse nome
      if (!(e && e.code === 'tool_error' && campo === 'utm_campaign')) throw e;
      campo = 'utm_campain'; j = await http('POST', '/times/user_engagement_by_field', corpo(campo));
    }
    let linhas = lista(j, ['data', 'rows', 'groups']);
    if (!linhas.length && i.field === 'utm_campaign' && !campoCampanha && campo === 'utm_campaign') {
      const j2 = await http('POST', '/times/user_engagement_by_field', corpo('utm_campain')).catch(() => null);
      if (lista(j2, ['data', 'rows', 'groups']).length) { campo = 'utm_campain'; linhas = lista(j2, ['data', 'rows', 'groups']); }
    }
    if (i.field === 'utm_campaign' && linhas.length) campoCampanha = campo;
    const por = {};
    linhas.forEach(g => {
      const cru = g.group_key == null ? '' : String(g.group_key), v = de[cru] != null ? de[cru] : decod(cru), R = alcance(g.group_values || g.grouped_timed);
      const o = por[v] || (por[v] = { tot: 0, m1: 0 }); o.tot += R(0); o.m1 += R(60);
    });
    return { rows: Object.keys(por).map(v => ({ value: v, by_second: [{ second: 0, sessions: por[v].tot - por[v].m1 }, { second: 60, sessions: por[v].m1 }] })) };
  }
  // traffic_keys (só se a quebra vier vazia): mesma métrica pelo parâmetro cru da URL
  async function chaves(i) {
    if (n(i.page) > 1) return { rows: [], pagination: { total: 0 } };
    const rows = (await porCampo(i, '/traffic_origin/stats', 'query_key')).map(r => linha(r, r.grouped_field == null ? '' : String(r.grouped_field)));
    return { rows, pagination: { total: rows.length } };
  }

  const ferramentas = {
    list_companies: async () => ({ companies: [{ company_id: 'api', name: 'API de Analytics' }] }),
    // pasta "MPI" simulada: na API, os players dela são os que têm "VSL MPI" no nome
    list_folders: async i => ({ folders: i && i.folder_id ? [] : [{ id: 'nome:' + NOME, name: 'MPI' }], next_cursor: null }),
    list_videos: async () => ({ videos: Object.values(await listaPlayers()).map(p => ({ id: p.id, name: p.name })), next_cursor: null }),
    // testes A/B: os que estão rodando ficam por último para valerem sobre os antigos do mesmo player
    list_ab_tests: async () => {
      const gs = lista(await http('POST', '/comparison_groups/list', {}), ['data', 'comparison_groups', 'groups']);
      const st = g => (g.finished_at ? 'finished' : g.started_at ? 'running' : 'draft');
      gs.sort((a, b) => (st(a) === 'running') - (st(b) === 'running') || String(a.created_at || '').localeCompare(String(b.created_at || '')));
      return { tests: gs.map(g => ({ name: String(g.name || ''), status: st(g), variants: lista(g.players, []).map(p => ({ player_id: String(p.player_id), traffic_percentage: n(p.traffic_percentage) })) })), pagination: { last: 1 } };
    },
    // plays de cada player no período (para escolher as VSLs com tráfego)
    leaderboard: async i => {
      const j = await http('POST', '/events/total_by_company_players', { events: ['started'], start_date: ini(i.start_date), end_date: fim(i.end_date) });
      const quer = new Set(i.player_ids || []), por = {};
      lista(j, ['data', 'players', 'rows']).forEach(r => { if (r && quer.has(String(r.player_id)) && (!r.event || r.event === 'started')) por[r.player_id] = n(por[r.player_id]) + n(r.total); });
      return { videos: Object.keys(por).map(pid => ({ player_id: pid, plays: por[pid] })).sort((a, b) => b.plays - a.plays) };
    },
    get_player_stats: playerStats,
    get_player_analytics: async i => {
      if (i.section === 'breakdown' && i.metric === 'stats') return quebra(i);
      if (i.section === 'breakdown' && i.metric === 'engagement') return retencaoPorValor(i);
      if (i.section === 'traffic_keys') return chaves(i);
      throw erro('seção da vturb sem equivalente na API: ' + i.section + '/' + (i.metric || ''), 'tool_error');
    }
  };

  async function callTool(server, tool, input) {
    const f = ferramentas[tool];
    if (!f) throw erro('ferramenta sem equivalente na API da vturb: ' + tool, 'not_in_manifest');
    return { payload: await f(input || {}) };
  }
  return { source: 'api', callTool, cota, chamadas: () => chamadas };
};
module.exports._test = { decod, alcance, curva };
