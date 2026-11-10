import type { Metadata, Viewport } from 'next';
import { Hanken_Grotesk, Schibsted_Grotesk } from 'next/font/google';
import './globals.css';

const body = Hanken_Grotesk({ subsets: ['latin'], variable: '--font-body' });
const display = Schibsted_Grotesk({ subsets: ['latin'], variable: '--font-display' });

export const metadata: Metadata = {
  title: 'Fréscopa Roast Bar',
  description: 'Touch ordering kiosk powered by AEM structured content.',
  manifest: '/manifest.webmanifest',
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: 'Roast Bar', statusBarStyle: 'black-translucent' },
  icons: { icon: '/icon-192.png', apple: '/apple-touch-icon.png' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  userScalable: false,
  themeColor: '#231a14',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${body.variable} ${display.variable}`}>
      <body>{children}</body>
    </html>
  );
}
