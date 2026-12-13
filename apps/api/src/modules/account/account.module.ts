import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { GuildsModule } from '../guilds/guilds.module';
import { UsersModule } from '../users/users.module';
import { AccountController } from './account.controller';
import { AccountService } from './account.service';

/** Account settings that span auth, users and guilds. */
@Module({
  imports: [AuthModule, UsersModule, GuildsModule],
  controllers: [AccountController],
  providers: [AccountService],
})
export class AccountModule {}
