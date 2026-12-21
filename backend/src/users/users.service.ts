import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { publicUser } from '../auth/auth.service';
import { Role } from '../common/enums';
import { paginated, PaginationQueryDto, skipTake } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import { UsersQueryDto } from './dto/users-query.dto';

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  async findAll(query: UsersQueryDto) {
    const where: Prisma.UserWhereInput = {
      ...(query.role && { role: query.role }),
      ...(query.q && {
        OR: [
          { name: { contains: query.q } },
          { email: { contains: query.q } },
          { nrpNip: { contains: query.q } },
        ],
      }),
    };
    const [users, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        orderBy: { name: 'asc' },
        ...skipTake(query),
      }),
      this.prisma.user.count({ where }),
    ]);
    return paginated(users.map(publicUser), total, query);
  }

  /** For the "supervising lecturer" picker: only lecturers, few fields. */
  async lecturers(q: string | undefined, pagination: PaginationQueryDto) {
    const result = await this.findAll(
      Object.assign(new UsersQueryDto(), pagination, {
        q,
        role: Role.LECTURER,
      }),
    );
    return {
      ...result,
      data: result.data.map(({ id, name, email, nrpNip }) => ({
        id,
        name,
        email,
        nrpNip,
      })),
    };
  }

  async updateRole(adminId: string, userId: string, role: Role) {
    if (adminId === userId) {
      // Prevents the last admin from locking everyone out by accident.
      throw new BadRequestException('You cannot change your own role');
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { role },
    });
    return publicUser(updated);
  }
}
