import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import '../styles/multiselect.css';

const inter = Inter({ subsets: ['latin'] });

export const metadata: Metadata = {
  title: '3D Slicer for 3D Printing',
  description: 'A web-based 3D slicer application for 3D printing',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-lt-installed="true">
      <body className={inter.className}>{children}</body>
    </html>
  );
}
