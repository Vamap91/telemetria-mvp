#!/bin/bash

# ==============================================
# SCRIPT DE SETUP INICIAL - TELEMETRIA VEICULAR
# ==============================================

# Parar em caso de erro
set -e

# Funções
log() {
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] - $1"
}

# Início do Setup
log "=============================================="
log "INICIANDO SETUP DO AMBIENTE DE DESENVOLVIMENTO"
log "=============================================="

# 1. Verificar se o Docker está instalado
if ! [ -x "$(command -v docker)" ]; then
  log 'ERRO: Docker não está instalado. Por favor, instale o Docker e tente novamente.' >&2
  exit 1
fi

# 2. Verificar se o Docker Compose está instalado
if ! [ -x "$(command -v docker-compose)" ]; then
  log 'ERRO: Docker Compose não está instalado. Por favor, instale o Docker Compose e tente novamente.' >&2
  exit 1
fi

# 3. Criar arquivo .env
if [ ! -f ".env" ]; then
    log "Criando arquivo .env a partir do .env.example..."
    cp .env.example .env
    log "Arquivo .env criado. Por favor, edite-o com suas configurações."
else
    log "Arquivo .env já existe."
fi

# 4. Criar redes Docker
log "Criando redes Docker..."
docker network create telemetria-net || true

# 5. Criar diretórios necessários
log "Criando diretórios de dados..."
mkdir -p data/postgres data/redis data/rabbitmq data/grafana data/prometheus

# 6. Buildar as imagens de desenvolvimento
log "Buildando imagens de desenvolvimento..."
docker-compose build

# 7. Iniciar os serviços
log "Iniciando todos os serviços em modo de desenvolvimento..."
docker-compose up -d

# 8. Executar migrações do banco
log "Aguardando o banco de dados ficar pronto..."
sleep 20
log "Executando migrações do Prisma..."
docker-compose exec backend npm run migrate

# 9. Popular o banco com dados de teste (opcional)
read -p "Deseja popular o banco de dados com dados de teste (seed)? (s/N) " -n 1 -r
echo
if [[ $REPLY =~ ^[Ss]$ ]]
then
    log "Populando o banco de dados..."
    docker-compose exec backend npm run db:seed
fi

# Fim do Setup
log "=============================================="
log "SETUP DO AMBIENTE CONCLUÍDO COM SUCESSO!"
log "Acesse http://localhost:3001 para ver o Admin Panel."
log "=============================================="

docker-compose ps

