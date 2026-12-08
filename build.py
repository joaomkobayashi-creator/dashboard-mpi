#!/usr/bin/env python3
"""Monta o dashboard MPI a partir de src/.

Gera:
  index.html                 versão local, arquivo único (abre no Chrome; o botão Atualizar
                             lê as planilhas com o login Google do navegador)
  artifact/index.html        página publicada no claude.ai (botão Atualizar usa os conectores Google Sheets e VTurb)
  artifact/data/snapshot.json  números da última atualização (o próprio dashboard regrava ao atualizar)

Os IDs das planilhas vêm de config.local.json ({"trafego": "...", "vendas": "..."}), que fica só neste
computador: o código em src/ é público no GitHub e não leva os IDs. A versão da web (GitHub Pages) é
montada por scripts/publicar.js e não precisa deles na página.

Uso: python3 build.py [caminho/do/snapshot.json]
"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'src')
CONFIG = os.path.join(HERE, 'config.local.json')
TITLE = 'MPI · Dashboard de Vendas'
FONTS = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Playfair+Display:ital,wght@1,500;1,600&display=swap'


def read(name):
    with open(os.path.join(SRC, name), encoding='utf-8') as f:
        return f.read()


def json_block(obj):
    s = json.dumps(obj, ensure_ascii=False, separators=(',', ':'))
    return s.replace('<', '\\u003c')   # escape JSON válido: nenhum '<' literal dentro do <script>


def main():
    snap_path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'artifact', 'data', 'snapshot.json')
    with open(snap_path, encoding='utf-8') as f:
        snapshot = json.load(f)
    google = json.loads(read('google-historico.json'))
    try:
        with open(CONFIG, encoding='utf-8') as f:
            cfg = json.load(f)
        ids = {'trafego': cfg['trafego'].strip(), 'vendas': cfg['vendas'].strip()}
    except (OSError, KeyError, ValueError):
        sys.exit('Falta o config.local.json com os IDs das planilhas: {"trafego": "ID da planilha de tráfego", "vendas": "ID da planilha de vendas"}')
    css, pipeline, vturb, app, main_js = read('styles.css'), read('pipeline.js'), read('vturb.js'), read('app.js'), read('main.js')
    scripts = ('<script>window.MPI_PLANILHAS=' + json_block(ids) + ';</script>\n'
               '<script>' + pipeline + '</script>\n<script>' + vturb + '</script>\n<script>' + app + '</script>\n<script>' + main_js + '</script>')
    body = '<div id="app"><div class="loading">Carregando dashboard…</div></div>\n'
    gblock = '<script type="application/json" id="mpi-google">' + json_block(google) + '</script>\n'

    # versão local (documento completo, dados embutidos)
    local = ('<!doctype html>\n<html lang="pt-BR"><head><meta charset="utf-8">'
             '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
             '<meta name="robots" content="noindex,nofollow">'
             '<title>' + TITLE + '</title>'
             '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
             '<link rel="stylesheet" href="' + FONTS + '">'
             '<style>' + css + '</style></head><body>\n' + body +
             '<script type="application/json" id="mpi-snapshot">' + json_block(snapshot) + '</script>\n' + gblock + scripts + '\n</body></html>\n')
    with open(os.path.join(HERE, 'index.html'), 'w', encoding='utf-8') as f:
        f.write(local)

    # página do artifact (conteúdo; o claude.ai acrescenta o esqueleto do documento)
    art = ('<title>' + TITLE + '</title>\n<meta name="claude:viewport-fit-sides" content="cover">\n'
           '<link rel="stylesheet" href="' + FONTS + '">\n<style>' + css + '</style>\n' + body +
           '<script type="application/json" id="mpi-snapshot"></script>\n' + gblock + scripts + '\n')
    os.makedirs(os.path.join(HERE, 'artifact', 'data'), exist_ok=True)
    with open(os.path.join(HERE, 'artifact', 'index.html'), 'w', encoding='utf-8') as f:
        f.write(art)
    out_snap = os.path.join(HERE, 'artifact', 'data', 'snapshot.json')
    if os.path.abspath(out_snap) != os.path.abspath(snap_path):
        with open(out_snap, 'w', encoding='utf-8') as f:
            json.dump(snapshot, f, ensure_ascii=False, separators=(',', ':'))
    print('index.html', os.path.getsize(os.path.join(HERE, 'index.html')), 'bytes')
    print('artifact/index.html', os.path.getsize(os.path.join(HERE, 'artifact', 'index.html')), 'bytes')
    print('artifact/data/snapshot.json', os.path.getsize(out_snap), 'bytes · gerado em', snapshot.get('generatedAtBR'))


if __name__ == '__main__':
    main()
