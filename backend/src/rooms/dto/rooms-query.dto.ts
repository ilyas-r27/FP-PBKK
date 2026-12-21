import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination';
import { ToBoolean, ToStringArray, Trim } from '../../common/transforms';

export class RoomsQueryDto extends PaginationQueryDto {
  /** Searches code and name. */
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  building?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  minCapacity?: number;

  /** Rooms must have ALL of these, e.g. ?facilities=AC,Projector */
  @IsOptional()
  @ToStringArray()
  @IsArray()
  @IsString({ each: true })
  facilities?: string[];

  /** Only rooms without an approved booking in [availableFrom, availableTo). */
  @ValidateIf(
    (o: RoomsQueryDto) =>
      o.availableTo !== undefined || o.availableFrom !== undefined,
  )
  @IsDateString()
  availableFrom?: string;

  @ValidateIf(
    (o: RoomsQueryDto) =>
      o.availableTo !== undefined || o.availableFrom !== undefined,
  )
  @IsDateString()
  availableTo?: string;

  /** Admins only: also show rooms under maintenance. */
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  includeInactive?: boolean;

  @IsOptional()
  @IsIn(['code', 'name', 'capacity', 'building'])
  sort: 'code' | 'name' | 'capacity' | 'building' = 'code';

  @IsOptional()
  @IsIn(['asc', 'desc'])
  order: 'asc' | 'desc' = 'asc';
}

export class ScheduleQueryDto {
  @IsDateString()
  from: string;

  @IsDateString()
  to: string;
}
