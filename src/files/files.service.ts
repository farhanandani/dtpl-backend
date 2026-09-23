import {
  ForbiddenException,
  forwardRef,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@mikro-orm/nestjs';
import { v4 as uuidv4 } from 'uuid';
import { Files } from './entities/file.entity';
import { EntityRepository } from '@mikro-orm/core';
import { StorageService } from '@App/storage/storage.service';
import { AuthenticatedUser } from '@App/common/current-user.decorator';
import { PaginationDto } from '@App/common/dto/pagination.dto';
import { paginate } from '@App/common/utils/paginate.util';
import { UserRole } from '@App/enum/role.enum';

@Injectable()
export class FilesService {
  private readonly logger = new Logger(FilesService.name);

  constructor(
    @InjectRepository(Files)
    private readonly filesRepository: EntityRepository<Files>,
    private readonly storageService: StorageService,
  ) {}
  async upload(
    file: Express.Multer.File,
    currentUserId: string,
  ) {

    const extension = file.originalname.includes('.')
      ? file.originalname.slice(file.originalname.lastIndexOf('.') + 1)
      : '';
    const fileName = `${uuidv4()}${extension ? `.${extension}` : ''}`;
    const objectKey = `users/${currentUserId}/${fileName}`;

    await this.storageService.upload(objectKey, file.buffer, file.mimetype);

    try {
      const fileEntity = this.filesRepository.create({
        fileName,
        originalFileName: file.originalname,
        extension,
        bucket: this.storageService.bucket,
        objectKey,
        mimeType: file.mimetype,
        size: BigInt(file.size),
        uploadedBy: currentUserId,
      });

      await this.filesRepository.getEntityManager().persist(fileEntity);
      await this.filesRepository.getEntityManager().flush();

      return {
        id: fileEntity.id,
        createdAt: fileEntity.createdAt,
        updatedAt: fileEntity.updatedAt,
        fileName: fileEntity.fileName,
        originalFileName: fileEntity.originalFileName,
        extension: fileEntity.extension,
        bucket: fileEntity.bucket,
        objectKey: fileEntity.objectKey,
        mimeType: fileEntity.mimeType,
        size: fileEntity.size.toString(),
        uploadedBy: currentUserId,
      };
    } catch (error) {
      await this.storageService.delete(objectKey);
      throw error;
    }
  }

  async findById(fileId: string) {
    return this.filesRepository.findOneOrFail({ id: fileId });
  }

  async getFilesByUploader(
    currentUserId: string,
    paginationDto: PaginationDto,
    expire: number,
  ) {
    const result = await paginate(this.filesRepository, paginationDto, {
      uploadedBy: currentUserId,
    });
    const items = await Promise.all(
      result.items.map((f) => this.withSignedUrls(f, expire)),
    );
    return { ...result, items };
  }

  async getViewUrl(fileId: string, expire: number) {
    const file = await this.findById(fileId);
    return this.storageService.getSignedUrl(file.objectKey, {
      disposition: 'inline',
      expiresIn: expire,
    });
  }

  async getDownloadUrl(fileId: string, expire: number) {
    const file = await this.findById(fileId);
    return this.storageService.getSignedUrl(file.objectKey, {
      disposition: 'attachment',
      filename: file.originalFileName,
      expiresIn: expire,
    });
  }

  async deleteFile(fileId: string, currentUser: AuthenticatedUser) {
    const file = await this.findById(fileId);

    const isOwner = file.uploadedBy?.id === currentUser.userId;
    const isAdmin = currentUser.role === UserRole.ADMIN;
    if (!isOwner && !isAdmin) {
      throw new ForbiddenException('You are not allowed to delete this file');
    }

    await this.filesRepository.getEntityManager().remove(file);
    await this.filesRepository.getEntityManager().flush();

    try {
      await this.storageService.delete(file.objectKey);
    } catch (error) {
      this.logger.warn(
        `Failed to delete RustFS object ${file.objectKey}: ${error}`,
      );
    }

    return 'Success delete file';
  }

  private toFileResponse(file: Files) {
    return {
      id: file.id,
      createdAt: file.createdAt,
      updatedAt: file.updatedAt,
      fileName: file.fileName,
      originalFileName: file.originalFileName,
      extension: file.extension,
      bucket: file.bucket,
      objectKey: file.objectKey,
      mimeType: file.mimeType,
      size: file.size.toString(),
      uploadedBy: file.uploadedBy?.id ?? null,
    };
  }

  private async withSignedUrls(file: Files, expire: number) {
    const [viewUrl, downloadUrl] = await Promise.all([
      this.storageService.getSignedUrl(file.objectKey, {
        disposition: 'inline',
        expiresIn: expire,
      }),
      this.storageService.getSignedUrl(file.objectKey, {
        disposition: 'attachment',
        filename: file.originalFileName,
        expiresIn: expire,
      }),
    ]);
    return { ...this.toFileResponse(file), viewUrl, downloadUrl };
  }
}
