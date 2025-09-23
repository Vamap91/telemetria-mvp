import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { logger } from '@/config/logger';
import prisma from '@/config/database';

// Interface para o payload do JWT
export interface JWTPayload {
  userId: string;
  email?: string;
  iat: number;
  exp: number;
}

// Estender o tipo Request para incluir user
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email?: string;
      };
    }
  }
}

// Configuração JWT
const JWT_SECRET = process.env.JWT_SECRET;
const JWT_ALGORITHM = 'HS256';

if (!JWT_SECRET) {
  throw new Error('JWT_SECRET não está definido nas variáveis de ambiente');
}

if (JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET deve ter pelo menos 32 caracteres');
}

/**
 * Middleware de autenticação JWT
 */
export const authMiddleware = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    // Extrair token do header Authorization
    const authHeader = req.headers.authorization;
    
    if (!authHeader) {
      res.status(401).json({
        error: 'Token de acesso requerido',
        code: 'MISSING_TOKEN'
      });
      return;
    }

    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        error: 'Formato de token inválido. Use: Bearer <token>',
        code: 'INVALID_TOKEN_FORMAT'
      });
      return;
    }

    const token = authHeader.substring(7); // Remove 'Bearer '

    if (!token) {
      res.status(401).json({
        error: 'Token não fornecido',
        code: 'EMPTY_TOKEN'
      });
      return;
    }

    // Verificar e decodificar o token
    let decoded: JWTPayload;
    
    try {
      decoded = jwt.verify(token, JWT_SECRET, {
        algorithms: [JWT_ALGORITHM]
      }) as JWTPayload;
    } catch (jwtError: any) {
      let errorMessage = 'Token inválido';
      let errorCode = 'INVALID_TOKEN';

      if (jwtError.name === 'TokenExpiredError') {
        errorMessage = 'Token expirado';
        errorCode = 'EXPIRED_TOKEN';
      } else if (jwtError.name === 'JsonWebTokenError') {
        errorMessage = 'Token malformado';
        errorCode = 'MALFORMED_TOKEN';
      } else if (jwtError.name === 'NotBeforeError') {
        errorMessage = 'Token ainda não é válido';
        errorCode = 'TOKEN_NOT_ACTIVE';
      }

      logger.warn('Falha na autenticação JWT', {
        error: jwtError.message,
        ip: req.ip,
        userAgent: req.get('User-Agent'),
        path: req.path
      });

      res.status(401).json({
        error: errorMessage,
        code: errorCode
      });
      return;
    }

    // Verificar se o usuário ainda existe no banco
    const user = await prisma.user.findUnique({
      where: { userId: decoded.userId },
      select: { userId: true }
    });

    if (!user) {
      logger.warn('Tentativa de acesso com usuário inexistente', {
        userId: decoded.userId,
        ip: req.ip,
        userAgent: req.get('User-Agent')
      });

      res.status(401).json({
        error: 'Usuário não encontrado',
        code: 'USER_NOT_FOUND'
      });
      return;
    }

    // Adicionar informações do usuário ao request
    req.user = {
      id: decoded.userId,
      email: decoded.email
    };

    // Log de acesso bem-sucedido
    logger.debug('Autenticação bem-sucedida', {
      userId: decoded.userId,
      path: req.path,
      method: req.method,
      ip: req.ip
    });

    next();

  } catch (error) {
    logger.error('Erro interno no middleware de autenticação:', error);
    
    res.status(500).json({
      error: 'Erro interno do servidor',
      code: 'INTERNAL_ERROR'
    });
  }
};

/**
 * Middleware opcional de autenticação (não falha se não houver token)
 */
export const optionalAuthMiddleware = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    // Continua sem autenticação
    next();
    return;
  }

  // Se há token, tenta autenticar
  await authMiddleware(req, res, next);
};

/**
 * Middleware para verificar se o usuário é admin
 */
export const adminMiddleware = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  // Primeiro verifica autenticação
  if (!req.user) {
    res.status(401).json({
      error: 'Autenticação requerida',
      code: 'AUTHENTICATION_REQUIRED'
    });
    return;
  }

  // Verificar se o usuário tem privilégios de admin
  // Por enquanto, vamos usar uma lista de IDs de admin nas variáveis de ambiente
  const adminIds = process.env.ADMIN_USER_IDS?.split(',') || [];
  
  if (!adminIds.includes(req.user.id)) {
    logger.warn('Tentativa de acesso admin não autorizada', {
      userId: req.user.id,
      ip: req.ip,
      path: req.path
    });

    res.status(403).json({
      error: 'Acesso negado. Privilégios de administrador requeridos.',
      code: 'INSUFFICIENT_PRIVILEGES'
    });
    return;
  }

  next();
};

/**
 * Gerar token JWT
 */
export const generateToken = (payload: Omit<JWTPayload, 'iat' | 'exp'>): string => {
  return jwt.sign(
    payload,
    JWT_SECRET,
    {
      expiresIn: process.env.JWT_EXPIRES_IN || '7d',
      algorithm: JWT_ALGORITHM,
      issuer: 'telemetria-api',
      audience: 'telemetria-app'
    }
  );
};

/**
 * Verificar token JWT (função utilitária)
 */
export const verifyToken = (token: string): JWTPayload | null => {
  try {
    return jwt.verify(token, JWT_SECRET, {
      algorithms: [JWT_ALGORITHM]
    }) as JWTPayload;
  } catch (error) {
    return null;
  }
};

/**
 * Decodificar token sem verificar (para debug)
 */
export const decodeToken = (token: string): JWTPayload | null => {
  try {
    return jwt.decode(token) as JWTPayload;
  } catch (error) {
    return null;
  }
};

/**
 * Middleware para rate limiting baseado em usuário
 */
export const userRateLimitMiddleware = (
  windowMs: number = 15 * 60 * 1000, // 15 minutos
  maxRequests: number = 100
) => {
  const userRequests = new Map<string, { count: number; resetTime: number }>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const userId = req.user?.id;
    
    if (!userId) {
      next();
      return;
    }

    const now = Date.now();
    const userKey = userId;
    const userLimit = userRequests.get(userKey);

    if (!userLimit || now > userLimit.resetTime) {
      // Reset ou primeira requisição
      userRequests.set(userKey, {
        count: 1,
        resetTime: now + windowMs
      });
      next();
      return;
    }

    if (userLimit.count >= maxRequests) {
      logger.warn('Rate limit excedido para usuário', {
        userId,
        count: userLimit.count,
        maxRequests,
        ip: req.ip
      });

      res.status(429).json({
        error: 'Muitas requisições. Tente novamente mais tarde.',
        code: 'RATE_LIMIT_EXCEEDED',
        retryAfter: Math.ceil((userLimit.resetTime - now) / 1000)
      });
      return;
    }

    // Incrementar contador
    userLimit.count++;
    userRequests.set(userKey, userLimit);
    
    next();
  };
};

export default authMiddleware;
