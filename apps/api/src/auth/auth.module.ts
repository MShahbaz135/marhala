import { Global, Module } from '@nestjs/common';
import { Messenger } from '../notifications/messenger';
import { ActorReader } from './actor';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

@Global()
@Module({ controllers: [AuthController], providers: [AuthService, ActorReader, Messenger], exports: [AuthService, ActorReader, Messenger] })
export class AuthModule {}
