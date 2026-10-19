import { Test, TestingModule } from '@nestjs/testing';
import { MasterSatuanService } from './master-satuan.service';

describe('MasterSatuanService', () => {
  let service: MasterSatuanService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [MasterSatuanService],
    }).compile();

    service = module.get<MasterSatuanService>(MasterSatuanService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
