import { Test, TestingModule } from '@nestjs/testing';
import { MasterKategoriController } from './master-kategori.controller';
import { MasterKategoriService } from './master-kategori.service';

describe('MasterKategoriController', () => {
  let controller: MasterKategoriController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [MasterKategoriController],
      providers: [MasterKategoriService],
    }).compile();

    controller = module.get<MasterKategoriController>(MasterKategoriController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
