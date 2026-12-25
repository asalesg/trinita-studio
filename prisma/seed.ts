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

async function main() {
  console.log('Limpando banco de dados...');
  await prisma.appointment.deleteMany({});
  await prisma.user.deleteMany({});
  await prisma.professional.deleteMany({});
  await prisma.service.deleteMany({});

  console.log('Criando catálogo completo de serviços (Manicure, Cabeleireira, Depilação)...');
  // Manicure
  const manicure = await prisma.service.create({
    data: {
      name: 'Manicure Clássica',
      category: 'MANICURE',
      durationMinutes: 45,
      description: 'Cutilagem detalhada, hidratação e esmaltação tradicional.',
      price: 45.0,
    },
  });
  const pedicure = await prisma.service.create({
    data: {
      name: 'Pedicure Spa',
      category: 'MANICURE',
      durationMinutes: 50,
      description: 'Esfoliação suave, cutilagem e esmaltação completa.',
      price: 55.0,
    },
  });
  const peEMao = await prisma.service.create({
    data: {
      name: 'Pé e Mão Completo',
      category: 'MANICURE',
      durationMinutes: 90,
      description: 'Combo tradicional de manicure e pedicure.',
      price: 90.0,
    },
  });
  const esmaltacaoGel = await prisma.service.create({
    data: {
      name: 'Esmaltação em Gel',
      category: 'MANICURE',
      durationMinutes: 60,
      description: 'Brilho intenso e durabilidade de até 3 semanas.',
      price: 85.0,
    },
  });
  const fibra = await prisma.service.create({
    data: {
      name: 'Alongamento em Fibra de Vidro',
      category: 'MANICURE',
      durationMinutes: 120,
      description: 'Aplicação completa com acabamento natural e resistente.',
      price: 180.0,
    },
  });

  // Cabeleireira
  const corte = await prisma.service.create({
    data: {
      name: 'Corte & Finalização',
      category: 'HAIRDRESSER',
      durationMinutes: 60,
      description: 'Lavagem especial, corte personalizado e escova.',
      price: 95.0,
    },
  });
  const escovaModelada = await prisma.service.create({
    data: {
      name: 'Escova Modelada',
      category: 'HAIRDRESSER',
      durationMinutes: 45,
      description: 'Lavagem e escova com acabamento liso ou ondas suaves.',
      price: 70.0,
    },
  });
  const escovaHidratacao = await prisma.service.create({
    data: {
      name: 'Hidratação Profunda & Escova',
      category: 'HAIRDRESSER',
      durationMinutes: 75,
      description: 'Tratamento nutritivo de reposição hídrica com finalização.',
      price: 130.0,
    },
  });
  const coloracao = await prisma.service.create({
    data: {
      name: 'Coloração & Retoque de Raiz',
      category: 'HAIRDRESSER',
      durationMinutes: 90,
      description: 'Cobertura uniforme de brancos e tonalização.',
      price: 190.0,
    },
  });

  // Depilação
  const depilSobrancelha = await prisma.service.create({
    data: {
      name: 'Design de Sobrancelha na Cera',
      category: 'DEPILATION',
      durationMinutes: 30,
      description: 'Limpeza e alinhamento delicado com cera morna.',
      price: 40.0,
    },
  });
  const depilAxilas = await prisma.service.create({
    data: {
      name: 'Depilação de Axilas',
      category: 'DEPILATION',
      durationMinutes: 20,
      description: 'Cera hipoalergênica de baixa fusão.',
      price: 35.0,
    },
  });
  const depilMeiaPerna = await prisma.service.create({
    data: {
      name: 'Depilação Meia Perna',
      category: 'DEPILATION',
      durationMinutes: 30,
      description: 'Remoção suave com loção calmante pós-depilatória.',
      price: 55.0,
    },
  });
  const depilVirilha = await prisma.service.create({
    data: {
      name: 'Depilação Virilha Completa',
      category: 'DEPILATION',
      durationMinutes: 40,
      description: 'Procedimento seguro com materiais 100% descartáveis.',
      price: 75.0,
    },
  });
  const depilPernaInteira = await prisma.service.create({
    data: {
      name: 'Depilação Perna Inteira',
      category: 'DEPILATION',
      durationMinutes: 50,
      description: 'Perna completa com hidratação calmante final.',
      price: 90.0,
    },
  });

  console.log('Criando equipe com perfis completos...');
  const thais = await prisma.professional.create({
    data: {
      name: 'Thais Almeida',
      type: 'MANICURE',
      phone: '(11) 99124-3380',
      email: 'thais.almeida@trinitastudio.com.br',
      document: '34.812.904/0001-55 (MEI)',
      pixKey: 'thais.almeida@trinitastudio.com.br',
      bio: 'Especialista em esmaltação em gel, nail art minimalista e alongamento em fibra de vidro.',
      commissionRate: 0.6,
      joinedAt: saoPauloMonthDate(14, 10, 9),
    },
  });

  const neia = await prisma.professional.create({
    data: {
      name: 'Néia Santos',
      type: 'MANICURE',
      phone: '(11) 99410-8821',
      email: 'neia@trinitastudio.com.br',
      document: '21.540.118/0001-12 (MEI)',
      pixKey: '(11) 99410-8821',
      bio: 'Sócia-administradora e especialista em manicure clássica e spa dos pés.',
      commissionRate: 0.6,
      joinedAt: saoPauloMonthDate(24, 5, 9),
    },
  });

  const vivi = await prisma.professional.create({
    data: {
      name: 'Vivi Souza',
      type: 'HAIRDRESSER',
      phone: '(11) 98744-1209',
      email: 'vivi.souza@trinitastudio.com.br',
      document: '41.209.773/0001-89 (MEI)',
      pixKey: '41.209.773/0001-89',
      bio: 'Cabeleireira especialista em cortes femininos, colorimetria e mechas.',
      commissionRate: 0.6,
      joinedAt: saoPauloMonthDate(18, 15, 9),
    },
  });

  const dora = await prisma.professional.create({
    data: {
      name: 'Dora Lima',
      type: 'HAIRDRESSER',
      phone: '(11) 98233-6540',
      email: 'dora.lima@trinitastudio.com.br',
      document: '29.665.301/0001-04 (MEI)',
      pixKey: 'dora.lima@pix.com.br',
      bio: 'Especialista em tratamentos capilares, cronograma de reconstrução e escovas.',
      commissionRate: 0.6,
      joinedAt: saoPauloMonthDate(11, 3, 9),
    },
  });

  const camila = await prisma.professional.create({
    data: {
      name: 'Camila Rocha',
      type: 'DEPILATION',
      phone: '(11) 99602-4511',
      email: 'camila.rocha@trinitastudio.com.br',
      document: '48.990.112/0001-37 (MEI)',
      pixKey: '(11) 99602-4511',
      bio: 'Depiladora especializada em cera morna hipoalergênica e design de sobrancelhas.',
      commissionRate: 0.6,
      joinedAt: saoPauloMonthDate(9, 12, 9),
    },
  });

  console.log('Criando usuários (Rô, Néia, Thais e Visitante)...');
  await prisma.user.create({
    data: {
      username: 'ro',
      name: 'Rô (Administradora)',
      role: 'ADMIN',
    },
  });

  await prisma.user.create({
    data: {
      username: 'neia',
      name: 'Néia (Administradora)',
      role: 'ADMIN',
      professionalId: neia.id,
    },
  });

  // Mantém alias admin para compatibilidade
  await prisma.user.create({
    data: {
      username: 'admin',
      name: 'Rô (Administradora)',
      role: 'ADMIN',
    },
  });

  await prisma.user.create({
    data: {
      username: 'thais',
      name: 'Thais Almeida',
      role: 'PROFESSIONAL',
      professionalId: thais.id,
    },
  });

  await prisma.user.create({
    data: {
      username: 'vivi',
      name: 'Vivi Souza',
      role: 'PROFESSIONAL',
      professionalId: vivi.id,
    },
  });

  await prisma.user.create({
    data: {
      username: 'dora',
      name: 'Dora Lima',
      role: 'PROFESSIONAL',
      professionalId: dora.id,
    },
  });

  await prisma.user.create({
    data: {
      username: 'camila',
      name: 'Camila Rocha',
      role: 'PROFESSIONAL',
      professionalId: camila.id,
    },
  });

  await prisma.user.create({
    data: {
      username: 'cliente',
      name: 'Visitante',
      role: 'CUSTOMER',
    },
  });

  console.log('Criando agendamentos de hoje, semana, mês, trimestre e histórico anual para IR...');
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
      date: saoPauloDate(0, 10, 0),
      clientName: 'Juliana Paes',
      clientPhone: '(11) 98888-1212',
      professionalId: camila.id,
      serviceId: depilVirilha.id,
      pricePaid: depilVirilha.price,
      status: 'CONFIRMED' as const,
      payoutStatus: 'UNSETTLED' as const,
      paymentMethod: null,
    },
    {
      date: saoPauloDate(0, 10, 30),
      clientName: 'Beatriz Costa',
      clientPhone: '(11) 98888-2222',
      professionalId: vivi.id,
      serviceId: corte.id,
      pricePaid: corte.price,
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
      date: saoPauloDate(0, 14, 0),
      clientName: 'Carolina Melo',
      clientPhone: '(11) 98888-3333',
      professionalId: thais.id,
      serviceId: fibra.id,
      pricePaid: fibra.price,
      status: 'CONFIRMED' as const,
      payoutStatus: 'UNSETTLED' as const,
      paymentMethod: null,
    },
    {
      date: saoPauloDate(0, 15, 0),
      clientName: 'Fernanda Torres',
      clientPhone: '(11) 98888-5151',
      professionalId: camila.id,
      serviceId: depilPernaInteira.id,
      pricePaid: depilPernaInteira.price,
      status: 'PENDING' as const,
      payoutStatus: 'UNSETTLED' as const,
      paymentMethod: null,
    },
    {
      date: saoPauloDate(0, 15, 30),
      clientName: 'Sofia Alencar',
      clientPhone: '(11) 98888-4040',
      professionalId: dora.id,
      serviceId: escovaHidratacao.id,
      pricePaid: escovaHidratacao.price,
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
      serviceId: escovaHidratacao.id,
      pricePaid: escovaHidratacao.price,
      status: 'CONFIRMED' as const,
      payoutStatus: 'SETTLED' as const,
      paymentMethod: 'PIX',
    },
    {
      date: saoPauloDate(-4, 11, 0),
      clientName: 'Flávia Guedes',
      clientPhone: '(11) 98888-6666',
      professionalId: thais.id,
      serviceId: fibra.id,
      pricePaid: fibra.price,
      status: 'CONFIRMED' as const,
      payoutStatus: 'SETTLED' as const,
      paymentMethod: 'PIX',
    },
    {
      date: saoPauloDate(-5, 16, 0),
      clientName: 'Gisele Mendes',
      clientPhone: '(11) 98888-7777',
      professionalId: vivi.id,
      serviceId: coloracao.id,
      pricePaid: coloracao.price,
      status: 'CONFIRMED' as const,
      payoutStatus: 'SETTLED' as const,
      paymentMethod: 'CREDIT_CARD',
    },
    {
      date: saoPauloDate(-5, 13, 30),
      clientName: 'Patrícia Lemos',
      clientPhone: '(11) 98888-2323',
      professionalId: camila.id,
      serviceId: depilMeiaPerna.id,
      pricePaid: depilMeiaPerna.price,
      status: 'CONFIRMED' as const,
      payoutStatus: 'SETTLED' as const,
      paymentMethod: 'PIX',
    },

    // ÚLTIMOS 30 DIAS
    {
      date: saoPauloDate(-12, 14, 0),
      clientName: 'Helena Souza',
      clientPhone: '(11) 98888-8888',
      professionalId: thais.id,
      serviceId: fibra.id,
      pricePaid: fibra.price,
      status: 'CONFIRMED' as const,
      payoutStatus: 'SETTLED' as const,
      paymentMethod: 'PIX',
    },
    {
      date: saoPauloDate(-18, 10, 30),
      clientName: 'Renata Vasconcelos',
      clientPhone: '(11) 97777-1122',
      professionalId: thais.id,
      serviceId: peEMao.id,
      pricePaid: peEMao.price,
      status: 'CONFIRMED' as const,
      payoutStatus: 'SETTLED' as const,
      paymentMethod: 'PIX',
    },
    {
      date: saoPauloDate(-20, 15, 0),
      clientName: 'Larissa Manoela',
      clientPhone: '(11) 97777-3344',
      professionalId: vivi.id,
      serviceId: coloracao.id,
      pricePaid: coloracao.price,
      status: 'CONFIRMED' as const,
      payoutStatus: 'SETTLED' as const,
      paymentMethod: 'PIX',
    },
    {
      date: saoPauloDate(-22, 11, 0),
      clientName: 'Amanda Nunes',
      clientPhone: '(11) 97777-5566',
      professionalId: camila.id,
      serviceId: depilSobrancelha.id,
      pricePaid: depilSobrancelha.price,
      status: 'CONFIRMED' as const,
      payoutStatus: 'SETTLED' as const,
      paymentMethod: 'CASH',
    },
  ];

  // Histórico mensal ao longo dos últimos 10 meses para demonstrar Trimestre e Anual (Imposto de Renda)
  const monthlyClients = [
    'Cláudia Raia',
    'Taís Araújo',
    'Paolla Oliveira',
    'Débora Falabella',
    'isis Valverde',
    'Bruna Marquezine',
    'Marina Ruy Barbosa',
    'Camila Pitanga',
    'Giovanna Antonelli',
    'Letícia Sabatella',
  ];

  for (let mAgo = 1; mAgo <= 10; mAgo++) {
    const client = monthlyClients[(mAgo - 1) % monthlyClients.length];
    // Thais
    appointmentsData.push(
      {
        date: saoPauloMonthDate(mAgo, 8, 10),
        clientName: client,
        clientPhone: '(11) 96666-1000',
        professionalId: thais.id,
        serviceId: fibra.id,
        pricePaid: fibra.price,
        status: 'CONFIRMED',
        payoutStatus: 'SETTLED',
        paymentMethod: 'PIX',
      },
      {
        date: saoPauloMonthDate(mAgo, 16, 14),
        clientName: 'Luciana Gimenez',
        clientPhone: '(11) 96666-2000',
        professionalId: thais.id,
        serviceId: peEMao.id,
        pricePaid: peEMao.price,
        status: 'CONFIRMED',
        payoutStatus: 'SETTLED',
        paymentMethod: 'PIX',
      },
      {
        date: saoPauloMonthDate(mAgo, 23, 11),
        clientName: 'Sabrina Sato',
        clientPhone: '(11) 96666-3000',
        professionalId: thais.id,
        serviceId: esmaltacaoGel.id,
        pricePaid: esmaltacaoGel.price,
        status: 'CONFIRMED',
        payoutStatus: 'SETTLED',
        paymentMethod: 'PIX',
      }
    );

    // Néia, Vivi, Dora, Camila
    appointmentsData.push(
      {
        date: saoPauloMonthDate(mAgo, 10, 15),
        clientName: client,
        clientPhone: '(11) 96666-1000',
        professionalId: neia.id,
        serviceId: pedicure.id,
        pricePaid: pedicure.price,
        status: 'CONFIRMED',
        payoutStatus: 'SETTLED',
        paymentMethod: 'PIX',
      },
      {
        date: saoPauloMonthDate(mAgo, 12, 13),
        clientName: 'Sabrina Sato',
        clientPhone: '(11) 96666-3000',
        professionalId: vivi.id,
        serviceId: coloracao.id,
        pricePaid: coloracao.price,
        status: 'CONFIRMED',
        payoutStatus: 'SETTLED',
        paymentMethod: 'CREDIT_CARD',
      },
      {
        date: saoPauloMonthDate(mAgo, 15, 16),
        clientName: 'Luciana Gimenez',
        clientPhone: '(11) 96666-2000',
        professionalId: dora.id,
        serviceId: escovaModelada.id,
        pricePaid: escovaModelada.price,
        status: 'CONFIRMED',
        payoutStatus: 'SETTLED',
        paymentMethod: 'PIX',
      },
      {
        date: saoPauloMonthDate(mAgo, 19, 10),
        clientName: client,
        clientPhone: '(11) 96666-1000',
        professionalId: camila.id,
        serviceId: depilPernaInteira.id,
        pricePaid: depilPernaInteira.price,
        status: 'CONFIRMED',
        payoutStatus: 'SETTLED',
        paymentMethod: 'PIX',
      }
    );
  }

  await prisma.appointment.createMany({ data: appointmentsData });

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
