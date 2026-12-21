import { Controller, Get, Header, Param } from '@nestjs/common';
import { Public } from '../auth/decorators';
import { streamFile } from './files.util';

/**
 * Room and equipment photos are public information, so they can be shown
 * with a plain <img src>. Letters are NOT served here: they are private and
 * only available through GET /bookings/:id/letter.
 */
@Controller('files')
@Public()
export class FilesController {
  @Get('rooms/:fileName')
  @Header('Cache-Control', 'public, max-age=86400')
  roomPhoto(@Param('fileName') fileName: string) {
    return streamFile('rooms', fileName);
  }

  @Get('equipment/:fileName')
  @Header('Cache-Control', 'public, max-age=86400')
  equipmentPhoto(@Param('fileName') fileName: string) {
    return streamFile('equipment', fileName);
  }
}
