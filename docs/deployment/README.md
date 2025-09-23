# Guia de Deploy - Sistema de Telemetria Veicular

**Versão:** 1.0  
**Data:** 23 de setembro de 2025

## 1. Visão Geral

Este documento fornece um guia passo a passo para fazer o deploy do Sistema de Telemetria Veicular em ambientes de desenvolvimento e produção, utilizando Docker e Docker Compose.

## 2. Pré-requisitos

Antes de começar, garanta que os seguintes softwares estão instalados na máquina host:

- **Docker Engine**: Versão 20.10.0 ou superior.
- **Docker Compose**: Versão 1.29.0 ou superior (para `docker-compose`) ou Docker Engine com suporte a `docker compose`.
- **Git**: Para clonar o repositório.
- **Make** (Opcional, mas recomendado): Para simplificar os comandos.

## 3. Configuração do Ambiente

### 3.1. Clonar o Repositório

```bash
git clone <url-do-repositorio>
cd telemetria-mvp
```

### 3.2. Variáveis de Ambiente

O sistema utiliza um arquivo `.env` para gerenciar as variáveis de ambiente. Um arquivo de exemplo é fornecido.

1.  **Copie o arquivo de exemplo:**
    ```bash
    cp .env.example .env
    ```

2.  **Edite o arquivo `.env`:**
    Abra o arquivo `.env` em um editor de texto e preencha todas as variáveis, especialmente as de produção, como `JWT_SECRET`, senhas de banco de dados e chaves de API.

    **Atenção:** Nunca comite o arquivo `.env` no controle de versão.

## 4. Deploy em Ambiente de Desenvolvimento

O ambiente de desenvolvimento é configurado para hot-reloading, permitindo que as alterações no código sejam refletidas instantaneamente sem a necessidade de reconstruir as imagens.

### 4.1. Iniciar os Serviços

Utilize o arquivo `docker-compose.yml` para iniciar todos os serviços em modo de desenvolvimento.

```bash
docker-compose up --build -d
```

- `--build`: Força a reconstrução das imagens se houver alterações nos Dockerfiles.
- `-d`: Executa os contêineres em modo detached (background).

### 4.2. Executar Migrações do Banco

Após os contêineres estarem em execução, execute as migrações do Prisma para criar o schema do banco de dados.

```bash
docker-compose exec backend npm run migrate
```

Opcionalmente, para popular o banco com dados de teste:

```bash
docker-compose exec backend npm run db:seed
```

### 4.3. Acessando os Serviços

- **Backend API**: `http://localhost:3000`
- **Documentação da API**: `http://localhost:3000/api-docs`
- **Painel Administrativo**: `http://localhost:3001`
- **RabbitMQ Management**: `http://localhost:15672` (usuário: `admin`, senha: `admin123`)
- **Grafana**: `http://localhost:3002` (usuário: `admin`, senha: `admin123`)
- **Prometheus**: `http://localhost:9090`

### 4.4. Parando o Ambiente

Para parar todos os contêineres:

```bash
docker-compose down
```

Para parar e remover os volumes (cuidado, isso apagará os dados do banco):

```bash
docker-compose down -v
```

## 5. Deploy em Ambiente de Produção

O ambiente de produção utiliza imagens Docker otimizadas e configurações de segurança mais robustas. O deploy deve ser feito em um servidor dedicado ou em um serviço de nuvem (AWS, GCP, Azure).

### 5.1. Arquivo de Compose de Produção

O deploy de produção é gerenciado pelo arquivo `docker-compose.prod.yml`, que sobrescreve e adiciona configurações específicas para produção.

### 5.2. Passos para o Deploy

1.  **Garantir que o `.env` está configurado para produção:**
    - `NODE_ENV=production`
    - Preencher todas as senhas e segredos com valores fortes.
    - Configurar o `DATABASE_URL` para apontar para o banco de dados de produção.

2.  **Buildar e Iniciar os Serviços:**
    ```bash
    docker-compose -f docker-compose.prod.yml up --build -d
    ```

3.  **Executar Migrações de Produção:**
    ```bash
    docker-compose -f docker-compose.prod.yml exec backend npm run migrate:prod
    ```

### 5.3. Configuração de SSL (HTTPS)

Em produção, é essencial usar HTTPS. O NGINX está pré-configurado para isso, mas você precisa fornecer os certificados SSL.

1.  **Obtenha os certificados SSL:** Utilize um serviço como Let's Encrypt para gerar seus certificados para os domínios configurados.

2.  **Copie os certificados:** Coloque os arquivos `fullchain.pem` e `privkey.pem` no diretório `config/nginx/ssl/`.

3.  **Habilite o servidor HTTPS no NGINX:** Descomente a seção `server` para a porta `443` no arquivo `config/nginx/nginx.conf` e ajuste os nomes dos arquivos de certificado se necessário.

4.  **Reinicie o NGINX:**
    ```bash
    docker-compose -f docker-compose.prod.yml restart nginx
    ```

### 5.4. Scripts de Automação

O diretório `/scripts` contém scripts para automatizar tarefas comuns.

- `deploy.sh`: Um script de exemplo para automatizar o processo de deploy em produção.
- `backup.sh`: Script para realizar backups do banco de dados e volumes.
- `setup.sh`: Script para configuração inicial do ambiente.

**Exemplo de uso do script de deploy:**

```bash
chmod +x scripts/deploy.sh
./scripts/deploy.sh
```

## 6. CI/CD (Integração e Entrega Contínua)

O repositório inclui um workflow de exemplo para **GitHub Actions** em `.github/workflows/ci-cd.yml`.

### 6.1. Funcionamento do Pipeline

- **Gatilhos**: O pipeline é acionado em `push` para as branches `main` e `develop`, e em `pull_request` para a `main`.
- **Jobs**:
    1.  `test-backend`: Instala dependências, executa lint, testes unitários e de integração para o backend.
    2.  `test-mobile`: Instala dependências e executa testes e análise de código para o app Flutter.
    3.  `build`: (Em `push` para `main`) Constrói as imagens Docker de produção e as envia para um registro de contêineres (ex: Docker Hub, AWS ECR).
    4.  `deploy`: (Em `push` para `main`) Conecta-se ao servidor de produção via SSH e executa o script de deploy para atualizar a aplicação.

### 6.2. Configuração

Para utilizar o pipeline, você precisará configurar os seguintes **segredos** no seu repositório GitHub:

- `DOCKER_USERNAME`: Usuário do registro de contêineres.
- `DOCKER_PASSWORD`: Senha ou token de acesso do registro.
- `SSH_PRIVATE_KEY`: Chave SSH privada para acessar o servidor de produção.
- `SSH_HOST`: Endereço do servidor de produção.
- `SSH_USER`: Usuário para a conexão SSH.
- `ENV_FILE_PRODUCTION`: Conteúdo do arquivo `.env` de produção, codificado em Base64.

## 7. Backup e Recuperação

O script `scripts/backup.sh` fornece uma base para a estratégia de backup.

- **O que ele faz**: 
    - Cria um dump do banco de dados PostgreSQL.
    - Copia os dados dos volumes do Docker (RabbitMQ, Redis, etc.).
    - Comprime os arquivos.
    - (Opcional) Envia os backups para um serviço de armazenamento em nuvem (ex: AWS S3).

- **Como usar**:
    ```bash
    chmod +x scripts/backup.sh
    ./scripts/backup.sh
    ```

Recomenda-se agendar a execução deste script via `cron` no servidor de produção.

**Exemplo de agendamento no cron (executar todo dia às 2h da manhã):**

```crontab
0 2 * * * /path/to/telemetria-mvp/scripts/backup.sh
```

