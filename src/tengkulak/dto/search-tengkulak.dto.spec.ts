import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SearchTengkulakDto } from './create-tengkulak.dto';

const parse = async (query: Record<string, string>) => {
  const dto = plainToInstance(SearchTengkulakDto, query);
  return { dto, errors: await validate(dto) };
};

describe('SearchTengkulakDto', () => {
  it('bawaan: tengkulak dapur sendiri, urut terbaru', async () => {
    const { dto, errors } = await parse({});
    expect(errors).toHaveLength(0);
    expect(dto.scope).toBe('dapur_saya');
    expect(dto.sort).toBe('terbaru');
  });

  it('kata kunci dirapikan dari spasi di awal/akhir', async () => {
    const { dto, errors } = await parse({ search: '  bayam  ' });
    expect(errors).toHaveLength(0);
    expect(dto.search).toBe('bayam');
  });

  it('menerima scope semua dan urut nama', async () => {
    const { dto, errors } = await parse({ scope: 'semua', sort: 'nama' });
    expect(errors).toHaveLength(0);
    expect(dto.scope).toBe('semua');
    expect(dto.sort).toBe('nama');
  });

  it('menolak scope, urutan, dan kategori yang tidak dikenal', async () => {
    const { errors } = await parse({
      scope: 'dapur_lain',
      sort: 'harga',
      masterKategoriId: 'bukan-uuid',
    });
    expect(errors.map((e) => e.property).sort()).toEqual([
      'masterKategoriId',
      'scope',
      'sort',
    ]);
  });

  it('menolak kata kunci lebih dari 100 karakter', async () => {
    const { errors } = await parse({ search: 'a'.repeat(101) });
    expect(errors.map((e) => e.property)).toEqual(['search']);
  });
});
