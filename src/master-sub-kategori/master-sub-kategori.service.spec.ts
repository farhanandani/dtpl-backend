import { Test, TestingModule } from '@nestjs/testing';
import { MasterSubKategoriService } from './master-sub-kategori.service';

describe('MasterSubKategoriService', () => {
  let service: MasterSubKategoriService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [MasterSubKategoriService],
    }).compile();

    service = module.get<MasterSubKategoriService>(MasterSubKategoriService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
