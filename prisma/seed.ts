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

function saoPauloMonthDate(monthsAgo: number, dayOfMonth: number, hours: number): Date {
  const now = new Date();
  const target = new Date(now.getFullYear(), now.getMonth() - monthsAgo, dayOfMonth);
  const y = target.getFullYear();
  const m = String(target.getMonth() + 1).padStart(2, '0');
  const d = String(target.getDate()).padStart(2, '0');
  const hh = String(hours).padStart(2, '0');
  return new Date(`${y}-${m}-${d}T${hh}:00:00-03:00`);
}

const DEPILATION_SERVICES = [
  { name: 'Axilas', price: 45.0, durationMinutes: 30 },
  { name: 'Buço', price: 26.0, durationMinutes: 15 },
  { name: 'Nariz', price: 26.0, durationMinutes: 15 },
  { name: 'Coxa', price: 56.0, durationMinutes: 30 },
  { name: 'Perna Inteira', price: 79.0, durationMinutes: 45 },
  { name: 'Meia Perna (do joelho para baixo)', price: 55.0, durationMinutes: 30 },
  { name: 'Virilha Completa', price: 65.0, durationMinutes: 45 },
  { name: 'Virilha Cavada', price: 59.0, durationMinutes: 30 },
  { name: 'Virilha Simples', price: 54.0, durationMinutes: 30 },
  { name: 'Perianal', price: 45.0, durationMinutes: 30 },
  { name: 'Facial', price: 69.0, durationMinutes: 30 },
] as const;

async function main() {
  const ifEmpty = process.argv.includes('--if-empty');
  if (ifEmpty) {
    // Non-destructive backfill for multi-specialty support (including Iram = Manicure + Cabeleireira)
    const existingProfs = await prisma.professional.findMany();
    for (const p of existingProfs) {
      if (!p.specialties || p.specialties.length === 0) {
        const nextSpecialties =
          p.name.trim().toLowerCase() === 'iram'
            ? (['MANICURE', 'HAIRDRESSER'] as const)
            : ([p.type] as const);
        await prisma.professional.update({
          where: { id: p.id },
          data: { specialties: [...nextSpecialties] },
        });
      } else if (
        p.name.trim().toLowerCase() === 'iram' &&
        !p.specialties.includes('HAIRDRESSER')
      ) {
        await prisma.professional.update({
          where: { id: p.id },
          data: { specialties: Array.from(new Set([...p.specialties, 'HAIRDRESSER'])) },
        });
      }
    }

    // Ensure André (asalesg@gmail.com) exists as ADMIN for visual validation & support
    await prisma.user.upsert({
      where: { username: 'andre' },
      update: { email: 'asalesg@gmail.com', role: 'ADMIN', name: 'André' },
      create: {
        username: 'andre',
        email: 'asalesg@gmail.com',
        name: 'André',
        role: 'ADMIN',
      },
    });

    // Non-destructive sync of official "Depilação Feminina com Cera Morna" price sheet
    const existingServices = await prisma.service.findMany({
      select: { id: true, name: true },
    });
    const existingByName = new Map(
      existingServices.map((s) => [s.name.trim().toLowerCase(), s.id])
    );
    for (const dep of DEPILATION_SERVICES) {
      if (!existingByName.has(dep.name.trim().toLowerCase())) {
        await prisma.service.create({
          data: {
            name: dep.name,
            category: 'DEPILATION',
            durationMinutes: dep.durationMinutes,
            description: 'Depilação Feminina com Cera Morna.',
            price: dep.price,
            active: true,
          },
        });
      }
    }

    const existingUsers = await prisma.user.count();
    if (existingUsers > 0) {
      console.log(`Banco já populado (${existingUsers} usuários). Backfill aplicado; pulando seed.`);
      return;
    }
  }

  console.log('Limpando banco de dados...');
  await prisma.appointment.deleteMany({});
  await prisma.user.deleteMany({});
  await prisma.professional.deleteMany({});
  await prisma.service.deleteMany({});

  console.log('Criando tabela real de serviços do Trinitá Studio (31 serviços)...');

  // MANICURE E PEDICURE TRADICIONAL
  const peEMao = await prisma.service.create({
    data: {
      name: 'Pé e Mão',
      category: 'MANICURE',
      durationMinutes: 90,
      description: 'Manicure e pedicure tradicional completo.',
      price: 80.0,
    },
  });
  const mao = await prisma.service.create({
    data: {
      name: 'Mão',
      category: 'MANICURE',
      durationMinutes: 45,
      description: 'Manicure tradicional completa.',
      price: 40.0,
    },
  });
  const pe = await prisma.service.create({
    data: {
      name: 'Pé',
      category: 'MANICURE',
      durationMinutes: 45,
      description: 'Pedicure tradicional completa.',
      price: 45.0,
    },
  });
  await prisma.service.create({
    data: {
      name: 'Esmaltação Mão',
      category: 'MANICURE',
      durationMinutes: 25,
      description: 'Esmaltação tradicional nas mãos.',
      price: 27.0,
    },
  });
  await prisma.service.create({
    data: {
      name: 'Esmaltação Pé',
      category: 'MANICURE',
      durationMinutes: 25,
      description: 'Esmaltação tradicional nos pés.',
      price: 32.0,
    },
  });

  // UNHAS DE GEL (ALONGAMENTOS E ESMALTAÇÃO)
  const esmaltacaoGel = await prisma.service.create({
    data: {
      name: 'Esmaltação em Gel',
      category: 'MANICURE',
      durationMinutes: 60,
      description: 'Unhas de gel — esmaltação com brilho e longa duração.',
      price: 90.0,
    },
  });
  await prisma.service.create({
    data: {
      name: 'Banho de Gel',
      category: 'MANICURE',
      durationMinutes: 75,
      description: 'Unhas de gel — blindagem e fortalecimento.',
      price: 110.0,
    },
  });
  await prisma.service.create({
    data: {
      name: 'Manutenção (Unhas de Gel)',
      category: 'MANICURE',
      durationMinutes: 90,
      description: 'Unhas de gel — manutenção de alongamento.',
      price: 150.0,
    },
  });
  await prisma.service.create({
    data: {
      name: 'Aplicação de F1',
      category: 'MANICURE',
      durationMinutes: 120,
      description: 'Unhas de gel — alongamento no molde F1.',
      price: 200.0,
    },
  });
  const aplicacaoFibra = await prisma.service.create({
    data: {
      name: 'Aplicação de Fibra',
      category: 'MANICURE',
      durationMinutes: 120,
      description: 'Unhas de gel — alongamento em fibra de vidro.',
      price: 250.0,
    },
  });

  // REMOÇÕES E REPAROS
  await prisma.service.create({
    data: {
      name: 'Remoção de Esmalte em Gel',
      category: 'MANICURE',
      durationMinutes: 20,
      description: 'Remoção segura de esmaltação em gel.',
      price: 16.0,
    },
  });
  await prisma.service.create({
    data: {
      name: 'Remoção de Banho em Gel',
      category: 'MANICURE',
      durationMinutes: 30,
      description: 'Remoção cuidadosa de banho de gel.',
      price: 37.0,
    },
  });
  await prisma.service.create({
    data: {
      name: 'Remoção de Alongamento em Gel',
      category: 'MANICURE',
      durationMinutes: 40,
      description: 'Remoção completa de alongamento em gel.',
      price: 45.0,
    },
  });
  await prisma.service.create({
    data: {
      name: 'Reparo de Unha Unitária em Gel',
      category: 'MANICURE',
      durationMinutes: 20,
      description: 'Reparo individual de unha em gel.',
      price: 10.0,
    },
  });

  // DECORAÇÕES E ADICIONAIS
  await prisma.service.create({
    data: {
      name: 'Francesinha Simples',
      category: 'MANICURE',
      durationMinutes: 15,
      description: 'Adicional — acabamento francesinha simples.',
      price: 5.0,
    },
  });
  await prisma.service.create({
    data: {
      name: 'Nail Art Simples',
      category: 'MANICURE',
      durationMinutes: 15,
      description: 'Adicional — decoração minimalista.',
      price: 10.0,
    },
  });
  await prisma.service.create({
    data: {
      name: 'Nail Art Elaborada',
      category: 'MANICURE',
      durationMinutes: 25,
      description: 'Adicional — decoração artística elaborada.',
      price: 15.0,
    },
  });
  await prisma.service.create({
    data: {
      name: 'Encapsulada (Unitária)',
      category: 'MANICURE',
      durationMinutes: 20,
      description: 'Adicional — decoração encapsulada por unha.',
      price: 15.0,
    },
  });
  await prisma.service.create({
    data: {
      name: 'Top Coat',
      category: 'MANICURE',
      durationMinutes: 10,
      description: 'Adicional — camada finalizadora de brilho.',
      price: 18.9,
    },
  });

  // SOMBRANCELHAS / DEPILAÇÃO (Cera Morna — tabela oficial)
  const designSobrancelhas = await prisma.service.create({
    data: {
      name: 'Design de Sobrancelhas',
      category: 'DEPILATION',
      durationMinutes: 30,
      description: 'Alinhamento e limpeza de sobrancelhas.',
      price: 50.0,
    },
  });

  for (const dep of DEPILATION_SERVICES) {
    await prisma.service.create({
      data: {
        name: dep.name,
        category: 'DEPILATION',
        durationMinutes: dep.durationMinutes,
        description: 'Depilação Feminina com Cera Morna.',
        price: dep.price,
      },
    });
  }

  // CABELOS (valores a partir dos preços indicados)
  await prisma.service.create({
    data: {
      name: 'Aplicação de Tinta',
      category: 'HAIRDRESSER',
      durationMinutes: 60,
      description: 'Valor a partir do preço indicado.',
      price: 100.0,
    },
  });
  const tintura = await prisma.service.create({
    data: {
      name: 'Tintura',
      category: 'HAIRDRESSER',
      durationMinutes: 90,
      description: 'Valor a partir do preço indicado.',
      price: 190.0,
    },
  });
  await prisma.service.create({
    data: {
      name: 'Corte de Franja',
      category: 'HAIRDRESSER',
      durationMinutes: 20,
      description: 'Valor a partir do preço indicado.',
      price: 25.0,
    },
  });
  const corteFeminino = await prisma.service.create({
    data: {
      name: 'Corte Feminino',
      category: 'HAIRDRESSER',
      durationMinutes: 60,
      description: 'Valor a partir do preço indicado.',
      price: 90.0,
    },
  });
  await prisma.service.create({
    data: {
      name: 'Corte Masculino',
      category: 'HAIRDRESSER',
      durationMinutes: 40,
      description: 'Valor a partir do preço indicado.',
      price: 60.0,
    },
  });
  const escova = await prisma.service.create({
    data: {
      name: 'Escova',
      category: 'HAIRDRESSER',
      durationMinutes: 45,
      description: 'Valor a partir do preço indicado.',
      price: 80.0,
    },
  });
  await prisma.service.create({
    data: {
      name: 'Selagem',
      category: 'HAIRDRESSER',
      durationMinutes: 120,
      description: 'Valor a partir do preço indicado.',
      price: 180.0,
    },
  });
  await prisma.service.create({
    data: {
      name: 'Botox',
      category: 'HAIRDRESSER',
      durationMinutes: 120,
      description: 'Valor a partir do preço indicado.',
      price: 170.0,
    },
  });
  const hidratacao = await prisma.service.create({
    data: {
      name: 'Hidratação',
      category: 'HAIRDRESSER',
      durationMinutes: 60,
      description: 'Valor a partir do preço indicado.',
      price: 160.0,
    },
  });
  await prisma.service.create({
    data: {
      name: 'Progressiva',
      category: 'HAIRDRESSER',
      durationMinutes: 150,
      description: 'Valor a partir do preço indicado.',
      price: 270.0,
    },
  });
  await prisma.service.create({
    data: {
      name: 'Luzes',
      category: 'HAIRDRESSER',
      durationMinutes: 180,
      description: 'Valor a partir do preço indicado.',
      price: 270.0,
    },
  });

  console.log('Criando equipe real do Trinitá Studio (sem sobrenome)...');
  // Manicures: Iram (Manicure + Cabeleireira), Rute, Néia e Thais
  const iram = await prisma.professional.create({
    data: {
      name: 'Iram',
      type: 'MANICURE',
      specialties: ['MANICURE', 'HAIRDRESSER'],
      phone: null,
      email: null,
      document: null,
      pixKey: null,
      bio: 'Manicure e cabeleireira especialista em cutilagem, esmaltação e escovas.',
      commissionRate: 0.6,
      joinedAt: saoPauloMonthDate(12, 10, 9),
    },
  });

  const rute = await prisma.professional.create({
    data: {
      name: 'Rute',
      type: 'MANICURE',
      specialties: ['MANICURE'],
      phone: null,
      email: null,
      document: null,
      pixKey: null,
      bio: 'Manicure e pedicure tradicional.',
      commissionRate: 0.6,
      joinedAt: saoPauloMonthDate(15, 5, 9),
    },
  });

  const neia = await prisma.professional.create({
    data: {
      name: 'Néia',
      type: 'MANICURE',
      specialties: ['MANICURE'],
      phone: null,
      email: null,
      document: null,
      pixKey: null,
      bio: 'Sócia-administradora e manicure.',
      commissionRate: 0.6,
      joinedAt: saoPauloMonthDate(24, 5, 9),
    },
  });

  const thais = await prisma.professional.create({
    data: {
      name: 'Thais',
      type: 'MANICURE',
      specialties: ['MANICURE'],
      phone: null,
      email: null,
      document: null,
      pixKey: null,
      bio: 'Especialista em unhas de gel, fibra e nail art.',
      commissionRate: 0.6,
      joinedAt: saoPauloMonthDate(14, 10, 9),
    },
  });

  // Cabeleireiras: Dora e Vivi
  const dora = await prisma.professional.create({
    data: {
      name: 'Dora',
      type: 'HAIRDRESSER',
      specialties: ['HAIRDRESSER'],
      phone: null,
      email: null,
      document: null,
      pixKey: null,
      bio: 'Cabeleireira especialista em tratamentos e escovas.',
      commissionRate: 0.6,
      joinedAt: saoPauloMonthDate(11, 3, 9),
    },
  });

  const vivi = await prisma.professional.create({
    data: {
      name: 'Vivi',
      type: 'HAIRDRESSER',
      specialties: ['HAIRDRESSER'],
      phone: null,
      email: null,
      document: null,
      pixKey: null,
      bio: 'Cabeleireira especialista em cortes, tintura e luzes.',
      commissionRate: 0.6,
      joinedAt: saoPauloMonthDate(18, 15, 9),
    },
  });

  // Depilação: Rosa
  const rosa = await prisma.professional.create({
    data: {
      name: 'Rosa',
      type: 'DEPILATION',
      specialties: ['DEPILATION'],
      phone: null,
      email: null,
      document: null,
      pixKey: null,
      bio: 'Especialista em depilação e design de sobrancelhas.',
      commissionRate: 0.6,
      joinedAt: saoPauloMonthDate(9, 12, 9),
    },
  });

  console.log('Criando usuários de acesso (Rô, Néia, equipe e Visitante)...');
  await prisma.user.createMany({
    data: [
      { username: 'ro', name: 'Rô', role: 'ADMIN' },
      { username: 'neia', name: 'Néia', role: 'ADMIN', professionalId: neia.id },
      { username: 'andre', email: 'asalesg@gmail.com', name: 'André', role: 'ADMIN' },
      { username: 'admin', name: 'Rô', role: 'ADMIN' },
      { username: 'thais', name: 'Thais', role: 'PROFESSIONAL', professionalId: thais.id },
      { username: 'iram', name: 'Iram', role: 'PROFESSIONAL', professionalId: iram.id },
      { username: 'rute', name: 'Rute', role: 'PROFESSIONAL', professionalId: rute.id },
      { username: 'dora', name: 'Dora', role: 'PROFESSIONAL', professionalId: dora.id },
      { username: 'vivi', name: 'Vivi', role: 'PROFESSIONAL', professionalId: vivi.id },
      { username: 'rosa', name: 'Rosa', role: 'PROFESSIONAL', professionalId: rosa.id },
      { username: 'cliente', name: 'Visitante', role: 'CUSTOMER' },
    ],
  });

  console.log('Criando agendamentos de demonstração com preços reais...');
  const appointmentsData = [
    // HOJE
    {
      date: saoPauloDate(0, 9, 0),
      clientName: 'Alice Ribeiro',
      clientPhone: '(11) 98888-1111',
      professionalId: thais.id,
      serviceId: esmaltacaoGel.id,
      pricePaid: esmaltacaoGel.price,
      status: 'CONFIRMED' as const,
      payoutStatus: 'UNSETTLED' as const,
      paymentMethod: null,
    },
    {
      date: saoPauloDate(0, 9, 30),
      clientName: 'Camila Freitas',
      clientPhone: '(11) 98888-1515',
      professionalId: iram.id,
      serviceId: mao.id,
      pricePaid: mao.price,
      status: 'CONFIRMED' as const,
      payoutStatus: 'UNSETTLED' as const,
      paymentMethod: null,
    },
    {
      date: saoPauloDate(0, 10, 0),
      clientName: 'Juliana Paes',
      clientPhone: '(11) 98888-1212',
      professionalId: rosa.id,
      serviceId: designSobrancelhas.id,
      pricePaid: designSobrancelhas.price,
      status: 'CONFIRMED' as const,
      payoutStatus: 'UNSETTLED' as const,
      paymentMethod: null,
    },
    {
      date: saoPauloDate(0, 10, 30),
      clientName: 'Beatriz Costa',
      clientPhone: '(11) 98888-2222',
      professionalId: vivi.id,
      serviceId: corteFeminino.id,
      pricePaid: corteFeminino.price,
      status: 'PENDING' as const,
      payoutStatus: 'UNSETTLED' as const,
      paymentMethod: null,
    },
    {
      date: saoPauloDate(0, 11, 0),
      clientName: 'Mariana Duarte',
      clientPhone: '(11) 98888-9090',
      professionalId: neia.id,
      serviceId: peEMao.id,
      pricePaid: peEMao.price,
      status: 'CONFIRMED' as const,
      payoutStatus: 'UNSETTLED' as const,
      paymentMethod: null,
    },
    {
      date: saoPauloDate(0, 13, 30),
      clientName: 'Lívia Barros',
      clientPhone: '(11) 98888-7171',
      professionalId: rute.id,
      serviceId: pe.id,
      pricePaid: pe.price,
      status: 'PENDING' as const,
      payoutStatus: 'UNSETTLED' as const,
      paymentMethod: null,
    },
    {
      date: saoPauloDate(0, 14, 0),
      clientName: 'Carolina Melo',
      clientPhone: '(11) 98888-3333',
      professionalId: thais.id,
      serviceId: aplicacaoFibra.id,
      pricePaid: aplicacaoFibra.price,
      status: 'CONFIRMED' as const,
      payoutStatus: 'UNSETTLED' as const,
      paymentMethod: null,
    },
    {
      date: saoPauloDate(0, 15, 30),
      clientName: 'Sofia Alencar',
      clientPhone: '(11) 98888-4040',
      professionalId: dora.id,
      serviceId: hidratacao.id,
      pricePaid: hidratacao.price,
      status: 'PENDING' as const,
      payoutStatus: 'UNSETTLED' as const,
      paymentMethod: null,
    },

    // ÚLTIMOS 7 DIAS
    {
      date: saoPauloDate(-2, 10, 0),
      clientName: 'Diana Oliveira',
      clientPhone: '(11) 98888-4444',
      professionalId: thais.id,
      serviceId: peEMao.id,
      pricePaid: peEMao.price,
      status: 'CONFIRMED' as const,
      payoutStatus: 'UNSETTLED' as const,
      paymentMethod: null,
    },
    {
      date: saoPauloDate(-3, 14, 30),
      clientName: 'Eliana Martins',
      clientPhone: '(11) 98888-5555',
      professionalId: dora.id,
      serviceId: escova.id,
      pricePaid: escova.price,
      status: 'CONFIRMED' as const,
      payoutStatus: 'SETTLED' as const,
      paymentMethod: 'PIX',
    },
    {
      date: saoPauloDate(-4, 11, 0),
      clientName: 'Flávia Guedes',
      clientPhone: '(11) 98888-6666',
      professionalId: thais.id,
      serviceId: aplicacaoFibra.id,
      pricePaid: aplicacaoFibra.price,
      status: 'CONFIRMED' as const,
      payoutStatus: 'SETTLED' as const,
      paymentMethod: 'PIX',
    },
    {
      date: saoPauloDate(-5, 16, 0),
      clientName: 'Gisele Mendes',
      clientPhone: '(11) 98888-7777',
      professionalId: vivi.id,
      serviceId: tintura.id,
      pricePaid: tintura.price,
      status: 'CONFIRMED' as const,
      payoutStatus: 'SETTLED' as const,
      paymentMethod: 'CREDIT_CARD',
    },
    {
      date: saoPauloDate(-5, 13, 30),
      clientName: 'Patrícia Lemos',
      clientPhone: '(11) 98888-2323',
      professionalId: rosa.id,
      serviceId: designSobrancelhas.id,
      pricePaid: designSobrancelhas.price,
      status: 'CONFIRMED' as const,
      payoutStatus: 'SETTLED' as const,
      paymentMethod: 'PIX',
    },
  ];

  // Histórico mensal para demonstrar Trimestre e Anual (IR / MEI)
  for (let mAgo = 1; mAgo <= 10; mAgo++) {
    appointmentsData.push(
      {
        date: saoPauloMonthDate(mAgo, 8, 10),
        clientName: 'Cliente Recorrente',
        clientPhone: '(11) 96666-1000',
        professionalId: thais.id,
        serviceId: aplicacaoFibra.id,
        pricePaid: aplicacaoFibra.price,
        status: 'CONFIRMED',
        payoutStatus: 'SETTLED',
        paymentMethod: 'PIX',
      },
      {
        date: saoPauloMonthDate(mAgo, 16, 14),
        clientName: 'Cliente Recorrente',
        clientPhone: '(11) 96666-2000',
        professionalId: thais.id,
        serviceId: peEMao.id,
        pricePaid: peEMao.price,
        status: 'CONFIRMED',
        payoutStatus: 'SETTLED',
        paymentMethod: 'PIX',
      },
      {
        date: saoPauloMonthDate(mAgo, 10, 15),
        clientName: 'Cliente Recorrente',
        clientPhone: '(11) 96666-1000',
        professionalId: neia.id,
        serviceId: pe.id,
        pricePaid: pe.price,
        status: 'CONFIRMED',
        payoutStatus: 'SETTLED',
        paymentMethod: 'PIX',
      },
      {
        date: saoPauloMonthDate(mAgo, 11, 10),
        clientName: 'Cliente Recorrente',
        clientPhone: '(11) 96666-1100',
        professionalId: iram.id,
        serviceId: mao.id,
        pricePaid: mao.price,
        status: 'CONFIRMED',
        payoutStatus: 'SETTLED',
        paymentMethod: 'PIX',
      },
      {
        date: saoPauloMonthDate(mAgo, 14, 15),
        clientName: 'Cliente Recorrente',
        clientPhone: '(11) 96666-1200',
        professionalId: rute.id,
        serviceId: peEMao.id,
        pricePaid: peEMao.price,
        status: 'CONFIRMED',
        payoutStatus: 'SETTLED',
        paymentMethod: 'PIX',
      },
      {
        date: saoPauloMonthDate(mAgo, 12, 13),
        clientName: 'Cliente Recorrente',
        clientPhone: '(11) 96666-3000',
        professionalId: vivi.id,
        serviceId: tintura.id,
        pricePaid: tintura.price,
        status: 'CONFIRMED',
        payoutStatus: 'SETTLED',
        paymentMethod: 'CREDIT_CARD',
      },
      {
        date: saoPauloMonthDate(mAgo, 15, 16),
        clientName: 'Cliente Recorrente',
        clientPhone: '(11) 96666-2000',
        professionalId: dora.id,
        serviceId: escova.id,
        pricePaid: escova.price,
        status: 'CONFIRMED',
        payoutStatus: 'SETTLED',
        paymentMethod: 'PIX',
      },
      {
        date: saoPauloMonthDate(mAgo, 19, 10),
        clientName: 'Cliente Recorrente',
        clientPhone: '(11) 96666-1000',
        professionalId: rosa.id,
        serviceId: designSobrancelhas.id,
        pricePaid: designSobrancelhas.price,
        status: 'CONFIRMED',
        payoutStatus: 'SETTLED',
        paymentMethod: 'PIX',
      }
    );
  }

  await prisma.appointment.createMany({ data: appointmentsData });

  console.log('Seed concluído com sucesso! (31 serviços reais e 7 profissionais)');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
