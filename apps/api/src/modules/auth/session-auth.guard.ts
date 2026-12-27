import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { User } from '../users/user.entity';
import { SessionService } from './session.service';
import { readSessionToken, writeRotatedSession } from './session-transport';
import { ConfigService } from '@nestjs/config';

export interface AuthenticatedRequest extends Request {
  currentUser?: User;
  sessionId?: string;
}

@Injectable()
export class SessionAuthGuard implements CanActivate {
  constructor(
    private readonly sessions: SessionService,
    private readonly config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const response = context.switchToHttp().getResponse<Response>();
    const rawToken = readSessionToken(request);
    const resolved = await this.sessions.resolve(rawToken, { rotate: true });
    if (!resolved) {
      throw new UnauthorizedException();
    }
    request.currentUser = resolved.user;
    request.sessionId = resolved.sessionId;
    if (resolved.rotatedToken) {
      writeRotatedSession(
        request,
        response,
        this.config.getOrThrow<string>('apiUrl'),
        resolved.rotatedToken,
      );
    }
    return true;
  }
}
