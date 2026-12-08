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

type UploadedFiles =
  StoredUpload[] | Record<string, StoredUpload[] | undefined> | undefined;

interface UploadRequest {
  file?: StoredUpload;
  files?: UploadedFiles;
}

/**
 * Deletes what `FileInterceptor()` or `FileFieldsInterceptor()` stored when the handler
 * fails. A handler keeps its files by calling `commitUpload()` once they are referenced.
 */
@Injectable()
export class DiscardFailedUploadInterceptor implements NestInterceptor {
  constructor(private readonly images: StoredImages) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      catchError((error: unknown) => {
        const request = context.switchToHttp().getRequest<UploadRequest>();
        const keys = uploadedKeys(request);
        if (keys.length === 0) {
          return throwError(() => error);
        }
        return from(this.images.discardMany(keys)).pipe(
          switchMap(() => throwError(() => error)),
        );
      }),
    );
  }
}

export function uploadedKeys(request: object): string[] {
  const { file, files } = request as UploadRequest;
  const stored: StoredUpload[] = [];
  if (file) {
    stored.push(file);
  }
  if (Array.isArray(files)) {
    stored.push(...files);
  } else if (files) {
    for (const list of Object.values(files)) {
      stored.push(...(list ?? []));
    }
  }
  return stored.flatMap((upload) =>
    typeof upload.key === 'string' ? [upload.key] : [],
  );
}

export function commitUpload(request: object): void {
  delete (request as UploadRequest).file;
  delete (request as UploadRequest).files;
}
