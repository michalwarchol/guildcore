import { Injectable } from '@nestjs/common';
import { InjectDisk, type StorageDisk } from '@nestjs/storage';
import { IMAGES_DISK, IMAGE_URL_TTL } from './images';

@Injectable()
export class StoredImages {
  constructor(@InjectDisk(IMAGES_DISK) private readonly disk: StorageDisk) {}

  sign(key: string): Promise<string>;
  sign(key: string | null): Promise<string | null>;
  sign(key: string | null): Promise<string | null> {
    if (key === null) {
      return Promise.resolve(null);
    }
    return this.disk.signedUrl(key, { expiresIn: IMAGE_URL_TTL });
  }

  signDownload(key: string, filename: string): Promise<string> {
    return this.disk.signedUrl(key, {
      expiresIn: IMAGE_URL_TTL,
      filename,
      disposition: 'attachment',
    });
  }

  async discard(key: string): Promise<void> {
    await this.disk.delete(key);
  }

  async discardMany(keys: readonly string[]): Promise<string[]> {
    const results = await Promise.allSettled(
      keys.map((key) => this.disk.delete(key)),
    );
    return keys.filter((_, index) => results[index].status === 'rejected');
  }
}
