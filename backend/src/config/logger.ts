import winston from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';

// Configuração de formato personalizado
const customFormat = winston.format.combine(
  winston.format.timestamp({
    format: 'YYYY-MM-DD HH:mm:ss'
  }),
  winston.format.errors({ stack: true }),
  winston.format.printf(({ level, message, timestamp, stack, ...meta }) => {
    let log = `${timestamp} [${level.toUpperCase()}]: ${message}`;
    
    if (Object.keys(meta).length > 0) {
      log += ` ${JSON.stringify(meta)}`;
    }
    
    if (stack) {
      log += `\n${stack}`;
    }
    
    return log;
  })
);

// Configuração de formato JSON para produção
const jsonFormat = winston.format.combine(
  winston.format.timestamp(),
  winston.format.errors({ stack: true }),
  winston.format.json()
);

// Transports
const transports: winston.transport[] = [];

// Console transport (sempre ativo em desenvolvimento)
if (process.env.NODE_ENV !== 'production') {
  transports.push(
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        customFormat
      )
    })
  );
}

// File transports (produção e desenvolvimento se LOG_TO_FILE=true)
if (process.env.NODE_ENV === 'production' || process.env.LOG_TO_FILE === 'true') {
  // Log de erro
  transports.push(
    new DailyRotateFile({
      filename: 'logs/error-%DATE%.log',
      datePattern: 'YYYY-MM-DD',
      level: 'error',
      maxSize: process.env.LOG_MAX_SIZE || '20m',
      maxFiles: process.env.LOG_MAX_FILES || '14d',
      format: jsonFormat
    })
  );

  // Log combinado
  transports.push(
    new DailyRotateFile({
      filename: 'logs/combined-%DATE%.log',
      datePattern: 'YYYY-MM-DD',
      maxSize: process.env.LOG_MAX_SIZE || '20m',
      maxFiles: process.env.LOG_MAX_FILES || '14d',
      format: jsonFormat
    })
  );

  // Log de auditoria (LGPD)
  transports.push(
    new DailyRotateFile({
      filename: 'logs/audit-%DATE%.log',
      datePattern: 'YYYY-MM-DD',
      level: 'info',
      maxSize: process.env.LOG_MAX_SIZE || '20m',
      maxFiles: '24m', // 24 meses para auditoria LGPD
      format: jsonFormat
    })
  );
}

// Criação do logger
export const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: jsonFormat,
  defaultMeta: {
    service: 'telemetria-backend',
    version: process.env.npm_package_version || '1.0.0',
    environment: process.env.NODE_ENV || 'development'
  },
  transports,
  exitOnError: false
});

// Logger específico para auditoria LGPD
export const auditLogger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  defaultMeta: {
    service: 'telemetria-audit',
    type: 'lgpd-audit'
  },
  transports: [
    new DailyRotateFile({
      filename: 'logs/lgpd-audit-%DATE%.log',
      datePattern: 'YYYY-MM-DD',
      maxSize: '20m',
      maxFiles: '24m' // 24 meses conforme LGPD
    })
  ]
});

// Logger para métricas de performance
export const metricsLogger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  defaultMeta: {
    service: 'telemetria-metrics'
  },
  transports: [
    new DailyRotateFile({
      filename: 'logs/metrics-%DATE%.log',
      datePattern: 'YYYY-MM-DD',
      maxSize: '50m',
      maxFiles: '7d'
    })
  ]
});

// Função utilitária para logging estruturado
export const logWithContext = (
  level: string,
  message: string,
  context: Record<string, any> = {}
) => {
  logger.log(level, message, {
    ...context,
    timestamp: new Date().toISOString()
  });
};

// Função para logging de auditoria LGPD
export const logAudit = (
  action: string,
  userId: string | null,
  details: Record<string, any> = {}
) => {
  auditLogger.info('LGPD Audit Event', {
    action,
    userId,
    ...details,
    timestamp: new Date().toISOString()
  });
};

// Função para logging de métricas
export const logMetrics = (
  metric: string,
  value: number,
  labels: Record<string, string> = {}
) => {
  metricsLogger.info('Metric', {
    metric,
    value,
    labels,
    timestamp: new Date().toISOString()
  });
};

// Stream para Morgan
export const morganStream = {
  write: (message: string) => {
    logger.info(message.trim());
  }
};

export default logger;
