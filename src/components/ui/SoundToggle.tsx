'use client';
import { useEffect, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { soundOn, setSoundOn, playSound } from '@/lib/sounds';

/** Speaker button: switches the small tick/ping sounds on or off for this browser. */
export function SoundToggle({ className = '', label }: { className?: string; label?: boolean }) {
  const [on, setOn] = useState(true);
  useEffect(() => { const sync = () => setOn(soundOn()); sync(); window.addEventListener('florida-sound', sync); return () => window.removeEventListener('florida-sound', sync); }, []);
  return (
    <button type="button" aria-pressed={on} aria-label={on ? 'Sounds on' : 'Sounds off'}
      onClick={() => { const n = !on; setSoundOn(n); setOn(n); if (n) playSound('add'); }}
      className={`inline-flex items-center gap-1.5 text-xs ${className}`}>
      {on ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}{label && <span>{on ? 'Sounds on' : 'Sounds off'}</span>}
    </button>
  );
}
