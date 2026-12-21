import { Controller, Get } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Controller('facilities')
export class FacilitiesController {
  constructor(private prisma: PrismaService) {}

  /** All facility names, for the filter check-boxes. */
  @Get()
  async findAll() {
    const facilities = await this.prisma.facility.findMany({
      orderBy: { name: 'asc' },
    });
    return facilities.map((f) => f.name);
  }
}
