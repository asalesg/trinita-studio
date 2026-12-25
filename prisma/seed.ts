import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

function saoPauloDate(daysOffset: number, hours: number, minutes: number): Date {
  const now = new Date();
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysOffset);
  const y = target.getFullYear();
  const m = String(target.getMonth() + 1).padStart(2, '0');
  const d = String(target.getDate()).padStart(2, '0');
  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  return new Date(`${y}-${m}-${d}T${hh}:${mm}:00-03:00`);
}

async function main() {
  console.log('Limpando banco de dados...');
  await prisma.appointment.deleteMany({});
  await prisma.user.deleteMany({});
  await prisma.professional.deleteMany({});
  await prisma.service.deleteMany({});

  console.log('Criando serviços...');
  const corte = await prisma.service.create({
    data: { name: 'Corte & Finalização', price: 95.0 },
  });
  const manicure = await prisma.service.create({
    data: { name: 'Manicure Clássica', price: 45.0 },
  });
  const pedicure = await prisma.service.create({
    data: { name: 'Pedicure Spa', price: 55.0 },
  });
  const escova = await prisma.service.create({
    data: { name: 'Escova & Hidratação', price: 130.0 },
  });
  const esmaltacaoGel = await prisma.service.create({
    data: { name: 'Esmaltação em Gel', price: 85.0 },
  });

  console.log('Criando profissionais...');
  const laura = await prisma.professional.create({
    data: { name: 'Laura Silva', type: 'MANICURE' },
  });
  const neia = await prisma.professional.create({
    data: { name: 'Néia Santos', type: 'MANICURE' },
  });
  const vivi = await prisma.professional.create({
    data: { name: 'Vivi Souza', type: 'HAIRDRESSER' },
  });
  const dora = await prisma.professional.create({
    data: { name: 'Dora Lima', type: 'HAIRDRESSER' },
  });

  console.log('Criando usuários de demonstração...');
  await prisma.user.create({
    data: {
      username: 'admin',
      name: 'Administradora Geral',
      role: 'ADMIN',
    },
  });

  await prisma.user.create({
    data: {
      username: 'laura',
      name: 'Laura Silva',
      role: 'PROFESSIONAL',
      professionalId: laura.id,
    },
  });

  await prisma.user.create({
    data: {
      username: 'cliente',
      name: 'Visitante do Estúdio',
      role: 'CUSTOMER',
    },
  });

  console.log('Criando agendamentos dinâmicos relativos à data atual...');
  await prisma.appointment.createMany({
    data: [
      // Hoje
      {
        date: saoPauloDate(0, 9, 0),
        clientName: 'Alice Ribeiro',
        clientPhone: '(11) 98888-1111',
        professionalId: laura.id,
        serviceId: manicure.id,
        pricePaid: manicure.price,
        status: 'CONFIRMED',
        payoutStatus: 'UNSETTLED',
      },
      {
        date: saoPauloDate(0, 10, 30),
        clientName: 'Beatriz Costa',
        clientPhone: '(11) 98888-2222',
        professionalId: vivi.id,
        serviceId: corte.id,
        pricePaid: corte.price,
        status: 'PENDING',
        payoutStatus: 'UNSETTLED',
      },
      {
        date: saoPauloDate(0, 11, 0),
        clientName: 'Mariana Duarte',
        clientPhone: '(11) 98888-9090',
        professionalId: neia.id,
        serviceId: esmaltacaoGel.id,
        pricePaid: esmaltacaoGel.price,
        status: 'CONFIRMED',
        payoutStatus: 'UNSETTLED',
      },
      {
        date: saoPauloDate(0, 14, 0),
        clientName: 'Carolina Melo',
        clientPhone: '(11) 98888-3333',
        professionalId: laura.id,
        serviceId: pedicure.id,
        pricePaid: pedicure.price,
        status: 'CONFIRMED',
        payoutStatus: 'UNSETTLED',
      },
      {
        date: saoPauloDate(0, 15, 30),
        clientName: 'Sofia Alencar',
        clientPhone: '(11) 98888-4040',
        professionalId: dora.id,
        serviceId: escova.id,
        pricePaid: escova.price,
        status: 'PENDING',
        payoutStatus: 'UNSETTLED',
      },
      // Ontem
      {
        date: saoPauloDate(-1, 11, 0),
        clientName: 'Diana Oliveira',
        clientPhone: '(11) 98888-4444',
        professionalId: neia.id,
        serviceId: manicure.id,
        pricePaid: manicure.price,
        status: 'CONFIRMED',
        payoutStatus: 'UNSETTLED',
      },
      {
        date: saoPauloDate(-1, 15, 30),
        clientName: 'Eliana Martins',
        clientPhone: '(11) 98888-5555',
        professionalId: dora.id,
        serviceId: escova.id,
        pricePaid: escova.price,
        status: 'CONFIRMED',
        payoutStatus: 'SETTLED',
        paymentMethod: 'PIX',
      },
      // Há 4 dias (dentro da semana)
      {
        date: saoPauloDate(-4, 10, 0),
        clientName: 'Flávia Guedes',
        clientPhone: '(11) 98888-6666',
        professionalId: laura.id,
        serviceId: esmaltacaoGel.id,
        pricePaid: esmaltacaoGel.price,
        status: 'CONFIRMED',
        payoutStatus: 'UNSETTLED',
      },
      {
        date: saoPauloDate(-4, 16, 0),
        clientName: 'Gisele Mendes',
        clientPhone: '(11) 98888-7777',
        professionalId: vivi.id,
        serviceId: escova.id,
        pricePaid: escova.price,
        status: 'CONFIRMED',
        payoutStatus: 'SETTLED',
        paymentMethod: 'CREDIT_CARD',
      },
      // Há 12 dias (dentro do mês)
      {
        date: saoPauloDate(-12, 14, 0),
        clientName: 'Helena Souza',
        clientPhone: '(11) 98888-8888',
        professionalId: laura.id,
        serviceId: manicure.id,
        pricePaid: manicure.price,
        status: 'CONFIRMED',
        payoutStatus: 'SETTLED',
        paymentMethod: 'PIX',
      },
    ],
  });

  console.log('Seed concluído com sucesso!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
