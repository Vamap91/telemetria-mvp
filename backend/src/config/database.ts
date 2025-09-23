import { PrismaClient } from '@prisma/client';
import { logger } from './logger';

// Configuração do Prisma Client
const prisma = new PrismaClient({
  log: [
    {
      emit: 'event',
      level: 'query',
    },
    {
      emit: 'event',
      level: 'error',
    },
    {
      emit: 'event',
      level: 'info',
    },
    {
      emit: 'event',
      level: 'warn',
    },
  ],
  errorFormat: 'pretty',
});

// Event listeners para logging
prisma.$on('query', (e) => {
  if (process.env.LOG_LEVEL === 'debug') {
    logger.debug('Database Query', {
      query: e.query,
      params: e.params,
      duration: `${e.duration}ms`,
      target: e.target
    });
  }
});

prisma.$on('error', (e) => {
  logger.error('Database Error', {
    message: e.message,
    target: e.target,
    timestamp: e.timestamp
  });
});

prisma.$on('info', (e) => {
  logger.info('Database Info', {
    message: e.message,
    target: e.target,
    timestamp: e.timestamp
  });
});

prisma.$on('warn', (e) => {
  logger.warn('Database Warning', {
    message: e.message,
    target: e.target,
    timestamp: e.timestamp
  });
});

// Função para conectar ao banco
export const connectDatabase = async (): Promise<void> => {
  try {
    await prisma.$connect();
    logger.info('✅ Conectado ao banco de dados PostgreSQL');
    
    // Verificar se as extensões necessárias estão instaladas
    await checkDatabaseExtensions();
    
  } catch (error) {
    logger.error('❌ Erro ao conectar com o banco de dados:', error);
    throw error;
  }
};

// Função para desconectar do banco
export const disconnectDatabase = async (): Promise<void> => {
  try {
    await prisma.$disconnect();
    logger.info('✅ Desconectado do banco de dados');
  } catch (error) {
    logger.error('❌ Erro ao desconectar do banco de dados:', error);
    throw error;
  }
};

// Verificar extensões do PostgreSQL
const checkDatabaseExtensions = async (): Promise<void> => {
  try {
    // Verificar extensão uuid-ossp
    const uuidExtension = await prisma.$queryRaw`
      SELECT EXISTS(
        SELECT 1 FROM pg_extension WHERE extname = 'uuid-ossp'
      ) as exists;
    `;
    
    if (!(uuidExtension as any)[0].exists) {
      logger.warn('Extensão uuid-ossp não encontrada. Execute: CREATE EXTENSION IF NOT EXISTS "uuid-ossp";');
    }

    // Verificar extensão pgaudit (opcional)
    const auditExtension = await prisma.$queryRaw`
      SELECT EXISTS(
        SELECT 1 FROM pg_extension WHERE extname = 'pgaudit'
      ) as exists;
    `;
    
    if (!(auditExtension as any)[0].exists) {
      logger.info('Extensão pgaudit não encontrada (opcional para auditoria LGPD)');
    }

    logger.info('✅ Verificação de extensões do banco concluída');
    
  } catch (error) {
    logger.warn('⚠️ Não foi possível verificar extensões do banco:', error);
  }
};

// Função para verificar saúde do banco
export const checkDatabaseHealth = async (): Promise<boolean> => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch (error) {
    logger.error('❌ Health check do banco falhou:', error);
    return false;
  }
};

// Função para obter estatísticas do banco
export const getDatabaseStats = async () => {
  try {
    const stats = await prisma.$queryRaw`
      SELECT 
        schemaname,
        tablename,
        n_tup_ins as inserts,
        n_tup_upd as updates,
        n_tup_del as deletes,
        n_live_tup as live_tuples,
        n_dead_tup as dead_tuples
      FROM pg_stat_user_tables
      WHERE schemaname = 'public'
      ORDER BY n_live_tup DESC;
    `;
    
    return stats;
  } catch (error) {
    logger.error('Erro ao obter estatísticas do banco:', error);
    return null;
  }
};

// Função para executar limpeza de dados (LGPD)
export const cleanupOldData = async (): Promise<void> => {
  try {
    const retentionMonths = parseInt(process.env.DATA_RETENTION_MONTHS || '12');
    const rawDataRetentionMonths = parseInt(process.env.RAW_DATA_RETENTION_MONTHS || '6');
    
    // Anonymizar viagens antigas
    const anonymizedTrips = await prisma.$executeRaw`
      UPDATE trips 
      SET 
        start_address = 'Endereço removido por retenção',
        end_address = 'Endereço removido por retenção'
      WHERE 
        created_at < NOW() - INTERVAL '${retentionMonths} months'
        AND (start_address IS NOT NULL OR end_address IS NOT NULL);
    `;
    
    // Remover dados brutos antigos
    const deletedRawData = await prisma.$executeRaw`
      DELETE FROM telemetry_raw 
      WHERE received_at < NOW() - INTERVAL '${rawDataRetentionMonths} months';
    `;
    
    logger.info('✅ Limpeza de dados concluída', {
      anonymizedTrips,
      deletedRawData,
      retentionMonths,
      rawDataRetentionMonths
    });
    
  } catch (error) {
    logger.error('❌ Erro na limpeza de dados:', error);
    throw error;
  }
};

// Middleware para transações
export const withTransaction = async <T>(
  callback: (tx: any) => Promise<T>
): Promise<T> => {
  return await prisma.$transaction(callback);
};

// Função para backup de dados do usuário (LGPD)
export const exportUserData = async (userId: string) => {
  try {
    const userData = await prisma.user.findUnique({
      where: { userId },
      include: {
        trips: {
          include: {
            events: true,
            score: true,
            telemetryRaw: true
          }
        },
        scores: true
      }
    });
    
    if (!userData) {
      throw new Error('Usuário não encontrado');
    }
    
    return userData;
    
  } catch (error) {
    logger.error('Erro ao exportar dados do usuário:', error);
    throw error;
  }
};

// Função para deletar todos os dados do usuário (LGPD)
export const deleteUserData = async (userId: string): Promise<void> => {
  try {
    await prisma.$transaction(async (tx) => {
      // Deletar em ordem devido às foreign keys
      await tx.telemetryRaw.deleteMany({ where: { trip: { userId } } });
      await tx.event.deleteMany({ where: { trip: { userId } } });
      await tx.score.deleteMany({ where: { userId } });
      await tx.trip.deleteMany({ where: { userId } });
      await tx.consent.deleteMany({ where: { userId } });
      await tx.user.delete({ where: { userId } });
    });
    
    logger.info('✅ Dados do usuário deletados com sucesso', { userId });
    
  } catch (error) {
    logger.error('❌ Erro ao deletar dados do usuário:', error);
    throw error;
  }
};

export default prisma;
