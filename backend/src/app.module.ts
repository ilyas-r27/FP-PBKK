import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { AuthModule } from './auth/auth.module';
import { AvailabilityModule } from './availability/availability.module';
import { BookingsModule } from './bookings/bookings.module';
import { AppConfigModule } from './config/config.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { EquipmentModule } from './equipment/equipment.module';
import { JobsModule } from './jobs/jobs.module';
import { MailModule } from './mail/mail.module';
import { PrismaModule } from './prisma/prisma.module';
import { RoomsModule } from './rooms/rooms.module';
import { UploadsModule } from './uploads/uploads.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    // infrastructure (global)
    AppConfigModule,
    PrismaModule,
    MailModule,
    AvailabilityModule,
    ScheduleModule.forRoot(),
    // features
    AuthModule,
    UsersModule,
    RoomsModule,
    EquipmentModule,
    BookingsModule,
    DashboardModule,
    JobsModule,
    UploadsModule,
  ],
})
export class AppModule {}
