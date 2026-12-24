import { Module } from '@nestjs/common';
import { BookingModule } from './booking/booking.module';
import { AuthModule } from './auth/auth.module';
import { DatabaseModule } from './database/database.module';
import { McpModule } from './mcp/mcp.module';
import { TracingShutdown } from './ai/tracing';

@Module({ imports: [DatabaseModule, AuthModule, BookingModule, McpModule], providers: [TracingShutdown] })
export class AppModule {}
