import React, { useCallback, useEffect, useState } from 'react';
import { CloudSun, RefreshCw, Check, AlertTriangle } from 'lucide-react';
import { fetchWbwhiWeatherSummary } from '../../services/wbwhiService';
import {
  FormWeatherSuggestion,
  mapWeatherObservationToFormFields
} from '../../utils/wbwhiOperationalBriefingEngine';
import { useI18n } from '../../i18n/I18nContext';
import { getDomainLabel } from '../../i18n/domainCodes';

interface LiveMetarFormSyncBarProps {
  onApplyWeather: (suggestion: FormWeatherSuggestion) => void;
  accentTone?: 'sky' | 'amber';
  isEditMode?: boolean;
  compact?: boolean;
}

export const LiveMetarFormSyncBar: React.FC<LiveMetarFormSyncBarProps> = ({
  onApplyWeather,
  accentTone = 'sky',
  isEditMode = false,
  compact = false
}) => {
  const { lang, t } = useI18n();
  const [suggestion, setSuggestion] = useState<FormWeatherSuggestion | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState<boolean>(false);

  const loadWeather = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const summary = await fetchWbwhiWeatherSummary();
      const chosen = summary.latestActualMetar || summary.latestModelObservation;
      setSuggestion(mapWeatherObservationToFormFields(chosen));
    } catch (err: any) {
      setError(err?.message || t('forms.metarBar.unavailable'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadWeather();
  }, [loadWeather]);

  const handleApply = () => {
    if (!suggestion) return;
    onApplyWeather(suggestion);
    setApplied(true);
    setTimeout(() => setApplied(false), 3000);
  };

  const buttonClass =
    accentTone === 'amber'
      ? 'bg-amber-600 hover:bg-amber-700 text-white'
      : 'bg-sky-600 hover:bg-sky-700 text-white';

  return (
    <div
      className={`rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-800/60 ${
        compact ? 'px-2.5 py-2' : 'px-3 py-2.5'
      } flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs`}
    >
      <div className="min-w-0 flex items-start sm:items-center gap-2">
        <CloudSun
          className={`w-4 h-4 shrink-0 mt-0.5 sm:mt-0 ${
            accentTone === 'amber' ? 'text-amber-600 dark:text-amber-400' : 'text-sky-600 dark:text-sky-400'
          }`}
        />
        <div className="min-w-0">
          {loading && !suggestion ? (
            <span className="text-slate-500 dark:text-slate-400">{t('forms.metarBar.loading')}</span>
          ) : error ? (
            <span className="text-amber-700 dark:text-amber-300 inline-flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>{error}</span>
            </span>
          ) : suggestion ? (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-700 dark:text-slate-300">
              <span className="font-semibold text-slate-900 dark:text-white">{suggestion.sourceLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {lang === 'en'
                  ? suggestion.observationTimestampWib.replace(/\bWIB\b(?!\s*\(UTC\+7\))/g, 'WIB (UTC+7)')
                  : suggestion.observationTimestampWib}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold">
                {getDomainLabel('weather', suggestion.cuaca, lang)} {suggestion.suhu ? `(${suggestion.suhu})` : ''}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{suggestion.windSummary}</span>
              {suggestion.visibilityText && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">Vis {suggestion.visibilityText}</span>
                </>
              )}
              {isEditMode && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-500 dark:text-slate-400">{t('forms.metarBar.editHint')}</span>
                </>
              )}
            </div>
          ) : (
            <span className="text-slate-500 dark:text-slate-400">
              {t('forms.metarBar.empty')}
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={loadWeather}
          disabled={loading}
          title={t('forms.metarBar.reloadTitle')}
          className="p-1.5 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>

        <button
          type="button"
          onClick={handleApply}
          disabled={!suggestion || loading}
          className={`px-2.5 py-1.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 transition ${buttonClass}`}
        >
          {applied ? (
            <>
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>{t('forms.metarBar.applied')}</span>
            </>
          ) : (
            <span>{t('forms.metarBar.apply')}</span>
          )}
        </button>
      </div>
    </div>
  );
};
