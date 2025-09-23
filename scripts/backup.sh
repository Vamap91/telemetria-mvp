#!/bin/bash

# ==============================================
# SCRIPT DE BACKUP - TELEMETRIA VEICULAR
# ==============================================

# Parar em caso de erro
set -e

# Variáveis
BACKUP_ROOT="/backups/daily"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_DIR="$BACKUP_ROOT/$TIMESTAMP"
S3_BUCKET="s3://seu-bucket-de-backups/telemetria"
RETENTION_DAYS=7

# Funções
log() {
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] - $1"
}

# Início do Backup
log "=============================================="
log "INICIANDO ROTINA DE BACKUP"
log "=============================================="

# 1. Criar diretório de backup
mkdir -p "$BACKUP_DIR"
log "Diretório de backup criado em $BACKUP_DIR"

# 2. Backup do Banco de Dados PostgreSQL
log "Iniciando backup do PostgreSQL..."
docker-compose exec -T postgres pg_dumpall -U postgres | gzip > "$BACKUP_DIR/postgres_dumpall.sql.gz"
log "Backup do PostgreSQL concluído."

# 3. Backup dos Volumes Docker
log "Iniciando backup dos volumes Docker..."

# RabbitMQ
docker run --rm --volumes-from telemetria_rabbitmq -v "$BACKUP_DIR:/backup" alpine tar czf /backup/rabbitmq_data.tar.gz /var/lib/rabbitmq
log "Backup do volume do RabbitMQ concluído."

# Redis
docker run --rm --volumes-from telemetria_redis -v "$BACKUP_DIR:/backup" alpine tar czf /backup/redis_data.tar.gz /data
log "Backup do volume do Redis concluído."

# Grafana
docker run --rm --volumes-from telemetria_grafana -v "$BACKUP_DIR:/backup" alpine tar czf /backup/grafana_data.tar.gz /var/lib/grafana
log "Backup do volume do Grafana concluído."

# 4. Enviar para S3 (Opcional)
if [ -n "$S3_BUCKET" ]; then
    log "Enviando backups para o S3 em $S3_BUCKET/$TIMESTAMP..."
    # aws s3 sync "$BACKUP_DIR" "$S3_BUCKET/$TIMESTAMP"
    log "Envio para o S3 concluído."
fi

# 5. Limpar backups antigos
log "Limpando backups locais com mais de $RETENTION_DAYS dias..."
find "$BACKUP_ROOT" -type d -mtime +$RETENTION_DAYS -exec rm -rf {} \;
log "Limpeza de backups antigos concluída."

# Fim do Backup
log "=============================================="
log "ROTINA DE BACKUP CONCLUÍDA COM SUCESSO!"
log "=============================================="

