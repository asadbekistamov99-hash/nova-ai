import React, { useEffect, useState } from 'react';
import { ArrowLeft, Check, X } from 'lucide-react';
import { desktop, SetupInfo } from '../services/desktop';
import { Language, setLanguage, useLanguage } from '../stores/useLanguageStore';
import './setup.css';

type Step = 'start' | 'options' | 'work' | 'done';
const size = (bytes: number) => (bytes >= 1e10 ? `${Math.round(bytes / 1024 ** 3)} GB` : bytes >= 1e9 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`);

export const Setup: React.FC = () => {
  const { t, language } = useLanguage();
  const api = desktop()?.setup;
  const [info, setInfo] = useState<SetupInfo | null>(null);
  const [step, setStep] = useState<Step>('start');
  const [choice, setChoice] = useState({ desktop: true, menu: true, autoStart: false });
  const [progress, setProgress] = useState(0);
  const [tip, setTip] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    api?.info().then((i) => {
      const own = i.locale.slice(0, 2);
      setLanguage((['uz', 'ru'].includes(own) ? own : 'en') as Language);
      setInfo(i);
    });
    return api?.onProgress(setProgress);
  }, []);
  useEffect(() => {
    if (step !== 'work') return;
    const timer = setInterval(() => setTip((n) => (n + 1) % 4), 3500);
    return () => clearInterval(timer);
  }, [step]);

  if (!info || !api) return null;
  const go = async () => {
    const from = step;
    setError('');
    setProgress(0);
    setStep('work');
    const problem = info.removing ? await api.uninstall() : await api.install({ ...choice, dir: info.dir, language });
    setError(problem);
    setStep(problem ? (info.removing ? from : 'options') : 'done');
  };
  const pick = async () => {
    const chosen = await api.pick(info.dir);
    if (!chosen) return;
    setError('');
    setInfo({ ...info, ...chosen });
  };
  const logo = (big: number) => <img src="./icon.png" alt="" width={big} height={big} className="s-logo" />;

  return (
    <div className="setup">
      <header>
        <b>{logo(20)}NOVA AI</b>
        {step !== 'work' && (
          <div className="s-right">
            {step !== 'done' && ([['uz', "O'zbek"], ['ru', 'Русский'], ['en', 'English']] as const).map(([id, name]) => (
              <button key={id} type="button" aria-pressed={language === id} onClick={() => setLanguage(id)} className="s-lang">{name}</button>
            ))}
            <button type="button" aria-label={t('setup.close')} onClick={api.close} className="s-x"><X size={17} /></button>
          </div>
        )}
      </header>

      {step === 'start' && (
        <main key="start">
          {logo(132)}
          <h1>NOVA <i>AI</i></h1>
          <p>{info.removing ? t('setup.removeText') : t('setup.tagline')}</p>
          <button type="button" className="s-main" data-testid="setup-go" onClick={go}>{t(info.removing ? 'setup.remove' : info.update ? 'setup.update' : 'setup.install')}</button>
          {info.removing ? <p className="s-path">{t('setup.keep')}</p> : (
            <p className="s-path"><span title={info.dir}>{info.dir}</span><button type="button" onClick={() => setStep('options')}>{t('setup.change')}</button></p>
          )}
          {error && <p role="alert" className="s-error">{t(`setup.errors.${error}`)}</p>}
        </main>
      )}

      {step === 'options' && (
        <main key="options" className="s-form">
          <label htmlFor="dir">{t('setup.where')}</label>
          <div className="s-dir">
            <input id="dir" value={info.dir} spellCheck={false} onChange={(e) => { setInfo({ ...info, dir: e.target.value, free: null }); setError(''); }} />
            <button type="button" onClick={pick}>{t('setup.pick')}</button>
          </div>
          <p className="s-space">{t('setup.need')}: {size(info.size)}{info.free !== null && <> · {t('setup.free')}: {size(info.free)}</>}</p>
          {(['desktop', 'menu', 'autoStart'] as const).map((k) => (
            <label key={k} className="s-check"><input type="checkbox" checked={choice[k]} onChange={(e) => setChoice({ ...choice, [k]: e.target.checked })} /><span><Check size={14} strokeWidth={4} /></span>{t(`setup.${k}`)}</label>
          ))}
          <footer>
            <button type="button" className="s-back" onClick={() => setStep('start')}><ArrowLeft size={15} />{t('setup.back')}</button>
            {error && <span role="alert" className="s-error">{t(`setup.errors.${error}`)}</span>}
            <button type="button" className="s-main" data-testid="setup-go" disabled={!info.dir.trim()} onClick={go}>{t(info.update ? 'setup.update' : 'setup.install')}</button>
          </footer>
        </main>
      )}

      {step === 'work' && (
        <main key="work">
          {logo(104)}
          {!info.removing && (
            <>
              <div className="s-bar" role="progressbar" aria-valuenow={Math.round(progress * 100)}><div style={{ width: `${progress * 100}%` }} /></div>
              <div className="s-line"><span>{t(progress ? 'setup.copying' : 'setup.preparing')}</span><b>{Math.round(progress * 100)}%</b></div>
              <div className="s-tip" key={tip}><b>{t('setup.didYouKnow')}</b>{t(`setup.tips.${tip}`)}</div>
            </>
          )}
        </main>
      )}

      {step === 'done' && (
        <main key="done">
          <div className="s-ok"><Check size={46} strokeWidth={3} /></div>
          <h2>{t(info.removing ? 'setup.removed' : 'setup.ready')}</h2>
          <p>{t(info.removing ? 'setup.removedText' : 'setup.readyText')}</p>
          <button type="button" className="s-main" data-testid="setup-end" onClick={info.removing ? api.close : api.launch}>{t(info.removing ? 'setup.close' : 'setup.launch')}</button>
        </main>
      )}
    </div>
  );
};
