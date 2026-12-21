import { Module } from '@nestjs/common';
import { BookingNotificationsService } from './booking-notifications.service';
import { BookingsController } from './bookings.controller';
import { BookingsService } from './bookings.service';

@Module({
  controllers: [BookingsController],
  providers: [BookingsService, BookingNotificationsService],
  exports: [BookingNotificationsService],
})
export class BookingsModule {}
