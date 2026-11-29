import { ConfigService } from '@nestjs/config';
import {
  InMemoryDisk,
  S3Disk,
  type StorageModuleOptions,
} from '@nestjs/storage';
import { IMAGES_DISK } from './images';

const TEST_SIGNING_KEY = 'guildcore-test-signing-key-0123456789';

export function createStorageOptions(
  config: ConfigService,
): StorageModuleOptions {
  if (config.getOrThrow<string>('nodeEnv') === 'test') {
    return {
      default: IMAGES_DISK,
      disks: {
        [IMAGES_DISK]: new InMemoryDisk({
          signedUrls: {
            baseUrl: `${config.getOrThrow<string>('apiUrl')}/files`,
            keys: [TEST_SIGNING_KEY],
          },
        }),
      },
    };
  }

  const endpoint = config.get<string>('s3Endpoint');
  return {
    default: IMAGES_DISK,
    disks: {
      [IMAGES_DISK]: new S3Disk({
        bucket: config.getOrThrow<string>('s3Bucket'),
        region: config.getOrThrow<string>('s3Region'),
        credentials: {
          accessKeyId: config.getOrThrow<string>('awsAccessKeyId'),
          secretAccessKey: config.getOrThrow<string>('awsSecretAccessKey'),
        },
        ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
      }),
    },
  };
}
