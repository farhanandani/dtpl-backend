import { Test, TestingModule } from '@nestjs/testing';
import { MasterSatuanController } from './master-satuan.controller';
import { MasterSatuanService } from './master-satuan.service';

describe('MasterSatuanController', () => {
  let controller: MasterSatuanController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [MasterSatuanController],
      providers: [MasterSatuanService],
    }).compile();

    controller = module.get<MasterSatuanController>(MasterSatuanController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
