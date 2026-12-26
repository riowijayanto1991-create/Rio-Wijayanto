import React, { useRef, useState } from 'react';
import { Calendar, RotateCcw, X } from 'lucide-react';
import {
  TimeRangeBounds,
  TimeRangePreset,
  detectTimeRangePreset,
  getTimeRangeForPreset,
  normalizeDateBounds
} from '../utils/timeRangeFilter';
import { useI18n } from '../i18n/I18nContext';
import { formatLocaleShortDate, formatLocaleNumber } from '../utils/i18nFormat';

interface TimeRangeFilterProps {
  startDate: string;
  endDate: string;
  onChange: (bounds: TimeRangeBounds, preset: TimeRangePreset) => void;
  totalCount: number;
  filteredCount: number;
  rightSlot?: React.ReactNode;
}

const PRESET_OPTIONS: Array<{ id: Exclude<TimeRangePreset, 'custom'>; labelKey: string }> = [
  { id: 'all', labelKey: 'history.rangeAll' },
  { id: 'today', labelKey: 'history.rangeToday' },
  { id: 'last_7_days', labelKey: 'history.range7Days' },
  { id: 'last_30_days', labelKey: 'history.range30Days' },
  { id: 'this_month', labelKey: 'history.rangeThisMonth' },
  { id: 'last_month', labelKey: 'history.rangeLastMonth' }
];

export const TimeRangeFilter: React.FC<TimeRangeFilterProps> = ({
  startDate,
  endDate,
  onChange,
  totalCount,
  filteredCount,
  rightSlot
}) => {
  const { lang, t } = useI18n();
  const startInputRef = useRef<HTMLInputElement>(null);
  const [customExpanded, setCustomExpanded] = useState<boolean>(false);

  const detectedPreset = detectTimeRangePreset(startDate, endDate);
  const activePreset: TimeRangePreset =
    customExpanded && detectedPreset === 'all' ? 'custom' : detectedPreset;

  const hasDateFilter = Boolean(startDate || endDate);
  const isReversed = Boolean(startDate && endDate && startDate > endDate);
  const effectiveBounds = normalizeDateBounds(startDate, endDate);

  const handleSelectPreset = (preset: Exclude<TimeRangePreset, 'custom'>) => {
    setCustomExpanded(false);
    const bounds = getTimeRangeForPreset(preset);
    onChange(bounds, preset);
  };

  const handleSelectCustom = () => {
    setCustomExpanded(true);
    setTimeout(() => {
      startInputRef.current?.focus();
    }, 0);
  };

  const handleCustomStartChange = (value: string) => {
    setCustomExpanded(true);
    onChange({ startDate: value, endDate }, detectTimeRangePreset(value, endDate));
  };

  const handleCustomEndChange = (value: string) => {
    setCustomExpanded(true);
    onChange({ startDate, endDate: value }, detectTimeRangePreset(startDate, value));
  };

  const handleReset = () => {
    setCustomExpanded(false);
    onChange({ startDate: '', endDate: '' }, 'all');
  };

  return (
    <section
      aria-label={t('history.timeRangeLabel')}
      className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-3 text-xs"
    >
      {/* Top Row: Segmented Presets & Optional Right Action */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-1.5 font-semibold text-slate-800 shrink-0">
            <Calendar className="w-4 h-4 text-sky-600" aria-hidden="true" />
            <span>{t('history.timeRangeLabel')}</span>
          </div>

          <div
            role="group"
            aria-label={t('history.timeRangeLabel')}
            className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg flex-wrap"
          >
            {PRESET_OPTIONS.map((option) => {
              const isActive = activePreset === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => handleSelectPreset(option.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                    isActive
                      ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                  }`}
                >
                  {t(option.labelKey)}
                </button>
              );
            })}

            <button
              type="button"
              aria-pressed={activePreset === 'custom'}
              onClick={handleSelectCustom}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                activePreset === 'custom'
                  ? 'bg-sky-600 text-white font-semibold shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
              }`}
            >
              {t('history.rangeCustom')}
            </button>
          </div>
        </div>

        {rightSlot && <div className="flex items-center gap-2 shrink-0">{rightSlot}</div>}
      </div>

      {/* Bottom Row: Custom Date Range Inputs + Clean Typographic Summary */}
      <div className="pt-3 border-t border-slate-100 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <label className="flex items-center gap-1.5 bg-slate-50 hover:bg-slate-100/80 px-2.5 py-1.5 border border-slate-300 rounded-lg focus-within:border-sky-500 focus-within:ring-1 focus-within:ring-sky-500 transition">
            <span className="text-[11px] font-medium text-slate-600">{t('history.dateFrom')}</span>
            <input
              ref={startInputRef}
              type="date"
              aria-label={t('history.dateFrom')}
              value={startDate}
              onChange={(e) => handleCustomStartChange(e.target.value)}
              className="text-xs font-mono tabular-nums text-slate-900 bg-transparent border-none outline-none cursor-pointer"
            />
            {startDate && (
              <button
                type="button"
                onClick={() => handleCustomStartChange('')}
                className="text-slate-400 hover:text-rose-600 transition p-0.5 cursor-pointer"
                aria-label={t('common.reset')}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </label>

          <span className="text-slate-400 font-medium" aria-hidden="true">
            –
          </span>

          <label className="flex items-center gap-1.5 bg-slate-50 hover:bg-slate-100/80 px-2.5 py-1.5 border border-slate-300 rounded-lg focus-within:border-sky-500 focus-within:ring-1 focus-within:ring-sky-500 transition">
            <span className="text-[11px] font-medium text-slate-600">{t('history.dateTo')}</span>
            <input
              type="date"
              aria-label={t('history.dateTo')}
              value={endDate}
              onChange={(e) => handleCustomEndChange(e.target.value)}
              className="text-xs font-mono tabular-nums text-slate-900 bg-transparent border-none outline-none cursor-pointer"
            />
            {endDate && (
              <button
                type="button"
                onClick={() => handleCustomEndChange('')}
                className="text-slate-400 hover:text-rose-600 transition p-0.5 cursor-pointer"
                aria-label={t('common.reset')}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </label>

          {hasDateFilter && (
            <button
              type="button"
              onClick={handleReset}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 hover:text-rose-700 hover:bg-rose-50 border border-slate-200 hover:border-rose-200 flex items-center gap-1.5 transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('common.reset')}</span>
            </button>
          )}
        </div>

        {/* Unboxed metadata summary (zero-pill discipline) */}
        <div className="flex items-center gap-2 flex-wrap text-xs text-slate-600">
          <span className="font-mono tabular-nums font-semibold text-slate-800">
            {t('history.filteredRatio', {
              filtered: formatLocaleNumber(filteredCount, lang),
              total: formatLocaleNumber(totalCount, lang)
            })}
          </span>
          {hasDateFilter && (
            <>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span className="font-mono tabular-nums text-slate-700">
                {effectiveBounds.startDate
                  ? formatLocaleShortDate(effectiveBounds.startDate, lang)
                  : t('history.dateStartBound')}
                {' – '}
                {effectiveBounds.endDate
                  ? formatLocaleShortDate(effectiveBounds.endDate, lang)
                  : t('history.dateEndBound')}
              </span>
            </>
          )}
          {isReversed && (
            <>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span className="text-amber-700 font-medium">
                {t('history.dateOrderAdjusted')}
              </span>
            </>
          )}
        </div>
      </div>
    </section>
  );
};
