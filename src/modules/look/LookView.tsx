import React from 'react';
import { Palette } from 'lucide-react';
import { Personalize } from '../../look/Personalize';
import { useLanguage } from '../../stores/useLanguageStore';

export const LookView: React.FC = () => {
  const { t } = useLanguage();
  return (
    <div className="flex-1 min-w-0 h-full p-6 flex flex-col gap-3 overflow-hidden">
      <h2 className="text-base font-bold text-white flex items-center gap-2"><Palette className="w-5 h-5 text-nova-cyan" />{t('modules.look')}</h2>
      <div className="flex-1 min-h-0"><Personalize /></div>
    </div>
  );
};
