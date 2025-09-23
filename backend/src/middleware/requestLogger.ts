import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { logger, logAudit } from '@/config/logger';

// Estender o tipo Request para incluir requestId
declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      startTime?: number;
    }
  }
}

/**
 * Middleware para logging detalhado de requisições
 */
export const requestLogger = (req: Request, res: Response, next: NextFunction): void => {
  // Gerar ID único para a requisição
  req.requestId = uuidv4();
  req.startTime = Date.now();

  // Adicionar requestId ao header de resposta
  res.setHeader('X-Request-ID', req.requestId);

  // Capturar dados da requisição
  const requestData = {
    requestId: req.requestId,
    method: req.method,
    url: req.url,
    path: req.path,
    query: req.query,
    ip: req.ip,
    userAgent: req.get('User-Agent'),
    contentType: req.get('Content-Type'),
    contentLength: req.get('Content-Length'),
    referer: req.get('Referer'),
    origin: req.get('Origin'),
    timestamp: new Date().toISOString()
  };

  // Log da requisição inicial
  logger.info('Request started', requestData);

  // Interceptar a resposta para logging
  const originalSend = res.send;
  const originalJson = res.json;

  res.send = function(data) {
    logResponse(req, res, data);
    return originalSend.call(this, data);
  };

  res.json = function(data) {
    logResponse(req, res, data);
    return originalJson.call(this, data);
  };

  next();
};

/**
 * Função para logar a resposta
 */
const logResponse = (req: Request, res: Response, responseData?: any): void => {
  const duration = req.startTime ? Date.now() - req.startTime : 0;
  const statusCode = res.statusCode;

  const responseLog = {
    requestId: req.requestId,
    method: req.method,
    url: req.url,
    statusCode,
    duration: `${duration}ms`,
    contentLength: res.get('Content-Length'),
    userId: req.user?.id,
    ip: req.ip,
    userAgent: req.get('User-Agent'),
    timestamp: new Date().toISOString()
  };

  // Determinar nível de log baseado no status code
  let logLevel: 'info' | 'warn' | 'error' = 'info';
  
  if (statusCode >= 400 && statusCode < 500) {
    logLevel = 'warn';
  } else if (statusCode >= 500) {
    logLevel = 'error';
  }

  // Log da resposta
  logger[logLevel]('Request completed', responseLog);

  // Log de auditoria para operações sensíveis
  if (shouldAuditRequest(req, statusCode)) {
    logAuditEvent(req, res, responseData);
  }

  // Log de performance para requisições lentas
  if (duration > 5000) { // > 5 segundos
    logger.warn('Slow request detected', {
      ...responseLog,
      performance: 'SLOW',
      threshold: '5000ms'
    });
  }
};

/**
 * Verificar se a requisição deve ser auditada (LGPD)
 */
const shouldAuditRequest = (req: Request, statusCode: number): boolean => {
  const auditPaths = [
    '/v1/users/me/data-export',
    '/v1/users/me/data',
    '/v1/users/me/consent',
    '/v1/admin'
  ];

  const auditMethods = ['POST', 'PUT', 'PATCH', 'DELETE'];
  
  return (
    auditPaths.some(path => req.path.startsWith(path)) ||
    (auditMethods.includes(req.method) && statusCode < 400) ||
    req.path.includes('/admin/')
  );
};

/**
 * Log de auditoria para LGPD
 */
const logAuditEvent = (req: Request, res: Response, responseData?: any): void => {
  const auditData = {
    requestId: req.requestId,
    userId: req.user?.id,
    action: `${req.method} ${req.path}`,
    ip: req.ip,
    userAgent: req.get('User-Agent'),
    statusCode: res.statusCode,
    timestamp: new Date().toISOString()
  };

  // Adicionar dados específicos baseados na rota
  if (req.path.includes('/data-export')) {
    auditData.action = 'DATA_EXPORT_REQUEST';
  } else if (req.path.includes('/data') && req.method === 'DELETE') {
    auditData.action = 'DATA_DELETION_REQUEST';
  } else if (req.path.includes('/consent')) {
    auditData.action = 'CONSENT_UPDATE';
  }

  logAudit(auditData.action, auditData.userId || null, auditData);
};

/**
 * Middleware para logging de erros de parsing
 */
export const bodyParserErrorLogger = (
  error: any,
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  if (error instanceof SyntaxError && 'body' in error) {
    logger.warn('Body parser error', {
      requestId: req.requestId,
      error: error.message,
      method: req.method,
      url: req.url,
      contentType: req.get('Content-Type'),
      contentLength: req.get('Content-Length'),
      ip: req.ip
    });

    res.status(400).json({
      error: 'JSON inválido no corpo da requisição',
      code: 'INVALID_JSON',
      requestId: req.requestId
    });
    return;
  }

  next(error);
};

/**
 * Middleware para logging de uploads
 */
export const uploadLogger = (req: Request, res: Response, next: NextFunction): void => {
  if (req.file || req.files) {
    const fileInfo = req.file ? 
      {
        filename: req.file.filename,
        originalname: req.file.originalname,
        mimetype: req.file.mimetype,
        size: req.file.size
      } : 
      {
        filesCount: Array.isArray(req.files) ? req.files.length : Object.keys(req.files || {}).length
      };

    logger.info('File upload detected', {
      requestId: req.requestId,
      userId: req.user?.id,
      fileInfo,
      ip: req.ip
    });
  }

  next();
};

/**
 * Middleware para logging de queries de banco
 */
export const queryLogger = (req: Request, res: Response, next: NextFunction): void => {
  // Este middleware pode ser usado para logar queries específicas
  // Por exemplo, queries que retornam muitos dados
  
  const originalQuery = req.query;
  
  if (Object.keys(originalQuery).length > 0) {
    logger.debug('Query parameters', {
      requestId: req.requestId,
      query: originalQuery,
      path: req.path
    });
  }

  next();
};

/**
 * Função para obter estatísticas de requisições
 */
export const getRequestStats = () => {
  // Esta função poderia ser expandida para coletar estatísticas
  // de um store Redis ou similar
  return {
    message: 'Request statistics not implemented yet',
    suggestion: 'Consider implementing request metrics collection'
  };
};

/**
 * Middleware para adicionar headers de segurança customizados
 */
export const securityHeadersLogger = (req: Request, res: Response, next: NextFunction): void => {
  // Adicionar headers de segurança e logar tentativas suspeitas
  
  const suspiciousPatterns = [
    /\.\./,           // Path traversal
    /<script/i,       // XSS
    /union.*select/i, // SQL injection
    /javascript:/i    // JavaScript injection
  ];

  const url = req.url.toLowerCase();
  const isSuspicious = suspiciousPatterns.some(pattern => pattern.test(url));

  if (isSuspicious) {
    logger.warn('Suspicious request detected', {
      requestId: req.requestId,
      url: req.url,
      method: req.method,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
      suspiciousPattern: 'URL_PATTERN_MATCH'
    });
  }

  // Headers de segurança
  res.setHeader('X-Request-ID', req.requestId || 'unknown');
  res.setHeader('X-Powered-By', 'Telemetria-API');
  
  next();
};

export default requestLogger;
