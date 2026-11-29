import { Global, Module } from '@nestjs/common';
import { DiscardFailedUploadInterceptor } from './discard-failed-upload.interceptor';
import { StoredImages } from './stored-images.service';

@Global()
@Module({
  providers: [StoredImages, DiscardFailedUploadInterceptor],
  exports: [StoredImages, DiscardFailedUploadInterceptor],
})
export class ImagesModule {}
