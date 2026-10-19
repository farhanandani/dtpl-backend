import { Test, TestingModule } from '@nestjs/testing';
import { MasterSubKategoriController } from './master-sub-kategori.controller';
import { MasterSubKategoriService } from './master-sub-kategori.service';

describe('MasterSubKategoriController', () => {
  let controller: MasterSubKategoriController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [MasterSubKategoriController],
      providers: [MasterSubKategoriService],
    }).compile();

    controller = module.get<MasterSubKategoriController>(
      MasterSubKategoriController,
    );
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
