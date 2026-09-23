import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

@Injectable()
export class StorageService {
  private readonly client: S3Client;
  private readonly bucketName: string;

  constructor(private readonly configService: ConfigService) {
    this.bucketName = this.configService.get<string>('rustFs.rustfsBucket')!;

    this.client = new S3Client({
      endpoint: this.configService.get<string>('rustFs.rustfsEndpoint'),
      region: this.configService.get<string>('rustFs.rustfsRegion'),
      forcePathStyle: true,
      credentials: {
        accessKeyId: this.configService.get<string>('rustFs.rustfsAccessKey')!,
        secretAccessKey: this.configService.get<string>(
          'rustFs.rustfsSecretKey',
        )!,
      },
    });
  }

  get bucket(): string {
    return this.bucketName;
  }

  async upload(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucketName,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );
  }

  async delete(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.bucketName, Key: key }),
    );
  }

  async getSignedUrl(
    key: string,
    options: {
      disposition: 'inline' | 'attachment';
      filename?: string;
      expiresIn?: number;
    },
  ): Promise<string> {
    const contentDisposition =
      options.disposition === 'attachment'
        ? `attachment; filename="${options.filename}"`
        : 'inline';

    const command = new GetObjectCommand({
      Bucket: this.bucketName,
      Key: key,
      ResponseContentDisposition: contentDisposition,
    });

    return getSignedUrl(this.client, command, {
      expiresIn: options.expiresIn ?? 300,
    });
  }
}
