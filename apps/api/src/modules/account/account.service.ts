import { ConflictException, Injectable } from '@nestjs/common';
import { StoredImages } from '../../storage/stored-images.service';
import { AuthService } from '../auth/auth.service';
import { SessionService } from '../auth/session.service';
import { GuildsService } from '../guilds/guilds.service';
import { toUserResponse, UserResponseDto } from '../users/user.dto';
import { UsersService } from '../users/users.service';

/** Password-confirmed changes to the account identity, and its deletion. */
@Injectable()
export class AccountService {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly users: UsersService,
    private readonly guilds: GuildsService,
    private readonly images: StoredImages,
  ) {}

  async changeEmail(
    userId: string,
    email: string,
    currentPassword: string,
    ip: string | null,
  ): Promise<UserResponseDto> {
    await this.auth.assertPassword(userId, currentPassword);
    const user = await this.users.changeEmail(userId, email);
    await this.auth.recordEvent('email_change', userId, ip);
    return toUserResponse(user, this.images);
  }

  async changeUsername(
    userId: string,
    username: string,
    currentPassword: string,
    ip: string | null,
  ): Promise<UserResponseDto> {
    await this.auth.assertPassword(userId, currentPassword);
    const user = await this.users.changeUsername(userId, username);
    await this.auth.recordEvent('username_change', userId, ip);
    return toUserResponse(user, this.images);
  }

  /**
   * Deletes the account and signs out all of its sessions. Refused while the
   * user owns guilds, since deleting an owner would delete their guilds.
   */
  async deleteAccount(
    userId: string,
    currentPassword: string,
    ip: string | null,
  ): Promise<void> {
    await this.auth.assertPassword(userId, currentPassword);
    const sessionIds = (await this.sessions.listActive(userId)).map(
      (session) => session.id,
    );
    await this.users.deleteUser(userId, async (manager) => {
      const owned = await this.guilds.namesOwnedBy(userId, manager);
      if (owned.length > 0) {
        throw new ConflictException(
          `Delete the guilds you own first: ${owned.join(', ')}`,
        );
      }
    });
    this.sessions.disconnectSockets(sessionIds);
    // The user is gone, so the event is kept without a user id.
    await this.auth.recordEvent('account_delete', null, ip);
  }
}
