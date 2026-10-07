import { notFound } from 'next/navigation';

/* Signed-out harnesses for capturing views in development. They never ship:
   in a production build every page under here is a 404. */
export default function PreviewLayout({ children }: { children: React.ReactNode }) {
  if (process.env.NODE_ENV === 'production') notFound();
  return children;
}
