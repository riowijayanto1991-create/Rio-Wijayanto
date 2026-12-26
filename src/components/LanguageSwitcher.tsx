import React from 'react';
import { Globe } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import { AppLanguage } from '../i18n/types';

interface LanguageSwitcherProps {
  variant?: 'header' | 'login' | 'compact';
  className?: string;
}

export const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({
  variant = 'header',
  className = ''
}) => {
  const { lang, setLanguage, t } = useI18n();

  const handleSelect = (next: AppLanguage) => {
    if (next !== lang) {
      void setLanguage(next);
    }
  };

  const containerClasses =
    variant === 'login'
      ? 'inline-flex items-center rounded-xl border border-slate-200 bg-white/95 p-0.5 shadow-sm'
      : 'inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/90 p-0.5';

  const activeBtn =
    variant === 'login'
      ? 'bg-emerald-600 text-white shadow-sm'
      : 'bg-emerald-600 dark:bg-emerald-500 text-white shadow-sm';

  const inactiveBtn =
    variant === 'login'
      ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white';

  return (
    <div
      className={`${containerClasses} ${className}`.trim()}
      role="group"
      aria-label={t('common.language')}
      title={t('common.language')}
    >
      {variant !== 'compact' && (
        <Globe className="w-3.5 h-3.5 text-slate-400 dark:text-slate-400 ml-2 mr-1 hidden sm:block shrink-0" />
      )}
      <button
        type="button"
        onClick={() => handleSelect('id')}
        data-testid="lang-switch-id"
        aria-pressed={lang === 'id'}
        title={t('common.languageIndonesian')}
        className={`px-2 py-1 rounded-lg text-[11px] font-bold tracking-wide transition-colors cursor-pointer ${
          lang === 'id' ? activeBtn : inactiveBtn
        }`}
      >
        ID
      </button>
      <button
        type="button"
        onClick={() => handleSelect('en')}
        data-testid="lang-switch-en"
        aria-pressed={lang === 'en'}
        title={t('common.languageEnglish')}
        className={`px-2 py-1 rounded-lg text-[11px] font-bold tracking-wide transition-colors cursor-pointer ${
          lang === 'en' ? activeBtn : inactiveBtn
        }`}
      >
        EN
      </button>
    </div>
  );
};
