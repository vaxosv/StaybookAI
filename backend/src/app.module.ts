import { Module } from '@nestjs/common';
import { BookingModule } from './booking/booking.module';
import { AuthModule } from './auth/auth.module';
import { DatabaseModule } from './database/database.module';

@Module({ imports: [DatabaseModule, AuthModule, BookingModule] })
export class AppModule {}
