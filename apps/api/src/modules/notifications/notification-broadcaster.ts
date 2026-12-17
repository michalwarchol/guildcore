import { Injectable } from '@nestjs/common';
import type { Server } from 'socket.io';
import { userRoom } from '../auth/session-sockets';
import type {
  NotificationCreatedEvent,
  NotificationReadEvent,
} from './notification.dto';

export const NOTIFICATION_CREATED_EVENT = 'notification.created';
export const NOTIFICATION_READ_EVENT = 'notification.read';

@Injectable()
export class NotificationBroadcaster {
  private server: Server | null = null;

  bind(server: Server): void {
    this.server = server;
  }

  created(userId: string, event: NotificationCreatedEvent): void {
    this.server?.to(userRoom(userId)).emit(NOTIFICATION_CREATED_EVENT, event);
  }

  read(userId: string, event: NotificationReadEvent): void {
    this.server?.to(userRoom(userId)).emit(NOTIFICATION_READ_EVENT, event);
  }
}
