import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AvailabilityService } from '../availability/availability.service';
import { AuthUser } from '../common/current-user';
import { BookingStatus, PENDING_STATUSES, Role } from '../common/enums';
import { paginated, skipTake } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import { assertFileSignature } from '../uploads/file-signature';
import { removeFiles, storedPath } from '../uploads/files.util';
import {
  AvailabilityQueryDto,
  CreateEquipmentDto,
  EquipmentQueryDto,
  UpdateEquipmentDto,
} from './dto/equipment.dto';

@Injectable()
export class EquipmentService {
  constructor(
    private prisma: PrismaService,
    private availability: AvailabilityService,
  ) {}

  async findAll(query: EquipmentQueryDto, user: AuthUser) {
    const where: Prisma.EquipmentWhereInput = {
      ...(!(user.role === Role.ADMIN && query.includeInactive) && {
        isActive: true,
      }),
      ...(query.q && {
        OR: [
          { name: { contains: query.q } },
          { description: { contains: query.q } },
        ],
      }),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.equipment.findMany({
        where,
        orderBy: { name: 'asc' },
        ...skipTake(query),
      }),
      this.prisma.equipment.count({ where }),
    ]);
    return paginated(items, total, query);
  }

  async findOne(id: string) {
    const item = await this.prisma.equipment.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Equipment not found');
    return item;
  }

  /** Free units of every active item during [start, end). */
  async availabilityFor(query: AvailabilityQueryDto) {
    const start = new Date(query.start);
    const end = new Date(query.end);
    if (end <= start) throw new BadRequestException('end must be after start');
    const list = await this.availability.equipmentAvailability(
      start,
      end,
      undefined,
      query.excludeBookingId ? [query.excludeBookingId] : [],
    );
    return list.filter((item) => item.isActive);
  }

  async create(dto: CreateEquipmentDto) {
    try {
      return await this.prisma.equipment.create({ data: dto });
    } catch (error) {
      this.rethrowDuplicateName(error);
    }
  }

  async update(id: string, dto: UpdateEquipmentDto) {
    await this.findOne(id);
    try {
      return await this.prisma.equipment.update({ where: { id }, data: dto });
    } catch (error) {
      this.rethrowDuplicateName(error);
    }
  }

  async remove(id: string) {
    const item = await this.findOne(id);
    const upcoming = await this.prisma.bookingEquipment.count({
      where: {
        equipmentId: id,
        booking: {
          endAt: { gt: new Date() },
          status: { in: [...PENDING_STATUSES, BookingStatus.APPROVED] },
        },
      },
    });
    if (upcoming > 0) {
      throw new ConflictException(
        `The equipment is part of ${upcoming} upcoming booking(s). Set it inactive instead.`,
      );
    }
    await this.prisma.equipment.delete({ where: { id } });
    if (item.photoFileName)
      await removeFiles([storedPath('equipment', item.photoFileName)]);
    return { message: 'Equipment deleted' };
  }

  async setPhoto(id: string, file: Express.Multer.File | undefined) {
    if (!file) throw new BadRequestException('No photo uploaded');
    const item = await this.findOne(id);
    await assertFileSignature(file.path);
    const updated = await this.prisma.equipment.update({
      where: { id },
      data: { photoFileName: file.filename },
    });
    // the old photo is replaced
    if (item.photoFileName)
      await removeFiles([storedPath('equipment', item.photoFileName)]);
    return updated;
  }

  private rethrowDuplicateName(error: unknown): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new ConflictException('Equipment with this name already exists');
    }
    throw error;
  }
}
