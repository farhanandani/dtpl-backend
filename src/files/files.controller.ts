import {
  Controller,
  Get,
  Post,
  Param,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  ParseFilePipeBuilder,
  HttpStatus,
  Delete,
  Query,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes } from '@nestjs/swagger';
import { FilesService } from './files.service';
import { JwtAuthGuard } from '@App/auth/guards/jwt-auth.guard';
import { CurrentUser } from '@App/common/current-user.decorator';
import type { AuthenticatedUser } from '@App/common/current-user.decorator';
import { PaginationDto } from '@App/common/dto/pagination.dto';
import { SignedUrlQueryDto } from './dto/signed-url-query.dto';

const ALLOWED_FILE_TYPES =
  /^(application\/pdf|application\/msword|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document|application\/vnd\.ms-excel|application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet|image\/jpeg|image\/png)$/;

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;

@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('files')
export class FilesController {
  constructor(private readonly filesService: FilesService) {}

  @Post()
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: {
          type: 'string',
          format: 'binary',
        },
      },
    },
  })
  upload(
    @UploadedFile(
      new ParseFilePipeBuilder()
        .addFileTypeValidator({ fileType: ALLOWED_FILE_TYPES })
        .addMaxSizeValidator({ maxSize: MAX_FILE_SIZE_BYTES })
        .build({ errorHttpStatusCode: HttpStatus.BAD_REQUEST }),
    )
    file: Express.Multer.File,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.filesService.upload(file, currentUser.userId);
  }

  @Get()
  getMyUploads(
    @CurrentUser() currentUser: AuthenticatedUser,
    @Query() paginationDto: PaginationDto,
    @Query() query: SignedUrlQueryDto,
  ) {
    return this.filesService.getFilesByUploader(
      currentUser.userId,
      paginationDto,
      query.expires,
    );
  }

  @Get(':fileId/view')
  async view(
    @Param('fileId') fileId: string,
    @Query() query: SignedUrlQueryDto,
  ) {
    const url = await this.filesService.getViewUrl(fileId, query.expires);
    return { url };
  }

  @Get(':fileId/download')
  async download(
    @Param('fileId') fileId: string,
    @Query() query: SignedUrlQueryDto,
  ) {
    const url = await this.filesService.getDownloadUrl(fileId, query.expires);
    return { url };
  }

  @Delete(':fileId')
  deleteFile(
    @Param('fileId') fileId: string,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.filesService.deleteFile(fileId, currentUser);
  }
}
