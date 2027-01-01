import React, { useEffect, useRef, useState } from 'react';
import { Bot, ClipboardList, FolderOpen, Gauge, LayoutGrid, MicOff, Music, Palette, Pin, Settings, Timer as TimerIcon } from 'lucide-react';
import { CHAT_BUSY } from '../services/chat';
import { putKept, useKept } from '../services/useAiTask';
import { useLanguage } from '../stores/useLanguageStore';
import { useSettings } from '../stores/useSettingsStore';
import { api, PcState, ShelfFile } from './api';
import { clock, getFocus, secondsLeft, setFocus, useFocus } from './focus';
import { Personalize } from '../look/Personalize';
import { AiTab, AppsTab, ClipsTab, FilesTab, FocusTab, HomeTab, SystemTab } from './tabs';
import { NovaCard, novaSize, useNova } from './NovaCard';
import './notch.css';

type Tab = 'home' | 'ai' | 'apps' | 'look' | 'files' | 'clips' | 'focus' | 'system';
const TABS: Array<[Tab, typeof Music]> = [
  ['home', Music], ['ai', Bot], ['apps', LayoutGrid], ['files', FolderOpen], ['clips', ClipboardList], ['focus', TimerIcon], ['system', Gauge], ['look', Palette],
];
const OPEN = { width: 740, height: 340 };
const SHRINK_MS = 460; // a little longer than the CSS transition
const REST_MS = 130;

const chime = () => {
  const ctx = new AudioContext();
  [660, 880, 1100].forEach((f, i) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.22);
    g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + i * 0.22 + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.22 + 0.4);
    o.connect(g).connect(ctx.destination);
    o.start(ctx.currentTime + i * 0.22);
    o.stop(ctx.currentTime + i * 0.22 + 0.45);
  });
  setTimeout(() => ctx.close(), 1500);
};

/** Something half-written: a question, a task or a note. */
const typing = () => {
  const e = document.activeElement as HTMLInputElement | null;
  return !!e && (e.tagName === 'TEXTAREA' || (e.tagName === 'INPUT' && e.type === 'text')) && !!e.value.trim();
};

export const Notch: React.FC = () => {
  const { t, language } = useLanguage();
  const { settings } = useSettings();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useKept<Tab>('notch.tab', 'home');
  const [pinned, setPinned] = useState(false);
  const [pc, setPc] = useState<PcState | null>(null);
  const [art, setArt] = useState<string | null>(null);
  const [shelf, setShelf] = useState<ShelfFile[]>([]);
  const [windows, setWindows] = useState(true);
  const [flash, setFlash] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [aiBusy] = useKept(CHAT_BUSY, false);
  const { timer } = useFocus();
  const { nova, close: closeNova, hold: holdNova } = useNova();
  const live = useRef({ open, pinned, outside: true, nova: false });
  live.current.nova = !!nova;
  live.current.open = open;
  live.current.pinned = pinned;

  const show = (next?: Tab) => {
    if (next) setTab(next);
    live.current.outside = false;
    setOpen(true);
  };
  // Removing the card from under the pointer looks like a new visit, so visits right after closing do not count.
  const quietUntil = useRef(0);
  const visit = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hide = () => {
    clearTimeout(visit.current);
    quietUntil.current = performance.now() + 700;
    setOpen(false);
  };
  const enter = () => {
    live.current.outside = false;
    clearTimeout(visit.current);
    // The pointer has to rest: passing by on the way to a browser tab must not open the card.
    if (!live.current.nova && performance.now() > quietUntil.current) visit.current = setTimeout(show, REST_MS);
  };
  // Nova takes the place of the card while it is at work.
  useEffect(() => {
    if (nova?.active) hide();
  }, [nova?.active]);
  const flashTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const say = (key: string) => {
    setFlash(key);
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlash(null), key.startsWith('text:') ? 15_000 : 2500);
  };

  useEffect(() => {
    api.start().then((s) => {
      setPc((old) => old ?? s.state);
      setArt((old) => old ?? s.art);
      setShelf(s.shelf);
      setWindows(s.windows);
      putKept('notch.awake', s.awake);
    });
    const leave = () => {
      if (!live.current.pinned) hide();
    };
    const off = [
      api.onState(setPc), api.onArt(setArt), api.onShelf(setShelf), api.onFlash(say),
      api.onLeft(() => {
        live.current.outside = true;
        if (!typing()) leave(); // someone writing keeps the card until they click elsewhere
      }),
      api.onToggle(() => {
        if (live.current.open) return hide();
        show();
        live.current.outside = true; // a click elsewhere closes it, wherever the pointer is
      }),
    ];
    const blur = () => live.current.outside && leave();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && hide();
    const drag = (e: DragEvent) => {
      e.preventDefault();
      if (e.dataTransfer?.types.includes('Files') && !live.current.open) show('files');
    };
    const drop = (e: DragEvent) => {
      e.preventDefault();
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length) {
        api.addFiles(files);
        setTab('files');
      }
    };
    window.addEventListener('blur', blur);
    window.addEventListener('keydown', key);
    window.addEventListener('dragenter', drag);
    window.addEventListener('dragover', drag);
    window.addEventListener('drop', drop);
    return () => {
      off.forEach((f) => f());
      window.removeEventListener('blur', blur);
      window.removeEventListener('keydown', key);
      window.removeEventListener('dragenter', drag);
      window.removeEventListener('dragover', drag);
      window.removeEventListener('drop', drop);
    };
  }, []);

  // The clock, the focus timer and the reminders share one tick.
  useEffect(() => {
    const id = setInterval(() => {
      const time = Date.now();
      setNow(time);
      const f = getFocus();
      if (f.timer?.end && f.timer.end <= time) {
        setFocus({ timer: null });
        api.alert(t('notch.timerDone'), t('notch.timerBody'));
        say('timerDone');
        chime();
        show('focus');
      }
      const due = f.tasks.filter((x) => x.at && !x.done && x.at <= time);
      if (due.length) {
        setFocus({ tasks: getFocus().tasks.map((x) => (due.includes(x) ? { ...x, at: 0 } : x)) });
        due.forEach((x) => api.alert(t('notch.reminder'), x.text));
        chime();
        show('focus');
      }
    }, 1000);
    return () => clearInterval(id);
  }, [language]);

  const wasBusy = useRef(false);
  useEffect(() => {
    if (wasBusy.current && !aiBusy && !live.current.open) say('answer');
    wasBusy.current = aiBusy;
  }, [aiBusy]);

  const media = pc?.media ?? null;
  const busy = !!media?.playing || !!timer || !!flash || aiBusy || pc?.mic === 1;
  const thin = settings.notchAutoHide && !busy;
  const compact = settings.notchCompact && pc?.desktop === false && !flash;
  const pill = thin ? { width: 130, height: 7 } : compact ? { width: timer ? 84 : media?.playing ? 62 : 40, height: 26 } : { width: flash ? 300 : media?.playing || timer ? 270 : 170, height: 34 };
  const size = nova && !open ? novaSize(nova) : open ? OPEN : pill;

  // The window grows at once and shrinks after the animation, so the card is never cut off.
  const last = useRef(pill);
  useEffect(() => {
    const before = last.current;
    last.current = size;
    const grow = { width: Math.max(before.width, size.width), height: Math.max(before.height, size.height) };
    const expanded = open || !!nova;
    api.resize({ ...grow, expanded });
    const id = setTimeout(() => api.resize({ ...size, expanded }), SHRINK_MS);
    return () => clearTimeout(id);
  }, [open, !!nova, size.width, size.height]);

  // The wheel over the row of sections moves from one to the next.
  const turned = useRef(0);
  const wheel = (e: React.WheelEvent) => {
    if (Math.abs(e.deltaY) < 4 || performance.now() - turned.current < 160) return;
    turned.current = performance.now();
    const i = TABS.findIndex(([id]) => id === tab) + Math.sign(e.deltaY);
    setTab(TABS[(i + TABS.length) % TABS.length][0]);
  };

  const left = timer ? secondsLeft(timer, now) : 0;
  const time = new Date(now).toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit', hour12: false });

  return (
    <div
      className={`notch ${open || nova ? 'open' : ''}`} data-theme={settings.notchTheme} data-testid="notch" style={size}
      onMouseEnter={enter} onMouseLeave={() => clearTimeout(visit.current)}
    >
      {!open && nova && <NovaCard nova={nova} onClose={closeNova} onHold={holdNova} />}
      {!open && !nova && !thin && (
        <div data-compact={compact} className={`h-full flex items-center ${compact ? 'px-2 gap-1.5 justify-center' : 'px-3 gap-3 justify-between'} text-xs font-semibold whitespace-nowrap`}>
          {flash ? (
            <span role="status" className="mx-auto n-accent truncate">{flash.startsWith('text:') ? flash.slice(5) : t(flash === 'timerDone' ? 'notch.timerDone' : `notch.flash.${flash}`)}</span>
          ) : (
            <>
              <span className="flex items-center gap-2 min-w-0">
                {media?.playing ? (
                  <>
                    {art ? <img src={`data:;base64,${art}`} alt="" className="w-5 h-5 rounded-md object-cover" /> : <Music className="w-4 h-4 n-accent" />}
                    {!compact && <span className="truncate font-medium">{media.title}</span>}
                  </>
                ) : timer ? <TimerIcon className="w-4 h-4 n-accent" /> : <img src="./icon.png" alt="" className="w-4 h-4" />}
                {pc?.mic === 1 && <MicOff className="w-3.5 h-3.5 text-red-400" />}
              </span>
              <span className="flex items-center gap-2 tabular-nums">
                {timer ? <span className="n-accent">{clock(left)}</span> : media?.playing ? <Bars playing /> : !compact && <span>{time}</span>}
              </span>
            </>
          )}
        </div>
      )}
      {open && (
        <div className="relative flex flex-col px-4 pt-2 pb-4" style={OPEN}>
          {media && art && <img src={`data:;base64,${art}`} alt="" aria-hidden className="n-glow" />}
          <div className="flex items-center gap-0.5 pb-2" role="tablist" onWheel={wheel}>
            {TABS.map(([id, Icon]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} title={t(`notch.tabs.${id}`)} onClick={() => setTab(id)} className="n-tab n-section relative">
                <Icon className="w-4 h-4" /><span>{t(`notch.tabs.${id}`)}</span>
                {id === 'files' && shelf.length > 0 && <span aria-hidden className="absolute top-0 right-1.5 text-[9px] leading-3 px-1 rounded-full n-main">{shelf.length}</span>}
              </button>
            ))}
            <span className="flex-1" />
            {flash && <span role="status" className="absolute right-4 top-[52px] z-10 px-2 py-0.5 rounded-lg text-[11px] n-main">{flash.startsWith('text:') ? flash.slice(5) : t(flash === 'timerDone' ? 'notch.timerDone' : `notch.flash.${flash}`)}</span>}
            <span className="text-sm font-semibold tabular-nums px-2">{time}</span>
            <button type="button" className="n-tab" aria-selected={pinned} title={t('notch.pin')} aria-label={t('notch.pin')} aria-pressed={pinned} onClick={() => setPinned(!pinned)}><Pin className="w-4 h-4" /></button>
            <button type="button" className="n-tab" title={t('notch.settings')} aria-label={t('notch.settings')} onClick={() => { api.runInMain('@settings'); hide(); }}><Settings className="w-4 h-4" /></button>
          </div>
          <div key={tab} className="n-body flex-1 min-h-0">
            {tab === 'home' && <HomeTab pc={pc} art={art} windows={windows} />}
            {tab === 'ai' && <AiTab />}
            {tab === 'apps' && <AppsTab onOpen={hide} />}
            {tab === 'look' && <Personalize compact onOpenApp={() => { api.runInMain('@open:look'); hide(); }} />}
            {tab === 'files' && <FilesTab files={shelf} />}
            {tab === 'clips' && <ClipsTab onCopied={() => say('copied')} />}
            {tab === 'focus' && <FocusTab now={now} />}
            {tab === 'system' && <SystemTab pc={pc} windows={windows} />}
          </div>
        </div>
      )}
    </div>
  );
};

export const Bars: React.FC<{ playing: boolean }> = ({ playing }) => (
  <span aria-hidden className={`n-eq flex items-end gap-[2px] h-4 ${playing ? '' : 'still'}`}><i /><i /><i /><i /></span>
);
