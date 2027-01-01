export interface Playing { title: string; playing: boolean }
export type MusicWish = 'play' | 'pause' | 'next' | 'previous';

/** Pauses the music while the user talks to Nova, and lets it go on afterwards unless they wanted something else. */
export const musicKeeper = (now: () => Playing | null, command: (c: { c: string }) => boolean, settle = 1500) => {
  let paused: string | null = null;
  let since = 0;
  let later: ReturnType<typeof setTimeout> | undefined;
  return {
    quiet: (on: boolean): boolean => {
      clearTimeout(later);
      const m = now();
      if (on) {
        if (paused === null && m?.playing && command({ c: 'toggle' })) {
          paused = m.title;
          since = Date.now();
        }
        return paused !== null;
      }
      // Windows tells of the pause about a second late.
      if (paused !== null) {
        later = setTimeout(() => {
          const then = now();
          if (then && !then.playing && then.title === paused) command({ c: 'toggle' });
          paused = null;
        }, Math.max(0, since + settle - Date.now()));
      }
      return false;
    },
    /** null: something else is going to play. */
    wish: (what: MusicWish | null): boolean => {
      const held = paused !== null;
      paused = null;
      if (!what) return true;
      const m = now();
      if (!m) return false;
      if (what === 'next' || what === 'previous') return command({ c: what });
      return (m.playing && !held) === (what === 'play') || command({ c: 'toggle' });
    },
  };
};
