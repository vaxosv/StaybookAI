import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { SchemaPipe } from '../common/http/schema.pipe';
import { AuthService } from './auth.service';
import { login } from './auth.schemas';

@Controller()
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Get('session')
  status(@Req() request: Request) {
    return this.auth.currentSession(request);
  }

  @Post('auth/local')
  local(@Req() request: Request) {
    return this.auth.signInLocal(request);
  }

  @Post('auth/google')
  google(
    @Req() request: Request,
    @Body(new SchemaPipe(login)) body: { idToken: string },
  ) {
    return this.auth.signInWithGoogle(request, body.idToken);
  }

  @Post('auth/logout')
  logout(@Req() request: Request) {
    return this.auth.logout(request);
  }
}
