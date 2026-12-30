import './globals.css';
export const metadata = { title: 'Askme', description: 'Ask, research, and create' };
export const viewport = { width: 'device-width', initialScale: 1 };
export default function RootLayout({ children }) {
  return <html lang="en"><body>{children}</body></html>;
}
