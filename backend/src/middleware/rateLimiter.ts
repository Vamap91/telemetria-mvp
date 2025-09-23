import rateLimit from 'express-rate-limit';
import { Request, Response } from 'express';
import { logger } from '@/config/logger';

// Função para gerar chave personalizada baseada no usuário ou IP
const keyGenerator = (req: Request): string => {
  // Se há usuário autenticado, usa o ID do usuário
  if (req.user?.id) {
    return `user:${req.user.id}`;
  }
  
  // Caso contrário, usa o IP
  return `ip:${req.ip}`;
};

// Handler personalizado para quando o limite é excedido
const rateLimitHandler = (req: Request, res: Response) => {
  const identifier = req.user?.id ? `usuário ${req.user.id}` : `IP ${req.ip}`;
  
  logger.warn('Rate limit excedido', {
    identifier,
    path: req.path,
    method: req.method,
    userAgent: req.get('User-Agent'),
    timestamp: new Date().toISOString()
  });

  res.status(429).json({
    error: 'Muitas requisições. Tente novamente mais tarde.',
    code: 'RATE_LIMIT_EXCEEDED',
    message: 'Você excedeu o limite de requisições permitidas.',
    retryAfter: Math.ceil(req.rateLimit?.resetTime ? 
      (req.rateLimit.resetTime - Date.now()) / 1000 : 60
    )
  });
};

// Configurações de rate limiting
export const rateLimiters = {
  // Rate limiting para autenticação (mais restritivo)
  auth: rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutos
    max: 5, // 5 tentativas por IP
    message: {
      error: 'Muitas tentativas de login. Tente novamente em 15 minutos.',
      code: 'AUTH_RATE_LIMIT_EXCEEDED'
    },
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => `auth:${req.ip}`, // Sempre por IP para auth
    handler: rateLimitHandler,
    skip: (req) => {
      // Pular rate limiting em ambiente de teste
      return process.env.NODE_ENV === 'test';
    }
  }),

  // Rate limiting para ingestão de telemetria
  telemetry: rateLimit({
    windowMs: 1 * 60 * 1000, // 1 minuto
    max: 100, // 100 requisições por usuário por minuto
    message: {
      error: 'Limite de envio de dados excedido. Aguarde um momento.',
      code: 'TELEMETRY_RATE_LIMIT_EXCEEDED'
    },
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator,
    handler: rateLimitHandler,
    skip: (req) => process.env.NODE_ENV === 'test'
  }),

  // Rate limiting geral para APIs
  general: rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutos
    max: 500, // 500 requisições por usuário/IP
    message: {
      error: 'Limite de requisições excedido.',
      code: 'GENERAL_RATE_LIMIT_EXCEEDED'
    },
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator,
    handler: rateLimitHandler,
    skip: (req) => process.env.NODE_ENV === 'test'
  }),

  // Rate limiting para admin (mais permissivo)
  admin: rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutos
    max: 1000, // 1000 requisições para admins
    message: {
      error: 'Limite de requisições administrativas excedido.',
      code: 'ADMIN_RATE_LIMIT_EXCEEDED'
    },
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator,
    handler: rateLimitHandler,
    skip: (req) => process.env.NODE_ENV === 'test'
  }),

  // Rate limiting para exportação de dados (LGPD)
  dataExport: rateLimit({
    windowMs: 60 * 60 * 1000, // 1 hora
    max: 3, // 3 exportações por hora por usuário
    message: {
      error: 'Limite de exportação de dados excedido. Aguarde 1 hora.',
      code: 'DATA_EXPORT_RATE_LIMIT_EXCEEDED'
    },
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => `export:${req.user?.id || req.ip}`,
    handler: rateLimitHandler,
    skip: (req) => process.env.NODE_ENV === 'test'
  }),

  // Rate limiting para reset de senha
  passwordReset: rateLimit({
    windowMs: 60 * 60 * 1000, // 1 hora
    max: 3, // 3 tentativas por IP por hora
    message: {
      error: 'Muitas tentativas de reset de senha. Tente novamente em 1 hora.',
      code: 'PASSWORD_RESET_RATE_LIMIT_EXCEEDED'
    },
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => `reset:${req.ip}`,
    handler: rateLimitHandler,
    skip: (req) => process.env.NODE_ENV === 'test'
  }),

  // Rate limiting para criação de conta
  registration: rateLimit({
    windowMs: 60 * 60 * 1000, // 1 hora
    max: 5, // 5 registros por IP por hora
    message: {
      error: 'Muitas tentativas de registro. Tente novamente em 1 hora.',
      code: 'REGISTRATION_RATE_LIMIT_EXCEEDED'
    },
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => `register:${req.ip}`,
    handler: rateLimitHandler,
    skip: (req) => process.env.NODE_ENV === 'test'
  })
};

// Rate limiter dinâmico baseado em configuração
export const createDynamicRateLimit = (
  windowMs: number,
  maxRequests: number,
  keyPrefix: string = 'dynamic'
) => {
  return rateLimit({
    windowMs,
    max: maxRequests,
    message: {
      error: 'Limite de requisições excedido.',
      code: 'DYNAMIC_RATE_LIMIT_EXCEEDED'
    },
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => `${keyPrefix}:${req.user?.id || req.ip}`,
    handler: rateLimitHandler,
    skip: (req) => process.env.NODE_ENV === 'test'
  });
};

// Middleware para logging de rate limit
export const rateLimitLogger = (req: Request, res: Response, next: any) => {
  const originalSend = res.send;
  
  res.send = function(data) {
    // Se é uma resposta de rate limit (429)
    if (res.statusCode === 429) {
      logger.warn('Rate limit triggered', {
        ip: req.ip,
        userId: req.user?.id,
        path: req.path,
        method: req.method,
        userAgent: req.get('User-Agent'),
        rateLimitInfo: {
          limit: req.rateLimit?.limit,
          current: req.rateLimit?.current,
          remaining: req.rateLimit?.remaining,
          resetTime: req.rateLimit?.resetTime
        }
      });
    }
    
    return originalSend.call(this, data);
  };
  
  next();
};

// Função para obter estatísticas de rate limiting
export const getRateLimitStats = () => {
  // Esta função poderia ser expandida para coletar estatísticas
  // de um store Redis ou similar em produção
  return {
    message: 'Rate limit statistics not implemented yet',
    suggestion: 'Consider implementing Redis-based rate limiting for production'
  };
};

// Configuração para rate limiting baseado em Redis (produção)
export const createRedisRateLimit = (redisClient: any) => {
  // Implementação futura para usar Redis como store
  // Útil para ambientes com múltiplas instâncias
  return {
    message: 'Redis rate limiting not implemented yet',
    redisClient
  };
};

export default rateLimiters;
