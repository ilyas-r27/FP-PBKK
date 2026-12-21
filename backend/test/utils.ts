import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { MailService } from '../src/mail/mail.service';
import { PrismaService } from '../src/prisma/prisma.service';

export const PASSWORD = 'Password123';

/** beforeAll: the real app, configured exactly like main.ts. */
export async function createApp() {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = configureApp(moduleRef.createNestApplication());
  await app.init();
  return {
    app,
    prisma: app.get(PrismaService),
    mail: app.get(MailService),
    http: () => request(app.getHttpServer()),
  };
}

/** beforeEach: empty every table (children first) and the mail box. */
export async function resetDatabase(prisma: PrismaService, mail?: MailService) {
  await prisma.bookingHistory.deleteMany();
  await prisma.bookingEquipment.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.roomPhoto.deleteMany();
  await prisma.room.deleteMany();
  await prisma.facility.deleteMany();
  await prisma.equipment.deleteMany();
  await prisma.user.deleteMany();
  if (mail) mail.sent.length = 0;
}

let counter = 0;
const hash = bcrypt.hashSync(PASSWORD, 4); // cheap rounds: test speed only

export interface TestUser {
  id: string;
  email: string;
  token: string;
  auth: { Authorization: string };
}

/** A user of the given role, logged in through the real API. */
export async function createUser(
  app: INestApplication,
  prisma: PrismaService,
  role: 'STUDENT' | 'LECTURER' | 'ADMIN',
  name = `${role.toLowerCase()} ${++counter}`,
): Promise<TestUser> {
  const n = ++counter;
  const email = `${role.toLowerCase()}${n}@${role === 'STUDENT' ? 'student.' : ''}its.ac.id`;
  const user = await prisma.user.create({
    data: {
      email,
      name,
      nrpNip: String(5025240000 + n),
      role,
      passwordHash: hash,
    },
  });
  const res = await request(app.getHttpServer())
    .post('/auth/login')
    .send({ email, password: PASSWORD })
    .expect(200);
  const token = res.body.access_token as string;
  return {
    id: user.id,
    email,
    token,
    auth: { Authorization: `Bearer ${token}` },
  };
}

export async function createRoom(
  prisma: PrismaService,
  data: Partial<{
    code: string;
    capacity: number;
    isActive: boolean;
    building: string;
    facilities: string[];
  }> = {},
) {
  const facilities = data.facilities ?? ['AC', 'Projector'];
  return prisma.room.create({
    data: {
      code: data.code ?? `R-${++counter}`,
      name: `Room ${counter}`,
      building: data.building ?? 'Informatics Tower',
      floor: 1,
      capacity: data.capacity ?? 40,
      isActive: data.isActive ?? true,
      facilities: {
        connectOrCreate: facilities.map((name) => ({
          where: { name },
          create: { name },
        })),
      },
    },
  });
}

export async function createEquipment(
  prisma: PrismaService,
  name: string,
  totalQuantity: number,
) {
  return prisma.equipment.create({ data: { name, totalQuantity } });
}

/** UTC Date for local (WIB, UTC+7) `hour`:`minute`, `days` days from today. */
export function localTime(days: number, hour: number, minute = 0) {
  const nowLocal = new Date(Date.now() + 7 * 3600_000);
  return new Date(
    Date.UTC(
      nowLocal.getUTCFullYear(),
      nowLocal.getUTCMonth(),
      nowLocal.getUTCDate() + days,
      hour - 7,
      minute,
    ),
  );
}

/** Real file contents (the server checks the magic bytes). */
export const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
export const PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n',
);
