import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { BOOKING_STATUSES, BookingStatus } from '../../common/enums';
import { PaginationQueryDto } from '../../common/pagination';
import { ParseJson, ToStringArray, Trim } from '../../common/transforms';

export class EquipmentItemDto {
  @IsUUID()
  equipmentId: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  quantity: number;
}

/**
 * Sent as JSON, or as multipart/form-data together with the `letter` PDF.
 * In multipart every field is a string, so numbers are converted with
 * @Type and `equipment` is sent as a JSON string.
 */
export class CreateBookingDto {
  @IsUUID()
  roomId: string;

  @IsDateString()
  startAt: string;

  @IsDateString()
  endAt: string;

  @Trim()
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  purpose: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  attendees: number;

  /** Required for students: the lecturer who approves step 1. */
  @IsOptional()
  @IsUUID()
  supervisorId?: string;

  @IsOptional()
  @ParseJson(EquipmentItemDto)
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => EquipmentItemDto)
  equipment?: EquipmentItemDto[];

  /** 1 = once; n = the same time every week for n weeks. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  repeatWeeks?: number;
}

/** Editing a pending booking: every field is optional, no repetition. */
export class UpdateBookingDto {
  @IsOptional()
  @IsUUID()
  roomId?: string;

  @IsOptional()
  @IsDateString()
  startAt?: string;

  @IsOptional()
  @IsDateString()
  endAt?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  purpose?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  attendees?: number;

  @IsOptional()
  @IsUUID()
  supervisorId?: string;

  @IsOptional()
  @ParseJson(EquipmentItemDto)
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => EquipmentItemDto)
  equipment?: EquipmentItemDto[];
}

export class ApproveDto {
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class RejectDto {
  @Trim()
  @IsString()
  @IsNotEmpty({ message: 'A reason is required when rejecting' })
  @MaxLength(300)
  reason: string;
}

export class CancelDto {
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class BookingsQueryDto extends PaginationQueryDto {
  /**
   * mine (default): my requests; supervising: requests where I am the
   * lecturer; all: every booking (admins only).
   */
  @IsOptional()
  @IsIn(['mine', 'supervising', 'all'])
  scope: 'mine' | 'supervising' | 'all' = 'mine';

  /** One or more statuses: ?status=APPROVED,PENDING_ADMIN */
  @IsOptional()
  @ToStringArray()
  @IsArray()
  @IsIn(BOOKING_STATUSES, { each: true })
  status?: BookingStatus[];

  @IsOptional()
  @IsUUID()
  roomId?: string;

  /** Bookings that overlap [from, to). */
  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;

  /** Searches the booking code, the purpose and the room code/name. */
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @IsIn(['startAt', 'createdAt'])
  sort: 'startAt' | 'createdAt' = 'startAt';

  @IsOptional()
  @IsIn(['asc', 'desc'])
  order: 'asc' | 'desc' = 'desc';
}
