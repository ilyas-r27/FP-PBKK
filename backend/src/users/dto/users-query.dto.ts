import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { ROLES, Role } from '../../common/enums';
import { PaginationQueryDto } from '../../common/pagination';
import { Trim } from '../../common/transforms';

export class UsersQueryDto extends PaginationQueryDto {
  /** Searches name, e-mail and NRP/NIP. */
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @IsIn(ROLES)
  role?: Role;
}

export class UpdateRoleDto {
  @IsIn(ROLES)
  role: Role;
}
