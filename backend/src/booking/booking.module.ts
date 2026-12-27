import { Module } from '@nestjs/common';
import { SessionModule } from '../auth/session.module';
import { BookingController } from './booking.controller';
import { PostgresBookingStore } from './postgres-booking.store';

@Module({
  imports: [SessionModule],
  controllers: [BookingController],
  providers: [PostgresBookingStore],
  exports: [PostgresBookingStore],
})
export class BookingModule {}
