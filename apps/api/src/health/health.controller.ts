import { Controller, Get, Logger, ServiceUnavailableException } from '@nestjs/common';
import { Public } from '../auth/auth.guard.js';
import { PrismaService } from '../database/prisma.service.js';

export interface HealthStatus {
  readonly status: 'ok';
}

export interface ReadinessStatus extends HealthStatus {
  readonly database: 'up';
}

@Public()
@Controller('health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Liveness: the process is up. Does not touch the database. */
  @Get()
  check(): HealthStatus {
    return { status: 'ok' };
  }

  /** Readiness: the API can reach its database. */
  @Get('ready')
  async ready(): Promise<ReadinessStatus> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch (error) {
      // The cause goes to the logs only; callers do not need connection details.
      this.logger.error('Readiness check failed: database unreachable', error);
      throw new ServiceUnavailableException({ status: 'error', database: 'down' });
    }
    return { status: 'ok', database: 'up' };
  }
}
