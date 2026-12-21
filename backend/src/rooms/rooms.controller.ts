import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { Roles } from '../auth/decorators';
import type { AuthUser } from '../common/current-user';
import { CurrentUser } from '../common/current-user';
import { Role } from '../common/enums';
import { DeleteFilesOnErrorInterceptor } from '../uploads/delete-files-on-error.interceptor';
import { imageUpload } from '../uploads/upload.options';
import { CreateRoomDto, UpdateRoomDto } from './dto/room.dto';
import { RoomsQueryDto, ScheduleQueryDto } from './dto/rooms-query.dto';
import { MAX_PHOTOS_PER_ROOM, RoomsService } from './rooms.service';

@Controller('rooms')
export class RoomsController {
  constructor(private rooms: RoomsService) {}

  @Get()
  findAll(@Query() query: RoomsQueryDto, @CurrentUser() user: AuthUser) {
    return this.rooms.findAll(query, user);
  }

  @Get('buildings')
  buildings() {
    return this.rooms.buildings();
  }

  @Get(':id')
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.rooms.findOne(id, user);
  }

  @Get(':id/schedule')
  schedule(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ScheduleQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.rooms.schedule(id, query, user);
  }

  @Post()
  @Roles(Role.ADMIN)
  create(@Body() dto: CreateRoomDto) {
    return this.rooms.create(dto);
  }

  @Patch(':id')
  @Roles(Role.ADMIN)
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRoomDto) {
    return this.rooms.update(id, dto);
  }

  @Delete(':id')
  @Roles(Role.ADMIN)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.rooms.remove(id);
  }

  /** multipart/form-data with one or more `photos` parts. */
  @Post(':id/photos')
  @Roles(Role.ADMIN)
  @UseInterceptors(
    DeleteFilesOnErrorInterceptor,
    FilesInterceptor(
      'photos',
      MAX_PHOTOS_PER_ROOM,
      imageUpload('rooms', MAX_PHOTOS_PER_ROOM),
    ),
  )
  addPhotos(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFiles() files: Express.Multer.File[],
  ) {
    return this.rooms.addPhotos(id, files);
  }

  @Delete(':id/photos/:photoId')
  @Roles(Role.ADMIN)
  removePhoto(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('photoId', ParseUUIDPipe) photoId: string,
  ) {
    return this.rooms.removePhoto(id, photoId);
  }
}
