import { EntityRepository, FilterQuery, FindOptions } from '@mikro-orm/core';
import { PaginationDto } from '../dto/pagination.dto';

export interface PaginatedResult<T> {
  items: T[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export async function paginate<T extends object, Hint extends string = never>(
  repository: EntityRepository<T>,
  { page, limit }: PaginationDto,
  where: FilterQuery<T> = {} as FilterQuery<T>,
  options: Pick<FindOptions<T, Hint>, 'populate'> = {},
): Promise<PaginatedResult<T>> {
  const [items, total] = await repository.findAndCount(where, {
    populate: options.populate,
    limit,
    offset: (page - 1) * limit,
  });

  return {
    items,
    meta: {
      total,
      page,
      limit,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
    },
  };
}
