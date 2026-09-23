import { EntityRepository, FilterQuery } from '@mikro-orm/core';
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

export async function paginate<T extends object>(
  repository: EntityRepository<T>,
  { page, limit }: PaginationDto,
  where: FilterQuery<T> = {} as FilterQuery<T>,
): Promise<PaginatedResult<T>> {
  const [items, total] = await repository.findAndCount(where, {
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
