# Documentação da API - Telemetria Veicular

**Versão:** 1.0
**URL Base (Desenvolvimento):** `http://localhost:3000/v1`
**URL Base (Produção):** `https://api.telemetria.com/v1`

## 1. Autenticação

A API utiliza **JWT (JSON Web Token)** para autenticação. Todas as requisições para endpoints protegidos devem incluir o token no header `Authorization`.

**Formato do Header:**
```
Authorization: Bearer <seu-token-jwt>
```

O token é obtido através do endpoint de login.

---

## 2. Endpoints de Autenticação (`/auth`)

### 2.1. Registrar Novo Usuário

- **Endpoint:** `POST /auth/register`
- **Descrição:** Cria um novo usuário no sistema.
- **Rate Limit:** 5 requisições por hora por IP.

**Corpo da Requisição (`application/json`):**
```json
{
  "email": "usuario@exemplo.com",
  "password": "senhaForte123"
}
```

**Resposta de Sucesso (201 Created):**
```json
{
  "userId": "uuid-gerado-pelo-sistema",
  "email": "usuario@exemplo.com",
  "createdAt": "2025-09-23T10:00:00Z"
}
```

### 2.2. Login do Usuário

- **Endpoint:** `POST /auth/login`
- **Descrição:** Autentica um usuário e retorna um token JWT.
- **Rate Limit:** 5 requisições por 15 minutos por IP.

**Corpo da Requisição (`application/json`):**
```json
{
  "email": "usuario@exemplo.com",
  "password": "senhaForte123"
}
```

**Resposta de Sucesso (200 OK):**
```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "userId": "uuid-do-usuario",
    "email": "usuario@exemplo.com"
  }
}
```

---

## 3. Endpoint de Ingestão de Telemetria (`/telemetry`)

### 3.1. Enviar Dados Brutos de Telemetria

- **Endpoint:** `POST /telemetry/raw`
- **Autenticação:** Requerida (Bearer Token).
- **Descrição:** Recebe um lote de pontos de dados de telemetria de uma viagem. A API responde imediatamente com `202 Accepted` e processa os dados de forma assíncrona.
- **Rate Limit:** 100 requisições por minuto por usuário.

**Corpo da Requisição (`application/json`):**
```json
{
  "trip_id": "uuid-da-viagem-gerado-no-app",
  "points": [
    {
      "timestamp": "2025-09-23T18:30:05Z",
      "lat": -23.5505,
      "lon": -46.6333,
      "speed": 45.5, // km/h
      "accel_x": 0.10, // m/s²
      "accel_y": -0.50,
      "accel_z": 9.80,
      "gyro_x": 0.02, // rad/s
      "gyro_y": 0.01,
      "gyro_z": -0.03
    }
    // ... mais pontos
  ]
}
```

**Resposta de Sucesso (202 Accepted):**
```json
{
  "message": "Dados recebidos para processamento",
  "tripId": "uuid-da-viagem-gerado-no-app",
  "pointsReceived": 1
}
```

---

## 4. Endpoints de Consulta de Dados (`/users`, `/trips`)

### 4.1. Obter Dashboard do Usuário

- **Endpoint:** `GET /users/me/dashboard`
- **Autenticação:** Requerida.
- **Descrição:** Retorna um resumo completo dos dados do usuário autenticado para exibição no dashboard.

**Resposta de Sucesso (200 OK):**
```json
{
  "user": {
    "userId": "uuid-user-123",
    "name": "Nome do Usuário"
  },
  "overallScore": 88,
  "feedbackMessage": "Excelente motorista! Continue assim.",
  "stats": {
    "totalDistanceKm": 1250.5,
    "totalTrips": 42,
    "totalEvents": 15,
    "averageScore": 88
  },
  "recentTrips": [
    {
      "tripId": "uuid-trip-abc",
      "startTime": "2025-09-23T14:30:00Z",
      "startAddress": "Rua A, 123 - São Paulo, SP",
      "endAddress": "Av. B, 456 - São Paulo, SP",
      "distanceKm": 12.5,
      "durationMinutes": 25,
      "score": 95
    }
  ]
}
```

### 4.2. Obter Histórico de Viagens

- **Endpoint:** `GET /trips`
- **Autenticação:** Requerida.
- **Descrição:** Retorna uma lista paginada das viagens do usuário, com suporte a filtros.

**Query Parameters:**
| Parâmetro | Tipo | Descrição | Default |
|---|---|---|---|
| `page` | integer | Número da página | 1 |
| `pageSize` | integer | Itens por página (máx: 50) | 20 |
| `startDate` | string | Data de início (ISO 8601) | - |
| `endDate` | string | Data de fim (ISO 8601) | - |
| `minScore` | integer | Score mínimo da viagem | - |
| `maxScore` | integer | Score máximo da viagem | - |

**Resposta de Sucesso (200 OK):**
```json
{
  "pagination": {
    "currentPage": 1,
    "totalPages": 5,
    "totalItems": 98,
    "pageSize": 20
  },
  "trips": [
    {
      "tripId": "uuid-trip-456",
      "startTime": "2025-09-23T08:30:00Z",
      "endTime": "2025-09-23T09:15:00Z",
      "distanceKm": 18.2,
      "durationMinutes": 45,
      "score": 82,
      "eventsCount": 3,
      "startAddress": "Casa - Vila Madalena",
      "endAddress": "Trabalho - Faria Lima"
    }
  ]
}
```

### 4.3. Obter Detalhes da Viagem

- **Endpoint:** `GET /trips/{tripId}`
- **Autenticação:** Requerida.
- **Descrição:** Retorna todos os detalhes de uma viagem específica, incluindo o trajeto no mapa e a lista de eventos.

**Resposta de Sucesso (200 OK):**
```json
{
  "tripId": "uuid-trip-789",
  "startTime": "2025-09-23T18:00:00Z",
  "endTime": "2025-09-23T18:35:00Z",
  "durationMinutes": 35,
  "distanceKm": 15.8,
  "score": 78,
  "startAddress": "Av. Paulista, 1000 - São Paulo, SP",
  "endAddress": "Rua Augusta, 500 - São Paulo, SP",
  "feedback": {
    "message": "Boa viagem! Detectamos 2 frenagens bruscas.",
    "tips": [
      "Mantenha distância segura do veículo da frente",
      "Antecipe as frenadas observando o trânsito à frente"
    ]
  },
  "map": {
    "pathTrace": {
      "type": "LineString",
      "coordinates": [
        [-46.6566, -23.5614],
        [-46.6567, -23.5615]
        // ... array de coordenadas [lon, lat]
      ]
    }
  },
  "events": [
    {
      "eventId": "uuid-event-123",
      "type": "HARSH_BRAKING",
      "timestamp": "2025-09-23T18:12:30Z",
      "magnitude": -4.2,
      "location": {
        "lat": -23.5580,
        "lon": -46.6590
      },
      "metadata": {
        "address": "Av. Paulista, altura do 1200"
      }
    }
  ]
}
```

---

## 5. Endpoints de Conformidade LGPD (`/users`)

### 5.1. Exportar Dados do Usuário

- **Endpoint:** `GET /users/me/data-export`
- **Autenticação:** Requerida.
- **Descrição:** Inicia um processo de exportação de todos os dados associados ao usuário autenticado, em formato JSON.
- **Rate Limit:** 3 requisições por hora por usuário.

**Resposta de Sucesso (200 OK):**
```json
{
  "requestId": "uuid-da-requisicao",
  "message": "Seus dados estão sendo preparados. Você receberá um link para download em breve."
}
```
*Nota: A implementação pode variar, podendo retornar os dados diretamente ou enviar um link por email.*

### 5.2. Excluir Dados do Usuário

- **Endpoint:** `DELETE /users/me/data`
- **Autenticação:** Requerida.
- **Descrição:** Inicia um processo de exclusão irreversível de todos os dados associados ao usuário autenticado.

**Resposta de Sucesso (202 Accepted):**
```json
{
  "message": "Sua solicitação de exclusão de dados foi recebida e será processada."
}
```

### 5.3. Gerenciar Consentimento

- **Endpoint:** `GET /users/me/consent`
- **Autenticação:** Requerida.
- **Descrição:** Retorna o status atual do consentimento do usuário para o tratamento de dados.

**Resposta de Sucesso (200 OK):**
```json
{
  "dataProcessing": true,
  "locationTracking": true,
  "analytics": false,
  "lastUpdated": "2025-01-15T11:00:00Z"
}
```

- **Endpoint:** `PUT /users/me/consent`
- **Autenticação:** Requerida.
- **Descrição:** Atualiza as preferências de consentimento do usuário.

**Corpo da Requisição (`application/json`):**
```json
{
  "dataProcessing": true,
  "locationTracking": true,
  "analytics": true
}
```

**Resposta de Sucesso (200 OK):**
```json
{
  "success": true,
  "message": "Suas preferências de consentimento foram atualizadas."
}
```

---

## 6. Códigos de Erro Comuns

| Código | Status | Descrição |
|---|---|---|
| `MISSING_TOKEN` | 401 | O token de autenticação não foi fornecido. |
| `INVALID_TOKEN` | 401 | O token fornecido é inválido, malformado ou expirado. |
| `USER_NOT_FOUND` | 401 | O usuário associado ao token não existe mais. |
| `FORBIDDEN` | 403 | O usuário não tem permissão para acessar o recurso. |
| `NOT_FOUND` | 404 | O recurso solicitado (ex: viagem) não foi encontrado. |
| `VALIDATION_ERROR` | 400 | Os dados fornecidos na requisição são inválidos. |
| `RATE_LIMIT_EXCEEDED` | 429 | O número de requisições excedeu o limite permitido. |
| `INTERNAL_ERROR` | 500 | Ocorreu um erro inesperado no servidor. |
| `DATABASE_ERROR` | 500 | Ocorreu um erro ao acessar o banco de dados. |
| `QUEUE_ERROR` | 503 | Não foi possível conectar à fila de mensagens. |

