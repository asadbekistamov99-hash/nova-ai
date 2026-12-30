import React, { useEffect, useState } from 'react';
import { useLanguage } from '../stores/useLanguageStore';
import { useSettings } from '../stores/useSettingsStore';
import { getAccess } from '../services/aiAccess';
import { freePlan, FreePlan } from '../services/aiProviders';

/** What is left of today's free tokens at Experiential Labs; nothing with other providers. */
export const FreeUsage: React.FC<{ refresh?: unknown }> = ({ refresh }) => {
  const { t } = useLanguage();
  const { settings } = useSettings();
  const [plan, setPlan] = useState<FreePlan | null>(null);
  const access = getAccess(settings);
  const shown = access.type === 'experiential' && !!access.freeOnly && !!access.apiKey;

  useEffect(() => {
    if (!shown) return setPlan(null);
    const abort = new AbortController();
    // Not for every letter of a key being typed.
    const wait = setTimeout(() => freePlan(access, abort.signal).then(setPlan).catch(() => !abort.signal.aborted && setPlan(null)), 500);
    return () => {
      clearTimeout(wait);
      abort.abort();
    };
  }, [shown, access.apiKey, refresh]);

  if (!shown || !plan) return null;
  const number = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, ' ');
  return (
    <div data-testid="free-usage" className="text-[11px] text-slate-300">
      <p>{t('settings.freeLeft', { left: number(plan.left), limit: number(plan.limit) })}</p>
      <div className="mt-1 h-1 rounded-full bg-slate-800 overflow-hidden">
        <div className="h-full bg-nova-cyan" style={{ width: `${plan.limit ? (100 * plan.left) / plan.limit : 0}%` }} />
      </div>
      {plan.paysAfter && <p role="alert" className="mt-1 text-amber-300">{t('settings.freePays')}</p>}
    </div>
  );
};
