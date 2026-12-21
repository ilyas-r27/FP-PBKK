import { Controller, Get, Query } from '@nestjs/common';
import { IsIn, IsOptional } from 'class-validator';
import { Roles } from '../auth/decorators';
import { Role } from '../common/enums';
import { DashboardService } from './dashboard.service';

class DashboardQueryDto {
  @IsOptional()
  @IsIn(['week', 'month'])
  period: 'week' | 'month' = 'week';
}

@Controller('dashboard')
@Roles(Role.ADMIN)
export class DashboardController {
  constructor(private dashboard: DashboardService) {}

  @Get()
  summary(@Query() query: DashboardQueryDto) {
    return this.dashboard.summary(query.period);
  }
}
