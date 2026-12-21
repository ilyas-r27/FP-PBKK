import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { AuthUser } from '../common/current-user';
import { CurrentUser } from '../common/current-user';
import { DeleteFilesOnErrorInterceptor } from '../uploads/delete-files-on-error.interceptor';
import { pdfUpload } from '../uploads/upload.options';
import { BookingsService } from './bookings.service';
import {
  ApproveDto,
  BookingsQueryDto,
  CancelDto,
  CreateBookingDto,
  RejectDto,
  UpdateBookingDto,
} from './dto/booking.dto';

@Controller('bookings')
export class BookingsController {
  constructor(private bookings: BookingsService) {}

  /**
   * JSON, or multipart/form-data with the fields of CreateBookingDto and an
   * optional `letter` PDF part. Returns the created booking(s): more than one
   * when repeatWeeks > 1.
   */
  @Post()
  @UseInterceptors(
    DeleteFilesOnErrorInterceptor,
    FileInterceptor('letter', pdfUpload()),
  )
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateBookingDto,
    @UploadedFile() letter?: Express.Multer.File,
  ) {
    return this.bookings.create(user, dto, letter);
  }

  @Get()
  findAll(@CurrentUser() user: AuthUser, @Query() query: BookingsQueryDto) {
    return this.bookings.findAll(user, query);
  }

  /** Requests waiting for my decision (lecturer: step 1, admin: step 2). */
  @Get('approvals')
  approvals(@CurrentUser() user: AuthUser, @Query() query: BookingsQueryDto) {
    return this.bookings.approvals(user, query);
  }

  @Get(':id')
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.bookings.findOne(user, id);
  }

  /** The private letter: only requester, supervisor and admins. */
  @Get(':id/letter')
  letter(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.bookings.letter(user, id);
  }

  @Patch(':id')
  @UseInterceptors(
    DeleteFilesOnErrorInterceptor,
    FileInterceptor('letter', pdfUpload()),
  )
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBookingDto,
    @UploadedFile() letter?: Express.Multer.File,
  ) {
    return this.bookings.update(user, id, dto, letter);
  }

  @Post(':id/approve')
  @HttpCode(200)
  approve(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApproveDto,
  ) {
    return this.bookings.approve(user, id, dto.note);
  }

  @Post(':id/reject')
  @HttpCode(200)
  reject(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectDto,
  ) {
    return this.bookings.reject(user, id, dto.reason);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelDto,
  ) {
    return this.bookings.cancel(user, id, dto.reason);
  }

  @Delete(':id')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.bookings.remove(user, id);
  }
}
