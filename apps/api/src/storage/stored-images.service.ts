import { Injectable } from '@nestjs/common';
import { InjectDisk, type StorageDisk } from '@nestjs/storage';
import { IMAGES_DISK, IMAGE_URL_TTL } from './images';

@Injectable()
export class StoredImages {
  constructor(@InjectDisk(IMAGES_DISK) private readonly disk: StorageDisk) {}

  sign(key: string | null): Promise<string | null> {
    if (key === null) {
      return Promise.resolve(null);
    }
    return this.disk.signedUrl(key, { expiresIn: IMAGE_URL_TTL });
  }

  async discard(key: string): Promise<void> {
    await this.disk.delete(key);
  }
}
