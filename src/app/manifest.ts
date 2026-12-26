import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Trinitá Studio — Agenda & Comissões',
    short_name: 'Trinitá Studio',
    description:
      'Agenda, catálogo de serviços, lembretes de clientes e fechamento semanal do Trinitá Studio.',
    start_url: '/dashboard',
    display: 'standalone',
    background_color: '#FAF7FC',
    theme_color: '#742987',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}
