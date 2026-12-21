import { Module } from '@nestjs/common';
import { BookingsModule } from '../bookings/bookings.module';
import { JobsService } from './jobs.service';

@Module({
  imports: [BookingsModule],
  providers: [JobsService],
})
export class JobsModule {}
