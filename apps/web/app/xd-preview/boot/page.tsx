'use client';
/** Temporary harness: the loading state on its own. */
import React, { useEffect, useState } from 'react';
import { Booting } from '@/components/Booting';

export default function BootPreview() {
  const [n, setN] = useState(0);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => document.documentElement.classList.toggle('dark', mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  // Click to replay the animation without a full reload.
  return (
    <div onClick={() => setN((x) => x + 1)} style={{ cursor: 'pointer' }}>
      <Booting key={n} hintAfterMs={900} />
    </div>
  );
}
