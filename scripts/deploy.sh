#!/bin/bash

# ==============================================
# SCRIPT DE DEPLOY - TELEMETRIA VEICULAR
# ==============================================

# Parar em caso de erro
set -e

# Variáveis
COMPOSE_FILE="docker-compose.prod.yml"
ENV_FILE=".env"
BACKUP_DIR="/backups/deploy-$(date +%Y%m%d_%H%M%S)"

# Funções
log() {
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] - $1"
}

check_env() {
    if [ ! -f "$ENV_FILE" ]; then
        log "ERRO: Arquivo .env não encontrado. Copie .env.example para .env e configure as variáveis."
        exit 1
    fi
    log "Arquivo .env encontrado."
}

backup_db() {
    log "Iniciando backup do banco de dados..."
    mkdir -p "$BACKUP_DIR"
    docker-compose -f "$COMPOSE_FILE" exec -T postgres pg_dump -U postgres -d telemetria_prod | gzip > "$BACKUP_DIR/postgres_backup.sql.gz"
    log "Backup do banco de dados concluído em $BACKUP_DIR/postgres_backup.sql.gz"
}

# Início do Deploy
log "=============================================="
log "INICIANDO DEPLOY DA APLICAÇÃO TELEMETRIA"
log "=============================================="

# 1. Verificar .env
check_env

# 2. Fazer pull das últimas imagens (se usar registro)
# log "Fazendo pull das imagens mais recentes..."
# docker-compose -f "$COMPOSE_FILE" pull

# 3. Fazer backup do banco de dados atual
backup_db

# 4. Colocar a aplicação em modo de manutenção (opcional)
# log "Ativando modo de manutenção..."
# ... (lógica para mostrar página de manutenção)

# 5. Parar os serviços atuais
log "Parando serviços atuais..."
docker-compose -f "$COMPOSE_FILE" down

# 6. Buildar as novas imagens
log "Buildando novas imagens de produção..."
docker-compose -f "$COMPOSE_FILE" build --no-cache

# 7. Iniciar os novos serviços
log "Iniciando novos serviços..."
docker-compose -f "$COMPOSE_FILE" up -d

# 8. Executar migrações do banco de dados
log "Aguardando o banco de dados ficar pronto..."
sleep 15
log "Executando migrações de produção..."
docker-compose -f "$COMPOSE_FILE" exec backend npm run migrate:prod

# 9. Limpar imagens antigas do Docker
log "Limpando imagens Docker antigas..."
docker image prune -f

# 10. Desativar modo de manutenção (opcional)
# log "Desativando modo de manutenção..."

# Fim do Deploy
log "=============================================="
log "DEPLOY CONCLUÍDO COM SUCESSO!"
log "=============================================="

docker-compose -f "$COMPOSE_FILE" ps

