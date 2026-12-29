import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ImagePlus, MousePointer2, Undo2, X } from 'lucide-react';
import { desktop } from '../services/desktop';
import { useKept } from '../services/useAiTask';
import { useLanguage } from '../stores/useLanguageStore';
import { CLOCK_PLACES, CLOCK_STYLES, SettingsState, updateSettings, useSettings } from '../stores/useSettingsStore';
import { cursorPixels, CURSORS, cursorUrl, importCursor, ownCursor } from './cursors';
import { ClockFace } from './DesktopClock';
import { drawWallpaper, ownPicture, toJpeg, WALLPAPERS, wallpaperSize } from './wallpapers';

const thumbs = new Map<string, string>();
const thumb = (id: string) => {
  if (!thumbs.has(id)) thumbs.set(id, drawWallpaper(id, 384, 216).toDataURL('image/jpeg', 0.85));
  return thumbs.get(id)!;
};
const SIZES = [32, 48, 64];
type Section = 'wallpaper' | 'clock' | 'mouse';

const chip = (on: boolean) => `px-3 py-1.5 text-xs rounded-lg border transition-colors ${on ? 'bg-cyan-300 text-slate-950 font-bold border-cyan-300' : 'text-slate-200 border-white/20 hover:border-cyan-300/70'}`;

/** Wallpaper, desktop clock and mouse pointer; shown both in the app and in the notch. */
export const Personalize: React.FC<{ compact?: boolean; /** The notch closes while a file is being chosen, so there it is done in the app. */ onOpenApp?: () => void }> = ({ compact, onOpenApp }) => {
  const { t } = useLanguage();
  const { settings } = useSettings();
  const [section, setSection] = useKept<Section>('look.section', 'wallpaper');
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const [canUndo, setCanUndo] = useState(false);
  const [speed, setSpeed] = useState(0);
  const [own, setOwn] = useState<Array<{ id: string; name: string; width: number; thumb: string }>>([]);
  const [drawn, setDrawn] = useState<boolean | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const cursorInput = useRef<HTMLInputElement>(null);
  const api = desktop()?.look;
  useEffect(() => {
    api?.info().then((i) => {
      setCanUndo(i.canUndo);
      setSpeed(i.mouseSpeed);
    });
    api?.gallery().then(setOwn);
  }, []);

  const wallpaper = async (id: string, make: () => Promise<Uint8Array | null | undefined>) => {
    if (busy) return;
    setBusy(id);
    setNote('');
    await new Promise((r) => setTimeout(r, 30)); // lets "drawing" appear before the canvas blocks the page
    try {
      const jpeg = await make();
      const ok = !!jpeg && (await api?.wallpaper(jpeg));
      if (ok) updateSettings({ wallpaper: id });
      setNote(ok ? 'done' : 'failed');
      setCanUndo((await api?.info())?.canUndo ?? false);
    } catch {
      setNote('failed');
    }
    setBusy('');
  };
  const add = async (files: File[]) => {
    setBusy('add');
    setNote('');
    let bad = 0;
    for (const f of files) {
      try {
        const p = await ownPicture(f);
        await api!.addPicture(f.name.replace(/\.[^.]+$/, ''), p.width, p.jpeg, p.thumb);
        setOwn(await api!.gallery());
      } catch {
        bad += 1;
      }
    }
    setBusy('');
    setNote(bad ? 'badPicture' : 'added');
  };
  const remove = async (id: string) => {
    await api?.removePicture(id);
    setOwn((await api?.gallery()) ?? []);
  };
  const addCursor = async (file: File) => {
    try {
      await importCursor(file);
    } catch {
      return setNote('badCursor');
    }
    await cursor('own');
  };
  const showDrawn = drawn ?? !own.length;
  const cursor = async (shape: string, size = settings.cursorSize) => {
    setNote('');
    const px = Math.min(128, Math.round(size * devicePixelRatio));
    const ok = await api?.cursor(shape ? await cursorPixels(shape, px) : null).catch(() => false);
    if (ok) updateSettings({ cursorShape: shape, cursorSize: size });
    else setNote('failed');
  };
  const set = (p: Partial<SettingsState>) => updateSettings(p);

  return (
    <div className={`h-full flex flex-col gap-3 ${compact ? 'text-[11px]' : ''}`}>
      <div className="flex flex-wrap items-center gap-2">
        {(['wallpaper', 'clock', 'mouse'] as const).map((id) => (
          <button key={id} type="button" aria-pressed={section === id} onClick={() => { setSection(id); setNote(''); }} className={chip(section === id)}>{t(`look.${id}`)}</button>
        ))}
        {(busy || note) && <span role="status" className={`text-xs ${/failed|bad/.test(note) ? 'text-amber-300' : 'text-cyan-200'}`}>{t(`look.${busy === 'add' ? 'adding' : busy ? 'drawing' : note}`)}</span>}
      </div>

      {section === 'wallpaper' && (
        <div className={`flex-1 min-h-0 overflow-y-auto grid auto-rows-max gap-2.5 content-start pr-1 ${compact ? 'grid-cols-4' : 'grid-cols-3'}`}>
          {own.map((p) => (
            <div key={p.id} className="relative group">
              <button type="button" disabled={!!busy} data-testid="own-wall" aria-pressed={settings.wallpaper === p.id} onClick={() => wallpaper(p.id, () => api!.readPicture(p.id))}
                className={`block w-full relative rounded-xl overflow-hidden border-2 ${settings.wallpaper === p.id ? 'border-cyan-300' : 'border-transparent hover:border-white/50'} ${busy === p.id ? 'animate-pulse' : ''}`}>
                <img src={p.thumb} alt="" className="block w-full aspect-video object-cover" />
                <span className="absolute left-1.5 right-1.5 bottom-1 truncate text-left text-[10px] font-semibold text-white" style={{ textShadow: '0 1px 3px #000' }}>{p.name}</span>
                {p.width < 2560 && <span title={t('look.smallHint')} className="absolute left-1.5 top-1.5 px-1.5 rounded bg-black/60 text-[9px] text-amber-200">{p.width}px</span>}
              </button>
              <button type="button" aria-label={t('notch.remove')} title={t('notch.remove')} onClick={() => remove(p.id)} className="absolute right-1.5 top-1.5 p-0.5 rounded-full bg-black/60 text-white opacity-0 group-hover:opacity-100 focus:opacity-100"><X className="w-3 h-3" /></button>
            </div>
          ))}
          <button type="button" disabled={!!busy} onClick={() => (onOpenApp ? onOpenApp() : input.current?.click())} className="aspect-video rounded-xl border border-dashed border-white/30 hover:border-cyan-300 flex flex-col items-center justify-center gap-1 text-[11px] text-slate-200"><ImagePlus className="w-5 h-5" />{t('look.own')}</button>
          <button type="button" disabled={!!busy || !canUndo} onClick={async () => { setNote(await api?.restoreWallpaper() ? 'done' : 'failed'); set({ wallpaper: '' }); }} className="aspect-video rounded-xl border border-dashed border-white/30 hover:border-cyan-300 flex flex-col items-center justify-center gap-1 text-[11px] text-slate-200 disabled:opacity-40"><Undo2 className="w-5 h-5" />{t('look.undo')}</button>
          {own.length > 0 && <button type="button" aria-expanded={showDrawn} onClick={() => setDrawn(!showDrawn)} className="col-span-full flex items-center gap-1 text-[11px] text-slate-300 hover:text-white"><ChevronDown className={`w-3.5 h-3.5 transition-transform ${showDrawn ? '' : '-rotate-90'}`} />{t('look.ready')}</button>}
          {showDrawn && Object.keys(WALLPAPERS).map((id) => (
            <button key={id} type="button" disabled={!!busy} data-testid={`wall-${id}`} aria-pressed={settings.wallpaper === id}
              onClick={() => wallpaper(id, () => { const { w, h } = wallpaperSize(); return toJpeg(drawWallpaper(id, w, h)); })}
              className={`relative rounded-xl overflow-hidden border-2 ${settings.wallpaper === id ? 'border-cyan-300' : 'border-transparent hover:border-white/50'} ${busy === id ? 'animate-pulse' : ''}`}>
              <img src={thumb(id)} alt="" className="block w-full aspect-video object-cover" />
              <span className="absolute left-1.5 bottom-1 text-[10px] font-semibold text-white" style={{ textShadow: '0 1px 3px #000' }}>{t(`look.walls.${id}`)}</span>
            </button>
          ))}
          <input ref={input} type="file" accept="image/*" multiple hidden data-testid="own-picture" onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ''; if (f.length) add(f); }} />
        </div>
      )}

      {section === 'clock' && (
        <div className="flex-1 min-h-0 overflow-y-auto flex gap-4 items-center">
          <div className="flex-1 min-w-0 rounded-2xl overflow-hidden h-full max-h-56 flex items-center justify-center bg-cover" style={{ backgroundImage: `url(${thumb(WALLPAPERS[settings.wallpaper] ? settings.wallpaper : 'mountains')})` }}>
            <ClockFace style={settings.clockStyle} className="!text-[52px]" />
          </div>
          <div className="w-56 shrink-0 space-y-3">
            <button type="button" data-testid="clock-toggle" aria-pressed={settings.clockEnabled} onClick={() => set({ clockEnabled: !settings.clockEnabled })} className={`${chip(settings.clockEnabled)} w-full`}>{t(settings.clockEnabled ? 'look.clockOn' : 'look.clockOff')}</button>
            <div className="flex flex-wrap gap-1.5">
              {CLOCK_STYLES.map((id) => <button key={id} type="button" aria-pressed={settings.clockStyle === id} onClick={() => set({ clockStyle: id })} className={chip(settings.clockStyle === id)}>{t(`look.styles.${id}`)}</button>)}
            </div>
            <div className="grid grid-cols-3 gap-1 w-32" role="group" aria-label={t('look.place')}>
              {CLOCK_PLACES.map((id) => <button key={id} type="button" data-testid={`place-${id}`} aria-pressed={settings.clockPlace === id} aria-label={id} onClick={() => set({ clockPlace: id })} className={`h-6 rounded border ${settings.clockPlace === id ? 'bg-cyan-300 border-cyan-300' : 'border-white/25 hover:border-cyan-300'}`} />)}
            </div>
          </div>
        </div>
      )}

      {section === 'mouse' && (
        <div className="flex-1 min-h-0 overflow-y-auto space-y-3">
          <div className="flex flex-wrap gap-2">
            {['', ...(ownCursor() ? ['own'] : []), ...Object.keys(CURSORS)].map((id) => (
              <button key={id} type="button" data-testid={`cursor-${id || 'normal'}`} aria-pressed={settings.cursorShape === id} onClick={() => cursor(id)}
                className={`w-[68px] h-[72px] rounded-xl border flex flex-col items-center justify-center gap-1.5 text-[10px] text-slate-200 ${settings.cursorShape === id ? 'border-cyan-300 bg-cyan-300/15' : 'border-white/15 hover:border-white/50'}`}>
                {id ? <img src={cursorUrl(id)} alt="" className="w-8 h-8" /> : <MousePointer2 className="w-7 h-7" />}{t(`look.cursors.${id || 'normal'}`)}
              </button>
            ))}
            <button type="button" onClick={() => (onOpenApp ? onOpenApp() : cursorInput.current?.click())} className="w-[68px] h-[72px] rounded-xl border border-dashed border-white/30 hover:border-cyan-300 flex flex-col items-center justify-center gap-1.5 text-[10px] text-slate-200"><ImagePlus className="w-6 h-6" />{t('look.ownCursor')}</button>
            <input ref={cursorInput} type="file" accept=".cur,image/png,image/webp,image/svg+xml" hidden data-testid="own-cursor" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) addCursor(f); }} />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-300">{t('look.size')}</span>
            {SIZES.map((s, i) => <button key={s} type="button" disabled={!settings.cursorShape} aria-pressed={settings.cursorSize === s} onClick={() => cursor(settings.cursorShape, s)} className={`${chip(settings.cursorSize === s)} disabled:opacity-40`}>{['S', 'M', 'L'][i]}</button>)}
            <label className="flex items-center gap-2 ml-3 text-slate-300">{t('look.speed')}
              <input type="range" min={1} max={20} disabled={!speed} value={speed || 10} data-testid="mouse-speed" onChange={(e) => { const v = Number(e.target.value); setSpeed(v); api?.mouseSpeed(v); }}
                className="w-36 accent-cyan-300" style={{ '--v': `${(((speed || 10) - 1) / 19) * 100}%` } as React.CSSProperties} />
            </label>
          </div>
          <p className="text-[11px] text-slate-400">{t('look.mouseHint')}</p>
        </div>
      )}
    </div>
  );
};
