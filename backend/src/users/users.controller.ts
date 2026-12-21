import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import { Roles } from '../auth/decorators';
import type { AuthUser } from '../common/current-user';
import { CurrentUser } from '../common/current-user';
import { Role } from '../common/enums';
import { UpdateRoleDto, UsersQueryDto } from './dto/users-query.dto';
import { UsersService } from './users.service';

@Controller('users')
export class UsersController {
  constructor(private users: UsersService) {}

  /** Any logged-in user: to choose a supervising lecturer. */
  @Get('lecturers')
  lecturers(@Query() query: UsersQueryDto) {
    return this.users.lecturers(query.q, query);
  }

  @Get()
  @Roles(Role.ADMIN)
  findAll(@Query() query: UsersQueryDto) {
    return this.users.findAll(query);
  }

  @Patch(':id/role')
  @Roles(Role.ADMIN)
  updateRole(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRoleDto,
  ) {
    return this.users.updateRole(admin.id, id, dto.role);
  }
}
