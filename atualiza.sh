#!/usr/bin/env bash
# Atualiza o Inno (git pull), reconstrói e reinicia o container.
# Serve também para a primeira instalação no Docker.
#
#   ./atualiza.sh               atualiza e reinicia (volta à versão anterior se algo não subir)
#   ./atualiza.sh --sem-git     só reconstrói e reinicia (sem git pull)
#   ./atualiza.sh --base        baixa também a imagem base nova do Node
#   ./atualiza.sh --status      mostra a situação, sem mudar nada
#
set -euo pipefail

INNO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$INNO_DIR"

SEM_GIT=0; BASE=0; SO_STATUS=0
for a in "$@"; do
  case "$a" in
    --sem-git) SEM_GIT=1 ;;
    --base) BASE=1 ;;
    --status) SO_STATUS=1 ;;
    -h|--help) sed -n '2,9p' "$0"; exit 0 ;;
    *) echo "Opção desconhecida: $a (use --help)"; exit 2 ;;
  esac
done

verde() { printf '\033[32m%s\033[0m\n' "$*"; }
amarelo() { printf '\033[33m%s\033[0m\n' "$*"; }
vermelho() { printf '\033[31m%s\033[0m\n' "$*"; }
passo() { printf '\n\033[1m== %s\033[0m\n' "$*"; }
versao() { sed -n 's/.*"versao"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$1/versoes.json" 2>/dev/null | head -1; }
valor_env() { sed -n "s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*//p" "$INNO_DIR/.env" 2>/dev/null | tail -1 | tr -d '"'"'"; }

PORTA_INNO="$(valor_env PORTA)"; PORTA_INNO="${PORTA_INNO:-8001}"

# ---------------------------------------------------------------- conferências
passo "Conferindo"
command -v docker >/dev/null || { vermelho "O Docker não está instalado. Instale: https://docs.docker.com/engine/install/"; exit 1; }
docker compose version >/dev/null 2>&1 || { vermelho "Falta o 'docker compose' (plugin). Instale o docker-compose-plugin."; exit 1; }
docker info >/dev/null 2>&1 || { vermelho "O Docker não está rodando, ou este usuário não tem acesso a ele (use sudo ou entre no grupo docker)."; exit 1; }
[ -f "$INNO_DIR/.env" ] || { vermelho "Falta o $INNO_DIR/.env (copie do .env.exemplo e preencha)."; exit 1; }
mkdir -p "$INNO_DIR/logs"
echo "Inno: $INNO_DIR  (versão $(versao "$INNO_DIR"), porta $PORTA_INNO)"

if [ "$SO_STATUS" = 1 ]; then
  passo "Containers"; docker compose ps
  exit 0
fi

# porta ocupada por algo que não é o nosso container (o Inno de antes, fora do Docker)
porta_ocupada_fora() {
  local porta="$1" nome="$2"
  if docker ps --format '{{.Names}}' | grep -qx "$nome"; then return 1; fi
  if command -v ss >/dev/null && ss -ltn "sport = :$porta" 2>/dev/null | grep -q LISTEN; then return 0; fi
  return 1
}
for porta in "$PORTA_INNO"; do
  if porta_ocupada_fora "$porta" inno; then
    vermelho "A porta $porta já está em uso por um programa fora do Docker (o Inno de antes?)."
    command -v ss >/dev/null && ss -ltnp "sport = :$porta" 2>/dev/null | tail -n +2 || true
    amarelo "Pare o serviço antigo antes (kill <pid> do processo acima, ou sudo systemctl disable --now <serviço> se for do systemd; o cloudflared não precisa parar) e rode de novo."
    exit 1
  fi
done

# ---------------------------------------------------------------- git pull
# (quando o atualizador se reinicia, os commits de antes do pull vêm da primeira execução)
COMMIT_INNO_ANTES="${ATUALIZA_COMMIT_INNO:-$(git -C "$INNO_DIR" rev-parse HEAD)}"
if [ "$SEM_GIT" = 0 ]; then
  for dir in "$INNO_DIR"; do
    passo "Baixando as atualizações"
    if [ -n "$(git -C "$dir" status --porcelain --untracked-files=no)" ]; then
      vermelho "Há arquivos alterados à mão em $dir:"; git -C "$dir" status --short --untracked-files=no
      amarelo "Guarde ou desfaça essas mudanças (git stash) e rode de novo. Nada foi alterado."; exit 1
    fi
    git -C "$dir" pull --ff-only
  done
  # o próprio atualizador pode ter mudado: roda a versão nova
  if [ "$COMMIT_INNO_ANTES" != "$(git -C "$INNO_DIR" rev-parse HEAD)" ] && [ -z "${ATUALIZA_REINICIADO:-}" ] \
     && ! git -C "$INNO_DIR" diff --quiet "$COMMIT_INNO_ANTES" HEAD -- atualiza.sh; then
    amarelo "O atualizador mudou; continuando com a versão nova dele."
    ATUALIZA_REINICIADO=1 ATUALIZA_COMMIT_INNO="$COMMIT_INNO_ANTES" exec "$INNO_DIR/atualiza.sh" --sem-git "$@"
  fi
fi

# ---------------------------------------------------------------- construção
passo "Guardando a imagem atual (para voltar se algo der errado)"
TEM_ANTERIOR=0
for img in inno-inno; do
  if docker image inspect "$img:atual" >/dev/null 2>&1; then docker tag "$img:atual" "$img:anterior"; TEM_ANTERIOR=1; fi
done

passo "Construindo a imagem"
if [ "$BASE" = 1 ]; then docker compose build --pull; else docker compose build; fi

passo "Reiniciando o container"
docker compose up -d --force-recreate --remove-orphans

# ---------------------------------------------------------------- saúde
espera() {
  local nome="$1" porta="$2" i
  for i in $(seq 1 45); do
    if curl -fsS -o /dev/null "http://127.0.0.1:$porta/login/" 2>/dev/null; then verde "$nome respondendo na porta $porta"; return 0; fi
    sleep 2
  done
  return 1
}
passo "Conferindo se o Inno subiu"
FALHOU=""
espera "Inno" "$PORTA_INNO" || FALHOU="$FALHOU inno"

if [ -n "$FALHOU" ]; then
  vermelho "Não subiu:$FALHOU. Últimas linhas do log:"
  for s in $FALHOU; do echo "--- $s"; docker compose logs --tail 40 "$s" || true; done
  if [ "$TEM_ANTERIOR" = 1 ]; then
    amarelo "Voltando para a versão anterior (imagem e código)..."
    for img in inno-inno; do
      docker image inspect "$img:anterior" >/dev/null 2>&1 && docker tag "$img:anterior" "$img:atual"
    done
    git -C "$INNO_DIR" reset -q --hard "$COMMIT_INNO_ANTES"
    docker compose up -d --no-build --force-recreate --remove-orphans
    espera "Inno (anterior)" "$PORTA_INNO" || true
    vermelho "A atualização foi desfeita; o sistema voltou à versão $(versao "$INNO_DIR"). Mande o log acima para o suporte."
  else
    vermelho "Era a primeira instalação; não há versão anterior para voltar. Veja o log acima."
  fi
  exit 1
fi

# ---------------------------------------------------------------- limpeza
docker image prune -f >/dev/null 2>&1 || true
passo "Pronto"
verde "Inno na versão $(versao "$INNO_DIR")."
docker compose ps
