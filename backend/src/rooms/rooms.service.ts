import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthUser } from '../common/current-user';
import {
  BLOCKING_STATUSES,
  BookingStatus,
  PENDING_STATUSES,
  Role,
} from '../common/enums';
import { paginated, skipTake } from '../common/pagination';
import { DAY } from '../common/time';
import { PrismaService } from '../prisma/prisma.service';
import { assertFileSignature } from '../uploads/file-signature';
import { removeFiles, storedPath } from '../uploads/files.util';
import { CreateRoomDto, UpdateRoomDto } from './dto/room.dto';
import { RoomsQueryDto, ScheduleQueryDto } from './dto/rooms-query.dto';

export const MAX_PHOTOS_PER_ROOM = 5;

const roomInclude = {
  facilities: { orderBy: { name: 'asc' } },
  photos: { orderBy: { createdAt: 'asc' } },
} satisfies Prisma.RoomInclude;

@Injectable()
export class RoomsService {
  constructor(private prisma: PrismaService) {}

  async findAll(query: RoomsQueryDto, user: AuthUser) {
    const filters: Prisma.RoomWhereInput[] = [];

    if (!(user.role === Role.ADMIN && query.includeInactive)) {
      filters.push({ isActive: true });
    }
    if (query.q) {
      filters.push({
        OR: [{ code: { contains: query.q } }, { name: { contains: query.q } }],
      });
    }
    if (query.building) filters.push({ building: query.building });
    if (query.minCapacity)
      filters.push({ capacity: { gte: query.minCapacity } });
    // A room must have every requested facility: one condition per facility.
    for (const facility of query.facilities ?? []) {
      filters.push({ facilities: { some: { name: facility } } });
    }
    if (query.availableFrom && query.availableTo) {
      const from = new Date(query.availableFrom);
      const to = new Date(query.availableTo);
      if (to <= from)
        throw new BadRequestException(
          'availableTo must be after availableFrom',
        );
      // "free" = NOT EXISTS an approved booking that overlaps the window
      filters.push({
        bookings: {
          none: {
            status: { in: BLOCKING_STATUSES },
            startAt: { lt: to },
            endAt: { gt: from },
          },
        },
      });
    }

    const where: Prisma.RoomWhereInput = { AND: filters };
    const [rooms, total] = await this.prisma.$transaction([
      this.prisma.room.findMany({
        where,
        include: roomInclude,
        orderBy: [{ [query.sort]: query.order }, { code: 'asc' }],
        ...skipTake(query),
      }),
      this.prisma.room.count({ where }),
    ]);
    return paginated(rooms, total, query);
  }

  /** The list of buildings, for the filter drop-down. */
  async buildings() {
    const rows = await this.prisma.room.findMany({
      where: { isActive: true },
      distinct: ['building'],
      select: { building: true },
      orderBy: { building: 'asc' },
    });
    return rows.map((r) => r.building);
  }

  async findOne(id: string, user: AuthUser) {
    const room = await this.prisma.room.findUnique({
      where: { id },
      include: roomInclude,
    });
    if (!room || (!room.isActive && user.role !== Role.ADMIN)) {
      throw new NotFoundException('Room not found');
    }
    return room;
  }

  async create(dto: CreateRoomDto) {
    const { facilities, ...data } = dto;
    try {
      return await this.prisma.room.create({
        data: { ...data, facilities: this.connectFacilities(facilities) },
        include: roomInclude,
      });
    } catch (error) {
      this.rethrowDuplicateCode(error);
    }
  }

  async update(id: string, dto: UpdateRoomDto) {
    await this.mustExist(id);
    const { facilities, ...data } = dto;
    try {
      return await this.prisma.room.update({
        where: { id },
        data: {
          ...data,
          // replace the whole list when it is sent
          ...(facilities && {
            facilities: { set: [], ...this.connectFacilities(facilities) },
          }),
        },
        include: roomInclude,
      });
    } catch (error) {
      this.rethrowDuplicateCode(error);
    }
  }

  async remove(id: string) {
    const room = await this.prisma.room.findUnique({
      where: { id },
      include: { photos: true },
    });
    if (!room) throw new NotFoundException('Room not found');

    // Deleting would silently delete the bookings of real people.
    const upcoming = await this.prisma.booking.count({
      where: {
        roomId: id,
        endAt: { gt: new Date() },
        status: { in: [...PENDING_STATUSES, BookingStatus.APPROVED] },
      },
    });
    if (upcoming > 0) {
      throw new ConflictException(
        `The room has ${upcoming} upcoming booking(s). Set it inactive (maintenance) instead.`,
      );
    }

    await this.prisma.room.delete({ where: { id } });
    await removeFiles(room.photos.map((p) => storedPath('rooms', p.fileName)));
    return { message: 'Room deleted' };
  }

  async addPhotos(id: string, files: Express.Multer.File[]) {
    if (!files || files.length === 0)
      throw new BadRequestException('No photos uploaded');
    await this.mustExist(id);

    const existing = await this.prisma.roomPhoto.count({
      where: { roomId: id },
    });
    if (existing + files.length > MAX_PHOTOS_PER_ROOM) {
      throw new BadRequestException(
        `A room can have at most ${MAX_PHOTOS_PER_ROOM} photos (it has ${existing})`,
      );
    }
    for (const file of files) await assertFileSignature(file.path);

    await this.prisma.roomPhoto.createMany({
      data: files.map((f) => ({ roomId: id, fileName: f.filename })),
    });
    return this.prisma.room.findUnique({ where: { id }, include: roomInclude });
  }

  async removePhoto(roomId: string, photoId: string) {
    const photo = await this.prisma.roomPhoto.findFirst({
      where: { id: photoId, roomId },
    });
    if (!photo) throw new NotFoundException('Photo not found');
    await this.prisma.roomPhoto.delete({ where: { id: photoId } });
    await removeFiles([storedPath('rooms', photo.fileName)]);
    return { message: 'Photo deleted' };
  }

  /** Approved and pending bookings of a room in a window (calendar view). */
  async schedule(id: string, query: ScheduleQueryDto, user: AuthUser) {
    await this.findOne(id, user);
    const from = new Date(query.from);
    const to = new Date(query.to);
    if (to <= from) throw new BadRequestException('to must be after from');
    if (to.getTime() - from.getTime() > 42 * DAY) {
      throw new BadRequestException('The window can be at most 6 weeks');
    }
    const bookings = await this.prisma.booking.findMany({
      where: {
        roomId: id,
        status: {
          in: [
            ...BLOCKING_STATUSES,
            BookingStatus.COMPLETED,
            ...PENDING_STATUSES,
          ],
        },
        startAt: { lt: to },
        endAt: { gt: from },
      },
      orderBy: { startAt: 'asc' },
      select: {
        id: true,
        code: true,
        startAt: true,
        endAt: true,
        status: true,
        purpose: true,
        requester: { select: { name: true } },
      },
    });
    return bookings;
  }

  // --- helpers -------------------------------------------------------------

  private connectFacilities(names: string[] | undefined) {
    const unique = [
      ...new Set((names ?? []).map((n) => n.trim()).filter(Boolean)),
    ];
    return {
      connectOrCreate: unique.map((name) => ({
        where: { name },
        create: { name },
      })),
    };
  }

  private async mustExist(id: string) {
    const room = await this.prisma.room.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!room) throw new NotFoundException('Room not found');
  }

  private rethrowDuplicateCode(error: unknown): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new ConflictException('A room with this code already exists');
    }
    throw error;
  }
}
