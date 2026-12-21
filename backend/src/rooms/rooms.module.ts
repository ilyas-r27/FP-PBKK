import { Module } from '@nestjs/common';
import { FacilitiesController } from './facilities.controller';
import { RoomsController } from './rooms.controller';
import { RoomsService } from './rooms.service';

@Module({
  controllers: [RoomsController, FacilitiesController],
  providers: [RoomsService],
})
export class RoomsModule {}
