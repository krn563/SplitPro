import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'SplitPro — Shared Finance & Expense Splitting',
    short_name: 'SplitPro',
    description:
      'Manage shared expenses, itemized splits, partial & combined settlements, and personal finance.',
    start_url: '/dashboard',
    display: 'standalone',
    background_color: '#0b0f19',
    theme_color: '#4f46e5',
    orientation: 'portrait-primary',
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
    ],
  };
}
