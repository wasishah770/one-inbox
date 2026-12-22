import {
  BadRequestException,
  GoneException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { ChangePassword, Login, SetPassword, StaffView } from '@one-inbox/shared';
import { auditStaff } from '../audit/audit.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma, Staff } from '../generated/prisma/client.js';
import { hashPassword, verifyPassword } from './password.js';
import { createToken, hashToken } from './tokens.js';

export const SESSION_LIFETIME_MS = 12 * 60 * 60 * 1000;
const MAX_FAILED_LOGINS = 5;
const LOCK_MS = 5 * 60 * 1000;
const INVALID_LINK = 'This link was already used or has expired. Ask your admin for a new one.';

interface OpenSession {
  readonly token: string;
  readonly staff: StaffView;
}

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  /** Checks the password and returns a new session token for the browser's cookie. */
  async login({ email, password }: Login): Promise<OpenSession> {
    const staff = await this.prisma.staff.findUnique({ where: { email } });
    const valid = await this.checkPassword(staff, password);
    if (staff === null || !valid || !staff.active) {
      // The same answer whether the email or the password is wrong.
      throw new UnauthorizedException('Wrong email or password');
    }
    return this.prisma.$transaction((tx) => openSession(tx, staff));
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

  /** Whose password link this is, so the page can greet them before they choose a password. */
  async checkLink(token: string): Promise<Pick<StaffView, 'fullName' | 'email'>> {
    const staff = await this.prisma.staff.findFirst({ where: usableLink(token) });
    if (staff === null) throw new GoneException(INVALID_LINK);
    return { fullName: staff.fullName, email: staff.email };
  }

  /** Uses up a password link: sets the password, ends every other session, and logs in. */
  async setPassword({ token, password }: SetPassword): Promise<OpenSession> {
    // Checked first, because hashing a password is deliberately slow.
    await this.checkLink(token);
    const passwordHash = await hashPassword(password);
    return this.prisma.$transaction(async (tx) => {
      // The condition makes sure that a link works once, even when it is sent twice together.
      const [staff] = await tx.staff.updateManyAndReturn({
        where: usableLink(token),
        data: { passwordHash, linkHash: null, linkExpiresAt: null },
      });
      if (staff === undefined) throw new GoneException(INVALID_LINK);
      await tx.session.deleteMany({ where: { staffId: staff.id } });
      await auditStaff(tx, staff, 'staff.password_set', { type: 'staff', id: staff.id });
      return openSession(tx, staff);
    });
  }

  /** Changes the own password and ends the sessions on all other devices. */
  async changePassword(
    { id }: StaffView,
    currentToken: string,
    { currentPassword, password }: ChangePassword,
  ): Promise<void> {
    const staff = await this.prisma.staff.findUniqueOrThrow({ where: { id } });
    if (!(await this.checkPassword(staff, currentPassword))) {
      throw new BadRequestException('Your current password is wrong');
    }
    const passwordHash = await hashPassword(password);
    await this.prisma.$transaction(async (tx) => {
      await tx.staff.update({
        where: { id },
        data: { passwordHash, linkHash: null, linkExpiresAt: null, failedLogins: 0 },
      });
      await tx.session.deleteMany({
        where: { staffId: id, tokenHash: { not: hashToken(currentToken) } },
      });
      await auditStaff(tx, staff, 'staff.password_changed', { type: 'staff', id });
    });
  }

  /** Counts wrong passwords, and refuses to check any for a while after too many. */
  private async checkPassword(staff: Staff | null, password: string): Promise<boolean> {
    if (staff?.lockedUntil && staff.lockedUntil > new Date()) {
      throw new HttpException(
        'Too many wrong passwords. Try again in a few minutes.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const valid = await verifyPassword(password, staff?.passwordHash ?? null);
    if (!valid && staff !== null) await this.recordFailure(staff.id);
    return valid;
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

async function openSession(tx: Prisma.TransactionClient, staff: Staff): Promise<OpenSession> {
  const token = createToken();
  await tx.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  await tx.session.create({
    data: {
      tokenHash: hashToken(token),
      staffId: staff.id,
      expiresAt: new Date(Date.now() + SESSION_LIFETIME_MS),
    },
  });
  await tx.staff.update({
    where: { id: staff.id },
    data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() },
  });
  await auditStaff(tx, staff, 'staff.logged_in', { type: 'staff', id: staff.id });
  return { token, staff: toStaffView(staff) };
}

function usableLink(token: string): Prisma.StaffWhereInput {
  return { linkHash: hashToken(token), linkExpiresAt: { gt: new Date() }, active: true };
}

function toStaffView(staff: Staff): StaffView {
  const { id, fullName, email, role, department } = staff;
  return { id, fullName, email, role, department };
}
