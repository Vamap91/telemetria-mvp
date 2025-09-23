# Sistema de Telemetria Veicular - MVP CMT

**Versão:** 1.0  
**Data:** 23 de setembro de 2025  
**Status:** MVP em Desenvolvimento

## Visão Geral

Sistema de telemetria veicular baseado no modelo CMT (Continuous Monitoring of Telematics) que coleta dados de sensores do smartphone, detecta eventos de direção perigosos, calcula um driving score e fornece feedback ao motorista em conformidade com a LGPD.

## Arquitetura

```
[App Mobile] → [API Gateway] → [Ingestão] → [RabbitMQ] → [Worker] → [PostgreSQL]
                    ↓
            [Core API] ← [Painel Admin]
```

## Componentes

- **Backend** (`/backend`): APIs Node.js/TypeScript com Express
- **Mobile** (`/mobile`): Aplicativo Flutter para coleta de dados
- **Admin Panel** (`/admin-panel`): Interface web React para gestão
- **Infraestrutura** (`/docker-compose.yml`): Containerização completa

## Stack Tecnológico

### Backend
- **Runtime**: Node.js 18+
- **Linguagem**: TypeScript
- **Framework**: Express.js
- **ORM**: Prisma
- **Banco**: PostgreSQL 14+
- **Message Broker**: RabbitMQ
- **Cache**: Redis

### Mobile
- **Framework**: Flutter 3.16+
- **Arquitetura**: Clean Architecture + BLoC
- **Sensores**: GPS, Acelerômetro, Giroscópio
- **Mapas**: Google Maps

### Admin Panel
- **Framework**: React 18+ com TypeScript
- **UI**: Material-UI (MUI)
- **State**: Redux Toolkit
- **Charts**: Recharts

## Início Rápido

### Pré-requisitos
- Docker e Docker Compose
- Node.js 18+
- Flutter 3.16+

### Instalação

1. **Clone o repositório**
```bash
git clone <repository-url>
cd telemetria-mvp
```

2. **Configure as variáveis de ambiente**
```bash
cp .env.example .env
# Edite o arquivo .env com suas configurações
```

3. **Inicie os serviços**
```bash
docker-compose up -d
```

4. **Execute as migrações**
```bash
cd backend
npm run migrate
```

5. **Acesse as aplicações**
- Backend API: http://localhost:3000
- Admin Panel: http://localhost:3001
- RabbitMQ Management: http://localhost:15672

## Desenvolvimento

### Backend
```bash
cd backend
npm install
npm run dev
```

### Admin Panel
```bash
cd admin-panel
npm install
npm start
```

### Mobile
```bash
cd mobile
flutter pub get
flutter run
```

## Funcionalidades Principais

### Detecção de Eventos
- **Frenagem Brusca**: Limiar -3.0 m/s²
- **Aceleração Brusca**: Limiar +3.0 m/s²
- **Curva Fechada**: Limiar ±3.0 m/s²
- **Excesso de Velocidade**: >80 km/h (urbano)
- **Uso do Celular**: Detecção por toque na tela

### Cálculo de Score
- **Score Base**: 100 pontos
- **Penalidades**: Por tipo de evento
- **Bônus**: Viagens longas sem eventos
- **Média Ponderada**: Por quilometragem

### Conformidade LGPD
- Consentimento explícito
- Pseudonimização de dados
- Auditoria completa
- Exportação de dados
- Exclusão sob demanda

## API Endpoints

### Autenticação
- `POST /v1/auth/login` - Login do usuário
- `POST /v1/auth/register` - Registro de usuário

### Telemetria
- `POST /v1/telemetry/raw` - Ingestão de dados
- `GET /v1/users/me/dashboard` - Dashboard do usuário
- `GET /v1/trips` - Histórico de viagens
- `GET /v1/trips/{id}` - Detalhes da viagem

### LGPD
- `GET /v1/users/me/data-export` - Exportar dados
- `DELETE /v1/users/me/data` - Excluir dados
- `GET /v1/users/me/consent` - Status do consentimento

## Monitoramento

### Métricas
- Taxa de detecção de viagem: >95%
- Precisão de eventos: F1 Score >85%
- Consumo de bateria: <5% por hora
- Latência de processamento: <30s
- Uptime da API: 99.9%

### Logs
- Logs estruturados em JSON
- Níveis: error, warn, info, debug
- Rotação automática
- Integração com ELK Stack

## Testes

### Backend
```bash
cd backend
npm test                # Testes unitários
npm run test:integration # Testes de integração
npm run test:coverage   # Coverage report
```

### Mobile
```bash
cd mobile
flutter test            # Testes unitários
flutter test integration_test/ # Testes de integração
```

## Deploy

### Desenvolvimento
```bash
docker-compose up -d
```

### Produção
```bash
docker-compose -f docker-compose.prod.yml up -d
```

## Estrutura do Projeto

```
telemetria-mvp/
├── README.md
├── docker-compose.yml
├── docker-compose.prod.yml
├── .env.example
├── .gitignore
├── docs/                    # Documentação
├── scripts/                 # Scripts de deploy e backup
├── backend/                 # API Node.js/TypeScript
│   ├── src/
│   ├── tests/
│   ├── prisma/
│   └── package.json
├── mobile/                  # App Flutter
│   ├── lib/
│   ├── test/
│   └── pubspec.yaml
├── admin-panel/             # Interface React
│   ├── src/
│   ├── public/
│   └── package.json
└── monitoring/              # Observabilidade
    ├── prometheus/
    ├── grafana/
    └── elk/
```

## Roadmap

### MVP (8 semanas)
- [x] Especificação técnica
- [ ] Backend com APIs básicas
- [ ] App mobile com coleta de sensores
- [ ] Algoritmos de detecção
- [ ] Painel administrativo
- [ ] Conformidade LGPD
- [ ] Deploy em produção

### Pós-MVP
- Detecção de quase-acidentes
- Machine learning personalizado
- Gamificação avançada
- Integração com seguradoras

## Contribuição

1. Fork o projeto
2. Crie uma branch para sua feature
3. Commit suas mudanças
4. Push para a branch
5. Abra um Pull Request

## Licença

Este projeto está sob a licença MIT. Veja o arquivo [LICENSE](LICENSE) para mais detalhes.

## Suporte

Para dúvidas e suporte:
- Documentação: `/docs`
- Issues: GitHub Issues
- Email: suporte@telemetria.com

---

**Desenvolvido com ❤️ pela equipe Telemetria**
