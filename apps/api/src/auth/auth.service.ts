import { createHash, randomBytes } from 'node:crypto';
import { HttpException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Login, StaffView } from '@one-inbox/shared';
import { PrismaService } from '../database/prisma.service.js';
import type { Staff } from '../generated/prisma/client.js';
import { verifyPassword } from './password.js';

export const SESSION_LIFETIME_MS = 12 * 60 * 60 * 1000;
const MAX_FAILED_LOGINS = 5;
const LOCK_MS = 5 * 60 * 1000;

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  /** Checks the password and returns a new session token for the browser's cookie. */
  async login({ email, password }: Login): Promise<{ token: string; staff: StaffView }> {
    const staff = await this.prisma.staff.findUnique({ where: { email } });
    if (staff?.lockedUntil && staff.lockedUntil > new Date()) {
      throw new HttpException(
        'Too many wrong passwords. Try again in a few minutes.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const valid = await verifyPassword(password, staff?.passwordHash ?? null);
    if (staff === null || !valid || !staff.active) {
      if (staff !== null) await this.recordFailure(staff.id);
      // The same answer whether the email or the password is wrong.
      throw new UnauthorizedException('Wrong email or password');
    }

    const token = randomBytes(32).toString('base64url');
    await this.prisma.$transaction([
      this.prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } }),
      this.prisma.session.create({
        data: {
          tokenHash: hashToken(token),
          staffId: staff.id,
          expiresAt: new Date(Date.now() + SESSION_LIFETIME_MS),
        },
      }),
      this.prisma.staff.update({
        where: { id: staff.id },
        data: { failedLogins: 0, lockedUntil: null },
      }),
      this.prisma.auditLog.create({
        data: {
          actorType: 'STAFF',
          actorId: staff.id,
          action: 'staff.logged_in',
          entityType: 'staff',
          entityId: staff.id,
        },
      }),
    ]);
    return { token, staff: toStaffView(staff) };
  }

  async findStaff(token: string): Promise<StaffView | null> {
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { staff: true },
    });
    if (session === null || session.expiresAt <= new Date() || !session.staff.active) return null;
    return toStaffView(session.staff);
  }

  async logout(token: string): Promise<void> {
    await this.prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  }

  private async recordFailure(id: string): Promise<void> {
    const { failedLogins } = await this.prisma.staff.update({
      where: { id },
      data: { failedLogins: { increment: 1 } },
    });
    if (failedLogins >= MAX_FAILED_LOGINS) {
      await this.prisma.staff.update({
        where: { id },
        data: { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MS) },
      });
    }
  }
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function toStaffView(staff: Staff): StaffView {
  const { id, fullName, email, role, department } = staff;
  return { id, fullName, email, role, department };
}
