# ==============================================
# MAKEFILE - TELEMETRIA VEICULAR MVP
# ==============================================

.PHONY: help setup dev prod test clean backup deploy

# Variáveis
COMPOSE_DEV = docker-compose
COMPOSE_PROD = docker-compose -f docker-compose.prod.yml

# Comando padrão
help: ## Mostra esta ajuda
	@echo "Comandos disponíveis:"
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | sort | awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-20s\033[0m %s\n", $$1, $$2}'

# ==============================================
# COMANDOS DE DESENVOLVIMENTO
# ==============================================

setup: ## Configuração inicial do ambiente de desenvolvimento
	@echo "🚀 Configurando ambiente de desenvolvimento..."
	chmod +x scripts/setup.sh
	./scripts/setup.sh

dev: ## Inicia o ambiente de desenvolvimento
	@echo "🔧 Iniciando ambiente de desenvolvimento..."
	$(COMPOSE_DEV) up --build -d
	@echo "✅ Ambiente iniciado! Acesse:"
	@echo "   - API: http://localhost:3000"
	@echo "   - Admin Panel: http://localhost:3001"
	@echo "   - RabbitMQ: http://localhost:15672"
	@echo "   - Grafana: http://localhost:3002"

dev-logs: ## Mostra os logs do ambiente de desenvolvimento
	$(COMPOSE_DEV) logs -f

dev-stop: ## Para o ambiente de desenvolvimento
	@echo "⏹️ Parando ambiente de desenvolvimento..."
	$(COMPOSE_DEV) down

dev-restart: ## Reinicia o ambiente de desenvolvimento
	@echo "🔄 Reiniciando ambiente de desenvolvimento..."
	$(COMPOSE_DEV) restart

dev-clean: ## Para e remove todos os containers e volumes de desenvolvimento
	@echo "🧹 Limpando ambiente de desenvolvimento..."
	$(COMPOSE_DEV) down -v --remove-orphans
	docker system prune -f

# ==============================================
# COMANDOS DE PRODUÇÃO
# ==============================================

prod: ## Inicia o ambiente de produção
	@echo "🚀 Iniciando ambiente de produção..."
	$(COMPOSE_PROD) up --build -d

prod-logs: ## Mostra os logs do ambiente de produção
	$(COMPOSE_PROD) logs -f

prod-stop: ## Para o ambiente de produção
	@echo "⏹️ Parando ambiente de produção..."
	$(COMPOSE_PROD) down

deploy: ## Executa o script de deploy em produção
	@echo "🚀 Executando deploy em produção..."
	chmod +x scripts/deploy.sh
	./scripts/deploy.sh

# ==============================================
# COMANDOS DE BANCO DE DADOS
# ==============================================

db-migrate: ## Executa migrações do banco de dados (desenvolvimento)
	@echo "📊 Executando migrações do banco de dados..."
	$(COMPOSE_DEV) exec backend npm run migrate

db-migrate-prod: ## Executa migrações do banco de dados (produção)
	@echo "📊 Executando migrações do banco de dados (produção)..."
	$(COMPOSE_PROD) exec backend npm run migrate:prod

db-seed: ## Popula o banco com dados de teste
	@echo "🌱 Populando banco com dados de teste..."
	$(COMPOSE_DEV) exec backend npm run db:seed

db-reset: ## Reseta o banco de dados (desenvolvimento)
	@echo "🔄 Resetando banco de dados..."
	$(COMPOSE_DEV) exec backend npm run db:reset

db-studio: ## Abre o Prisma Studio
	@echo "🎨 Abrindo Prisma Studio..."
	$(COMPOSE_DEV) exec backend npx prisma studio

# ==============================================
# COMANDOS DE TESTE
# ==============================================

test: ## Executa todos os testes
	@echo "🧪 Executando todos os testes..."
	make test-backend
	make test-mobile
	make test-admin

test-backend: ## Executa testes do backend
	@echo "🧪 Executando testes do backend..."
	cd backend && npm test

test-mobile: ## Executa testes do mobile
	@echo "🧪 Executando testes do mobile..."
	cd mobile && flutter test

test-admin: ## Executa testes do admin panel
	@echo "🧪 Executando testes do admin panel..."
	cd admin-panel && npm test

test-coverage: ## Gera relatório de cobertura de testes
	@echo "📊 Gerando relatório de cobertura..."
	cd backend && npm run test:coverage

# ==============================================
# COMANDOS DE LINT E FORMATAÇÃO
# ==============================================

lint: ## Executa lint em todos os projetos
	@echo "🔍 Executando lint..."
	make lint-backend
	make lint-mobile
	make lint-admin

lint-backend: ## Executa lint no backend
	@echo "🔍 Executando lint no backend..."
	cd backend && npm run lint

lint-mobile: ## Executa lint no mobile
	@echo "🔍 Executando lint no mobile..."
	cd mobile && flutter analyze

lint-admin: ## Executa lint no admin panel
	@echo "🔍 Executando lint no admin panel..."
	cd admin-panel && npm run lint

format: ## Formata código de todos os projetos
	@echo "✨ Formatando código..."
	make format-backend
	make format-mobile
	make format-admin

format-backend: ## Formata código do backend
	@echo "✨ Formatando código do backend..."
	cd backend && npm run format

format-mobile: ## Formata código do mobile
	@echo "✨ Formatando código do mobile..."
	cd mobile && dart format .

format-admin: ## Formata código do admin panel
	@echo "✨ Formatando código do admin panel..."
	cd admin-panel && npm run format

# ==============================================
# COMANDOS DE BACKUP E MANUTENÇÃO
# ==============================================

backup: ## Executa backup do banco de dados e volumes
	@echo "💾 Executando backup..."
	chmod +x scripts/backup.sh
	./scripts/backup.sh

clean: ## Limpa containers, imagens e volumes não utilizados
	@echo "🧹 Limpando Docker..."
	docker system prune -af --volumes

logs: ## Mostra logs de todos os serviços
	$(COMPOSE_DEV) logs -f

ps: ## Mostra status dos containers
	$(COMPOSE_DEV) ps

# ==============================================
# COMANDOS DE MONITORAMENTO
# ==============================================

health: ## Verifica saúde dos serviços
	@echo "🏥 Verificando saúde dos serviços..."
	@curl -s http://localhost:3000/health | jq . || echo "❌ Backend indisponível"
	@curl -s http://localhost:3001 > /dev/null && echo "✅ Admin Panel OK" || echo "❌ Admin Panel indisponível"

metrics: ## Mostra métricas do Prometheus
	@echo "📊 Abrindo métricas..."
	@curl -s http://localhost:3000/metrics | head -20

# ==============================================
# COMANDOS DE BUILD
# ==============================================

build: ## Builda todas as imagens
	@echo "🔨 Buildando todas as imagens..."
	$(COMPOSE_DEV) build

build-prod: ## Builda imagens de produção
	@echo "🔨 Buildando imagens de produção..."
	$(COMPOSE_PROD) build

# ==============================================
# COMANDOS DE INSTALAÇÃO
# ==============================================

install: ## Instala dependências de todos os projetos
	@echo "📦 Instalando dependências..."
	make install-backend
	make install-mobile
	make install-admin

install-backend: ## Instala dependências do backend
	@echo "📦 Instalando dependências do backend..."
	cd backend && npm install

install-mobile: ## Instala dependências do mobile
	@echo "📦 Instalando dependências do mobile..."
	cd mobile && flutter pub get

install-admin: ## Instala dependências do admin panel
	@echo "📦 Instalando dependências do admin panel..."
	cd admin-panel && npm install

# ==============================================
# COMANDOS DE DOCUMENTAÇÃO
# ==============================================

docs: ## Gera documentação da API
	@echo "📚 Gerando documentação..."
	$(COMPOSE_DEV) exec backend npm run docs:generate

docs-serve: ## Serve a documentação localmente
	@echo "📚 Servindo documentação..."
	@echo "Acesse: http://localhost:3000/api-docs"

# ==============================================
# COMANDOS DE SEGURANÇA
# ==============================================

security-check: ## Executa verificação de segurança
	@echo "🔒 Verificando segurança..."
	cd backend && npm audit
	cd admin-panel && npm audit

update-deps: ## Atualiza dependências
	@echo "⬆️ Atualizando dependências..."
	cd backend && npm update
	cd admin-panel && npm update
	cd mobile && flutter pub upgrade
