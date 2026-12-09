#!/usr/bin/env node
/* =====================================================================
   MPI · monta a versão da web (GitHub Pages)
   1. Lê as duas planilhas pelo Google Visualization, só as colunas sem dados pessoais
      (as mesmas consultas do botão "Atualizar dados": src/pipeline.js, CFG.GVIZ_*).
      Da planilha de tráfego lê as abas MPI | META e MPI | META | CA07 (esta é opcional).
   2. Recalcula o dashboard com o mesmo src/pipeline.js.
   3. Com VTURB_TOKEN, lê a VSL na vturb pela API de Analytics (scripts/vturb-api.js) com a mesma
      lógica do botão do claude.ai (src/vturb.js). Os dias já publicados são reaproveitados: cada rodada
      só lê hoje, ontem e os dias que faltam. Se a vturb falhar, o site sai com a VSL da rodada anterior.
   4. Grava o site em <pasta>: index.html, data/snapshot.json e robots.txt.

   uso: node scripts/publicar.js [pasta]          (padrão: _site)
   IDs das planilhas: variáveis PLANILHA_TRAFEGO e PLANILHA_VENDAS (no GitHub: Settings > Secrets);
   sem elas, usa o config.local.json deste computador. Chave da vturb: segredo VTURB_TOKEN (opcional).
   Trava de segurança: com SITE_URL, compara com os números publicados e não publica se o passado
   (até 7 dias antes do último dia) mudou mais de 3%. FORCAR=true desliga a trava.
===================================================================== */
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), SRC = path.join(ROOT, 'src');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, '_site'));
const read = n => fs.readFileSync(path.join(SRC, n), 'utf8');
const NF = new Intl.NumberFormat('pt-BR'), PCT = x => (x * 100).toFixed(1).replace('.', ',') + '%';

function planilhas() {
  let t = (process.env.PLANILHA_TRAFEGO || '').trim(), v = (process.env.PLANILHA_VENDAS || '').trim();
  if ((!t || !v) && fs.existsSync(path.join(ROOT, 'config.local.json'))) {
    const c = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.local.json'), 'utf8'));
    t = t || String(c.trafego || '').trim(); v = v || String(c.vendas || '').trim();
  }
  if (!t || !v) throw new Error('faltam os IDs das planilhas: crie os Secrets PLANILHA_TRAFEGO e PLANILHA_VENDAS no GitHub');
  return { trafego: t, vendas: v };
}

// lê uma consulta do Google Visualization (planilha aberta para leitura por link)
async function gviz(id, sheet, tq) {
  const url = 'https://docs.google.com/spreadsheets/d/' + id + '/gviz/tq?tqx=out:json&headers=1&sheet=' +
    encodeURIComponent(sheet) + '&tq=' + encodeURIComponent(tq);
  for (let tentativa = 1; ; tentativa++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(120000) });
      const t = await r.text();
      if (!r.ok) throw new Error('o Google respondeu ' + r.status + ' ao ler "' + sheet + '"');
      const m = t.match(/setResponse\(([\s\S]*)\)\s*;?\s*$/);
      if (!m) { const e = new Error('não consegui ler "' + sheet + '": a planilha precisa continuar aberta para leitura por link'); e.final = true; throw e; }
      const resp = JSON.parse(m[1]);
      if (resp.status === 'error') {
        const x = (resp.errors || [])[0] || {};
        const e = new Error('o Google recusou a consulta em "' + sheet + '": ' + (x.detailed_message || x.message || x.reason || 'erro')); e.final = true; throw e;
      }
      return resp.table;
    } catch (e) {
      if (e.final || tentativa >= 3) throw e;
      console.log('  tentativa ' + tentativa + ' falhou (' + e.message + '); tentando de novo…');
      await new Promise(ok => setTimeout(ok, 8000 * tentativa));
    }
  }
}

// mesma trava do botão "Atualizar dados" (src/main.js): o passado não muda muito de uma leitura para outra
function pastTotals(m, cut) {
  let sales = 0, rev = 0;
  [m.meta, m.google].forEach(S => ((S && S.daily) || []).forEach(d => { if (d.date <= cut) { sales += d.sales || 0; rev += d.rev || 0; } }));
  return { sales, rev };
}
function historyDrift(prev, next) {
  if (!prev || !prev.meta || !(prev.meta.daily || []).length) return null;
  const last = (prev.meta.daily[prev.meta.daily.length - 1] || {}).date; if (!last) return null;
  const cut = new Date(Date.UTC(+last.slice(0, 4), +last.slice(5, 7) - 1, +last.slice(8, 10)) - 7 * 86400000).toISOString().slice(0, 10);
  const a = pastTotals(prev, cut), b = pastTotals(next, cut);
  if (a.sales < 500) return null;
  const ds = Math.abs(b.sales - a.sales) / a.sales, dr = a.rev > 0 ? Math.abs(b.rev - a.rev) / a.rev : 0;
  return ds > 0.03 || dr > 0.03 ? { ds, dr, a, b, cut } : null;
}

// VSL: lê a vturb pela API de Analytics com a lógica de src/vturb.js; anterior = snapshot publicado (ou null)
async function lerVsl(box, model, anterior) {
  const token = (process.env.VTURB_TOKEN || '').trim();
  if (!token) { console.log('VSL: sem o segredo VTURB_TOKEN, a aba VSL do site fica sem números'); return ''; }
  new Function('window', read('vturb.js'))(box);
  const V = box.MPIVturb;
  V.CFG.MAX_SECS = +process.env.VSL_MAX_SECS || 420;      // os dias que não couberem vêm na rodada seguinte
  const api = require('./vturb-api.js')(token, { tz: V.CFG.TZ, base: process.env.VTURB_API_URL || undefined });
  // dias lidos por outra versão da ponte com a API não servem (a leitura mudou): a janela é relida inteira
  const prev = anterior && anterior.vsl && anterior.vsl.apiv === api.versao ? anterior.vsl : null;
  if (anterior && anterior.vsl && !prev) console.log('VSL: a leitura da API mudou desde a última publicação; os 15 dias serão lidos de novo');
  const ddmm = d => (d ? d.slice(8, 10) + '/' + d.slice(5, 7) : '—');
  console.log('Lendo a VSL na vturb (API de Analytics)…');
  const q = await api.cota().catch(e => { console.log('  cota da API: não deu para ler (' + V.errorText(e) + ')'); return null; });
  if (q) console.log('  cota da API antes: ' + q.texto);
  if (q && q.diaRestante != null && q.diaRestante < 150) {
    console.log('  AVISO: a cota diária da API da vturb está no fim; a VSL fica como na rodada anterior');
    if (prev) model.vsl = prev;
    return token;
  }
  let ultimo = Date.now();
  try {
    const vsl = await V.update(api, prev, (d, n, t) => { if (Date.now() - ultimo > 20000) { ultimo = Date.now(); console.log('  ' + t); } });
    vsl.apiv = api.versao;
    model.vsl = vsl;
    const det = vsl.days.filter(x => x.det).length;
    console.log('  VSL: ' + vsl.players.length + ' VSLs, ' + ddmm(vsl.de) + ' a ' + ddmm(vsl.ate) + ' · ' + det + ' de ' + vsl.days.length + ' VSL-dias com curva e UTMs · ' +
      NF.format(vsl.keys.length) + ' linhas por UTM · ' + vsl.calls + ' chamadas em ' + vsl.secs + ' s' +
      (vsl.falhas ? ' · ' + vsl.falhas + ' dias falharam' : '') + (vsl.adiados ? ' · ' + vsl.adiados + ' dias ficaram para a próxima rodada' : ''));
  } catch (e) {
    const msg = V.errorText(e);
    console.log('  AVISO: a leitura da vturb falhou (' + msg + '). ' + (prev ? 'O site sai com a VSL da rodada anterior.' : 'A aba VSL fica sem números nesta rodada.'));
    if (prev) model.vsl = prev;
    model.vslErro = msg;
  }
  const q2 = await api.cota().catch(() => null);
  if (q2) console.log('  cota da API depois: ' + q2.texto);
  return token;
}

function pagina() {
  const TITLE = 'MPI · Dashboard de Vendas';
  const FONTS = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Playfair+Display:ital,wght@1,500;1,600&display=swap';
  const icon = 'data:image/svg+xml,' + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'>" +
    "<rect width='32' height='32' rx='7' fill='#06100c'/><rect x='7' y='17' width='4.5' height='8' rx='1.2' fill='#23c286'/>" +
    "<rect x='13.75' y='11' width='4.5' height='14' rx='1.2' fill='#23c286'/><rect x='20.5' y='6' width='4.5' height='19' rx='1.2' fill='#5fe3b0'/></svg>");
  const app = read('app.js'), main = read('main-web.js');
  if (/<\/script/i.test(app + main)) throw new Error('app.js ou main-web.js contém "</script>"; a página quebraria');
  return '<!doctype html>\n<html lang="pt-BR"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">' +
    '<meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#06100c">' +
    '<title>' + TITLE + '</title>' +
    '<meta property="og:title" content="' + TITLE + '">' +
    '<meta property="og:description" content="Vendas, investimento e métricas do funil MPI (Meta e Google). Atualiza sozinho a cada 30 minutos.">' +
    '<link rel="icon" href="' + icon + '">' +
    '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>' +
    '<link rel="stylesheet" href="' + FONTS + '">' +
    '<style>' + read('styles.css') + '</style></head><body>\n' +
    '<div id="app"><div class="loading">Carregando dashboard…</div></div>\n' +
    '<script>' + app + '</script>\n<script>' + main + '</script>\n</body></html>\n';
}

async function main() {
  const ids = planilhas();
  const box = { MPI_PLANILHAS: ids };
  new Function('window', read('pipeline.js'))(box);
  const P = box.MPIPipeline, C = P.CFG;

  console.log('Lendo as planilhas…');
  // aba de tráfego do extrator (a coluna K, vídeo 3 s, pode faltar nas planilhas antigas)
  const trafego = tab => gviz(C.TRAFFIC_ID, tab, C.GVIZ_TRAFFIC).catch(e => {
    if (!/NO_COLUMN/.test(e.message)) throw e;
    return gviz(C.TRAFFIC_ID, tab, C.GVIZ_TRAFFIC_SEM_K);
  });
  const [tt, st, ct] = await Promise.all([
    trafego(C.TRAFFIC_TAB),
    gviz(C.SALES_ID, C.SALES_TAB, C.GVIZ_SALES),
    // a CA07 é opcional: se a leitura dela falhar, o site é publicado assim mesmo e a aba CA07 mostra o motivo
    trafego(C.CA07_TAB).catch(e => ({ erro: e.message }))
  ]);
  const raw = P.fromGviz(tt, st, ct);
  const model = P.build({ traffic: raw.traffic, ca07: raw.ca07, ca07Error: raw.ca07Error, sales: raw.sales, google: JSON.parse(read('google-historico.json')), now: new Date() });
  const M = model.meta, G = model.google, K = model.ca07 || { totals: {} }, tot = (M.totals.sales || 0) + (G.totals.sales || 0);
  console.log('  ' + NF.format(raw.traffic.length) + ' linhas de tráfego, ' + NF.format(raw.sales.length) + ' linhas de vendas de tráfego pago');
  const d0 = (M.daily[0] || {}).date, d1 = (M.daily[M.daily.length - 1] || {}).date;
  console.log('  ' + NF.format(tot) + ' vendas (' + NF.format(M.totals.sales || 0) + ' Meta, ' + NF.format(G.totals.sales || 0) + ' Google) · Meta ' + d0 + ' a ' + d1 + ' · gerado ' + model.generatedAtBR);
  if (raw.ca07Error) console.log('  AVISO: CA07 sem dados nesta rodada (' + raw.ca07Error + '). O resto do site é publicado normalmente.');
  else console.log('  CA07: ' + NF.format((raw.ca07 || []).length) + ' linhas de tráfego · ' + NF.format(K.totals.sales || 0) + ' vendas atribuídas · ' + (K.dateMin || '—') + ' a ' + (K.dateMax || '—'));
  if (!M.daily.length || !(M.totals.spendRaw > 0) || tot <= 0)
    throw new Error('a leitura veio incompleta (' + raw.traffic.length + ' linhas de tráfego, ' + raw.sales.length + ' de vendas). O site continua com a versão anterior');

  const site = (process.env.SITE_URL || '').trim();
  // versão publicada agora: para a trava e para reaproveitar os dias de VSL já lidos
  const prev = site ? await fetch(site.replace(/\/?$/, '/') + 'data/snapshot.json?t=' + Date.now(), { signal: AbortSignal.timeout(60000) })
    .then(r => (r.ok ? r.json() : null)).catch(() => null) : null;
  if (site && process.env.FORCAR !== 'true') {
    const d = historyDrift(prev, model);
    if (d) throw new Error('os números antigos (até ' + d.cut.split('-').reverse().join('/') + ') mudaram mais do que o normal: vendas ' + PCT(d.ds) +
      ', faturamento ' + PCT(d.dr) + '. Pode ter sido uma edição na planilha durante a leitura; o site continua com a versão anterior e a próxima rodada tenta de novo. ' +
      'Se a mudança for esperada: Actions > Publicar dashboard > Run workflow, marcando "forcar"');
    console.log(prev ? '  trava de segurança: ok (passado igual ao publicado)' : '  trava de segurança: ainda não há versão publicada para comparar');
  }
  const token = await lerVsl(box, model, prev);

  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(path.join(OUT, 'data'), { recursive: true });
  fs.writeFileSync(path.join(OUT, 'data', 'snapshot.json'), JSON.stringify(model));
  fs.writeFileSync(path.join(OUT, 'index.html'), pagina());
  fs.writeFileSync(path.join(OUT, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
  const all = fs.readdirSync(OUT, { recursive: true }).map(f => path.join(OUT, String(f))).filter(f => fs.statSync(f).isFile());
  if (all.some(f => { const s = fs.readFileSync(f, 'utf8'); return s.includes(ids.trafego) || s.includes(ids.vendas); }))
    throw new Error('um ID de planilha apareceu nos arquivos do site; nada foi publicado');
  if (token && all.some(f => fs.readFileSync(f, 'utf8').includes(token)))
    throw new Error('a chave da vturb apareceu nos arquivos do site; nada foi publicado');
  console.log('Site montado em ' + path.relative(process.cwd(), OUT) + ': ' + all.map(f => path.relative(OUT, f) + ' (' + NF.format(fs.statSync(f).size) + ' bytes)').join(', '));
}

main().catch(e => { console.error('ERRO: ' + ((e && e.message) || e)); process.exit(1); });
