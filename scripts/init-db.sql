-- ==============================================
-- SCRIPT DE INICIALIZAÇÃO DO BANCO DE DADOS
-- Sistema de Telemetria Veicular - MVP CMT
-- ==============================================

-- Configurar encoding e locale
SET client_encoding = 'UTF8';
SET timezone = 'America/Sao_Paulo';

-- Criar banco de dados se não existir
SELECT 'CREATE DATABASE telemetria_dev'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'telemetria_dev');

-- Conectar ao banco telemetria_dev
\c telemetria_dev;

-- ==============================================
-- CONFIGURAÇÕES INICIAIS
-- ==============================================

-- Configurar parâmetros de performance
ALTER SYSTEM SET shared_preload_libraries = 'pg_stat_statements';
ALTER SYSTEM SET max_connections = 200;
ALTER SYSTEM SET shared_buffers = '256MB';
ALTER SYSTEM SET effective_cache_size = '1GB';
ALTER SYSTEM SET maintenance_work_mem = '64MB';
ALTER SYSTEM SET checkpoint_completion_target = 0.9;
ALTER SYSTEM SET wal_buffers = '16MB';
ALTER SYSTEM SET default_statistics_target = 100;

-- Configurar logging
ALTER SYSTEM SET log_destination = 'stderr';
ALTER SYSTEM SET logging_collector = on;
ALTER SYSTEM SET log_directory = 'pg_log';
ALTER SYSTEM SET log_filename = 'postgresql-%Y-%m-%d_%H%M%S.log';
ALTER SYSTEM SET log_statement = 'mod';
ALTER SYSTEM SET log_min_duration_statement = 1000;

-- ==============================================
-- USUÁRIOS E PERMISSÕES
-- ==============================================

-- Criar usuário para aplicação (se não existir)
DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'telemetria_app') THEN
        CREATE ROLE telemetria_app WITH LOGIN PASSWORD 'telemetria_app_password';
    END IF;
END
$$;

-- Criar usuário para leitura (relatórios)
DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'telemetria_readonly') THEN
        CREATE ROLE telemetria_readonly WITH LOGIN PASSWORD 'telemetria_readonly_password';
    END IF;
END
$$;

-- Conceder permissões ao usuário da aplicação
GRANT CONNECT ON DATABASE telemetria_dev TO telemetria_app;
GRANT USAGE ON SCHEMA public TO telemetria_app;
GRANT CREATE ON SCHEMA public TO telemetria_app;

-- Conceder permissões de leitura
GRANT CONNECT ON DATABASE telemetria_dev TO telemetria_readonly;
GRANT USAGE ON SCHEMA public TO telemetria_readonly;

-- ==============================================
-- CONFIGURAÇÕES DE AUDITORIA (LGPD)
-- ==============================================

-- Configurar auditoria básica
CREATE OR REPLACE FUNCTION audit_trigger_function()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        INSERT INTO audit_log (
            user_id, action, table_name, record_id, 
            old_values, executed_at
        ) VALUES (
            OLD.user_id, 'DELETE', TG_TABLE_NAME, OLD.user_id::text,
            row_to_json(OLD), NOW()
        );
        RETURN OLD;
    ELSIF TG_OP = 'UPDATE' THEN
        INSERT INTO audit_log (
            user_id, action, table_name, record_id,
            old_values, new_values, executed_at
        ) VALUES (
            NEW.user_id, 'UPDATE', TG_TABLE_NAME, NEW.user_id::text,
            row_to_json(OLD), row_to_json(NEW), NOW()
        );
        RETURN NEW;
    ELSIF TG_OP = 'INSERT' THEN
        INSERT INTO audit_log (
            user_id, action, table_name, record_id,
            new_values, executed_at
        ) VALUES (
            NEW.user_id, 'INSERT', TG_TABLE_NAME, NEW.user_id::text,
            row_to_json(NEW), NOW()
        );
        RETURN NEW;
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- ==============================================
-- FUNÇÕES UTILITÁRIAS
-- ==============================================

-- Função para limpeza automática de dados antigos
CREATE OR REPLACE FUNCTION cleanup_old_data()
RETURNS TABLE(
    anonymized_trips INTEGER,
    deleted_raw_data INTEGER,
    deleted_audit_logs INTEGER
) AS $$
DECLARE
    retention_months INTEGER := COALESCE(current_setting('app.data_retention_months', true)::INTEGER, 12);
    raw_retention_months INTEGER := COALESCE(current_setting('app.raw_data_retention_months', true)::INTEGER, 6);
    audit_retention_months INTEGER := COALESCE(current_setting('app.audit_retention_months', true)::INTEGER, 24);
    anonymized_count INTEGER;
    deleted_raw_count INTEGER;
    deleted_audit_count INTEGER;
BEGIN
    -- Anonymizar endereços de viagens antigas
    UPDATE trips 
    SET 
        start_address = 'Endereço removido por retenção',
        end_address = 'Endereço removido por retenção',
        updated_at = NOW()
    WHERE 
        created_at < NOW() - INTERVAL '1 month' * retention_months
        AND (start_address IS NOT NULL OR end_address IS NOT NULL)
        AND start_address != 'Endereço removido por retenção';
    
    GET DIAGNOSTICS anonymized_count = ROW_COUNT;
    
    -- Remover dados brutos antigos
    DELETE FROM telemetry_raw 
    WHERE received_at < NOW() - INTERVAL '1 month' * raw_retention_months;
    
    GET DIAGNOSTICS deleted_raw_count = ROW_COUNT;
    
    -- Remover logs de auditoria antigos (manter por mais tempo)
    DELETE FROM audit_log 
    WHERE executed_at < NOW() - INTERVAL '1 month' * audit_retention_months;
    
    GET DIAGNOSTICS deleted_audit_count = ROW_COUNT;
    
    -- Retornar estatísticas
    anonymized_trips := anonymized_count;
    deleted_raw_data := deleted_raw_count;
    deleted_audit_logs := deleted_audit_count;
    
    RETURN NEXT;
END;
$$ LANGUAGE plpgsql;

-- Função para calcular estatísticas de usuário
CREATE OR REPLACE FUNCTION calculate_user_stats(user_uuid UUID)
RETURNS TABLE(
    total_trips INTEGER,
    total_distance_km NUMERIC,
    total_events INTEGER,
    average_score NUMERIC,
    last_trip_date TIMESTAMPTZ
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        COUNT(t.trip_id)::INTEGER as total_trips,
        COALESCE(SUM(t.distance_km), 0) as total_distance_km,
        COUNT(e.event_id)::INTEGER as total_events,
        COALESCE(AVG(s.score_value), 0) as average_score,
        MAX(t.start_ts) as last_trip_date
    FROM trips t
    LEFT JOIN events e ON t.trip_id = e.trip_id
    LEFT JOIN scores s ON t.trip_id = s.trip_id
    WHERE t.user_id = user_uuid AND t.status = 'COMPLETED';
END;
$$ LANGUAGE plpgsql;

-- ==============================================
-- CONFIGURAÇÕES DE APLICAÇÃO
-- ==============================================

-- Inserir configurações padrão do sistema
INSERT INTO system_config (key, value, description) VALUES
('event_thresholds', '{
    "harsh_braking": -3.0,
    "harsh_acceleration": 3.0,
    "sharp_turn": 3.0,
    "speeding": 80,
    "phone_distraction_min_speed": 15
}', 'Limiares para detecção de eventos de direção'),

('score_config', '{
    "base_score": 100,
    "penalties": {
        "harsh_braking": {"points": -5, "max_total": -30},
        "harsh_acceleration": {"points": -3, "max_total": -18},
        "sharp_turn": {"points": -3, "max_total": -18},
        "speeding": {"points": -1, "interval": 30, "max_total": -20},
        "phone_distraction": {"points": -2, "interval": 10, "max_total": -20}
    },
    "bonus": {
        "clean_long_trip": 5
    }
}', 'Configuração do sistema de pontuação'),

('data_retention', '{
    "trip_data_months": 12,
    "raw_data_months": 6,
    "audit_logs_months": 24
}', 'Política de retenção de dados (LGPD)')

ON CONFLICT (key) DO NOTHING;

-- ==============================================
-- ÍNDICES ADICIONAIS PARA PERFORMANCE
-- ==============================================

-- Índices compostos para consultas frequentes
CREATE INDEX IF NOT EXISTS idx_trips_user_status_date 
ON trips(user_id, status, start_ts DESC);

CREATE INDEX IF NOT EXISTS idx_events_trip_type_ts 
ON events(trip_id, event_type, ts);

CREATE INDEX IF NOT EXISTS idx_scores_user_calculated 
ON scores(user_id, calculated_at DESC);

-- Índices para auditoria
CREATE INDEX IF NOT EXISTS idx_audit_user_action_date 
ON audit_log(user_id, action, executed_at DESC);

-- ==============================================
-- VIEWS PARA RELATÓRIOS
-- ==============================================

-- View para estatísticas gerais do sistema
CREATE OR REPLACE VIEW system_stats AS
SELECT 
    (SELECT COUNT(*) FROM users) as total_users,
    (SELECT COUNT(*) FROM trips WHERE status = 'COMPLETED') as completed_trips,
    (SELECT COUNT(*) FROM trips WHERE status = 'PROCESSING') as processing_trips,
    (SELECT COUNT(*) FROM events) as total_events,
    (SELECT AVG(score_value) FROM scores) as average_score,
    (SELECT COUNT(*) FROM trips WHERE start_ts >= CURRENT_DATE) as trips_today;

-- View para ranking de usuários (sem dados pessoais)
CREATE OR REPLACE VIEW user_rankings AS
SELECT 
    u.user_id,
    COUNT(t.trip_id) as trip_count,
    COALESCE(SUM(t.distance_km), 0) as total_distance,
    COALESCE(AVG(s.score_value), 0) as avg_score,
    COUNT(e.event_id) as event_count
FROM users u
LEFT JOIN trips t ON u.user_id = t.user_id AND t.status = 'COMPLETED'
LEFT JOIN scores s ON t.trip_id = s.trip_id
LEFT JOIN events e ON t.trip_id = e.trip_id
GROUP BY u.user_id
ORDER BY avg_score DESC, total_distance DESC;

-- ==============================================
-- TRIGGERS DE AUDITORIA
-- ==============================================

-- Nota: Os triggers serão criados após as tabelas serem criadas pelo Prisma

-- ==============================================
-- FINALIZAÇÃO
-- ==============================================

-- Recarregar configurações
SELECT pg_reload_conf();

-- Log de inicialização
DO $$
BEGIN
    RAISE NOTICE 'Database initialization completed successfully';
    RAISE NOTICE 'Timestamp: %', NOW();
    RAISE NOTICE 'Database: telemetria_dev';
END $$;
