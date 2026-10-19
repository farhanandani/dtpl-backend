import { Test, TestingModule } from '@nestjs/testing';
import { MasterKategoriService } from './master-kategori.service';

describe('MasterKategoriService', () => {
  let service: MasterKategoriService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [MasterKategoriService],
    }).compile();

    service = module.get<MasterKategoriService>(MasterKategoriService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
