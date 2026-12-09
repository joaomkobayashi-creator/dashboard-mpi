# MPI · Dashboard de Vendas

**Endereço:** https://joaomkobayashi-creator.github.io/dashboard-mpi/

Dashboard de performance do funil MPI (Meta e Google), com as abas Visão Geral, Consolidado, Meta Ads, CA07,
Google / YouTube, Otimização V2, Otimização V2 · CA07, Criativos, VSL, Otimização Micro, Ciclo do Mês e Histórico.

As abas **CA07** e **Otimização V2 · CA07** mostram só as campanhas da conta de anúncios CA07 (Meta). O investimento
e as métricas vêm da aba `MPI | META | CA07` da planilha de tráfego. As vendas vêm da planilha de vendas, pela UTM das
campanhas dessa conta. Esses números ficam só nessas duas abas. As outras abas continuam com a conta principal
(aba `MPI | META`) e o Google.

A aba **CA07** segue o modelo da Visão Geral, só com os dados da CA07. No lugar de "Meta × Google" e do comparativo
por origem, ela mostra as campanhas da conta. No lugar da meta de R$ 250 mil, mostra o investimento da CA07 no mês,
com o ritmo e a projeção.

Nos gráficos de linha das duas Otimizações V2, o ROAS por dia é o **ROAS c/OB+Up**: faturamento + order bump +
upsell + downsell do dia, dividido pelo gasto.

**Upsell e downsell do Lastro.** Os preços dependem do ticket do MPI. Com o MPI a R$ 92, o upsell é R$ 197 e o
downsell R$ 97. Com o MPI a R$ 147 (o único desde 03/12/2026), o upsell é R$ 297 e o downsell R$ 197. O Lastro de
R$ 197 conta como downsell quando as vendas do MPI no mesmo anúncio e dia foram a R$ 147. Quando foram a R$ 92, conta
como upsell. As faixas de valor ficam no começo de `src/pipeline.js` (`DOWNSELL_MIN`, `LASTRO_197`, `MPI_92`,
`MPI_147`, `MPI_147_DESDE`).

**VSL (vturb).** A aba **VSL** e as colunas Play rate, Ret. 1 min, Ret. pitch e Conv. VSL das Otimizações V2 vêm
da vturb, das VSLs da pasta "MPI". No dashboard do claude.ai, o botão **Atualizar dados** lê a vturb pelo conector
VTurb de quem clica. No site, o GitHub lê a vturb a cada publicação pela API de Analytics da vturb, com a chave
salva no segredo `VTURB_TOKEN` (`scripts/vturb-api.js`). Os dois usam a mesma lógica (`src/vturb.js`, só leitura).
Sem o segredo, a aba VSL do site explica isso e as colunas não aparecem. As análises usam só os últimos 15 dias
(`DAYS` em `src/vturb.js`): a primeira leitura busca esses dias e as seguintes só os dias novos, mais hoje e ontem.
Na API não há pastas, então o site pega os players com "VSL MPI" no nome. Play rate = plays ÷ visitas. Ret. 1 min e Ret. pitch = % de quem deu play que passou de
1:00 e que chegou ao pitch. Conv. VSL = conversões ÷ plays (a vturb liga a compra ao play pelo xcod da Hotmart).
Na Otimização V2 a ligação é pelo nome da UTM: campanha = utm_campaign, conjunto = utm_term, anúncio = utm_content.
A vturb não cruza essas UTMs entre si, então um conjunto com o mesmo nome em duas campanhas mostra a soma, e um
anúncio mostra a soma de todos os conjuntos em que rodou.

**Campanha renomeada.** Quando o gestor troca o nome de uma campanha na Meta, o extrator guarda os dias antigos com
o nome antigo e as vendas continuam chegando com a UTM antiga. A lista `CAMPANHA_RENOMEADA`, no começo de
`src/pipeline.js`, junta os dois nomes. Gasto, métricas, vendas do MPI, order bump, upsell e downsell do nome antigo
passam a contar na campanha com o nome novo. Hoje a lista tem a campanha P-QUENTE "… | TICKET 147 AD 116", que virou
"… | TICKET 147 PQUENTE" em 02/12/2026.

## Como os números se atualizam

- A cada 30 minutos o próprio GitHub (aba **Actions**, rotina **Publicar dashboard**) lê as duas planilhas,
  a de tráfego e a de vendas. Depois recalcula tudo e publica a versão nova. Nenhum computador precisa estar ligado.
- Da planilha de vendas só são lidas as colunas sem dados pessoais: produto, data, valores e UTMs.
  Nome, e-mail e telefone dos compradores nunca são lidos nem publicados.
- Quem está com o dashboard aberto recebe os números novos sozinho, porque a página confere a cada 10 minutos.
  Também pode clicar em **Atualizar**.

## Atualizar agora

**Actions** → **Publicar dashboard** → **Run workflow** → **Run workflow**. Em 1 ou 2 minutos o site mostra os números novos.

## Se a atualização falhar

O GitHub manda um e-mail ("Run failed"). As causas mais comuns são estas:

- **Trava de segurança.** Numa leitura, os números antigos (até 7 dias antes do último dia) mudaram mais de 3%.
  O site continua com a versão anterior e a rodada seguinte tenta de novo. Se a mudança for esperada, por exemplo
  vendas antigas apagadas da planilha, rode o workflow com a opção **forcar** marcada.
- **Planilha fechada.** A leitura precisa que as duas planilhas continuem como "qualquer pessoa com o link pode ver".
- **Planilha trocada.** Os IDs das planilhas ficam em **Settings** → **Secrets and variables** → **Actions**,
  nos segredos `PLANILHA_TRAFEGO` e `PLANILHA_VENDAS`. Se a planilha mudar, troque o segredo.

Se só a vturb falhar (chave recusada, cota da API no fim, vturb fora do ar), o site é publicado assim mesmo, com a
VSL da rodada anterior e um aviso na aba VSL. A chave da API de Analytics fica no segredo `VTURB_TOKEN`; ela é
criada no painel da vturb, em https://app.vturb.com/settings/analytics-api. Para trocar a chave, troque o segredo.

## Quem vê

Qualquer pessoa com o link vê o dashboard, porque ele não tem senha. A página pede aos buscadores para não
aparecer no Google. Os IDs das planilhas não aparecem no site nem neste repositório.

## Arquivos

| Arquivo | O que é |
|---|---|
| `src/pipeline.js` | Regras de cálculo: atribuição por UTM, imposto Meta, order bumps, upsell e downsell, listas `MESMO_ANUNCIO` e `CAMPANHA_RENOMEADA` |
| `src/app.js`, `src/styles.css` | Telas do dashboard |
| `src/main-web.js` | Inicialização da versão web (lê `data/snapshot.json`) |
| `src/main.js` | Inicialização das versões do computador e do claude.ai (o botão lê as planilhas na hora) |
| `src/vturb.js` | Leitura da vturb (aba VSL e colunas de VSL das Otimizações V2): pelo conector VTurb no claude.ai e pela API no site |
| `scripts/vturb-api.js` | Ponte para a API de Analytics da vturb, usada pelo site (segredo `VTURB_TOKEN`) |
| `src/google-historico.json` | Histórico fixo do Google Ads (até 30/09/2026) |
| `scripts/publicar.js` | Monta a versão web. É o que o GitHub roda |
| `build.py` | Monta a versão do computador (`index.html`) e a do claude.ai (`artifact/`). Precisa do `config.local.json` com os IDs |
| `.github/workflows/publicar.yml` | Rotina do GitHub: agenda, leitura, publicação |
