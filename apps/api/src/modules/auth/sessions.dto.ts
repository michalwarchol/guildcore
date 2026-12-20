import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { AUTH_AUDIT_ACTIONS, AuthAuditEvent } from './auth-audit-event.entity';
import type { AuthAuditAction } from './auth-audit-event.entity';
import type { StoredSession } from './session-store';

export const ACTIVITY_DEFAULT_LIMIT = 20;
export const ACTIVITY_MAX_LIMIT = 50;

export class SessionResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ nullable: true, example: 'Mozilla/5.0 (X11; Linux x86_64)' })
  userAgent: string | null;

  @ApiProperty({ nullable: true, example: '203.0.113.7' })
  ip: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt: string;

  @ApiProperty({ format: 'date-time' })
  lastSeenAt: string;

  @ApiProperty({ format: 'date-time' })
  expiresAt: string;

  @ApiProperty({ description: 'True for the session making this request' })
  current: boolean;
}

export function toSessionResponse(
  session: StoredSession,
  currentSessionId: string,
): SessionResponseDto {
  return {
    id: session.id,
    userAgent: session.userAgent,
    ip: session.ip,
    createdAt: session.createdAt.toISOString(),
    lastSeenAt: session.lastSeenAt.toISOString(),
    expiresAt: session.expiresAt.toISOString(),
    current: session.id === currentSessionId,
  };
}

export class AuthActivityResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ enum: AUTH_AUDIT_ACTIONS })
  action: AuthAuditAction;

  @ApiProperty({ nullable: true, example: '203.0.113.7' })
  ip: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt: string;
}

export function toActivityResponse(
  event: AuthAuditEvent,
): AuthActivityResponseDto {
  return {
    id: event.id,
    action: event.action,
    ip: event.ip,
    createdAt: event.createdAt.toISOString(),
  };
}

export class ActivityQueryDto {
  @ApiPropertyOptional({
    minimum: 1,
    maximum: ACTIVITY_MAX_LIMIT,
    default: ACTIVITY_DEFAULT_LIMIT,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(ACTIVITY_MAX_LIMIT)
  limit?: number;
}
