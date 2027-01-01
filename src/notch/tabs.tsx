import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight, Camera, FileText, GraduationCap, Lock, Mic, MicOff, Monitor, Moon, Music, Pause, Play, ScanText, Send,
  SkipBack, SkipForward, Smartphone, Trash2, Volume2, VolumeX, X, Zap,
} from 'lucide-react';
import QRCode from 'qrcode';
import { MODULE_LIST } from '../components/sidebar/modules';
import { askChat, CHAT_BUSY, CHAT_KEY, ChatMessage, clearChat } from '../services/chat';
import { useKept } from '../services/useAiTask';
import { useClips } from '../stores/useClipStore';
import { useLanguage } from '../stores/useLanguageStore';
import { api, Load, PcState, ShelfFile } from './api';
import { clock, parseTask, secondsLeft, setFocus, useFocus } from './focus';
import { Bars } from './Notch';

/** A slider that keeps the dragged value until Windows reports the new one. */
const Slider: React.FC<{ value: number; max?: number; label: string; disabled?: boolean; live?: boolean; onChange: (v: number) => void; className?: string }> = ({
  value, max = 1, label, disabled, live, onChange, className,
}) => {
  const [held, setHeld] = useState<number | null>(null);
  const release = useRef<ReturnType<typeof setTimeout>>(undefined);
  const shown = held ?? value;
  const settle = () => {
    if (held === null) return;
    if (!live) onChange(held);
    clearTimeout(release.current);
    release.current = setTimeout(() => setHeld(null), 1500);
  };
  return (
    <input
      type="range" min={0} max={max} step={max / 200} value={Math.min(shown, max)} aria-label={label} disabled={disabled} className={className}
      style={{ '--v': `${max ? (Math.min(shown, max) / max) * 100 : 0}%` } as React.CSSProperties}
      onChange={(e) => {
        const v = Number(e.target.value);
        clearTimeout(release.current);
        setHeld(v);
        if (live) onChange(v);
      }}
      onPointerUp={settle} onKeyUp={settle}
    />
  );
};

const size = (n: number) => {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  for (; n >= 1024 && i < 4; i += 1) n /= 1024;
  return `${n >= 100 || i === 0 ? Math.round(n) : n.toFixed(1)} ${units[i]}`;
};

// ------------------------------------------------------------------ music
export const HomeTab: React.FC<{ pc: PcState | null; art: string | null; windows: boolean }> = ({ pc, art, windows }) => {
  const { t } = useLanguage();
  const m = pc?.media;
  // Windows reports once a second; in between the position runs on by itself.
  const [position, setPosition] = useState(0);
  useEffect(() => {
    const at = Date.now();
    const update = () => setPosition(m ? Math.min(m.length || Infinity, m.position + (m.playing ? (Date.now() - at) / 1000 : 0)) : 0);
    update();
    const id = setInterval(update, 250);
    return () => clearInterval(id);
  }, [m?.position, m?.playing, m?.title]);

  return (
    <div className="h-full flex gap-5 items-center">
      <div className="w-[168px] h-[168px] shrink-0 n-card overflow-hidden flex items-center justify-center">
        {m && art ? <img src={`data:;base64,${art}`} alt="" className="w-full h-full object-cover" /> : <Music className="w-14 h-14 n-dim" />}
      </div>
      <div className="flex-1 min-w-0 flex flex-col gap-3">
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-lg font-bold truncate" data-testid="title">{m?.title ?? t('notch.noMedia')}</p>
            <p className="text-xs n-dim truncate">{m ? m.artist : t(windows ? 'notch.noMediaHint' : 'notch.windowsOnly')}</p>
          </div>
          {m && <Bars playing={m.playing} />}
        </div>
        {!!m?.length && (
          <div className="flex items-center gap-2 text-[11px] n-dim tabular-nums">
            <span>{clock(position)}</span>
            <Slider value={position} max={m.length} label={t('notch.position')} disabled={!m.canSeek} onChange={(v) => api.command({ c: 'seek', v })} className="flex-1" />
            <span>{clock(m.length)}</span>
          </div>
        )}
        <div className="flex items-center gap-2">
          <button type="button" disabled={!m} aria-label={t('notch.previous')} title={t('notch.previous')} onClick={() => api.command({ c: 'previous' })} className="n-tab"><SkipBack className="w-5 h-5 fill-current" /></button>
          <button type="button" disabled={!m} aria-label={t('notch.play')} title={t('notch.play')} onClick={() => api.command({ c: 'toggle' })} className="n-main w-11 h-11 rounded-full flex items-center justify-center">
            {m?.playing ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current" />}
          </button>
          <button type="button" disabled={!m} aria-label={t('notch.next')} title={t('notch.next')} onClick={() => api.command({ c: 'next' })} className="n-tab"><SkipForward className="w-5 h-5 fill-current" /></button>
          <span className="flex-1" />
          <button type="button" disabled={!pc || pc.volume < 0} aria-label={t('notch.sw.sound')} onClick={() => api.command({ c: 'mute', v: !pc!.muted })} className="n-tab">
            {pc?.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <Slider value={Math.max(0, pc?.volume ?? 0)} label={t('notch.volume')} live disabled={!pc || pc.volume < 0} onChange={(v) => api.command({ c: 'volume', v })} className="w-28" />
        </div>
      </div>
    </div>
  );
};

// --------------------------------------------------------------------- AI
export const AiTab: React.FC = () => {
  const { t } = useLanguage();
  const [messages] = useKept<ChatMessage[]>(CHAT_KEY, []);
  const [busy] = useKept(CHAT_BUSY, false);
  const [text, setText] = useKept('notch.ask', '');
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [messages, busy]);
  const ask = () => {
    if (!text.trim() || busy) return;
    askChat(text);
    setText('');
  };
  const task = () => {
    api.nova({ task: text.trim() });
    setText('');
  };
  return (
    <div className="h-full flex flex-col gap-2">
      <div ref={list} className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1 text-xs select-text" data-testid="answers">
        {!messages.length && <p className="n-dim text-center pt-14">{t('notch.askHint')}</p>}
        {messages.map((m) => (
          <div key={m.id} className={m.sender === 'user' ? 'text-right' : ''}>
            <p className={`inline-block text-left max-w-[88%] whitespace-pre-wrap rounded-2xl px-3 py-2 ${m.sender === 'user' ? 'n-main !font-medium' : 'n-card'} ${m.error ? 'text-amber-300' : ''}`}>{m.text}</p>
          </div>
        ))}
        {busy && <Bars playing />}
        {!busy && messages.at(-1)?.error && <button type="button" onClick={() => api.runInMain('@models')} className="n-btn">{t('notch.aiSettings')}</button>}
      </div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); ask(); }}>
        <input value={text} data-testid="ask" onChange={(e) => setText(e.target.value)} placeholder={t('notch.ask')} className="n-input flex-1" />
        <button type="submit" aria-label={t('aiTools.ask')} disabled={!text.trim() || busy} className="n-btn n-main"><Send className="w-4 h-4" /></button>
        <button type="button" disabled={!text.trim()} title={t('notch.nova.taskHint')} onClick={task} className="n-btn flex items-center gap-1"><Zap className="w-3.5 h-3.5" />{t('notch.nova.task')}</button>
        <button type="button" disabled={!text.trim()} onClick={() => { api.runInMain(text.trim()); setText(''); }} className="n-btn flex items-center gap-1"><ArrowUpRight className="w-3.5 h-3.5" />{t('notch.inApp')}</button>
        {messages.length > 0 && <button type="button" onClick={clearChat} aria-label={t('askAi.newChat')} title={t('askAi.newChat')} className="n-btn"><Trash2 className="w-3.5 h-3.5" /></button>}
      </form>
    </div>
  );
};

// ---------------------------------------------------- everything in the app
export const AppsTab: React.FC<{ onOpen: () => void }> = ({ onOpen }) => {
  const { t } = useLanguage();
  return (
    <div className="h-full grid grid-cols-4 grid-rows-3 gap-2">
      {MODULE_LIST.map(({ id, labelKey, icon: Icon }) => (
        <button key={id} type="button" data-testid={`app-${id}`} onClick={() => { api.runInMain(`@open:${id}`); onOpen(); }} className="n-card flex flex-col items-center justify-center gap-1.5 text-xs font-medium hover:brightness-150">
          <span className="n-accent"><Icon className="w-5 h-5" /></span>{t(labelKey)}
        </button>
      ))}
    </div>
  );
};

// ------------------------------------------------------------------ files
const IMAGE = /\.(png|jpe?g|webp|bmp|gif)$/i;
export const FilesTab: React.FC<{ files: ShelfFile[] }> = ({ files }) => {
  const { t } = useLanguage();
  const [link, setLink] = useKept('notch.phone', '');
  const [qr, setQr] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => api.onPhoneClosed(() => setLink('')), []);
  useEffect(() => {
    if (link) QRCode.toDataURL(link, { margin: 1, width: 300 }).then(setQr);
    else setQr('');
  }, [link]);
  const phone = async () => {
    const url = await api.phone(!link);
    setFailed(!link && !url);
    setLink(url ?? '');
  };
  return (
    <div className="h-full flex gap-3">
      <div className="flex-1 min-w-0 flex flex-col gap-2">
        <div className="flex-1 min-h-0 overflow-y-auto n-card p-2 space-y-1" data-testid="shelf">
          {!files.length && (
            <div className="h-full flex flex-col items-center justify-center text-center px-6">
              <p className="text-sm font-semibold">{t('notch.drop')}</p>
              <p className="text-[11px] n-dim mt-1">{t('notch.dropHint')}</p>
            </div>
          )}
          {files.map((f) => (
            <div
              key={f.path} draggable data-testid="shelf-file" onDragStart={(e) => { e.preventDefault(); api.dragFile(f.path); }}
              className="flex items-center gap-2 p-1.5 rounded-xl hover:bg-white/5 text-xs cursor-grab"
            >
              {f.icon ? <img src={f.icon} alt="" className="w-6 h-6" /> : <FileText className="w-6 h-6 n-dim" />}
              <button type="button" title={t('notch.show')} onClick={() => api.openFile(f.path)} className="flex-1 min-w-0 text-left">
                <span className="block truncate">{f.name}</span><span className="block text-[10px] n-dim">{size(f.size)}</span>
              </button>
              {(IMAGE.test(f.name) || /\.pdf$/i.test(f.name)) && <button type="button" className="n-btn" title={t('modules.ocr')} onClick={() => api.sendFile(f.path, 'ocr')}><ScanText className="w-3.5 h-3.5" /></button>}
              {/\.(pdf|docx?|txt|qst|qsz)$/i.test(f.name) && <button type="button" className="n-btn flex items-center gap-1" title={t('aiTools.toTest')} onClick={() => api.sendFile(f.path, 'test_master')}><GraduationCap className="w-3.5 h-3.5" />{t('notch.toTest')}</button>}
              {/\.(pdf|docx?|xlsx|pptx|txt|csv|md)$/i.test(f.name) && <button type="button" className="n-btn" onClick={() => api.sendFile(f.path, 'file_ai')}>{t('notch.toFileAi')}</button>}
              <button type="button" className="n-tab" aria-label={t('notch.remove')} title={t('notch.remove')} onClick={() => api.removeFile(f.path)}><X className="w-3.5 h-3.5" /></button>
            </div>
          ))}
        </div>
      </div>
      <div className="w-44 shrink-0 flex flex-col gap-2">
        <div className="flex-1 min-h-0 n-card p-2 flex flex-col items-center justify-center text-center overflow-y-auto">
          {qr ? <img src={qr} alt={link} data-testid="qr" className="w-[120px] h-[120px] rounded-lg shrink-0" /> : <Smartphone className="w-8 h-8 n-accent shrink-0" />}
          <p className={`text-[9px] mt-1 leading-tight ${failed ? 'text-amber-300' : 'n-dim'}`}>{t(failed ? 'notch.phoneFailed' : 'notch.phoneHint')}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={phone} className={`n-btn flex-1 ${link ? '' : 'n-main'}`}>{t(link ? 'notch.stop' : 'notch.phone')}</button>
          <button type="button" disabled={!files.length} onClick={() => api.removeFile(null)} className="n-btn">{t('notch.clear')}</button>
        </div>
      </div>
    </div>
  );
};

// -------------------------------------------------------------- clipboard
export const ClipsTab: React.FC<{ onCopied: () => void }> = ({ onCopied }) => {
  const { t } = useLanguage();
  const { clips } = useClips();
  const [query, setQuery] = useState('');
  const shown = clips
    .filter((c) => c.kind !== 'secret' && c.text.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.time - a.time).slice(0, 60);
  return (
    <div className="h-full flex flex-col gap-2">
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('test.search')} className="n-input" />
      <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-3 gap-2 content-start pr-1">
        {!shown.length && <p className="col-span-3 n-dim text-xs text-center pt-14">{t('notch.clipsEmpty')}</p>}
        {shown.map((c) => (
          <button key={c.id} type="button" data-testid="notch-clip" title={t('notch.clipHint')} onClick={() => { api.copy(c.text); onCopied(); }} className="n-card p-2.5 h-[74px] text-left text-[11px] overflow-hidden hover:brightness-150">
            <span className="line-clamp-3 break-words whitespace-pre-wrap">{c.text.slice(0, 300)}</span>
          </button>
        ))}
      </div>
    </div>
  );
};

// ------------------------------------------------------------------ focus
export const FocusTab: React.FC<{ now: number }> = ({ now }) => {
  const { t, language } = useLanguage();
  const { timer, tasks, note } = useFocus();
  const [minutes, setMinutes] = useKept('notch.minutes', 25);
  const [text, setText] = useKept('notch.task', '');
  const left = timer ? secondsLeft(timer, now) : minutes * 60;
  const part = timer ? left / timer.total : 1;
  const start = () => setFocus({ timer: { total: minutes * 60, end: Date.now() + minutes * 60_000, left: 0 } });
  const add = () => {
    if (!text.trim()) return;
    setFocus({ tasks: [...tasks, { id: `${Date.now()}`, done: false, ...parseTask(text) }] });
    setText('');
  };
  return (
    <div className="h-full flex gap-3">
      <div className="w-48 shrink-0 n-card p-3 flex flex-col items-center justify-between">
        <div className="relative w-[112px] h-[112px]">
          <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
            <circle cx="50" cy="50" r="44" fill="none" stroke="var(--n-card)" strokeWidth="7" />
            <circle cx="50" cy="50" r="44" fill="none" stroke="var(--n-accent)" strokeWidth="7" strokeLinecap="round" strokeDasharray={276.5} strokeDashoffset={276.5 * (1 - part)} />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center text-xl font-bold tabular-nums" data-testid="timer">{clock(left)}</span>
        </div>
        {timer ? (
          <div className="flex gap-2">
            <button type="button" className="n-btn n-main" onClick={() => setFocus({ timer: timer.end ? { ...timer, end: 0, left } : { ...timer, end: Date.now() + timer.left * 1000 } })}>{t(timer.end ? 'notch.pause' : 'notch.resume')}</button>
            <button type="button" className="n-btn" onClick={() => setFocus({ timer: null })}>{t('notch.stop')}</button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-1.5">
            <div className="flex gap-1">
              {[5, 15, 25, 50].map((m) => <button key={m} type="button" aria-pressed={minutes === m} onClick={() => setMinutes(m)} className={`n-btn !px-2 ${minutes === m ? 'n-accent' : ''}`}>{m}</button>)}
            </div>
            <button type="button" onClick={start} className="n-btn n-main">{t('notch.start')} · {minutes} {t('notch.minutes')}</button>
          </div>
        )}
      </div>
      <div className="flex-1 min-w-0 flex flex-col gap-2">
        <form onSubmit={(e) => { e.preventDefault(); add(); }} className="flex gap-2">
          <input value={text} data-testid="task" onChange={(e) => setText(e.target.value)} placeholder={`${t('notch.addTask')} (15:30)`} className="n-input flex-1" />
          <button type="submit" aria-label={t('notch.addTask')} disabled={!text.trim()} className="n-btn n-main">+</button>
        </form>
        <div className="flex-1 min-h-0 overflow-y-auto n-card p-2 text-xs space-y-1" data-testid="tasks">
          {!tasks.length && <p className="n-dim text-center pt-4">{t('notch.noTasks')}</p>}
          {tasks.map((x) => (
            <div key={x.id} className="flex items-center gap-2">
              <label className="flex-1 min-w-0 flex items-center gap-2">
                <input type="checkbox" checked={x.done} onChange={() => setFocus({ tasks: tasks.map((y) => (y.id === x.id ? { ...y, done: !y.done } : y)) })} style={{ accentColor: 'var(--n-accent2)' }} />
                <span className={`truncate ${x.done ? 'line-through n-dim' : ''}`}>{x.text}</span>
              </label>
              {x.at > 0 && !x.done && <span className="n-accent tabular-nums">{new Date(x.at).toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit', hour12: false })}</span>}
              <button type="button" className="n-tab !p-1" aria-label={t('notch.remove')} onClick={() => setFocus({ tasks: tasks.filter((y) => y.id !== x.id) })}><X className="w-3 h-3" /></button>
            </div>
          ))}
        </div>
        <textarea value={note} data-testid="note" onChange={(e) => setFocus({ note: e.target.value })} placeholder={t('notch.note')} className="n-input h-[60px] resize-none" />
      </div>
    </div>
  );
};

// ----------------------------------------------------------------- system
const Meter: React.FC<{ label: string; value: number; detail?: string }> = ({ label, value, detail }) => (
  <div className="n-card p-2.5">
    <div className="flex justify-between text-[11px]"><span className="n-dim">{label}</span><b className="tabular-nums">{Math.round(value * 100)}%</b></div>
    <div className="h-1.5 mt-1.5 rounded-full overflow-hidden" style={{ background: 'var(--n-card)' }}>
      <div className="h-full rounded-full transition-all duration-700" style={{ width: `${value * 100}%`, background: value > 0.9 ? '#f87171' : 'var(--n-accent)' }} />
    </div>
    <p className="text-[10px] n-dim mt-1 truncate">{detail ?? '\u00a0'}</p>
  </div>
);

export const SystemTab: React.FC<{ pc: PcState | null; windows: boolean }> = ({ pc, windows }) => {
  const { t } = useLanguage();
  const [load, setLoad] = useState<Load | null>(null);
  const [battery, setBattery] = useState<{ level: number; charging: boolean } | null>(null);
  const [awake, setAwake] = useKept('notch.awake', false);
  useEffect(() => {
    const read = () => api.load().then(setLoad);
    read();
    const id = setInterval(read, 2000);
    api.command({ c: 'mixer', v: true });
    (navigator as any).getBattery?.().then((b: any) => {
      // A desktop computer reports a full battery that never discharges.
      if (!(b.charging && b.level === 1 && b.chargingTime === 0)) setBattery({ level: b.level, charging: b.charging });
    });
    return () => {
      clearInterval(id);
      api.command({ c: 'mixer', v: false });
    };
  }, []);
  const noSound = !pc || pc.volume < 0;
  const switches = [
    { key: 'mic', on: pc?.mic === 0, off: !pc || pc.mic < 0, Icon: pc?.mic === 1 ? MicOff : Mic, act: () => api.command({ c: 'mic', v: pc!.mic === 0 }) },
    { key: 'sound', on: !!pc && !pc.muted && !noSound, off: noSound, Icon: pc?.muted ? VolumeX : Volume2, act: () => api.command({ c: 'mute', v: !pc!.muted }) },
    { key: 'dark', on: !!pc?.dark, off: !pc, Icon: Moon, act: () => api.command({ c: 'dark', v: !pc!.dark }) },
    { key: 'awake', on: awake, off: false, Icon: Monitor, act: async () => setAwake(await api.awake(!awake)) },
    { key: 'shot', on: false, off: false, Icon: Camera, act: () => api.runInMain('@screenshot') },
    { key: 'lock', on: false, off: !windows, Icon: Lock, act: () => api.lock() },
  ];
  return (
    <div className="h-full flex flex-col gap-2">
      <div className="grid grid-cols-6 gap-2">
        {switches.map(({ key, on, off, Icon, act }) => (
          <button key={key} type="button" disabled={off} aria-pressed={on} onClick={act} className={`n-card h-[58px] flex flex-col items-center justify-center gap-1 text-[10px] ${on ? 'n-main' : ''}`}>
            <Icon className="w-4 h-4" /><span className="truncate max-w-full px-1">{t(`notch.sw.${key}`)}</span>
          </button>
        ))}
      </div>
      <div className="grid grid-cols-4 gap-2">
        <Meter label={t('notch.cpu')} value={load?.cpu ?? 0} />
        <Meter label={t('notch.memory')} value={load?.memory ?? 0} detail={load ? size(load.memoryTotal) : undefined} />
        <Meter label={t('notch.disk')} value={load?.disk ?? 0} detail={load ? `${size(load.diskFree)} ${t('notch.free')}` : undefined} />
        {battery ? <Meter label={t('notch.battery')} value={battery.level} detail={battery.charging ? t('notch.charging') : undefined} /> : <div className="n-card p-2.5 text-[11px]"><p className="n-dim">{t('notch.uptime')}</p><b className="block text-base tabular-nums">{clock(load?.uptime ?? 0)}</b></div>}
      </div>
      <div className="flex-1 min-h-0 n-card p-2 overflow-y-auto text-[11px]">
        <p className="n-dim mb-1">{t('notch.mixer')}</p>
        {!pc?.apps?.length && <p className="n-dim text-center">{t(windows ? 'notch.mixerEmpty' : 'notch.windowsOnly')}</p>}
        <div className="grid grid-cols-2 gap-x-4">
          {pc?.apps?.map((a) => (
            <div key={a.pid} className="flex items-center gap-2">
              <span className="w-24 truncate">{a.name}</span>
              <Slider value={a.volume} label={a.name} live onChange={(v) => api.command({ c: 'app', pid: a.pid, v })} className="flex-1" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
