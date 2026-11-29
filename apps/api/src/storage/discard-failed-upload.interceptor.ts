import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { StoredUpload } from '@nestjs/storage';
import { Observable, from, throwError } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { StoredImages } from './stored-images.service';

@Injectable()
export class DiscardFailedUploadInterceptor implements NestInterceptor {
  constructor(private readonly images: StoredImages) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      catchError((error: unknown) => {
        const request = context
          .switchToHttp()
          .getRequest<{ file?: StoredUpload }>();
        const key = request.file?.key;
        if (!key) {
          return throwError(() => error);
        }
        return from(
          this.images.discard(key).then(
            () => undefined,
            () => undefined,
          ),
        ).pipe(switchMap(() => throwError(() => error)));
      }),
    );
  }
}

export function commitUpload(request: object): void {
  delete (request as { file?: StoredUpload }).file;
}
