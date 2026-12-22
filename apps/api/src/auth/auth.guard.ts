import {
  createParamDecorator,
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
    const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic === true) return true;

    const request = context.switchToHttp().getRequest<StaffRequest>();
    const token = readSessionToken(request);
    const staff = token === null ? null : await this.auth.findStaff(token);
    if (staff === null) throw new UnauthorizedException('Please log in');
    request.staff = staff;
    return true;
  }
}

export function readSessionToken(request: Request): string | null {
  for (const part of (request.headers.cookie ?? '').split(';')) {
    const [name, value] = part.trim().split('=');
    if (name === SESSION_COOKIE && value) return value;
  }
  return null;
}
