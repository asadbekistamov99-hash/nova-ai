import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RobotStage, startRobot } from './robotStage';
import { useRobot, RobotState } from '../../stores/useRobotStore';
import { useNavigation } from '../../stores/useNavigationStore';
import { useLanguage } from '../../stores/useLanguageStore';
import { Sparkles, AlertCircle, CheckCircle2, Loader2, Volume2, Mic } from 'lucide-react';

const WAVE = [8, 14, 10, 20, 14, 26, 18, 30, 18, 26, 14, 20, 10, 14, 8];

export const NovaRobot: React.FC = () => {
  const { robotState, customMessage } = useRobot();
  const { navigateTo } = useNavigation();
  const { t } = useLanguage();

  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<RobotStage | null>(null);
  const [still, setStill] = useState(false);

  useEffect(() => {
    let gone = false;
    const picture = new Image();
    picture.src = './robot.webp';
    picture.decode().then(() => {
      if (gone || !canvas.current) return;
      stage.current = startRobot(canvas.current, picture, matchMedia('(prefers-reduced-motion: reduce)').matches);
      stage.current.setState(latest.current);
    }).catch(() => !gone && setStill(true)); // no WebGL: the picture alone
    const follow = (e: PointerEvent) => {
      const box = canvas.current?.getBoundingClientRect();
      if (!box) return;
      const part = (v: number) => Math.max(-1, Math.min(1, v));
      stage.current?.pointer(part((e.clientX - box.left - box.width * 0.55) / 420), part((e.clientY - box.top - box.height * 0.27) / 320));
    };
    window.addEventListener('pointermove', follow);
    return () => {
      gone = true;
      window.removeEventListener('pointermove', follow);
      stage.current?.stop();
      stage.current = null;
    };
  }, []);
  const latest = useRef(robotState);
  latest.current = robotState;
  useEffect(() => stage.current?.setState(robotState), [robotState]);
  const isWaveActive = robotState === 'LISTENING' || robotState === 'SPEAKING';

  // Determine state-based color styling
  const stateTheme = useMemo(() => {
    switch (robotState) {
      case 'LISTENING':
        return {
          glow: 'rgba(0, 229, 255, 0.8)',
          border: 'border-nova-cyan',
          halo: 'from-cyan-500/40 via-blue-600/20 to-transparent',
          eyeColor: '#00e5ff',
          badgeClass: 'bg-cyan-950/70 border-cyan-500/50 text-cyan-300',
        };
      case 'THINKING':
        return {
          glow: 'rgba(147, 51, 234, 0.7)',
          border: 'border-purple-400',
          halo: 'from-purple-500/40 via-indigo-600/25 to-transparent',
          eyeColor: '#c084fc',
          badgeClass: 'bg-purple-950/70 border-purple-500/50 text-purple-300',
        };
      case 'SPEAKING':
        return {
          glow: 'rgba(56, 189, 248, 0.8)',
          border: 'border-sky-400',
          halo: 'from-sky-500/40 via-cyan-600/25 to-transparent',
          eyeColor: '#38bdf8',
          badgeClass: 'bg-sky-950/70 border-sky-500/50 text-sky-300',
        };
      case 'PROCESSING':
        return {
          glow: 'rgba(0, 162, 255, 0.7)',
          border: 'border-blue-400',
          halo: 'from-blue-500/35 via-indigo-600/20 to-transparent',
          eyeColor: '#60a5fa',
          badgeClass: 'bg-blue-950/70 border-blue-500/50 text-blue-300',
        };
      case 'SUCCESS':
        return {
          glow: 'rgba(16, 185, 129, 0.7)',
          border: 'border-emerald-400',
          halo: 'from-emerald-500/40 via-teal-600/20 to-transparent',
          eyeColor: '#34d399',
          badgeClass: 'bg-emerald-950/70 border-emerald-500/50 text-emerald-300',
        };
      case 'ERROR':
        return {
          glow: 'rgba(239, 68, 68, 0.7)',
          border: 'border-red-400',
          halo: 'from-red-500/40 via-rose-600/20 to-transparent',
          eyeColor: '#f87171',
          badgeClass: 'bg-red-950/70 border-red-500/50 text-red-300',
        };
      case 'IDLE':
      default:
        return {
          glow: 'rgba(0, 180, 255, 0.5)',
          border: 'border-cyan-500/40',
          halo: 'from-blue-600/25 via-cyan-500/15 to-transparent',
          eyeColor: '#38bdf8',
          badgeClass: 'bg-slate-900/60 border-slate-700/50 text-slate-300',
        };
    }
  }, [robotState]);

  return (
    <div className="relative w-full h-full flex flex-col items-center justify-center p-4 select-none">
      {/* Background radial ambient halo */}
      <div
        className={`absolute inset-0 rounded-full bg-gradient-to-b ${stateTheme.halo} blur-3xl pointer-events-none transition-all duration-700 opacity-90`}
      ></div>

      <button type="button" aria-label="NOVA AI" onClick={() => navigateTo('ask_ai')} onPointerEnter={() => stage.current?.greet()} className="relative block w-full max-w-[400px] min-h-0 aspect-[1728/1760] outline-none">
        {still ? <img src="./robot.webp" alt="" className="w-full h-full" /> : <canvas ref={canvas} data-testid="robot" className="w-full h-full block" />}
      </button>
      <div aria-hidden className="flex items-center gap-1 h-8 -mt-2">
        {WAVE.map((h, idx) => (
          <span key={idx} className="w-1 rounded-full bg-gradient-to-t from-nova-blue to-cyan-300 transition-all duration-300"
            style={{ height: isWaveActive ? h : 4, opacity: isWaveActive ? 0.95 : 0.25, animation: isWaveActive ? `soundwave 0.6s ease-in-out infinite ${idx * 0.07}s` : 'none' }} />
        ))}
      </div>

      {/* State status badge */}
      <div className="mt-2 flex flex-col items-center gap-2">
        <div
          className={`flex items-center gap-2 px-4 py-2 rounded-full border text-sm font-medium backdrop-blur-md transition-all duration-300 shadow-lg ${stateTheme.badgeClass}`}
        >
          {robotState === 'LISTENING' && <Mic className="w-4 h-4 animate-pulse text-cyan-400" />}
          {robotState === 'THINKING' && <Sparkles className="w-4 h-4 animate-spin text-purple-400" />}
          {robotState === 'PROCESSING' && <Loader2 className="w-4 h-4 animate-spin text-blue-400" />}
          {robotState === 'SPEAKING' && <Volume2 className="w-4 h-4 animate-bounce text-sky-400" />}
          {robotState === 'SUCCESS' && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
          {robotState === 'ERROR' && <AlertCircle className="w-4 h-4 text-red-400" />}
          <span>{customMessage || t(`robot.states.${robotState.toLowerCase()}`)}</span>
        </div>
      </div>

      {/* Animation keyframes */}
      <style>{`
        @keyframes soundwave {
          0%, 100% { transform: scaleY(1); opacity: 0.8; }
          50% { transform: scaleY(1.5); opacity: 1; }
        }
      `}</style>
    </div>
  );
};
