import type { Request } from 'express';
import type { ClientInfo } from './session.service';

export function clientIp(request: Request): string | null {
  return request.ip ?? null;
}

export function clientInfo(request: Request): ClientInfo {
  return {
    ip: clientIp(request),
    userAgent: request.header('user-agent') ?? null,
  };
}
