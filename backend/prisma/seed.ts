/**
 * Demo data: `pnpm seed`. WARNING: it empties the database first.
 * Every account has the password from SEED_PASSWORD (see README.md).
 */
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();
const PASSWORD = process.env.SEED_PASSWORD ?? 'Password123';
const OFFSET_HOURS = 7; // WIB

/** A UTC Date for "local day `daysFromToday`, at `hour`:`minute` WIB". */
function localTime(daysFromToday: number, hour: number, minute = 0) {
  const nowLocal = new Date(Date.now() + OFFSET_HOURS * 3600_000);
  const d = new Date(
    Date.UTC(nowLocal.getUTCFullYear(), nowLocal.getUTCMonth(), nowLocal.getUTCDate() + daysFromToday, hour, minute),
  );
  return new Date(d.getTime() - OFFSET_HOURS * 3600_000);
}

let counter = 0;
const code = (d: Date) =>
  `BK-${new Date(d.getTime() + OFFSET_HOURS * 3600_000).toISOString().slice(0, 10).replace(/-/g, '')}-SEED${String(++counter).padStart(2, '0')}`;

async function main() {
  // children first
  await prisma.bookingHistory.deleteMany();
  await prisma.bookingEquipment.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.roomPhoto.deleteMany();
  await prisma.room.deleteMany();
  await prisma.facility.deleteMany();
  await prisma.equipment.deleteMany();
  await prisma.user.deleteMany();

  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  const user = (email: string, name: string, nrpNip: string, role: string) =>
    prisma.user.create({ data: { email, name, nrpNip, role, passwordHash } });

  const admin = await user('admin@its.ac.id', 'Department Admin', '199001012020011001', 'ADMIN');
  const budi = await user('budi@its.ac.id', 'Dr. Budi Santoso', '198505052010121002', 'LECTURER');
  const sari = await user('sari@its.ac.id', 'Sari Wulandari, M.Kom.', '198707072012122003', 'LECTURER');
  const andi = await user('andi@student.its.ac.id', 'Andi Pratama', '5025241001', 'STUDENT');
  const citra = await user('citra@student.its.ac.id', 'Citra Lestari', '5025241002', 'STUDENT');

  const room = (code: string, name: string, building: string, floor: number, capacity: number, facilities: string[]) =>
    prisma.room.create({
      data: {
        code,
        name,
        building,
        floor,
        capacity,
        facilities: { connectOrCreate: facilities.map((n) => ({ where: { name: n }, create: { name: n } })) },
      },
    });
  const if101 = await room('IF-101', 'Classroom 101', 'Informatics Tower', 1, 40, ['AC', 'Projector', 'Whiteboard']);
  const if102 = await room('IF-102', 'Classroom 102', 'Informatics Tower', 1, 60, ['AC', 'Projector', 'Whiteboard', 'Sound System']);
  const lab = await room('IF-LAB1', 'Programming Lab 1', 'Informatics Tower', 2, 30, ['AC', 'Computers', 'Projector']);
  const aula = await room('AULA-1', 'Main Hall', 'Rectorate Building', 1, 200, ['AC', 'Sound System', 'Stage', 'Projector']);
  await room('IF-201', 'Meeting Room 201', 'Informatics Tower', 2, 12, ['AC', 'TV Screen']);

  const eq = (name: string, description: string, totalQuantity: number) =>
    prisma.equipment.create({ data: { name, description, totalQuantity } });
  const projector = await eq('Portable Projector', 'Epson EB-X51 with HDMI cable', 4);
  const mic = await eq('Wireless Microphone', 'Handheld microphone set', 6);
  await eq('Speaker', 'Portable active speaker 300W', 2);
  await eq('DSLR Camera', 'Canon EOS 90D with tripod', 1);

  type Seed = {
    requesterId: string;
    supervisorId?: string;
    roomId: string;
    start: Date;
    end: Date;
    purpose: string;
    attendees: number;
    status: string;
    equipment?: { equipmentId: string; quantity: number }[];
    history: { actorId: string | null; fromStatus: string | null; toStatus: string; note: string }[];
  };
  const booking = (b: Seed) =>
    prisma.booking.create({
      data: {
        code: code(b.start),
        requesterId: b.requesterId,
        supervisorId: b.supervisorId,
        roomId: b.roomId,
        startAt: b.start,
        endAt: b.end,
        purpose: b.purpose,
        attendees: b.attendees,
        status: b.status,
        equipment: { create: b.equipment ?? [] },
        history: { create: b.history },
      },
    });

  // approved lecture next days
  await booking({
    requesterId: budi.id, roomId: if101.id, start: localTime(2, 9), end: localTime(2, 11),
    purpose: 'Framework Programming class (makeup session)', attendees: 35, status: 'APPROVED',
    equipment: [{ equipmentId: mic.id, quantity: 1 }],
    history: [
      { actorId: budi.id, fromStatus: null, toStatus: 'PENDING_ADMIN', note: 'Request submitted' },
      { actorId: admin.id, fromStatus: 'PENDING_ADMIN', toStatus: 'APPROVED', note: 'Approved' },
    ],
  });
  // student request waiting for the lecturer
  await booking({
    requesterId: andi.id, supervisorId: budi.id, roomId: if102.id, start: localTime(3, 13), end: localTime(3, 15),
    purpose: 'Student association weekly meeting', attendees: 25, status: 'PENDING_LECTURER',
    equipment: [{ equipmentId: projector.id, quantity: 1 }],
    history: [{ actorId: andi.id, fromStatus: null, toStatus: 'PENDING_LECTURER', note: 'Request submitted' }],
  });
  // student request waiting for the admin
  await booking({
    requesterId: citra.id, supervisorId: sari.id, roomId: aula.id, start: localTime(5, 8), end: localTime(5, 12),
    purpose: 'Seminar: Careers in Software Engineering', attendees: 150, status: 'PENDING_ADMIN',
    equipment: [{ equipmentId: mic.id, quantity: 4 }, { equipmentId: projector.id, quantity: 2 }],
    history: [
      { actorId: citra.id, fromStatus: null, toStatus: 'PENDING_LECTURER', note: 'Request submitted' },
      { actorId: sari.id, fromStatus: 'PENDING_LECTURER', toStatus: 'PENDING_ADMIN', note: 'Approved by the lecturer' },
    ],
  });
  // a rejected one
  await booking({
    requesterId: andi.id, supervisorId: budi.id, roomId: lab.id, start: localTime(4, 18), end: localTime(4, 20),
    purpose: 'Game night', attendees: 20, status: 'REJECTED',
    history: [
      { actorId: andi.id, fromStatus: null, toStatus: 'PENDING_LECTURER', note: 'Request submitted' },
      { actorId: budi.id, fromStatus: 'PENDING_LECTURER', toStatus: 'REJECTED', note: 'The lab is not for leisure events' },
    ],
  });
  // past, completed bookings: data for the dashboard
  for (let d = 1; d <= 6; d++) {
    await booking({
      requesterId: d % 2 ? budi.id : sari.id, roomId: d % 3 ? if101.id : lab.id,
      start: localTime(-d, 8 + d), end: localTime(-d, 10 + d),
      purpose: `Lecture week ${d}`, attendees: 28, status: 'COMPLETED',
      equipment: d % 2 ? [{ equipmentId: projector.id, quantity: 1 }] : [],
      history: [
        { actorId: admin.id, fromStatus: 'PENDING_ADMIN', toStatus: 'APPROVED', note: 'Approved' },
        { actorId: null, fromStatus: 'APPROVED', toStatus: 'COMPLETED', note: 'The booking is over' },
      ],
    });
  }

  console.log('Seed done: 5 users, 5 rooms, 4 equipment items, 10 bookings.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
