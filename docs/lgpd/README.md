# Guia de Conformidade com a LGPD - Telemetria Veicular

**Versão:** 1.0  
**Data:** 23 de setembro de 2025

## 1. Introdução

Este documento descreve as medidas técnicas e organizacionais implementadas no Sistema de Telemetria Veicular para garantir a conformidade com a **Lei Geral de Proteção de Dados (LGPD - Lei nº 13.709/2018)**.

Nosso compromisso é proteger a privacidade e os dados pessoais de nossos usuários, seguindo os princípios da lei, como finalidade, adequação, necessidade, livre acesso, qualidade dos dados, transparência, segurança, prevenção, não discriminação e responsabilização.

## 2. Princípios da LGPD e Nossa Implementação

| Princípio | Como Implementamos |
|---|---|
| **Consentimento** | **Onboarding Explícito:** O usuário passa por um fluxo de onboarding claro, onde explicamos quais dados são coletados e para qual finalidade. O consentimento é obtido através de um checkbox obrigatório e granular, com link para a Política de Privacidade. |
| **Finalidade** | **Coleta Mínima e Específica:** Coletamos apenas os dados estritamente necessários para a funcionalidade principal: análise do comportamento de direção e cálculo do score. A finalidade é claramente informada ao usuário. |
| **Pseudonimização** | **UUIDs e Separação de Dados:** Os usuários são identificados no sistema por um UUID (Universally Unique Identifier), não por informações pessoais. Dados de identificação (como email) são armazenados em tabelas separadas e não são diretamente ligados aos dados de telemetria. |
| **Minimização de Dados** | **Coleta Contextual:** A coleta de dados de alta frequência (GPS, sensores) ocorre apenas durante uma viagem ativa. Fora de uma viagem, o monitoramento é de baixa frequência, apenas para detectar o início de um novo deslocamento. |
| **Livre Acesso** | **Portal do Usuário:** A API fornece endpoints para que o usuário possa, a qualquer momento, solicitar a exportação completa de seus dados em um formato estruturado (JSON). |
| **Direito à Exclusão** | **Exclusão Sob Demanda:** O usuário pode solicitar a exclusão completa e irreversível de todos os seus dados através de um endpoint na API (`DELETE /users/me/data`). O processo é registrado para fins de auditoria. |
| **Segurança e Prevenção** | **Criptografia e Controles de Acesso:** Utilizamos criptografia em trânsito (TLS) e em repouso. O acesso ao banco de dados é restrito e as senhas são armazenadas com hash seguro (bcrypt). |
| **Transparência** | **Documentação Clara:** A Política de Privacidade e este documento detalham de forma transparente como os dados são tratados. O usuário pode consultar seu status de consentimento a qualquer momento. |
| **Responsabilização** | **Auditoria e Logs:** Todas as operações sensíveis (login, exportação, exclusão, alteração de consentimento) são registradas em logs de auditoria imutáveis, permitindo a prestação de contas. |

## 3. Implementação Técnica da Conformidade

### 3.1. Gestão de Consentimento

- **Fluxo de Onboarding:** O aplicativo mobile guia o novo usuário por telas que explicam o uso dos dados e solicitam permissões de forma granular (localização, atividade física, etc.).
- **Registro do Consentimento:** A data, hora, endereço IP e a versão da política aceita são armazenados na tabela `consent` quando o usuário dá o seu aceite.
- **API de Consentimento:**
    - `GET /users/me/consent`: Permite ao usuário visualizar suas permissões atuais.
    - `PUT /users/me/consent`: Permite ao usuário alterar (conceder ou revogar) seu consentimento a qualquer momento.

### 3.2. Pseudonimização e Anonimização

- **Identificadores:** A chave primária para identificar um usuário nos dados de telemetria é o `user_id` (UUID).
- **Separação de Dados:** A relação entre o `user_id` e os dados pessoais (como email, que é usado apenas para login) é mantida em uma tabela de acesso restrito.
- **Anonimização por Retenção:** Um job automatizado (`cleanup_old_data`) anonimiza dados de viagens antigas (ex: remove endereços de início e fim) após o período de retenção definido, mantendo os dados estatísticos.

### 3.3. Direitos do Titular

- **Direito de Acesso e Exportação:**
    - **Endpoint:** `GET /users/me/data-export`
    - **Funcionalidade:** Gera um arquivo JSON contendo todos os dados do usuário: perfil, viagens, eventos, scores e logs de consentimento.
    - **Segurança:** A operação é registrada nos logs de auditoria e possui um rate limit para prevenir abusos.

- **Direito à Exclusão (Direito ao Esquecimento):**
    - **Endpoint:** `DELETE /users/me/data`
    - **Funcionalidade:** Dispara um processo assíncrono que remove todos os dados do usuário de todas as tabelas do banco de dados.
    - **Processo:** A exclusão é feita em cascata para garantir a integridade referencial e a remoção completa. A solicitação e a conclusão da exclusão são auditadas.

### 3.4. Segurança e Auditoria

- **Auditoria com `pgaudit`:** A extensão `pgaudit` do PostgreSQL é configurada para registrar todas as operações de DDL (Data Definition Language) e DML (Data Manipulation Language) nas tabelas sensíveis.
- **Logs de Auditoria da Aplicação:** A tabela `audit_log` armazena um registro detalhado de eventos de segurança e LGPD, como:
    - Tentativas de login (sucesso e falha).
    - Solicitações de exportação e exclusão de dados.
    - Alterações de consentimento.
    - Acessos a dados por administradores.
- **Política de Retenção de Logs:** Logs de auditoria são mantidos por um período estendido (ex: 24 meses) para cumprir requisitos legais e de segurança.

### 3.5. Política de Retenção de Dados

O sistema implementa uma política de retenção configurável, gerenciada por um job agendado.

- **Dados Brutos de Telemetria (`telemetry_raw`):** Retidos por um período curto (ex: 6 meses), pois servem principalmente para depuração e reprocessamento.
- **Dados de Viagens (`trips`, `events`, `scores`):** Retidos por um período mais longo (ex: 12 meses). Após esse período, os dados são anonimizados.
- **Logs de Auditoria (`audit_log`):** Retidos pelo maior período (ex: 24 meses) para fins de conformidade.

**Função no Banco:** `cleanup_old_data()`

## 4. Papéis e Responsabilidades

- **Controlador de Dados:** A empresa que opera o serviço de telemetria.
- **Operador de Dados:** A infraestrutura de nuvem (ex: AWS, GCP) e, em um sentido mais amplo, a equipe de desenvolvimento que mantém o sistema.
- **Encarregado de Proteção de Dados (DPO):** Um contato deve ser designado para ser o ponto de comunicação entre o controlador, os titulares dos dados e a Autoridade Nacional de Proteção de Dados (ANPD).

## 5. Relatório de Impacto à Proteção de Dados (DPIA)

Um DPIA deve ser conduzido para identificar e mitigar os riscos associados ao tratamento de dados pessoais em larga escala, especialmente considerando a coleta de dados de geolocalização. Este documento serve como base para a análise técnica do DPIA.

## 6. Conclusão

A arquitetura do sistema foi projetada com a privacidade e a conformidade com a LGPD como pilares fundamentais (*Privacy by Design* e *Privacy by Default*). As medidas aqui descritas garantem que os dados dos usuários sejam tratados de forma segura, transparente e em conformidade com a legislação brasileira.

