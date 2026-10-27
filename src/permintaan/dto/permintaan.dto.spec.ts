import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  CancelPermintaanDto,
  CreatePermintaanDto,
  PermintaanQueryDto,
} from './permintaan.dto';

const UUID = '7f1c2a9e-3b4d-4e5f-8a6b-1c2d3e4f5a6b';

const errorsOf = async <T extends object>(cls: new () => T, body: object) =>
  (await validate(plainToInstance(cls, body))).map((e) => e.property).sort();

const validCreate = {
  itemName: 'Wortel',
  masterKategoriId: UUID,
  masterSatuanId: UUID,
  quantity: 50,
  neededDate: '2026-11-05',
};

describe('Permintaan DTO', () => {
  it('menerima permintaan yang lengkap dan merapikan nama bahan', async () => {
    const dto = plainToInstance(CreatePermintaanDto, {
      ...validCreate,
      itemName: '  Wortel  ',
    });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.itemName).toBe('Wortel');
  });

  it('menolak nama kosong, jumlah 0, pecahan, dan format tanggal salah', async () => {
    expect(
      await errorsOf(CreatePermintaanDto, {
        ...validCreate,
        itemName: '   ',
        quantity: 0,
        neededDate: '05-11-2026',
      }),
    ).toEqual(['itemName', 'neededDate', 'quantity']);
    expect(
      await errorsOf(CreatePermintaanDto, { ...validCreate, quantity: 1.5 }),
    ).toEqual(['quantity']);
  });

  it('menolak kategori dan satuan yang bukan UUID', async () => {
    expect(
      await errorsOf(CreatePermintaanDto, {
        ...validCreate,
        masterKategoriId: 'sayur',
        masterSatuanId: 'kg',
      }),
    ).toEqual(['masterKategoriId', 'masterSatuanId']);
  });

  it('alasan pembatalan wajib diisi', async () => {
    expect(await errorsOf(CancelPermintaanDto, { reason: '  ' })).toEqual([
      'reason',
    ]);
  });

  it('query bawaan: urut tanggal butuh terdekat, menolak status asing', async () => {
    const dto = plainToInstance(PermintaanQueryDto, {});
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.sort).toBe('terdekat');
    expect(
      await errorsOf(PermintaanQueryDto, { status: 'menunggu', sort: 'harga' }),
    ).toEqual(['sort', 'status']);
  });
});
