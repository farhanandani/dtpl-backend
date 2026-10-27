import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  CancelPermintaanDto,
  CreatePermintaanDto,
  PermintaanQueryDto,
} from './permintaan.dto';
import { CreatePenawaranDto, UpdatePenawaranDto } from './penawaran.dto';

const UUID = '7f1c2a9e-3b4d-4e5f-8a6b-1c2d3e4f5a6b';

const errorsOf = async <T extends object>(cls: new () => T, body: object) =>
  (await validate(plainToInstance(cls, body))).map((e) => e.property).sort();

const validPermintaan = {
  itemName: 'Cabai merah keriting',
  masterKategoriId: UUID,
  masterSatuanId: UUID,
  quantity: 1000,
  minQuality: 'Segar, tidak busuk',
  neededDate: '2026-11-05',
  offerDeadline: '2026-11-01',
};

const validPenawaran = {
  permintaanId: UUID,
  productId: UUID,
  quantity: 600,
  unitPrice: 45000,
  estimatedDeliveryDate: '2026-11-04',
};

describe('Permintaan DTO', () => {
  it('menerima permintaan lengkap dan merapikan teks', async () => {
    const dto = plainToInstance(CreatePermintaanDto, {
      ...validPermintaan,
      itemName: '  Cabai  ',
      minQuality: ' Segar ',
    });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.itemName).toBe('Cabai');
    expect(dto.minQuality).toBe('Segar');
  });

  it('kualitas minimal dan batas waktu penawaran wajib diisi', async () => {
    const { minQuality: _q, offerDeadline: _d, ...rest } = validPermintaan;
    expect(await errorsOf(CreatePermintaanDto, rest)).toEqual([
      'minQuality',
      'offerDeadline',
    ]);
    expect(
      await errorsOf(CreatePermintaanDto, {
        ...validPermintaan,
        minQuality: '  ',
      }),
    ).toEqual(['minQuality']);
  });

  it('menolak jumlah 0, pecahan, dan format tanggal salah', async () => {
    expect(
      await errorsOf(CreatePermintaanDto, {
        ...validPermintaan,
        quantity: 0,
        neededDate: '05-11-2026',
        offerDeadline: '2026/11/01',
      }),
    ).toEqual(['neededDate', 'offerDeadline', 'quantity']);
    expect(
      await errorsOf(CreatePermintaanDto, {
        ...validPermintaan,
        quantity: 1.5,
      }),
    ).toEqual(['quantity']);
  });

  it('alasan pembatalan wajib diisi', async () => {
    expect(await errorsOf(CancelPermintaanDto, { reason: '  ' })).toEqual([
      'reason',
    ]);
  });

  it('query bawaan: urut batas waktu terdekat, menolak status asing', async () => {
    const dto = plainToInstance(PermintaanQueryDto, {});
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.sort).toBe('terdekat');
    expect(
      await errorsOf(PermintaanQueryDto, { status: 'menunggu', sort: 'harga' }),
    ).toEqual(['sort', 'status']);
  });
});

describe('Penawaran DTO', () => {
  it('menerima penawaran sebagian dengan harga desimal', async () => {
    expect(
      await errorsOf(CreatePenawaranDto, {
        ...validPenawaran,
        unitPrice: 45000.5,
      }),
    ).toEqual([]);
  });

  it('menolak jumlah 0, harga 0 atau 3 desimal, dan tanggal salah', async () => {
    expect(
      await errorsOf(CreatePenawaranDto, {
        ...validPenawaran,
        quantity: 0,
        unitPrice: 0,
        estimatedDeliveryDate: 'besok',
      }),
    ).toEqual(['estimatedDeliveryDate', 'quantity', 'unitPrice']);
    expect(
      await errorsOf(CreatePenawaranDto, {
        ...validPenawaran,
        unitPrice: 1.234,
      }),
    ).toEqual(['unitPrice']);
  });

  it('revisi boleh hanya sebagian field', async () => {
    expect(await errorsOf(UpdatePenawaranDto, { unitPrice: 44000 })).toEqual(
      [],
    );
  });
});
