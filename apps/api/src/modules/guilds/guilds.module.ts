import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PresenceModule } from '../presence/presence.module';
import { UsersModule } from '../users/users.module';
import { GuildInvitation } from './guild-invitation.entity';
import { GuildMember } from './guild-member.entity';
import { Guild } from './guild.entity';
import { GuildsController } from './guilds.controller';
import { GuildsService } from './guilds.service';
import { InvitationsController } from './invitations.controller';
import { InvitationsService } from './invitations.service';
import { MemberRole } from './member-role.entity';
import { PresenceGateway } from './presence.gateway';
import { Role } from './role.entity';

@Module({
  imports: [
    AuthModule,
    NotificationsModule,
    PresenceModule,
    UsersModule,
    TypeOrmModule.forFeature([
      Guild,
      GuildMember,
      Role,
      MemberRole,
      GuildInvitation,
    ]),
  ],
  controllers: [GuildsController, InvitationsController],
  providers: [GuildsService, InvitationsService, PresenceGateway],
  exports: [GuildsService],
})
export class GuildsModule {}
