#!/bin/bash
# Abre o dashboard MPI no Google Chrome (precisa estar logado na conta Google que tem acesso às planilhas).
DIR="$(cd "$(dirname "$0")" && pwd)"
if open -Ra "Google Chrome" 2>/dev/null; then
  open -a "Google Chrome" "$DIR/index.html"
else
  open "$DIR/index.html"
fi
