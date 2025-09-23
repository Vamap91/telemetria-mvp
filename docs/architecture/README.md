# Arquitetura do Sistema de Telemetria Veicular

**Versão:** 1.0  
**Data:** 23 de setembro de 2025

## 1. Visão Geral

Este documento descreve a arquitetura técnica do Mínimo Produto Viável (MVP) do sistema de telemetria veicular. O sistema é projetado para ser escalável, resiliente e seguro, seguindo os princípios do modelo CMT (Continuous Monitoring of Telematics).

## 2. Arquitetura de Alto Nível

A arquitetura é baseada em microsserviços e comunicação assíncrona para garantir desacoplamento e escalabilidade. Os principais componentes são:

- **Aplicativo Mobile (Flutter)**: Responsável pela coleta de dados dos sensores do smartphone (GPS, acelerômetro, giroscópio) e pela interface com o usuário.
- **Backend (Node.js/TypeScript)**: Um conjunto de serviços que formam o núcleo do sistema, incluindo APIs de ingestão e consulta, e workers para processamento de dados.
- **Banco de Dados (PostgreSQL)**: Armazena dados estruturados, como informações de usuários, viagens, eventos e scores.
- **Message Broker (RabbitMQ)**: Fila de mensagens para comunicação assíncrona entre os serviços de ingestão e os workers de processamento.
- **Cache (Redis)**: Utilizado para armazenar dados de sessão, cache de consultas frequentes e para rate limiting.
- **Painel Administrativo (React)**: Interface web para gerenciamento de usuários, visualização de dados e monitoramento do sistema.
- **Proxy Reverso (NGINX)**: Atua como API Gateway, gerenciando o roteamento, SSL, e rate limiting na borda da rede.

### Diagrama de Fluxo de Dados

```mermaid
graph TD
    subgraph "Dispositivo do Usuário"
        A[App Mobile - Flutter] -->|1. Coleta e Envio| B{NGINX}
    end

    subgraph "Infraestrutura Backend"
        B -->|2. Roteamento| C[API de Ingestão]
        C -->|3. Publica na Fila| D[RabbitMQ]
        D -->|4. Consome Mensagem| E[Worker de Processamento]
        E -->|5. Processa e Salva| F[PostgreSQL]
        E -->|6. Cache| G[Redis]

        H[Painel Admin - React] -->|A. Requisição| B
        B -->|B. Roteamento| I[Core API]
        I -->|C. Consulta Dados| F
        I -->|D. Consulta Cache| G
    end

    style A fill:#87CEEB,stroke:#333,stroke-width:2px
    style H fill:#90EE90,stroke:#333,stroke-width:2px
    style B fill:#F0E68C,stroke:#333,stroke-width:2px
    style C fill:#ADD8E6,stroke:#333,stroke-width:2px
    style I fill:#ADD8E6,stroke:#333,stroke-width:2px
    style E fill:#ADD8E6,stroke:#333,stroke-width:2px
    style D fill:#FF7F50,stroke:#333,stroke-width:2px
    style F fill:#DDA0DD,stroke:#333,stroke-width:2px
    style G fill:#FFA07A,stroke:#333,stroke-width:2px
```

## 3. Arquitetura do Backend

O backend é dividido em componentes lógicos para separar responsabilidades e permitir escalabilidade independente.

### 3.1. API Gateway (NGINX)

- **Responsabilidades**: 
    - Terminação SSL.
    - Roteamento de requisições para os serviços apropriados (API de Ingestão, Core API, Painel Admin).
    - Rate limiting global.
    - Servir arquivos estáticos do Painel Administrativo.
    - Compressão Gzip.
    - Headers de segurança.

### 3.2. Serviço de Ingestão (`/v1/telemetry/raw`)

- **Tecnologia**: Node.js, Express.
- **Responsabilidades**:
    1. **Autenticação**: Valida o token JWT do usuário.
    2. **Validação**: Valida o payload de dados brutos de telemetria.
    3. **Publicação**: Publica os dados em uma fila do RabbitMQ (`telemetria.raw_data`).
    4. **Resposta Rápida**: Retorna `202 Accepted` imediatamente para o cliente, indicando que os dados foram recebidos para processamento assíncrono.
- **Escalabilidade**: Este serviço pode ser escalado horizontalmente para lidar com um grande volume de requisições de ingestão.

### 3.3. Worker de Processamento

- **Tecnologia**: Node.js.
- **Responsabilidades**:
    1. **Consumo**: Consome mensagens da fila `telemetria.raw_data`.
    2. **Filtragem**: Aplica filtros (ex: Média Móvel) para reduzir ruído nos dados dos sensores.
    3. **Detecção de Eventos**: Utiliza algoritmos e limiares pré-definidos para detectar eventos de direção (frenagem brusca, aceleração, etc.).
    4. **Cálculo de Score**: Calcula o *driving score* da viagem com base nos eventos detectados.
    5. **Enriquecimento**: (Opcional) Realiza geocodificação reversa para obter endereços a partir de coordenadas.
    6. **Persistência**: Salva os dados processados (viagem, eventos, score) no banco de dados PostgreSQL.
- **Escalabilidade**: Múltiplas instâncias do worker podem ser executadas em paralelo para aumentar a vazão de processamento.

### 3.4. Core API (Endpoints de Consulta)

- **Tecnologia**: Node.js, Express.
- **Responsabilidades**:
    - Fornecer endpoints RESTful para o aplicativo mobile e o painel administrativo.
    - `GET /v1/users/me/dashboard`: Retorna dados consolidados para o dashboard do usuário.
    - `GET /v1/trips`: Retorna o histórico de viagens com paginação e filtros.
    - `GET /v1/trips/{id}`: Retorna detalhes completos de uma viagem específica.
    - Implementar caching (com Redis) para endpoints de alta leitura.
- **Escalabilidade**: Pode ser escalado horizontalmente para atender a demanda de consultas.

## 4. Arquitetura do Aplicativo Mobile (Flutter)

- **Padrão**: Clean Architecture + BLoC (Business Logic Component).
- **Camadas**:
    - **Data**: Repositórios e fontes de dados (API, SharedPreferences, Sensores).
    - **Domain**: Entidades e casos de uso (lógica de negócio pura).
    - **Presentation**: Widgets (UI) e BLoCs (gerenciamento de estado).
- **Funcionalidades Chave**:
    - **Detecção Automática de Viagem**: Uma máquina de estados monitora a atividade do usuário e a velocidade para iniciar e parar a gravação de viagens automaticamente.
    - **Coleta de Sensores**: Coleta dados de GPS, acelerômetro e giroscópio em frequências otimizadas para economizar bateria.
    - **Batching e Sincronização**: Os dados são agrupados em lotes e enviados para o backend. Em caso de falha, a sincronização é tentada novamente mais tarde.
    - **Armazenamento Local**: Utiliza Hive para armazenar dados de viagem localmente antes do envio, garantindo que nenhum dado seja perdido.

## 5. Infraestrutura e DevOps

- **Containerização**: Docker e Docker Compose são usados para criar um ambiente de desenvolvimento consistente e para empacotar a aplicação para produção.
- **CI/CD**: Um pipeline de Integração e Entrega Contínua (usando GitHub Actions) é configurado para:
    1. **Testar**: Executar testes unitários e de integração para o backend e o mobile a cada push/pull request.
    2. **Buildar**: Construir as imagens Docker de produção.
    3. **Deploy**: Fazer o deploy automático em ambiente de produção quando há um merge na branch `main`.
- **Monitoramento**: 
    - **Prometheus**: Coleta métricas de todos os componentes do sistema (backend, banco de dados, workers).
    - **Grafana**: Cria dashboards para visualização das métricas coletadas pelo Prometheus.
    - **Alertmanager**: Envia alertas (via Slack, Email) com base em regras pré-definidas (ex: alta taxa de erro, serviço indisponível).
- **Logging**: Logs estruturados (JSON) são gerados por todos os serviços e centralizados (ex: ELK Stack ou similar) para facilitar a busca e análise.

## 6. Segurança

- **Autenticação**: JWT (JSON Web Tokens) é usado para proteger as APIs. Tokens de acesso de curta duração e refresh tokens de longa duração.
- **Criptografia**: 
    - **Em Trânsito**: SSL/TLS é obrigatório para toda a comunicação externa.
    - **Em Repouso**: Dados sensíveis no banco de dados são criptografados.
- **Validação**: Validação rigorosa de todos os dados de entrada (payloads, query params) usando Zod.
- **LGPD**: A arquitetura suporta os princípios da LGPD, incluindo pseudonimização, minimização de dados e direito ao esquecimento.

## 7. Escalabilidade e Resiliência

- **Escalabilidade Horizontal**: A maioria dos componentes (API de Ingestão, Core API, Workers) são *stateless* e podem ser escalados horizontalmente adicionando mais instâncias.
- **Comunicação Assíncrona**: O uso do RabbitMQ desacopla o processo de ingestão do processamento, tornando o sistema mais resiliente a picos de carga e falhas em workers.
- **Health Checks**: Todos os serviços expõem um endpoint `/health` que é usado pelo orquestrador de contêineres para garantir que apenas instâncias saudáveis recebam tráfego.
- **Dead Letter Queues (DLQ)**: Mensagens que falham no processamento repetidamente são movidas para uma DLQ para análise manual, evitando que a fila principal seja bloqueada.

