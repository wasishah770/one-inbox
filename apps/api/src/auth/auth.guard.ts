import {
  createParamDecorator,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { StaffView } from '@one-inbox/shared';
import type { Request } from 'express';
import { AuthService } from './auth.service.js';

export const SESSION_COOKIE = 'one_inbox_session';

const IS_PUBLIC = 'isPublic';

/** Opens a route to people who are not logged in. Every other route needs a session. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

const ADMIN_ONLY = 'adminOnly';

/** Closes a route to everyone but admins. */
export const AdminOnly = () => SetMetadata(ADMIN_ONLY, true);

type StaffRequest = Request & { staff?: StaffView };

/** The logged-in staff member. */
export const CurrentStaff = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const { staff } = context.switchToHttp().getRequest<StaffRequest>();
  if (staff === undefined) throw new UnauthorizedException('Please log in');
  return staff;
});

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.isMarked(IS_PUBLIC, context)) return true;

    const request = context.switchToHttp().getRequest<StaffRequest>();
    const token = readSessionToken(request);
    const staff = token === null ? null : await this.auth.findStaff(token);
    if (staff === null) throw new UnauthorizedException('Please log in');
    if (staff.role !== 'ADMIN' && this.isMarked(ADMIN_ONLY, context)) {
      throw new ForbiddenException('Only admins can do this');
    }
    request.staff = staff;
    return true;
  }

  private isMarked(key: string, context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    return this.reflector.getAllAndOverride<boolean | undefined>(key, targets) === true;
  }
}

export function readSessionToken(request: Request): string | null {
  return readCookie(request, SESSION_COOKIE);
}

export function readCookie(request: Request, wanted: string): string | null {
  for (const part of (request.headers.cookie ?? '').split(';')) {
    const [name, value] = part.trim().split('=');
    if (name === wanted && value) return value;
  }
  return null;
}
