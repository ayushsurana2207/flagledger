'use client';
import { useEffect, useState } from 'react';

// Renders a timestamp in the viewer's own timezone (server pages would otherwise use the container's UTC).
export function Time({ iso }: { iso: string | null | undefined }) {
  const [text, setText] = useState('');
  useEffect(() => {
    if (iso) setText(new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }));
  }, [iso]);
  if (!iso) return <>—</>;
  return <time dateTime={iso} suppressHydrationWarning>{text || ' '}</time>;
}
