import { Request, Response, NextFunction } from 'express';
import { register, Counter, Histogram, Gauge, collectDefaultMetrics } from 'prom-client';
import { logger } from '@/config/logger';

// Configurar coleta de métricas padrão do Node.js
collectDefaultMetrics({
  register,
  prefix: 'telemetria_',
  gcDurationBuckets: [0.001, 0.01, 0.1, 1, 2, 5]
});

// ==============================================
// MÉTRICAS CUSTOMIZADAS
// ==============================================

// Contador de requisições HTTP
export const httpRequestsTotal = new Counter({
  name: 'telemetria_http_requests_total',
  help: 'Total number of HTTP requests',
  labelNames: ['method', 'route', 'status_code', 'user_type'],
  registers: [register]
});

// Histograma de duração das requisições
export const httpRequestDuration = new Histogram({
  name: 'telemetria_http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.1, 0.3, 0.5, 0.7, 1, 3, 5, 7, 10],
  registers: [register]
});

// Contador de viagens processadas
export const tripsProcessed = new Counter({
  name: 'telemetria_trips_processed_total',
  help: 'Total number of trips processed',
  labelNames: ['status', 'user_id'],
  registers: [register]
});

// Histograma de tempo de processamento de viagens
export const tripProcessingDuration = new Histogram({
  name: 'telemetria_trip_processing_duration_seconds',
  help: 'Trip processing duration in seconds',
  labelNames: ['status'],
  buckets: [1, 5, 10, 30, 60, 120, 300],
  registers: [register]
});

// Contador de eventos detectados
export const eventsDetected = new Counter({
  name: 'telemetria_events_detected_total',
  help: 'Total number of driving events detected',
  labelNames: ['event_type', 'user_id'],
  registers: [register]
});

// Gauge de usuários ativos
export const activeUsers = new Gauge({
  name: 'telemetria_active_users_total',
  help: 'Number of active users',
  registers: [register]
});

// Gauge de conexões de banco de dados
export const databaseConnections = new Gauge({
  name: 'telemetria_database_connections_active',
  help: 'Number of active database connections',
  registers: [register]
});

// Contador de erros por tipo
export const errorsTotal = new Counter({
  name: 'telemetria_errors_total',
  help: 'Total number of errors by type',
  labelNames: ['error_type', 'error_code', 'route'],
  registers: [register]
});

// Histograma de tamanho de payload de telemetria
export const telemetryPayloadSize = new Histogram({
  name: 'telemetria_payload_size_bytes',
  help: 'Size of telemetry payloads in bytes',
  labelNames: ['user_id'],
  buckets: [1024, 5120, 10240, 51200, 102400, 512000, 1048576], // 1KB to 1MB
  registers: [register]
});

// Gauge de fila de mensagens
export const queueSize = new Gauge({
  name: 'telemetria_queue_size',
  help: 'Number of messages in processing queue',
  labelNames: ['queue_name'],
  registers: [register]
});

// Contador de operações LGPD
export const lgpdOperations = new Counter({
  name: 'telemetria_lgpd_operations_total',
  help: 'Total number of LGPD operations',
  labelNames: ['operation_type', 'user_id'],
  registers: [register]
});

// ==============================================
// MIDDLEWARE DE MÉTRICAS
// ==============================================

/**
 * Middleware principal para coleta de métricas HTTP
 */
export const metricsMiddleware = (req: Request, res: Response, next: NextFunction): void => {
  const startTime = Date.now();
  
  // Interceptar o final da resposta
  const originalSend = res.send;
  const originalJson = res.json;
  
  const recordMetrics = () => {
    const duration = (Date.now() - startTime) / 1000;
    const route = getRoutePattern(req.path);
    const userType = getUserType(req);
    
    // Incrementar contador de requisições
    httpRequestsTotal
      .labels(req.method, route, res.statusCode.toString(), userType)
      .inc();
    
    // Registrar duração da requisição
    httpRequestDuration
      .labels(req.method, route, res.statusCode.toString())
      .observe(duration);
    
    // Registrar erros se status >= 400
    if (res.statusCode >= 400) {
      const errorType = getErrorType(res.statusCode);
      const errorCode = getErrorCode(res);
      
      errorsTotal
        .labels(errorType, errorCode, route)
        .inc();
    }
    
    // Log de métricas para requisições lentas
    if (duration > 5) {
      logger.warn('Slow request metric', {
        method: req.method,
        route,
        duration: `${duration}s`,
        statusCode: res.statusCode,
        userId: req.user?.id
      });
    }
  };

  res.send = function(data) {
    recordMetrics();
    return originalSend.call(this, data);
  };

  res.json = function(data) {
    recordMetrics();
    return originalJson.call(this, data);
  };

  next();
};

/**
 * Middleware específico para métricas de telemetria
 */
export const telemetryMetricsMiddleware = (req: Request, res: Response, next: NextFunction): void => {
  if (req.path.includes('/telemetry/raw') && req.method === 'POST') {
    const payloadSize = Buffer.byteLength(JSON.stringify(req.body));
    const userId = req.user?.id || 'anonymous';
    
    telemetryPayloadSize
      .labels(userId)
      .observe(payloadSize);
    
    logger.debug('Telemetry payload metrics', {
      userId,
      payloadSize,
      pointsCount: req.body?.points?.length || 0
    });
  }
  
  next();
};

/**
 * Função para registrar métricas de viagem processada
 */
export const recordTripProcessed = (
  status: 'completed' | 'failed',
  userId: string,
  processingTimeSeconds: number
): void => {
  tripsProcessed
    .labels(status, userId)
    .inc();
  
  tripProcessingDuration
    .labels(status)
    .observe(processingTimeSeconds);
};

/**
 * Função para registrar evento detectado
 */
export const recordEventDetected = (eventType: string, userId: string): void => {
  eventsDetected
    .labels(eventType, userId)
    .inc();
};

/**
 * Função para atualizar usuários ativos
 */
export const updateActiveUsers = (count: number): void => {
  activeUsers.set(count);
};

/**
 * Função para atualizar tamanho da fila
 */
export const updateQueueSize = (queueName: string, size: number): void => {
  queueSize
    .labels(queueName)
    .set(size);
};

/**
 * Função para registrar operação LGPD
 */
export const recordLgpdOperation = (operationType: string, userId: string): void => {
  lgpdOperations
    .labels(operationType, userId)
    .inc();
};

// ==============================================
// FUNÇÕES AUXILIARES
// ==============================================

/**
 * Extrair padrão da rota para agrupamento de métricas
 */
const getRoutePattern = (path: string): string => {
  // Substituir IDs por placeholders para agrupamento
  return path
    .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '/:id')
    .replace(/\/\d+/g, '/:id')
    .replace(/\/v\d+/g, '/v*');
};

/**
 * Determinar tipo de usuário
 */
const getUserType = (req: Request): string => {
  if (!req.user) return 'anonymous';
  
  // Verificar se é admin baseado na rota ou permissões
  if (req.path.includes('/admin/')) return 'admin';
  
  return 'authenticated';
};

/**
 * Determinar tipo de erro baseado no status code
 */
const getErrorType = (statusCode: number): string => {
  if (statusCode >= 400 && statusCode < 500) {
    return 'client_error';
  } else if (statusCode >= 500) {
    return 'server_error';
  }
  return 'unknown';
};

/**
 * Extrair código de erro da resposta
 */
const getErrorCode = (res: Response): string => {
  // Tentar extrair código de erro customizado do body
  // Por enquanto, usar o status code
  return res.statusCode.toString();
};

/**
 * Endpoint para exposição das métricas (Prometheus)
 */
export const metricsEndpoint = async (req: Request, res: Response): Promise<void> => {
  try {
    res.set('Content-Type', register.contentType);
    const metrics = await register.metrics();
    res.end(metrics);
  } catch (error) {
    logger.error('Error generating metrics:', error);
    res.status(500).end('Error generating metrics');
  }
};

/**
 * Função para resetar métricas (útil para testes)
 */
export const resetMetrics = (): void => {
  register.resetMetrics();
};

/**
 * Função para obter resumo das métricas
 */
export const getMetricsSummary = async () => {
  try {
    const metrics = await register.getMetricsAsJSON();
    
    return {
      totalMetrics: metrics.length,
      httpRequests: metrics.find(m => m.name === 'telemetria_http_requests_total')?.values?.length || 0,
      errors: metrics.find(m => m.name === 'telemetria_errors_total')?.values?.length || 0,
      activeUsers: metrics.find(m => m.name === 'telemetria_active_users_total')?.values?.[0]?.value || 0,
      lastUpdate: new Date().toISOString()
    };
  } catch (error) {
    logger.error('Error getting metrics summary:', error);
    return null;
  }
};

export default metricsMiddleware;
