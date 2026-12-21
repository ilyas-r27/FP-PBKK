import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Roles } from '../auth/decorators';
import type { AuthUser } from '../common/current-user';
import { CurrentUser } from '../common/current-user';
import { Role } from '../common/enums';
import { DeleteFilesOnErrorInterceptor } from '../uploads/delete-files-on-error.interceptor';
import { imageUpload } from '../uploads/upload.options';
import {
  AvailabilityQueryDto,
  CreateEquipmentDto,
  EquipmentQueryDto,
  UpdateEquipmentDto,
} from './dto/equipment.dto';
import { EquipmentService } from './equipment.service';

@Controller('equipment')
export class EquipmentController {
  constructor(private equipment: EquipmentService) {}

  @Get()
  findAll(@Query() query: EquipmentQueryDto, @CurrentUser() user: AuthUser) {
    return this.equipment.findAll(query, user);
  }

  /** e.g. GET /equipment/availability?start=...&end=... */
  @Get('availability')
  availability(@Query() query: AvailabilityQueryDto) {
    return this.equipment.availabilityFor(query);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.equipment.findOne(id);
  }

  @Post()
  @Roles(Role.ADMIN)
  create(@Body() dto: CreateEquipmentDto) {
    return this.equipment.create(dto);
  }

  @Patch(':id')
  @Roles(Role.ADMIN)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEquipmentDto,
  ) {
    return this.equipment.update(id, dto);
  }

  @Delete(':id')
  @Roles(Role.ADMIN)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.equipment.remove(id);
  }

  /** multipart/form-data with one `photo` part; replaces the old photo. */
  @Put(':id/photo')
  @Roles(Role.ADMIN)
  @UseInterceptors(
    DeleteFilesOnErrorInterceptor,
    FileInterceptor('photo', imageUpload('equipment')),
  )
  setPhoto(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.equipment.setPhoto(id, file);
  }
}
