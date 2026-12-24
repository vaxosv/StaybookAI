import { Module } from '@nestjs/common';
import { Pool } from 'pg';
import { AuthModule } from '../auth/auth.module';
import { BookingModule } from '../booking/booking.module';
import { POSTGRES } from '../database/database-token';
import { McpController } from './mcp.controller';
import { McpTokenController } from './mcp-token.controller';
import { McpTokenStore } from './mcp-token.store';

@Module({
  imports: [AuthModule, BookingModule],
  controllers: [McpController, McpTokenController],
  providers: [{ provide: McpTokenStore, useFactory: (pool: Pool) => new McpTokenStore(pool), inject: [POSTGRES] }],
})
export class McpModule {}
