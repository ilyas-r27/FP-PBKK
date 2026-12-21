import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Role } from '../../common/enums';
import { Trim } from '../../common/transforms';

export class RegisterDto {
  @Trim()
  @IsEmail({}, { message: 'email must be a valid e-mail address' })
  @MaxLength(100)
  email: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(100)
  name: string;

  @Trim()
  @Matches(/^\d{8,20}$/, { message: 'nrpNip must be 8 to 20 digits' })
  nrpNip: string;

  // At least 8 characters with a lower-case letter, an upper-case letter and
  // a digit. 72 is bcrypt's input limit.
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  @Matches(/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, {
    message:
      'password must contain an upper-case letter, a lower-case letter and a digit',
  })
  password: string;

  // ADMIN cannot be chosen here; admins are created by the seed or promoted.
  @IsOptional()
  @IsIn([Role.STUDENT, Role.LECTURER])
  role?: Role;
}
