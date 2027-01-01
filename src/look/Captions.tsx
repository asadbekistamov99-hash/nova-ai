import React, { useEffect, useState } from 'react';
import { Caption, desktop } from '../services/desktop';

/** The subtitles of the live translation: the newest line, and the one before it dimmed. */
export const Captions: React.FC = () => {
  const [lines, setLines] = useState<Caption[]>([]);
  useEffect(() => desktop()?.captions.onCaption((c) => setLines((old) => [...old.filter((l) => !l.note).slice(-1), c])), []);
  useEffect(() => {
    const timer = setTimeout(() => setLines((old) => old.filter((l) => l.note)), 14_000);
    return () => clearTimeout(timer);
  }, [lines]);
  return (
    <div className="h-screen flex flex-col justify-end items-center gap-1 overflow-hidden text-center">
      {lines.map((l, i) => (
        <p key={`${i}${l.text}`} data-testid="caption" className={`max-w-full rounded-xl px-4 py-1.5 leading-snug text-white ${i < lines.length - 1 ? 'bg-black/50 text-lg opacity-70 line-clamp-1' : l.note ? 'bg-black/60 text-base text-cyan-200' : 'bg-black/75 text-2xl font-semibold line-clamp-3'}`}>{l.text}</p>
      ))}
    </div>
  );
};
