'use client';
import { useEffect, useRef, useState } from 'react';

/** True once the element has come near the screen (stays true). Used so below-the-fold home blocks only read products when the shopper scrolls to them. */
export function useInView<T extends HTMLElement>(margin = '300px') {
  const ref = useRef<T | null>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (seen || !ref.current) return;
    if (typeof IntersectionObserver === 'undefined') { setSeen(true); return; }
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { setSeen(true); io.disconnect(); } }, { rootMargin: margin });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [seen, margin]);
  return [ref, seen] as const;
}
