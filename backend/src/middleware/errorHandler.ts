import { Request, Response, NextFunction } from 'express';
import { Prisma } from '@prisma/client';
import { logger } from '@/config/logger';

// Interface para erros customizados
export interface CustomError extends Error {
  statusCode?: number;
  code?: string;
  details?: any;
  isOperational?: boolean;
}

// Classe para erros de aplicação
export class AppError extends Error implements CustomError {
  public statusCode: number;
  public code: string;
  public isOperational: boolean;
  public details?: any;

  constructor(
    message: string,
    statusCode: number = 500,
    code: string = 'INTERNAL_ERROR',
    details?: any
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = true;
    this.details = details;

    Error.captureStackTrace(this, this.constructor);
  }
}

// Erros específicos da aplicação
export class ValidationError extends AppError {
  constructor(message: string, details?: any) {
    super(message, 400, 'VALIDATION_ERROR', details);
  }
}

export class NotFoundError extends AppError {
  constructor(resource: string = 'Recurso') {
    super(`${resource} não encontrado`, 404, 'NOT_FOUND');
  }
}

export class UnauthorizedError extends AppError {
  constructor(message: string = 'Não autorizado') {
    super(message, 401, 'UNAUTHORIZED');
  }
}

export class ForbiddenError extends AppError {
  constructor(message: string = 'Acesso negado') {
    super(message, 403, 'FORBIDDEN');
  }
}

export class ConflictError extends AppError {
  constructor(message: string, details?: any) {
    super(message, 409, 'CONFLICT', details);
  }
}

export class TooManyRequestsError extends AppError {
  constructor(message: string = 'Muitas requisições') {
    super(message, 429, 'TOO_MANY_REQUESTS');
  }
}

// Função para tratar erros do Prisma
const handlePrismaError = (error: Prisma.PrismaClientKnownRequestError): AppError => {
  switch (error.code) {
    case 'P2002':
      // Violação de constraint única
      const field = error.meta?.target as string[] | undefined;
      return new ConflictError(
        `Já existe um registro com este ${field?.join(', ') || 'valor'}`,
        { field, originalError: error.message }
      );

    case 'P2025':
      // Registro não encontrado
      return new NotFoundError('Registro');

    case 'P2003':
      // Violação de foreign key
      return new ValidationError(
        'Referência inválida. Verifique se todos os dados relacionados existem.',
        { originalError: error.message }
      );

    case 'P2014':
      // Violação de relação
      return new ValidationError(
        'Operação inválida devido a relacionamentos existentes.',
        { originalError: error.message }
      );

    case 'P2021':
      // Tabela não existe
      return new AppError(
        'Erro de configuração do banco de dados',
        500,
        'DATABASE_CONFIG_ERROR',
        { originalError: error.message }
      );

    case 'P2022':
      // Coluna não existe
      return new AppError(
        'Erro de estrutura do banco de dados',
        500,
        'DATABASE_STRUCTURE_ERROR',
        { originalError: error.message }
      );

    default:
      return new AppError(
        'Erro interno do banco de dados',
        500,
        'DATABASE_ERROR',
        { code: error.code, originalError: error.message }
      );
  }
};

// Função para tratar erros de validação do Joi/Zod
const handleValidationError = (error: any): AppError => {
  if (error.details) {
    // Joi validation error
    const details = error.details.map((detail: any) => ({
      field: detail.path?.join('.'),
      message: detail.message,
      value: detail.context?.value
    }));

    return new ValidationError(
      'Dados inválidos fornecidos',
      { validationErrors: details }
    );
  }

  if (error.issues) {
    // Zod validation error
    const details = error.issues.map((issue: any) => ({
      field: issue.path?.join('.'),
      message: issue.message,
      code: issue.code
    }));

    return new ValidationError(
      'Dados inválidos fornecidos',
      { validationErrors: details }
    );
  }

  return new ValidationError(error.message || 'Erro de validação');
};

// Middleware principal de tratamento de erros
export const errorHandler = (
  error: Error | CustomError,
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  let appError: AppError;

  // Converter diferentes tipos de erro para AppError
  if (error instanceof AppError) {
    appError = error;
  } else if (error instanceof Prisma.PrismaClientKnownRequestError) {
    appError = handlePrismaError(error);
  } else if (error instanceof Prisma.PrismaClientValidationError) {
    appError = new ValidationError('Dados inválidos para o banco de dados');
  } else if (error instanceof Prisma.PrismaClientInitializationError) {
    appError = new AppError(
      'Erro de conexão com o banco de dados',
      503,
      'DATABASE_CONNECTION_ERROR'
    );
  } else if (error.name === 'ValidationError') {
    appError = handleValidationError(error);
  } else if (error.name === 'CastError') {
    appError = new ValidationError('Formato de ID inválido');
  } else if (error.name === 'JsonWebTokenError') {
    appError = new UnauthorizedError('Token inválido');
  } else if (error.name === 'TokenExpiredError') {
    appError = new UnauthorizedError('Token expirado');
  } else if (error.name === 'MulterError') {
    appError = new ValidationError('Erro no upload de arquivo');
  } else {
    // Erro não conhecido - tratar como erro interno
    appError = new AppError(
      process.env.NODE_ENV === 'production' 
        ? 'Erro interno do servidor' 
        : error.message,
      500,
      'INTERNAL_ERROR'
    );
  }

  // Log do erro
  const logLevel = appError.statusCode >= 500 ? 'error' : 'warn';
  
  logger[logLevel]('Error handled', {
    error: {
      message: appError.message,
      code: appError.code,
      statusCode: appError.statusCode,
      stack: appError.stack,
      details: appError.details
    },
    request: {
      method: req.method,
      url: req.url,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
      userId: req.user?.id
    },
    timestamp: new Date().toISOString()
  });

  // Resposta para o cliente
  const response: any = {
    error: appError.message,
    code: appError.code,
    timestamp: new Date().toISOString()
  };

  // Incluir detalhes apenas em desenvolvimento ou para erros de validação
  if (
    process.env.NODE_ENV !== 'production' || 
    appError.statusCode < 500 ||
    appError.details
  ) {
    if (appError.details) {
      response.details = appError.details;
    }
    
    if (process.env.NODE_ENV !== 'production' && appError.stack) {
      response.stack = appError.stack;
    }
  }

  // Headers de segurança
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');

  res.status(appError.statusCode).json(response);
};

// Middleware para capturar erros assíncronos
export const asyncHandler = (fn: Function) => {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

// Middleware para tratar rotas não encontradas
export const notFoundHandler = (req: Request, res: Response, next: NextFunction) => {
  const error = new NotFoundError(`Rota ${req.method} ${req.path}`);
  next(error);
};

// Função para criar erros padronizados
export const createError = {
  validation: (message: string, details?: any) => new ValidationError(message, details),
  notFound: (resource?: string) => new NotFoundError(resource),
  unauthorized: (message?: string) => new UnauthorizedError(message),
  forbidden: (message?: string) => new ForbiddenError(message),
  conflict: (message: string, details?: any) => new ConflictError(message, details),
  tooManyRequests: (message?: string) => new TooManyRequestsError(message),
  internal: (message: string, details?: any) => new AppError(message, 500, 'INTERNAL_ERROR', details)
};

// Função para verificar se um erro é operacional
export const isOperationalError = (error: Error): boolean => {
  if (error instanceof AppError) {
    return error.isOperational;
  }
  return false;
};

export default errorHandler;
