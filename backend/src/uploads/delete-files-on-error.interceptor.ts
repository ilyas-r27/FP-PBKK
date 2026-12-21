import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Request } from 'express';
import { Observable, catchError, from, switchMap, throwError } from 'rxjs';
import { removeFiles } from './files.util';

/**
 * Multer writes the files BEFORE validation and before the handler runs.
 * If anything fails afterwards, the files would stay on disk with nothing
 * pointing at them, so this interceptor deletes them.
 * Must be listed BEFORE FileInterceptor/FilesInterceptor so that it wraps it.
 */
@Injectable()
export class DeleteFilesOnErrorInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<Request>();
    return next.handle().pipe(
      catchError((error: unknown) => {
        const files = [
          ...(req.file ? [req.file] : []),
          ...(Array.isArray(req.files) ? req.files : []),
        ];
        return from(removeFiles(files.map((f) => f.path))).pipe(
          switchMap(() => throwError(() => error)),
        );
      }),
    );
  }
}
