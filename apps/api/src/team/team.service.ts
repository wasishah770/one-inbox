import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { AddStaff, PasswordLink, StaffView, TeamMember, UpdateStaff } from '@one-inbox/shared';
import { auditStaff } from '../audit/audit.js';
import { createToken, hashToken } from '../auth/tokens.js';
import { isUniqueViolation } from '../database/errors.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma, Staff } from '../generated/prisma/client.js';
import { Mailer } from '../mail/mailer.js';

const LINK_LIFETIME_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * Staff accounts, managed by admins. An admin never sees or chooses anyone's password: the person
 * gets a link that works once, and sets their own.
 */
@Injectable()
export class TeamService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: Mailer,
  ) {}

  async list(): Promise<TeamMember[]> {
    const staff = await this.prisma.staff.findMany({
      orderBy: [{ active: 'desc' }, { fullName: 'asc' }],
    });
    return staff.map(toMember);
  }

  async add(admin: StaffView, { fullName, email, department }: AddStaff): Promise<PasswordLink> {
    const link = newLink();
    let person: Staff;
    try {
      person = await this.prisma.$transaction(async (tx) => {
        const added = await tx.staff.create({
          data: { fullName, email, ...access(department), ...link.stored },
        });
        const entity = { type: 'staff', id: added.id } as const;
        await auditStaff(tx, admin, 'staff.added', entity, { email, department });
        return added;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Someone with this email address already has an account');
      }
      throw error;
    }
    return this.deliver(admin, person, link);
  }

  async update(
    admin: StaffView,
    id: string,
    { fullName, department, active }: UpdateStaff,
  ): Promise<void> {
    if (id === admin.id && (!active || department !== null)) {
      // This also guarantees that there is always an admin left.
      throw new ConflictException('You cannot remove your own admin access. Ask another admin.');
    }
    await this.prisma.$transaction(async (tx) => {
      await lockAdmins(tx, admin);
      const before = await tx.staff.findUnique({ where: { id } });
      if (before === null) throw new NotFoundException('Staff member not found');
      await tx.staff.update({
        where: { id },
        data: {
          fullName,
          active,
          ...access(department),
          ...(active ? {} : { linkHash: null, linkExpiresAt: null }),
        },
      });
      // Someone who is switched off is logged out everywhere at once.
      if (!active) await tx.session.deleteMany({ where: { staffId: id } });
      await auditStaff(
        tx,
        admin,
        'staff.updated',
        { type: 'staff', id },
        {
          before: {
            fullName: before.fullName,
            department: before.department,
            active: before.active,
          },
          after: { fullName, department, active },
        },
      );
    });
  }

  /** A new link for someone who lost theirs or forgot their password. Older links stop working. */
  async createLink(admin: StaffView, id: string): Promise<PasswordLink> {
    const link = newLink();
    const person = await this.prisma.$transaction(async (tx) => {
      const [updated] = await tx.staff.updateManyAndReturn({
        where: { id, active: true },
        data: link.stored,
      });
      if (updated === undefined) {
        throw new NotFoundException('This account does not exist or is switched off');
      }
      await auditStaff(tx, admin, 'staff.link_created', { type: 'staff', id });
      return updated;
    });
    return this.deliver(admin, person, link);
  }

  /**
   * Emails the link once it is saved. The admin gets it as well, so that a lost or failed email
   * does not keep anybody out.
   */
  private async deliver(
    admin: StaffView,
    { id, fullName, email, passwordHash }: Staff,
    { token, expiresAt }: NewLink,
  ): Promise<PasswordLink> {
    const delivery = await this.mailer.sendPasswordLink({
      to: { name: fullName, address: email },
      isNewAccount: passwordHash === null,
      token,
      expiresAt,
    });
    if (delivery !== 'NOT_SENT') {
      const action = delivery === 'SENT' ? 'staff.link_emailed' : 'staff.link_email_failed';
      await auditStaff(this.prisma, admin, action, { type: 'staff', id });
    }
    return { staffId: id, email, delivery, token, expiresAt };
  }
}

/** Two admins who remove each other at the same moment must not both succeed. */
async function lockAdmins(tx: Prisma.TransactionClient, admin: StaffView): Promise<void> {
  const admins = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM staff WHERE role = 'ADMIN' AND active ORDER BY id FOR UPDATE`;
  if (!admins.some(({ id }) => id === admin.id)) {
    throw new ConflictException('You are no longer an admin');
  }
}

function access(department: AddStaff['department']) {
  return { department, role: department === null ? ('ADMIN' as const) : ('REVIEWER' as const) };
}

type NewLink = ReturnType<typeof newLink>;

function newLink() {
  const token = createToken();
  const linkExpiresAt = new Date(Date.now() + LINK_LIFETIME_MS);
  return {
    token,
    expiresAt: linkExpiresAt.toISOString(),
    stored: { linkHash: hashToken(token), linkExpiresAt },
  };
}

function toMember(staff: Staff): TeamMember {
  const state = !staff.active ? 'OFF' : staff.passwordHash === null ? 'INVITED' : 'ACTIVE';
  return {
    id: staff.id,
    fullName: staff.fullName,
    email: staff.email,
    department: staff.role === 'ADMIN' ? null : staff.department,
    state,
    lastLoginAt: staff.lastLoginAt?.toISOString() ?? null,
    linkExpiresAt: staff.linkExpiresAt?.toISOString() ?? null,
  };
}
