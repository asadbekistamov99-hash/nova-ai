import React, { useEffect, useState } from 'react';
import { useLanguage } from '../stores/useLanguageStore';
import { useSettings } from '../stores/useSettingsStore';
import './look.css';

/** One digit that rolls to its new value. */
const Digit: React.FC<{ value: number }> = ({ value }) => (
  <span className="roll"><span style={{ transform: `translateY(${-value * 10}%)` }}>{[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <i key={n}>{n}</i>)}</span></span>
);

const DAYS = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
/** Written out for Uzbek, whose names the system may not know. */
export const longDate = (d: Date, language: string) =>
  language === 'uz' ? `${DAYS[d.getDay()]}, ${d.getDate()}-${MONTHS[d.getMonth()]}` : d.toLocaleDateString(language, { weekday: 'long', day: 'numeric', month: 'long' });

export const ClockFace: React.FC<{ style: string; className?: string }> = ({ style, className = '' }) => {
  const { language } = useLanguage();
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    let id: ReturnType<typeof setTimeout>;
    const tick = () => {
      setNow(new Date());
      id = setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
    };
    tick();
    return () => clearTimeout(id);
  }, []);
  const two = (n: number) => [Math.floor(n / 10), n % 10];
  return (
    <div className={`desk-clock ${className}`} data-look={style} data-testid="desk-clock">
      <div className="time" aria-label={now.toLocaleTimeString()}>
        {two(now.getHours()).map((n, i) => <Digit key={`h${i}`} value={n} />)}<b>:</b>
        {two(now.getMinutes()).map((n, i) => <Digit key={`m${i}`} value={n} />)}
        <small>{two(now.getSeconds()).map((n, i) => <Digit key={`s${i}`} value={n} />)}</small>
      </div>
      <div className="date">{longDate(now, language)}</div>
    </div>
  );
};

export const DesktopClock: React.FC = () => {
  const { settings } = useSettings();
  return <div className="w-screen h-screen flex items-center justify-center"><ClockFace style={settings.clockStyle} /></div>;
};
