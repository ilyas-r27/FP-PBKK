import { PartialType } from '@nestjs/mapped-types';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ToBoolean, ToStringArray, Trim } from '../../common/transforms';

export class CreateRoomDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @Matches(/^[A-Z0-9-]{2,20}$/, {
    message: 'code must be 2-20 characters: letters, digits and "-"',
  })
  code: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  building: string;

  @Type(() => Number)
  @IsInt()
  @Min(-2)
  @Max(50)
  floor: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  capacity: number;

  /** Facility names, e.g. ["AC", "Projector"]. Unknown names are created. */
  @IsOptional()
  @ToStringArray()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  facilities?: string[];

  /** false = under maintenance: hidden from users, cannot be booked. */
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateRoomDto extends PartialType(CreateRoomDto) {}
