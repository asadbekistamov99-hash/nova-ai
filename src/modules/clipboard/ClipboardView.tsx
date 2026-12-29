import React, { useState } from 'react';
import { ClipboardList, Eye, Languages, PenTool, Pin, ScanText, Search, Trash2 } from 'lucide-react';
import { chip, CopyIcon, inputStyle } from '../../components/ai/AiParts';
import { desktop } from '../../services/desktop';
import { putKept } from '../../services/useAiTask';
import { useLanguage } from '../../stores/useLanguageStore';
import { NavModule, useNavigation } from '../../stores/useNavigationStore';
import { Clip, clearClips, removeClip, setClipsEnabled, togglePin, useClips } from '../../stores/useClipStore';
import { setState as setTests } from '../test/store';

export const ClipboardView: React.FC = () => {
  const { t, language } = useLanguage();
  const { navigateTo } = useNavigation();
  const { clips, enabled } = useClips();
  const [query, setQuery] = useState('');
  const [shownSecrets, setShownSecrets] = useState<string[]>([]);
  const [armed, setArmed] = useState(false);
  const needle = query.trim().toLowerCase();
  const list = clips
    .filter((c) => !needle || (c.kind !== 'secret' && c.text.toLowerCase().includes(needle)))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.time - a.time);
  const send = (key: string, clip: Clip, module: NavModule) => {
    putKept(key, clip.text);
    navigateTo(module);
  };

  return (
    <div className="flex-1 min-w-0 flex flex-col gap-3 h-[calc(100vh-8.5rem)] px-6 py-2">
      <div className="flex items-center gap-3 pb-3 border-b border-nova-border/50">
        <ClipboardList className="w-5 h-5 text-nova-cyan" />
        <h2 className="flex-1 text-base font-bold text-white tracking-wide">{t('modules.clipboard')}</h2>
        <label className="flex items-center gap-1.5 text-xs text-slate-200">
          <input type="checkbox" className="accent-nova-cyan" checked={enabled} onChange={(e) => setClipsEnabled(e.target.checked)} />
          {t('aiTools.clip.enabled')}
        </label>
      </div>
      {!desktop() && <p role="alert" className="text-xs text-amber-300">{t('aiTools.desktopOnly')}</p>}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-2 w-3.5 h-3.5 text-slate-400" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('test.search')} className={`${inputStyle} w-full !pl-8`} />
        </div>
        <button type="button" disabled={!clips.some((c) => !c.pinned)} onBlur={() => setArmed(false)} onClick={() => { if (armed) clearClips(); setArmed(!armed); }} className={chip(false)}>
          {t(armed ? 'test.confirmDelete' : 'aiTools.clip.clear')}
        </button>
      </div>
      <p className="text-[11px] text-slate-400">{t('aiTools.clip.hint')}</p>
      <div className="flex-1 overflow-y-auto space-y-2 pr-1">
        {!list.length && <p className="text-sm text-slate-400">{t(clips.length ? 'test.nothingFound' : 'aiTools.clip.empty')}</p>}
        {list.map((c) => {
          const hidden = c.kind === 'secret' && !shownSecrets.includes(c.id);
          return (
            <div key={c.id} data-testid="clip" className={`p-3 rounded-xl glass-panel ${c.pinned ? '!border-nova-cyan/60' : ''}`}>
              <div className="flex items-center gap-2 mb-1.5 text-[10px] text-slate-400">
                <span className="px-1.5 py-0.5 rounded bg-nova-cyan/10 text-nova-cyan">{t(`aiTools.clip.kinds.${c.kind}`)}</span>
                <span className="flex-1">{new Date(c.time).toLocaleString(language, { dateStyle: 'short', timeStyle: 'short' })}</span>
                {hidden && <button type="button" title={t('aiTools.clip.show')} onClick={() => setShownSecrets([...shownSecrets, c.id])} className="hover:text-white"><Eye className="w-3.5 h-3.5" /></button>}
                <button type="button" title={t('aiTools.clip.pin')} aria-pressed={c.pinned} onClick={() => togglePin(c.id)} className={c.pinned ? 'text-nova-cyan' : 'hover:text-white'}><Pin className="w-3.5 h-3.5" /></button>
                <CopyIcon text={c.text} />
                <button type="button" title={t('test.delete')} onClick={() => removeClip(c.id)} className="hover:text-red-300"><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
              <p className={`text-xs text-slate-100 whitespace-pre-wrap break-words line-clamp-4 select-text ${c.kind === 'code' ? 'font-mono' : ''}`}>{hidden ? '••••••••' : c.text}</p>
              {c.kind !== 'secret' && (
                <div className="mt-2 flex gap-1.5">
                  <button type="button" onClick={() => send('tr.text', c, 'translate')} className={`${chip(false)} flex items-center gap-1`}><Languages className="w-3 h-3" />{t('modules.translate')}</button>
                  <button type="button" onClick={() => send('rw.text', c, 'rewrite')} className={`${chip(false)} flex items-center gap-1`}><PenTool className="w-3 h-3" />{t('modules.rewrite')}</button>
                  <button type="button" onClick={() => { setTests({ screen: 'paste' }); send('test.paste', c, 'test_master'); }} className={`${chip(false)} flex items-center gap-1`}><ScanText className="w-3 h-3" />{t('aiTools.toTest')}</button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
