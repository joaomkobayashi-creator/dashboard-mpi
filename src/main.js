/* =====================================================================
   MPI · inicialização e botão "Atualizar dados"
   - No claude.ai (artifact): lê as planilhas pelo conector Google Sheets do próprio usuário, depois a vturb
     pelo conector VTurb (aba VSL e colunas de VSL da Otimização V2, src/vturb.js), e salva os números novos
     no dashboard publicado (quem abrir depois já vê atualizado).
   - Fora do claude.ai (arquivo no computador): lê as planilhas pelo login Google do navegador
     e guarda os números neste navegador.
   Nada atualiza sozinho: só quando o botão é clicado.
===================================================================== */
(function () {
  'use strict';
  const host = document.getElementById('app');
  const NF0 = new Intl.NumberFormat('pt-BR');
  const NF1 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  let GOOGLE_HIST = null, busy = false, current = null, run = 0;

  /* ---------- fontes de dados guardadas ---------- */
  function readJSON(id) {
    const el = document.getElementById(id); if (!el) return null;
    const t = (el.textContent || '').trim(); if (!t || t === 'null') return null;
    try { return JSON.parse(t); } catch (e) { return null; }
  }
  async function fetchPublished() {
    try { const r = await fetch('data/snapshot.json', { cache: 'no-store' }); if (!r.ok) return null; const j = await r.json(); return j && j.meta ? j : null; }
    catch (e) { return null; }
  }
  // cache local em IndexedDB (cabe o modelo inteiro; localStorage seria apertado). Nunca trava: tem prazo.
  const withTimeout = (p, ms, fallback) => Promise.race([p, new Promise(r => setTimeout(() => r(fallback), ms))]);
  function idb() {
    return new Promise((resolve) => {
      try {
        const rq = indexedDB.open('mpi-dashboard', 1);
        rq.onupgradeneeded = () => { try { rq.result.createObjectStore('kv'); } catch (e) { /* já existe */ } };
        rq.onsuccess = () => resolve(rq.result); rq.onerror = () => resolve(null); rq.onblocked = () => resolve(null);
      } catch (e) { resolve(null); }
    });
  }
  async function cacheGet() {
    const db = await withTimeout(idb(), 4000, null); if (!db) return null;
    return withTimeout(new Promise((resolve) => { try { const g = db.transaction('kv', 'readonly').objectStore('kv').get('snapshot'); g.onsuccess = () => resolve(g.result || null); g.onerror = () => resolve(null); } catch (e) { resolve(null); } }), 4000, null);
  }
  async function cacheSet(model) {
    const db = await withTimeout(idb(), 4000, null); if (!db) return false;
    return withTimeout(new Promise((resolve) => {
      try { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(model, 'snapshot'); tx.oncomplete = () => resolve(true); tx.onerror = () => resolve(false); tx.onabort = () => resolve(false); }
      catch (e) { resolve(false); }
    }), 8000, false);
  }
  const stamp = m => (m && m.generatedAt) || '';
  const newest = list => list.filter(Boolean).sort((a, b) => stamp(b).localeCompare(stamp(a)))[0] || null;
  const emptyModel = () => ({ generatedAt: '', generatedAtBR: '—', taxMultiplier: 1.1385, product: 'MPI',
    meta: { names: [], daily: [], grain: [], totals: {} }, google: { names: [], daily: [], grain: [], totals: {} }, ob: { daily: [] },
    ca07: { names: [], daily: [], grain: [], totals: {}, ob: { daily: [] } } });

  /* ---------- capacidades do claude.ai ---------- */
  const inClaude = () => !!(window.claude && typeof window.claude.use === 'function');
  async function cap(name) {
    if (!inClaude()) return null;
    try { return await withTimeout(window.claude.use(name), 12000, null); } catch (e) { return null; }
  }

  /* ---------- interface do botão ---------- */
  const el = id => document.getElementById(id);
  function status(text, cls, action) {
    const s = el('refresh-status'); if (!s) return;
    s.hidden = !text; s.className = 'rstatus' + (cls ? ' ' + cls : ''); s.textContent = text || '';
    if (action) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'pbtn'; b.style.marginLeft = '8px'; b.textContent = action.label;
      b.addEventListener('click', action.onClick);
      s.appendChild(b);
    }
  }
  function progress(d, n) { const b = el('refresh-bar'); if (!b) return; b.hidden = !(n > 0); const sp = b.querySelector('span'); if (sp) sp.style.width = (n > 0 ? Math.round(d / n * 100) : 0) + '%'; }
  function setBusy(on) {
    const b = el('refresh-btn'), l = el('refresh-lbl'); if (!b) return;
    b.disabled = on; b.classList.toggle('busy', on); if (l) l.textContent = on ? 'Atualizando…' : 'Atualizar dados';
    if (!on) progress(0, 0);
  }
  async function openPermissions() {
    const perms = await cap('permissions');
    try { if (!perms || typeof perms.manage !== 'function') throw new Error('sem painel'); await perms.manage(); status('Permissões revisadas. Clique em "Atualizar dados" para tentar de novo.', 'warn'); }
    catch (e) { status('Abra o menu Permissões deste dashboard no claude.ai, ligue o Google Sheets e clique em "Atualizar dados" de novo.', 'warn'); }
  }
  function showError(e) {
    const c = e && e.code;
    if (c === 'not_in_manifest') return status('O Google Sheets está desligado para este dashboard. Ligue-o nas permissões e clique em Atualizar de novo.', 'err', { label: 'Abrir permissões', onClick: openPermissions });
    if (c === 'approval_required' || c === 'consent_required') return status('O acesso ao Google Sheets não foi permitido. Clique em "Atualizar dados" e escolha "Permitir" quando o claude.ai perguntar.', 'err');
    if (c === 'needs_reauth') return status('O conector Google Sheets precisa ser reconectado: claude.ai → Configurações → Conectores → Google Sheets. Depois clique em Atualizar de novo.', 'err');
    if (c === 'server_not_connected') return status('Este dashboard usa o conector Google Sheets do claude.ai. Adicione-o em Configurações → Conectores e clique em Atualizar de novo.', 'err');
    if (c === 'selection_required') return status('Há mais de uma conta Google Sheets conectada. Escolha qual usar no aviso do claude.ai; se o aviso fechou, recarregue a página ou deixe só uma conexão do Google Sheets em Configurações → Conectores.', 'err');
    if (c === 'blocked_by_policy') return status('A política da sua organização bloqueia o Google Sheets neste dashboard.', 'err');
    if (c === 'server_unavailable' || c === 'upstream_error' || c === 'rate_limited') return status('O Google Sheets não respondeu agora. Espere alguns segundos e clique em Atualizar de novo. Os números na tela continuam os da última atualização.', 'err');
    if (c === 'tool_error') return status('O Google Sheets recusou a leitura: ' + ((e && e.message) || 'erro sem detalhe') + '. Confira se a sua conta ainda tem acesso às duas planilhas.', 'err');
    const m = (e && e.message) || String(e);
    if (/login no Google|não foi possível acessar/i.test(m)) return status('Não consegui ler as planilhas por este navegador. Abra o dashboard no Google Chrome com login na conta Google que tem acesso às duas planilhas e clique em Atualizar de novo.', 'err');
    return status('A atualização falhou: ' + m + '. Os números na tela continuam os da última atualização.', 'err');
  }

  /* ---------- trava de segurança: o passado não muda muito de uma leitura para outra ---------- */
  function pastTotals(m, cut) {
    let sales = 0, rev = 0;
    [m.meta, m.google].forEach(S => ((S && S.daily) || []).forEach(d => { if (d.date <= cut) { sales += d.sales || 0; rev += d.rev || 0; } }));
    return { sales, rev };
  }
  function historyDrift(prev, next) {
    if (!prev || !prev.meta || !(prev.meta.daily || []).length) return null;
    const last = (prev.meta.daily[prev.meta.daily.length - 1] || {}).date; if (!last) return null;
    const d = new Date(Date.UTC(+last.slice(0, 4), +last.slice(5, 7) - 1, +last.slice(8, 10)) - 7 * 86400000).toISOString().slice(0, 10);
    const a = pastTotals(prev, d), b = pastTotals(next, d);
    if (a.sales < 500) return null;
    const ds = Math.abs(b.sales - a.sales) / a.sales, dr = a.rev > 0 ? Math.abs(b.rev - a.rev) / a.rev : 0;
    return ds > 0.03 || dr > 0.03 ? { ds, dr, a, b, cut: d } : null;
  }

  async function persist(model) {
    const art = await cap('artifact');
    const local = cacheSet(model);                       // em paralelo; nunca segura a publicação
    let msg;
    if (art && typeof art.publish === 'function') {
      try { await art.publish({ 'data/snapshot.json': { content: JSON.stringify(model), contentType: 'application/json' } }); msg = 'salvo no dashboard: quem abrir o link já vê estes números'; }
      catch (e) {
        const c = e && e.code, ok = await local;
        if (c === 'conflict') msg = 'outra atualização foi salva ao mesmo tempo; a página vai recarregar com a versão mais nova';
        else if (c === 'not_writer' || c === 'not_granted' || c === 'capability_disabled' || c === 'consent_required') msg = ok ? 'guardado só neste navegador (este link é somente leitura para você)' : 'não deu para salvar; os números valem até fechar a página';
        else if (c === 'too_large') msg = 'o arquivo de dados ficou grande demais para salvar no dashboard; guardado neste navegador';
        else msg = ok ? 'guardado neste navegador (não deu para salvar no dashboard agora: ' + ((e && e.message) || c || 'erro') + ')' : 'não deu para salvar; os números valem até fechar a página';
      }
      return msg;
    }
    return (await local) ? 'guardado neste navegador' : 'não deu para guardar; os números valem até fechar a página';
  }
  const dm = iso => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '—');
  // VSL (src/vturb.js): lê a vturb pelo conector VTurb depois das planilhas. Se falhar, fica a VSL da leitura anterior.
  async function addVsl(model, mcp) {
    if (!mcp || !window.MPIVturb) return '';
    const prev = model.vsl || null, first = !(prev && prev.days && prev.days.length);
    try {
      status('Lendo a vturb' + (first ? ' pela primeira vez (leva 1 a 2 minutos; se o claude.ai pedir permissão, clique em Permitir)' : '') + '…', '');
      const v = await MPIVturb.update(mcp, prev, (d, n, t) => { progress(d, n); status('Lendo a vturb: ' + t + '…', ''); });
      model.vsl = v; delete model.vslErro;
      const falta = (v.falhas || 0) + (v.adiados || 0);
      return ' · VSL: ' + v.players.length + ' VSL' + (v.players.length === 1 ? '' : 's') + ', de ' + dm(v.de) + ' a ' + dm(v.ate) + (falta ? ' (' + falta + ' dia' + (falta === 1 ? '' : 's') + ' de VSL ficaram para a próxima atualização)' : '');
    } catch (e) {
      console.error('[MPI] vturb', e);
      model.vslErro = MPIVturb.errorText(e);
      return ' · a vturb não foi lida: ' + model.vslErro + (prev ? ' (a aba VSL mostra a leitura anterior)' : '');
    }
  }
  async function apply(model, raw, t0, mcp) {
    // as planilhas novas aparecem logo; a VSL da leitura anterior fica na tela até a vturb responder
    if (!model.vsl && current && current.vsl) model.vsl = current.vsl;
    current = model;
    MPIApp.mount(host, model);
    const tot = (model.meta.totals.sales || 0) + (model.google.totals.sales || 0);
    const vsl = await addVsl(model, mcp);
    if (vsl) MPIApp.mount(host, model);
    status('Salvando…', '');
    const saved = await persist(model);
    const c7 = raw.ca07Error ? ' · CA07 não foi lida (' + raw.ca07Error + ')' : raw.ca07 ? ' · CA07: ' + NF0.format(raw.ca07.length) + ' linhas' : '';
    status('✓ Atualizado: ' + NF0.format(tot) + ' vendas de tráfego pago, ' + NF0.format(raw.traffic.length) + ' linhas de tráfego' + c7 + vsl + ' (' + Math.round((Date.now() - t0) / 1000) + ' s) · ' + saved + '.', model.vslErro ? 'warn' : 'ok');
  }
  async function refresh() {
    if (busy) return; busy = true; setBusy(true);
    const me = ++run, live = () => me === run && busy;
    const t0 = Date.now();
    try {
      let raw;
      const mcp = await cap('mcp');
      if (mcp) {
        status('Lendo as planilhas pelo conector Google Sheets… (se o claude.ai pedir permissão, clique em Permitir)', '');
        raw = await MPIPipeline.viaConnector(mcp, (d, n) => { if (!live()) return; progress(d, n); status('Lendo as planilhas pelo conector Google Sheets… ' + d + ' de ' + n + ' blocos', ''); });
      } else if (inClaude()) {
        throw new Error('o conector Google Sheets não está disponível nesta visualização. Abra o dashboard no claude.ai logado na sua conta, com o conector Google Sheets ligado');
      } else {
        status('Lendo as planilhas pelo Google… (use o navegador logado na conta que tem acesso)', '');
        raw = await MPIPipeline.viaGviz((d, n) => { if (live()) progress(d, n); });
      }
      status('Calculando…', ''); progress(1, 1);
      const model = MPIPipeline.build({ traffic: raw.traffic, ca07: raw.ca07, ca07Error: raw.ca07Error, sales: raw.sales, google: GOOGLE_HIST, now: new Date() });
      const tot = (model.meta.totals.sales || 0) + (model.google.totals.sales || 0);
      if (!model.meta.daily.length || !(model.meta.totals.spendRaw > 0) || tot <= 0)
        throw new Error('a leitura veio incompleta (' + raw.traffic.length + ' linhas de tráfego, ' + raw.sales.length + ' linhas de vendas). Nada foi alterado');
      const drift = historyDrift(current, model);
      if (drift) {
        const pct = x => NF1.format(x * 100) + '%';
        status('Atenção: os números antigos (até ' + drift.cut.split('-').reverse().join('/') + ') mudaram mais do que o normal nesta leitura: vendas ' + pct(drift.ds) + ', faturamento ' + pct(drift.dr) +
          '. Pode ter sido uma edição na planilha durante a leitura. Por segurança nada foi trocado; clique em Atualizar de novo ou salve assim mesmo se a mudança for esperada.', 'warn',
          { label: 'Salvar assim mesmo', onClick: () => { if (busy) return; busy = true; setBusy(true); apply(model, raw, t0, mcp).catch(showError).finally(() => { busy = false; setBusy(false); }); } });
        return;
      }
      await apply(model, raw, t0, mcp);
    } catch (e) {
      console.error('[MPI] atualização', e);
      showError(e);
    } finally { if (me === run) { busy = false; setBusy(false); } }
  }
  function wire() {
    const b = el('refresh-btn'); if (b && !b.__wired) { b.__wired = true; b.addEventListener('click', refresh); }
    const mode = el('upd-mode'); if (mode) mode.textContent = '● atualização manual';
  }

  /* ---------- início ---------- */
  async function boot() {
    GOOGLE_HIST = readJSON('mpi-google');
    const inline = readJSON('mpi-snapshot');
    const [published, cached] = await Promise.all([inline ? null : fetchPublished(), cacheGet()]);
    current = newest([inline, published, cached]);
    try { MPIApp.mount(host, current || emptyModel()); } catch (e) { console.error('[MPI] montagem', e); }
    wire();
    if (!current) status('Ainda não há números carregados. Clique em "Atualizar dados" para ler as planilhas.', 'warn');
  }
  window.MPIRefresh = refresh;
  boot();
})();
