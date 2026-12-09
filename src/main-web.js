/* =====================================================================
   MPI · versão publicada na web (GitHub Pages)
   Os números vêm de data/snapshot.json. O GitHub regrava esse arquivo sozinho a cada 30 minutos
   (lê as planilhas, recalcula e publica: .github/workflows/publicar.yml). Esta página não lê as
   planilhas e não tem os IDs delas. A VSL (aba VSL e colunas da Otimização V2) vem no mesmo arquivo:
   o GitHub lê a vturb pela API de Analytics (scripts/vturb-api.js) quando existe o segredo VTURB_TOKEN.
   O botão "Atualizar" e a checagem automática (a cada 10 minutos, com a aba visível) só buscam
   a versão mais nova já publicada.
===================================================================== */
(function () {
  'use strict';
  const host = document.getElementById('app');
  const CHECK_MS = 10 * 60 * 1000;          // de quanto em quanto tempo a página procura números novos
  const STALE_MS = 3 * 60 * 60 * 1000;      // acima disso, avisa que a atualização automática pode ter parado
  let current = null, busy = false, lastCheck = 0;
  const el = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function status(text, cls) {
    const s = el('refresh-status'); if (!s) return;
    s.hidden = !text; s.className = 'rstatus' + (cls ? ' ' + cls : ''); s.textContent = text || '';
  }
  function setBusy(on) {
    const b = el('refresh-btn'), l = el('refresh-lbl'); if (!b) return;
    b.disabled = on; b.classList.toggle('busy', on); if (l) l.textContent = on ? 'Buscando…' : 'Atualizar';
  }
  async function load() {
    const r = await fetch('data/snapshot.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error('o servidor respondeu ' + r.status);
    const j = await r.json();
    if (!j || !j.meta) throw new Error('o arquivo de dados veio incompleto');
    return j;
  }
  function staleNote(m) {
    const t = Date.parse(m && m.generatedAt);
    if (!(t > 0) || Date.now() - t < STALE_MS) return false;
    status('Atenção: estes números são de ' + m.generatedAtBR + '. A atualização automática deveria rodar a cada 30 minutos e pode estar parada.', 'warn');
    return true;
  }
  function wire() {
    const b = el('refresh-btn');
    if (b && !b.__wired) {
      b.__wired = true;
      b.title = 'Busca os números mais recentes já publicados (o site se atualiza sozinho a cada 30 minutos)';
      b.addEventListener('click', () => check(true));
    }
    const l = el('refresh-lbl'); if (l && !busy) l.textContent = 'Atualizar';
    const mode = el('upd-mode'); if (mode) mode.textContent = '● atualiza sozinho a cada 30 min';
  }
  async function check(manual) {
    if (busy) return;
    busy = true; lastCheck = Date.now(); if (manual) setBusy(true);
    try {
      const m = await load();
      const newer = !current || (m.generatedAt || '') > (current.generatedAt || '');
      if (newer) { current = m; MPIApp.mount(host, m); wire(); }
      if (staleNote(current)) return;
      if (manual) status(newer ? '✓ Números de ' + current.generatedAtBR + ' carregados.' : 'Você já está vendo os números mais recentes (' + current.generatedAtBR + '). O site se atualiza sozinho a cada 30 minutos.', 'ok');
      else if (newer) status('↻ Números atualizados: ' + current.generatedAtBR + '.', 'ok');
    } catch (e) {
      console.error('[MPI] dados', e);
      if (manual) status('Não consegui buscar os números agora (' + ((e && e.message) || e) + '). Tente de novo em instantes.', 'err');
    } finally {
      busy = false; if (manual) setBusy(false);
    }
  }
  async function boot() {
    try { current = await load(); }
    catch (e) {
      console.error('[MPI] dados', e);
      host.innerHTML = '<div class="loading">Não consegui carregar os números (' + esc((e && e.message) || e) + '). Recarregue a página em instantes.</div>';
      return;
    }
    try { MPIApp.mount(host, current); } catch (e) { console.error('[MPI] montagem', e); }
    wire(); staleNote(current); lastCheck = Date.now();
    const due = () => document.visibilityState === 'visible' && Date.now() - lastCheck >= CHECK_MS;
    setInterval(() => { if (due()) check(false); }, 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (due()) check(false); });
  }
  boot();
})();
