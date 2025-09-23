import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import swaggerJsdoc from 'swagger-jsdoc';
import swaggerUi from 'swagger-ui-express';

import { logger } from '@/config/logger';
import { rateLimiters } from '@/middleware/rateLimiter';
import { errorHandler } from '@/middleware/errorHandler';
import { requestLogger } from '@/middleware/requestLogger';
import { authMiddleware } from '@/middleware/auth';
import { metricsMiddleware } from '@/middleware/metrics';

// Rotas
import authRoutes from '@/controllers/auth';
import telemetryRoutes from '@/controllers/telemetry';
import userRoutes from '@/controllers/user';
import tripRoutes from '@/controllers/trip';
import adminRoutes from '@/controllers/admin';
import healthRoutes from '@/controllers/health';

const app = express();
const PORT = process.env.PORT || 3000;

// ==============================================
// CONFIGURAÇÃO DO SWAGGER
// ==============================================

const swaggerOptions = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Telemetria Veicular API',
      version: '1.0.0',
      description: 'API para Sistema de Telemetria Veicular - MVP CMT',
      contact: {
        name: 'Equipe Telemetria',
        email: 'suporte@telemetria.com'
      }
    },
    servers: [
      {
        url: process.env.NODE_ENV === 'production' 
          ? 'https://api.telemetria.com' 
          : `http://localhost:${PORT}`,
        description: process.env.NODE_ENV === 'production' ? 'Produção' : 'Desenvolvimento'
      }
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT'
        }
      }
    }
  },
  apis: ['./src/controllers/*.ts', './src/models/*.ts']
};

const swaggerSpec = swaggerJsdoc(swaggerOptions);

// ==============================================
// MIDDLEWARES GLOBAIS
// ==============================================

// Segurança
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "https:"]
    }
  }
}));

// CORS
app.use(cors({
  origin: process.env.CORS_ORIGIN?.split(',') || ['http://localhost:3001'],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With']
}));

// Compressão
app.use(compression());

// Parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Logging
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('combined', {
    stream: {
      write: (message: string) => logger.info(message.trim())
    }
  }));
}

// Request logging customizado
app.use(requestLogger);

// Métricas
app.use(metricsMiddleware);

// ==============================================
// DOCUMENTAÇÃO API
// ==============================================

app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, {
  explorer: true,
  customCss: '.swagger-ui .topbar { display: none }',
  customSiteTitle: 'Telemetria API Docs'
}));

// Endpoint para spec JSON
app.get('/api-docs.json', (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.send(swaggerSpec);
});

// ==============================================
// ROTAS PÚBLICAS
// ==============================================

app.use('/health', healthRoutes);
app.use('/v1/auth', rateLimiters.auth, authRoutes);

// ==============================================
// ROTAS PROTEGIDAS
// ==============================================

app.use('/v1/telemetry', authMiddleware, rateLimiters.telemetry, telemetryRoutes);
app.use('/v1/users', authMiddleware, rateLimiters.general, userRoutes);
app.use('/v1/trips', authMiddleware, rateLimiters.general, tripRoutes);
app.use('/v1/admin', authMiddleware, rateLimiters.admin, adminRoutes);

// ==============================================
// ROTA RAIZ
// ==============================================

app.get('/', (req, res) => {
  res.json({
    message: 'Telemetria Veicular API',
    version: '1.0.0',
    status: 'online',
    timestamp: new Date().toISOString(),
    docs: '/api-docs',
    health: '/health'
  });
});

// ==============================================
// MIDDLEWARE DE ERRO (DEVE SER O ÚLTIMO)
// ==============================================

app.use(errorHandler);

// ==============================================
// INICIALIZAÇÃO DO SERVIDOR
// ==============================================

const server = app.listen(PORT, () => {
  logger.info(`🚀 Servidor iniciado na porta ${PORT}`);
  logger.info(`📚 Documentação disponível em http://localhost:${PORT}/api-docs`);
  logger.info(`🏥 Health check disponível em http://localhost:${PORT}/health`);
  logger.info(`🌍 Ambiente: ${process.env.NODE_ENV || 'development'}`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  logger.info('SIGTERM recebido, encerrando servidor...');
  server.close(() => {
    logger.info('Servidor encerrado com sucesso');
    process.exit(0);
  });
});

process.on('SIGINT', () => {
  logger.info('SIGINT recebido, encerrando servidor...');
  server.close(() => {
    logger.info('Servidor encerrado com sucesso');
    process.exit(0);
  });
});

// Tratamento de erros não capturados
process.on('uncaughtException', (error) => {
  logger.error('Erro não capturado:', error);
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  logger.error('Promise rejeitada não tratada:', { reason, promise });
  process.exit(1);
});

export default app;
