-- ==============================================
-- EXTENSÕES DO POSTGRESQL
-- Sistema de Telemetria Veicular - MVP CMT
-- ==============================================

-- Conectar como superuser para instalar extensões
\c telemetria_dev postgres;

-- ==============================================
-- EXTENSÕES ESSENCIAIS
-- ==============================================

-- UUID para geração de identificadores únicos
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Funções criptográficas
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Estatísticas de queries (performance)
CREATE EXTENSION IF NOT EXISTS "pg_stat_statements";

-- ==============================================
-- EXTENSÕES PARA LGPD E AUDITORIA
-- ==============================================

-- Auditoria (se disponível)
DO $$
BEGIN
    CREATE EXTENSION IF NOT EXISTS "pgaudit";
    RAISE NOTICE 'pgaudit extension installed successfully';
EXCEPTION
    WHEN OTHERS THEN
        RAISE NOTICE 'pgaudit extension not available, skipping...';
END $$;

-- ==============================================
-- EXTENSÕES GEOESPACIAIS (OPCIONAL)
-- ==============================================

-- PostGIS para dados geoespaciais avançados (opcional no MVP)
DO $$
BEGIN
    CREATE EXTENSION IF NOT EXISTS "postgis";
    RAISE NOTICE 'PostGIS extension installed successfully';
EXCEPTION
    WHEN OTHERS THEN
        RAISE NOTICE 'PostGIS extension not available, skipping...';
END $$;

-- ==============================================
-- EXTENSÕES DE PERFORMANCE
-- ==============================================

-- Índices BTREE-GIN para consultas complexas
CREATE EXTENSION IF NOT EXISTS "btree_gin";

-- Índices BTREE-GIST
CREATE EXTENSION IF NOT EXISTS "btree_gist";

-- ==============================================
-- EXTENSÕES DE TEXTO E BUSCA
-- ==============================================

-- Busca full-text em português
CREATE EXTENSION IF NOT EXISTS "unaccent";

-- Trigram para busca aproximada
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- ==============================================
-- CONFIGURAÇÕES DE AUDITORIA PGAUDIT
-- ==============================================

-- Configurar pgaudit se estiver disponível
DO $$
BEGIN
    -- Verificar se pgaudit está instalado
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pgaudit') THEN
        -- Configurar auditoria para operações de escrita e DDL
        PERFORM set_config('pgaudit.log', 'write,ddl', false);
        PERFORM set_config('pgaudit.log_catalog', 'off', false);
        PERFORM set_config('pgaudit.log_parameter', 'on', false);
        PERFORM set_config('pgaudit.log_statement_once', 'on', false);
        
        RAISE NOTICE 'pgaudit configured successfully';
    ELSE
        RAISE NOTICE 'pgaudit not available, using custom audit triggers';
    END IF;
END $$;

-- ==============================================
-- CONFIGURAÇÕES DE PERFORMANCE
-- ==============================================

-- Configurar pg_stat_statements
ALTER SYSTEM SET pg_stat_statements.max = 10000;
ALTER SYSTEM SET pg_stat_statements.track = 'all';
ALTER SYSTEM SET pg_stat_statements.track_utility = 'on';

-- ==============================================
-- FUNÇÕES CUSTOMIZADAS USANDO EXTENSÕES
-- ==============================================

-- Função para gerar hash seguro (usando pgcrypto)
CREATE OR REPLACE FUNCTION generate_secure_hash(input_text TEXT)
RETURNS TEXT AS $$
BEGIN
    RETURN encode(digest(input_text, 'sha256'), 'hex');
END;
$$ LANGUAGE plpgsql;

-- Função para criptografar dados sensíveis
CREATE OR REPLACE FUNCTION encrypt_sensitive_data(data TEXT, key TEXT)
RETURNS TEXT AS $$
BEGIN
    RETURN encode(pgp_sym_encrypt(data, key), 'base64');
END;
$$ LANGUAGE plpgsql;

-- Função para descriptografar dados sensíveis
CREATE OR REPLACE FUNCTION decrypt_sensitive_data(encrypted_data TEXT, key TEXT)
RETURNS TEXT AS $$
BEGIN
    RETURN pgp_sym_decrypt(decode(encrypted_data, 'base64'), key);
EXCEPTION
    WHEN OTHERS THEN
        RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- Função para busca aproximada de endereços (usando pg_trgm)
CREATE OR REPLACE FUNCTION search_similar_addresses(search_term TEXT, similarity_threshold REAL DEFAULT 0.3)
RETURNS TABLE(
    trip_id UUID,
    address TEXT,
    similarity_score REAL
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        t.trip_id,
        COALESCE(t.start_address, t.end_address) as address,
        GREATEST(
            similarity(search_term, COALESCE(t.start_address, '')),
            similarity(search_term, COALESCE(t.end_address, ''))
        ) as similarity_score
    FROM trips t
    WHERE 
        (t.start_address IS NOT NULL OR t.end_address IS NOT NULL)
        AND (
            similarity(search_term, COALESCE(t.start_address, '')) > similarity_threshold
            OR similarity(search_term, COALESCE(t.end_address, '')) > similarity_threshold
        )
    ORDER BY similarity_score DESC
    LIMIT 100;
END;
$$ LANGUAGE plpgsql;

-- ==============================================
-- ÍNDICES ESPECIALIZADOS
-- ==============================================

-- Índice GIN para busca de texto em endereços
DO $$
BEGIN
    -- Criar índice apenas se as tabelas existirem
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'trips') THEN
        CREATE INDEX IF NOT EXISTS idx_trips_addresses_gin 
        ON trips USING gin(
            (COALESCE(start_address, '') || ' ' || COALESCE(end_address, '')) gin_trgm_ops
        );
        
        RAISE NOTICE 'GIN index for address search created';
    END IF;
EXCEPTION
    WHEN OTHERS THEN
        RAISE NOTICE 'Could not create GIN index, will be created after table creation';
END $$;

-- ==============================================
-- CONFIGURAÇÕES DE LOCALIZAÇÃO
-- ==============================================

-- Configurar locale para português brasileiro
DO $$
BEGIN
    -- Configurar collation para português
    IF NOT EXISTS (SELECT 1 FROM pg_collation WHERE collname = 'pt_BR') THEN
        CREATE COLLATION IF NOT EXISTS pt_BR (
            LOCALE = 'pt_BR.UTF-8'
        );
    END IF;
EXCEPTION
    WHEN OTHERS THEN
        RAISE NOTICE 'Could not create pt_BR collation, using default';
END $$;

-- ==============================================
-- VERIFICAÇÃO DE EXTENSÕES INSTALADAS
-- ==============================================

-- Listar extensões instaladas
DO $$
DECLARE
    ext_record RECORD;
BEGIN
    RAISE NOTICE 'Installed extensions:';
    FOR ext_record IN 
        SELECT extname, extversion 
        FROM pg_extension 
        ORDER BY extname
    LOOP
        RAISE NOTICE '  - %: %', ext_record.extname, ext_record.extversion;
    END LOOP;
END $$;

-- ==============================================
-- FINALIZAÇÃO
-- ==============================================

-- Recarregar configurações
SELECT pg_reload_conf();

RAISE NOTICE 'PostgreSQL extensions setup completed successfully';
RAISE NOTICE 'Timestamp: %', NOW();
