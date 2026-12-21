import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Response } from 'express';

/**
 * Turns the Prisma errors that are the client's fault into proper HTTP
 * answers instead of 500. Anything else is re-thrown as a 500 by Nest.
 */
@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter implements ExceptionFilter {
  catch(error: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const map: Record<string, [number, string]> = {
      P2002: [HttpStatus.CONFLICT, 'A record with this value already exists'],
      P2003: [HttpStatus.BAD_REQUEST, 'A related record does not exist'],
      P2025: [HttpStatus.NOT_FOUND, 'Record not found'],
    };
    const [statusCode, message] = map[error.code] ?? [
      HttpStatus.INTERNAL_SERVER_ERROR,
      'Internal server error',
    ];
    res.status(statusCode).json({ statusCode, message });
  }
}
