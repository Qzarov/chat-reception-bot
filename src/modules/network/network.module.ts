import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppConfigModule } from '@modules/config';
import { UserModule } from '@modules/user';
import { CoffeeInvitationEntity, NetworkProfileEntity } from './entities';
import { NetworkService } from './network.service';
import { OpenRouterService } from './openrouter.service';

@Module({
  imports: [
    AppConfigModule,
    UserModule,
    TypeOrmModule.forFeature([NetworkProfileEntity, CoffeeInvitationEntity]),
  ],
  providers: [NetworkService, OpenRouterService],
  exports: [NetworkService, OpenRouterService],
})
export class NetworkModule {}
