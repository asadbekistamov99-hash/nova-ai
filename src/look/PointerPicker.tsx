import React, { useEffect, useRef, useState } from 'react';
import { unzip } from 'fflate';
import { ChevronDown, FolderPlus, ImagePlus, MousePointer2, X } from 'lucide-react';
import { desktop, PointerPart } from '../services/desktop';
import { useLanguage } from '../stores/useLanguageStore';
import { updateSettings, useSettings } from '../stores/useSettingsStore';
import { cursorPixels, CURSORS, cursorUrl, importCursor, ownCursor, picturePixels } from './cursors';
import { COLORS, firstFrame, pointerUrl, readPack, Role, ROLES, SetName, SETS, TIPS } from './pointerSets';

const SIZES = [32, 48, 64];
const SHOWN: Role[] = ['arrow', 'hand', 'appstarting', 'ibeam', 'we', 'wait'];
const card = (on: boolean) => `rounded-xl border text-[10px] text-slate-200 ${on ? 'border-cyan-300 bg-cyan-300/15' : 'border-white/15 hover:border-white/50'}`;
const chip = (on: boolean) => `px-3 py-1.5 text-xs rounded-lg border disabled:opacity-40 ${on ? 'bg-cyan-300 text-slate-950 font-bold border-cyan-300' : 'text-slate-200 border-white/20 hover:border-cyan-300/70'}`;

const unpack = async (files: File[]) => {
  const all: Array<{ name: string; bytes: Uint8Array }> = [];
  for (const f of files) {
    const bytes = new Uint8Array(await f.arrayBuffer());
    if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
      all.push({ name: f.name, bytes });
      continue;
    }
    const inside = await new Promise<Record<string, Uint8Array>>((ok, no) =>
      unzip(bytes, { filter: (x) => /\.(cur|ani|inf)$/i.test(x.name) && x.originalSize < 8 * 1024 ** 2 }, (e, r) => (e ? no(e) : ok(r))));
    for (const [name, b] of Object.entries(inside)) all.push({ name, bytes: b });
  }
  return all;
};

export const PointerPicker: React.FC<{ onNote: (key: string) => void; onOpenApp?: () => void }> = ({ onNote, onOpenApp }) => {
  const { t } = useLanguage();
  const { settings } = useSettings();
  const [packs, setPacks] = useState<Array<{ id: string; name: string; count: number; preview: string }>>([]);
  const [speed, setSpeed] = useState(0);
  const [simple, setSimple] = useState(!!CURSORS[settings.cursorShape] || settings.cursorShape === 'own');
  const packInput = useRef<HTMLInputElement>(null);
  const ownInput = useRef<HTMLInputElement>(null);
  const api = desktop()?.look;
  const shape = settings.cursorShape;
  const [, set, used] = /^set:(\w+):(#\w+)$/.exec(shape) ?? [];
  const [color, setColor] = useState(used ?? COLORS[0]);
  useEffect(() => {
    api?.info().then((i) => setSpeed(i.mouseSpeed));
    api?.pointers().then(setPacks);
  }, []);

  const apply = async (id: string, size = settings.cursorSize) => {
    onNote('');
    const px = Math.min(128, Math.round(size * devicePixelRatio));
    const [, name, tint] = /^set:(\w+):(#\w+)$/.exec(id) ?? [];
    let ok: boolean | undefined;
    try {
      if (!id) ok = await api?.cursor(null);
      else if (id.startsWith('pack:')) ok = await api?.cursor({ pack: id.slice(5), size: px });
      else {
        const parts: Record<string, PointerPart> = {};
        if (name) {
          for (const role of ROLES) parts[role] = { size: px, pixels: await picturePixels(pointerUrl(name as SetName, tint, role), px), tip: [TIPS[role][0] / 64, TIPS[role][1] / 64] };
        } else parts.arrow = parts.hand = await cursorPixels(id, px);
        ok = await api?.cursor({ parts, size: px });
      }
    } catch {
      ok = false;
    }
    if (ok) updateSettings({ cursorShape: id, cursorSize: size });
    else onNote('failed');
  };
  const addPack = async (files: File[]) => {
    onNote('');
    try {
      const roles = readPack(await unpack(files));
      const first = roles.arrow && firstFrame(roles.arrow.bytes);
      if (!first || !api) return onNote('badPack');
      const id = await api.addPointers(files[0].name.replace(/\.[^.]+$/, ''), roles, `data:image/x-icon;base64,${btoa(Array.from(first, (b) => String.fromCharCode(b)).join(''))}`);
      setPacks(await api.pointers());
      await apply(`pack:${id}`);
    } catch {
      onNote('badPack');
    }
  };
  const removePack = async (id: string) => {
    if (shape === `pack:${id}`) await apply('');
    await api?.removePointers(id);
    setPacks((await api?.pointers()) ?? []);
  };
  const addOwn = async (file: File) => {
    try {
      await importCursor(file);
    } catch {
      return onNote('badCursor');
    }
    await apply('own');
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-1">
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
        {COLORS.map((c) => (
          <button key={c} type="button" aria-label={c} aria-pressed={color === c} data-testid={`color-${c.slice(1)}`} onClick={() => { setColor(c); if (set) apply(`set:${set}:${c}`); }}
            className={`w-5 h-5 rounded-full border-2 ${color === c ? 'border-white scale-110' : 'border-transparent'}`} style={{ background: c }} />
        ))}
        <span className="ml-2">{t('look.size')}</span>
        {SIZES.map((s, i) => <button key={s} type="button" disabled={!shape} aria-pressed={settings.cursorSize === s} onClick={() => apply(shape, s)} className={chip(settings.cursorSize === s)}>{['S', 'M', 'L'][i]}</button>)}
        <label className="flex items-center gap-2 ml-2">{t('look.speed')}
          <input type="range" min={1} max={20} disabled={!speed} value={speed || 10} data-testid="mouse-speed" onChange={(e) => { const v = Number(e.target.value); setSpeed(v); api?.mouseSpeed(v); }}
            className="w-28 accent-cyan-300" style={{ '--v': `${(((speed || 10) - 1) / 19) * 100}%` } as React.CSSProperties} />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" data-testid="cursor-normal" aria-pressed={!shape} onClick={() => apply('')} className={`${card(!shape)} w-[76px] h-[92px] flex flex-col items-center justify-center gap-1.5`}><MousePointer2 className="w-7 h-7" />{t('look.cursors.normal')}</button>
        {SETS.map((id) => (
          <button key={id} type="button" data-testid={`set-${id}`} aria-pressed={set === id} onClick={() => apply(`set:${id}:${color}`)} className={`${card(set === id)} w-[118px] h-[92px] p-1.5`}>
            <span className="grid grid-cols-3 gap-x-1 gap-y-0.5 justify-items-center">{SHOWN.map((role) => <img key={role} src={pointerUrl(id, color, role)} alt="" className="w-[30px] h-[30px]" />)}</span>
            <span className="block mt-0.5">{t(`look.sets.${id}`)}</span>
          </button>
        ))}
        {packs.map((p) => (
          <div key={p.id} className="relative group">
            <button type="button" data-testid="pack" aria-pressed={shape === `pack:${p.id}`} onClick={() => apply(`pack:${p.id}`)} className={`${card(shape === `pack:${p.id}`)} w-[92px] h-[92px] flex flex-col items-center justify-center gap-1 px-1`}>
              <img src={p.preview} alt="" className="w-9 h-9 object-contain" /><span className="truncate max-w-full">{p.name}</span><span className="text-slate-400">{p.count}</span>
            </button>
            <button type="button" aria-label={t('notch.remove')} title={t('notch.remove')} onClick={() => removePack(p.id)} className="absolute right-1 top-1 p-0.5 rounded-full bg-black/60 text-white opacity-0 group-hover:opacity-100 focus:opacity-100"><X className="w-3 h-3" /></button>
          </div>
        ))}
        <button type="button" onClick={() => (onOpenApp ? onOpenApp() : packInput.current?.click())} className="w-[92px] h-[92px] rounded-xl border border-dashed border-white/30 hover:border-cyan-300 flex flex-col items-center justify-center gap-1 px-1 text-[10px] text-slate-200"><FolderPlus className="w-6 h-6" />{t('look.addPack')}<span className="text-slate-400">.zip .cur .ani</span></button>
        <input ref={packInput} type="file" multiple accept=".zip,.cur,.ani,.inf" hidden data-testid="pack-input" onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ''; if (f.length) addPack(f); }} />
      </div>
      <button type="button" aria-expanded={simple} onClick={() => setSimple(!simple)} className="flex items-center gap-1 text-[11px] text-slate-300 hover:text-white"><ChevronDown className={`w-3.5 h-3.5 transition-transform ${simple ? '' : '-rotate-90'}`} />{t('look.simple')}</button>
      {simple && (
        <div className="flex flex-wrap gap-2">
          {[...(ownCursor() ? ['own'] : []), ...Object.keys(CURSORS)].map((id) => (
            <button key={id} type="button" data-testid={`cursor-${id}`} aria-pressed={shape === id} onClick={() => apply(id)} className={`${card(shape === id)} w-[68px] h-[72px] flex flex-col items-center justify-center gap-1.5`}>
              <img src={cursorUrl(id)} alt="" className="w-8 h-8" />{t(`look.cursors.${id}`)}
            </button>
          ))}
          <button type="button" onClick={() => (onOpenApp ? onOpenApp() : ownInput.current?.click())} className="w-[68px] h-[72px] rounded-xl border border-dashed border-white/30 hover:border-cyan-300 flex flex-col items-center justify-center gap-1.5 text-[10px] text-slate-200"><ImagePlus className="w-6 h-6" />{t('look.ownCursor')}</button>
          <input ref={ownInput} type="file" accept=".cur,image/png,image/webp,image/svg+xml" hidden data-testid="own-cursor" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) addOwn(f); }} />
        </div>
      )}
      <p className="text-[11px] text-slate-400">{t('look.mouseHint')}</p>
    </div>
  );
};
