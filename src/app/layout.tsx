import type { Metadata, Viewport } from 'next';
import { Hanken_Grotesk, Schibsted_Grotesk } from 'next/font/google';
import './globals.css';

const body = Hanken_Grotesk({ subsets: ['latin'], variable: '--font-body' });
const display = Schibsted_Grotesk({ subsets: ['latin'], variable: '--font-display' });

// SC Studio's bridge, which makes the records editable in its visual editor (page.tsx names the
// site they come from). Each Studio trusts only its own bridge, so load the one from the Studio
// framing the kiosk: adobe-rnd/aem-apps, else AEMXSC/sc-studio. Nothing outside a frame.
const SC_BRIDGE = process.env.SC_BRIDGE_URL ?? 'https://main--sc-studio--aemxsc.aem.live/bridge.js';
const LOAD_BRIDGE = `(function(){if(window.self===window.top)return;var o='';try{o=new URL(document.referrer).origin}catch(e){}
var m=/^https:\\/\\/([a-z0-9-]+)--aem-apps--adobe-rnd\\./.exec(o);var s=document.createElement('script');s.defer=true;
s.src=m?'https://'+m[1]+'--aem-apps--adobe-rnd.aem.page/tools/apps/sc-studio/bridge.js':${JSON.stringify(SC_BRIDGE)};
document.head.appendChild(s);})();`;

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
      <head>
        <script dangerouslySetInnerHTML={{ __html: LOAD_BRIDGE }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
