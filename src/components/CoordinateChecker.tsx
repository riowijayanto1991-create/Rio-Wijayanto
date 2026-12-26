import React, { useState, useMemo } from 'react';
import { 
  MapPin, 
  Navigation, 
  AlertTriangle, 
  CheckCircle2, 
  Crosshair, 
  Compass, 
  Loader2, 
  Info,
  RotateCcw,
  Sliders,
  Check
} from 'lucide-react';
import { 
  DEFAULT_AIRPORT_ARP, 
  getOperationalRadiusPresets, 
  getAirportCoordinatePresets, 
  evaluatePatrolCoordinates, 
  parseCombinedCoordinates, 
  CoordinatePreset,
  CoordinateCheckResult
} from '../utils/geoUtils';
import { useI18n } from '../i18n/I18nContext';
import { formatLocaleNumber } from '../utils/i18nFormat';

interface CoordinateCheckerProps {
  latitude: string;
  longitude: string;
  onLatitudeChange: (lat: string) => void;
  onLongitudeChange: (lon: string) => void;
  operationalRadiusKm: number;
  onOperationalRadiusChange: (radius: number) => void;
  onPresetSelect?: (preset: CoordinatePreset) => void;
  confirmedOutsideReason?: string;
  onConfirmedOutsideReasonChange?: (reason: string) => void;
  onValidationChange?: (result: CoordinateCheckResult) => void;
}

export const CoordinateChecker: React.FC<CoordinateCheckerProps> = ({
  latitude,
  longitude,
  onLatitudeChange,
  onLongitudeChange,
  operationalRadiusKm,
  onOperationalRadiusChange,
  onPresetSelect,
  confirmedOutsideReason = '',
  onConfirmedOutsideReasonChange,
  onValidationChange
}) => {
  const { lang, t } = useI18n();
  const [isGpsLoading, setIsGpsLoading] = useState<boolean>(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [pastedCoordInput, setPastedCoordInput] = useState<string>('');
  const [showRadiusCustomInput, setShowRadiusCustomInput] = useState<boolean>(false);
  const [customRadiusValue, setCustomRadiusValue] = useState<string>(String(operationalRadiusKm));

  const radiusPresets = useMemo(() => getOperationalRadiusPresets(lang), [lang]);
  const coordinatePresets = useMemo(() => getAirportCoordinatePresets(lang), [lang]);

  // Evaluate coordinates against operational radius in real time
  const evalResult = useMemo(() => {
    const result = evaluatePatrolCoordinates(
      latitude, 
      longitude, 
      operationalRadiusKm, 
      DEFAULT_AIRPORT_ARP,
      lang
    );
    if (onValidationChange) {
      onValidationChange(result);
    }
    return result;
  }, [latitude, longitude, operationalRadiusKm, onValidationChange, lang]);

  // Handler for GPS Geolocation
  const handleGetLiveGPS = () => {
    setGpsError(null);
    if (!navigator.geolocation) {
      setGpsError(t('forms.coords.geoUnsupported'));
      return;
    }

    setIsGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsGpsLoading(false);
        const lat = pos.coords.latitude.toFixed(5);
        const lon = pos.coords.longitude.toFixed(5);
        onLatitudeChange(lat);
        onLongitudeChange(lon);
      },
      (err) => {
        setIsGpsLoading(false);
        switch (err.code) {
          case err.PERMISSION_DENIED:
            setGpsError(t('forms.coords.geoDenied'));
            break;
          case err.POSITION_UNAVAILABLE:
            setGpsError(t('forms.coords.geoUnavailable'));
            break;
          case err.TIMEOUT:
            setGpsError(t('forms.coords.geoTimeout'));
            break;
          default:
            setGpsError(t('forms.coords.geoFailed', { msg: err.message }));
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0
      }
    );
  };

  // Handler for parsing pasted combined coordinate (e.g. "-6.1285, 106.6620")
  const handleApplyPastedCoordinate = () => {
    if (!pastedCoordInput.trim()) return;
    const parsed = parseCombinedCoordinates(pastedCoordInput);
    if (parsed) {
      onLatitudeChange(parsed.latitude.toFixed(5));
      onLongitudeChange(parsed.longitude.toFixed(5));
      setPastedCoordInput('');
      setGpsError(null);
    } else {
      setGpsError(t('forms.coords.invalidPaste'));
    }
  };

  const handleSelectPreset = (presetGridOrName: string) => {
    const preset = coordinatePresets.find(p => p.grid === presetGridOrName || p.name === presetGridOrName);
    if (preset) {
      onLatitudeChange(preset.latitude.toFixed(5));
      onLongitudeChange(preset.longitude.toFixed(5));
      if (onPresetSelect) {
        onPresetSelect(preset);
      }
      setGpsError(null);
    }
  };

  const handleResetToInfield = () => {
    const infieldPreset = coordinatePresets.find(p => p.grid === 'Grid E7') || coordinatePresets[0];
    onLatitudeChange(infieldPreset.latitude.toFixed(5));
    onLongitudeChange(infieldPreset.longitude.toFixed(5));
    if (onPresetSelect) {
      onPresetSelect(infieldPreset);
    }
    setGpsError(null);
  };

  return (
    <div className="bg-slate-50/80 border border-slate-200 rounded-lg p-3.5 space-y-3.5">
      {/* Header with Airport Reference Details */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
        <div className="flex items-center space-x-2">
          <div className="w-7 h-7 rounded-md bg-sky-100 text-sky-700 flex items-center justify-center font-bold">
            <Compass className="w-4 h-4 text-sky-700" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <span>{t('forms.coords.headerTitle')}</span>
              <span className="bg-sky-100 text-sky-800 text-[10px] px-1.5 py-0.2 rounded font-mono font-bold">
                WIII / CGK
              </span>
            </h4>
            <p className="text-[10px] text-slate-500">
              {t('forms.coords.headerSubtitle', { lat: DEFAULT_AIRPORT_ARP.latitude, lon: DEFAULT_AIRPORT_ARP.longitude })}
            </p>
          </div>
        </div>

        {/* Airport Reference Info */}
        <div className="text-[10px] text-slate-600 bg-white px-2 py-1 rounded border border-slate-200 flex items-center gap-1.5 w-fit">
          <MapPin className="w-3 h-3 text-sky-600 shrink-0" />
          <span>ARP: <strong>{t('forms.coords.arpName')}</strong></span>
        </div>
      </div>

      {/* Radius Operasional Selection Bar */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
            <Sliders className="w-3.5 h-3.5 text-sky-600" />
            <span>{t('forms.coords.radiusLabel')}</span>
          </label>
          <span className="text-[10px] text-slate-500 font-mono">
            {t('forms.coords.activeRadius', { km: formatLocaleNumber(operationalRadiusKm, lang) })}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {radiusPresets.map((preset) => {
            const isSelected = operationalRadiusKm === preset.radiusKm;
            return (
              <button
                key={preset.radiusKm}
                type="button"
                onClick={() => {
                  onOperationalRadiusChange(preset.radiusKm);
                  setShowRadiusCustomInput(false);
                }}
                className={`p-2 rounded border text-left transition cursor-pointer flex flex-col justify-between ${
                  isSelected 
                    ? 'bg-sky-50/90 border-sky-500 ring-1 ring-sky-500 text-sky-900' 
                    : 'bg-white border-slate-200 hover:bg-slate-100 text-slate-700'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-bold text-xs flex items-center gap-1">
                    {isSelected && <Check className="w-3.5 h-3.5 text-sky-600" />}
                    {preset.label}
                  </span>
                </div>
                <p className="text-[10px] text-slate-500 line-clamp-2 leading-relaxed">
                  {preset.description}
                </p>
              </button>
            );
          })}
        </div>

        {/* Custom Radius Option */}
        <div className="mt-2 flex items-center gap-2">
          {!showRadiusCustomInput ? (
            <button
              type="button"
              onClick={() => setShowRadiusCustomInput(true)}
              className="text-[11px] text-sky-700 hover:text-sky-800 underline flex items-center gap-1 cursor-pointer"
            >
              {t('forms.coords.customRadiusToggle')}
            </button>
          ) : (
            <div className="flex items-center gap-2 bg-white px-2 py-1 rounded border border-slate-300 w-full sm:w-auto">
              <span className="text-xs text-slate-600 font-semibold">{t('forms.coords.customRadiusLabel')}</span>
              <input
                type="number"
                min="0.5"
                max="50"
                step="0.5"
                value={customRadiusValue}
                onChange={(e) => setCustomRadiusValue(e.target.value)}
                className="w-20 px-2 py-0.5 text-xs border border-slate-300 rounded text-center font-bold"
              />
              <span className="text-xs text-slate-500">km</span>
              <button
                type="button"
                onClick={() => {
                  const num = parseFloat(customRadiusValue);
                  if (!isNaN(num) && num > 0) {
                    onOperationalRadiusChange(num);
                  }
                }}
                className="px-2 py-0.5 text-xs bg-sky-600 hover:bg-sky-500 text-white rounded font-bold cursor-pointer"
              >
                {t('forms.coords.applyBtn')}
              </button>
              <button
                type="button"
                onClick={() => setShowRadiusCustomInput(false)}
                className="text-xs text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                {t('common.cancel')}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Inputs for Coordinates */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-1">
        {/* Latitude */}
        <div className="md:col-span-3">
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            {t('forms.coords.latLabel')} <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={latitude}
            onChange={(e) => onLatitudeChange(e.target.value)}
            placeholder="-6.12850"
            className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded focus:ring-1 focus:ring-sky-500 bg-white"
          />
          <p className="text-[10px] text-slate-400 mt-0.5">{t('forms.coords.latExample')}</p>
        </div>

        {/* Longitude */}
        <div className="md:col-span-3">
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            {t('forms.coords.lonLabel')} <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={longitude}
            onChange={(e) => onLongitudeChange(e.target.value)}
            placeholder="106.66200"
            className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded focus:ring-1 focus:ring-sky-500 bg-white"
          />
          <p className="text-[10px] text-slate-400 mt-0.5">{t('forms.coords.lonExample')}</p>
        </div>

        {/* GPS Live & Preset Dropdown */}
        <div className="md:col-span-6 flex flex-col justify-between">
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            {t('forms.coords.quickToolsLabel')}
          </label>
          <div className="flex flex-wrap gap-2">
            {/* GPS Detection Button */}
            <button
              type="button"
              onClick={handleGetLiveGPS}
              disabled={isGpsLoading}
              className="px-3 py-2 min-h-[44px] bg-sky-700 hover:bg-sky-600 disabled:bg-sky-400 text-white rounded text-xs font-bold flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
              title={t('forms.coords.getLiveGpsTitle')}
            >
              {isGpsLoading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{t('forms.coords.detectingGps')}</span>
                </>
              ) : (
                <>
                  <Navigation className="w-3.5 h-3.5" />
                  <span>{t('forms.coords.getLiveGps')}</span>
                </>
              )}
            </button>

            {/* Presets Dropdown */}
            <select
              onChange={(e) => handleSelectPreset(e.target.value)}
              className="flex-1 min-w-[170px] px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white font-medium text-slate-700 focus:ring-1 focus:ring-sky-500"
              defaultValue=""
            >
              <option value="" disabled>{t('forms.coords.choosePreset')}</option>
              <optgroup label={t('forms.coords.presetInsideGroup')}>
                {coordinatePresets.filter(p => p.type !== 'outside').map(p => (
                  <option key={p.grid} value={p.grid}>
                    {p.name} ({p.grid})
                  </option>
                ))}
              </optgroup>
              <optgroup label={t('forms.coords.presetOutsideGroup')}>
                {coordinatePresets.filter(p => p.type === 'outside').map(p => (
                  <option key={p.grid} value={p.grid}>
                    {p.name} ({p.grid})
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          {/* Paste combined string bar */}
          <div className="mt-1.5 flex items-center gap-1.5">
            <input
              type="text"
              value={pastedCoordInput}
              onChange={(e) => setPastedCoordInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleApplyPastedCoordinate();
                }
              }}
              placeholder={t('forms.coords.pastePlaceholder')}
              className="flex-1 px-2.5 py-1 text-[11px] font-mono border border-slate-300 rounded bg-white"
            />
            <button
              type="button"
              onClick={handleApplyPastedCoordinate}
              className="px-2.5 py-1 bg-slate-200 hover:bg-slate-300 text-slate-800 text-[11px] font-bold rounded cursor-pointer transition"
            >
              {t('forms.coords.applyBtn')}
            </button>
          </div>
        </div>
      </div>

      {/* GPS Error alert */}
      {gpsError && (
        <div className="p-2 bg-red-50 border border-red-200 rounded text-xs text-red-700 flex items-center justify-between">
          <span>{gpsError}</span>
          <button 
            type="button" 
            onClick={() => setGpsError(null)} 
            className="text-red-500 hover:text-red-800 font-bold ml-2 cursor-pointer"
          >
            ×
          </button>
        </div>
      )}

      {/* VALIDATION STATUS & WARNING SECTION */}
      {evalResult.statusLevel === 'invalid_format' && (
        <div className="p-3 bg-red-50 border border-red-300 rounded-lg text-xs text-red-800 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">{t('forms.coords.invalidFormatTitle')}</p>
            <p className="text-[11px]">{t('forms.coords.invalidFormatMessage')}</p>
          </div>
        </div>
      )}

      {evalResult.statusLevel === 'valid_inside' && (
        <div className="p-3 bg-emerald-50/90 border border-emerald-300 rounded-lg text-xs text-emerald-900 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="font-bold text-emerald-900">
                {t('forms.coords.validInsideTitle')}
              </span>
            </div>
            <span className="px-2 py-0.5 bg-emerald-200 text-emerald-900 rounded font-mono font-bold text-[10px]">
              {t('forms.coords.validStatusBadge')}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs pt-1 border-t border-emerald-200/60 font-mono">
            <div className="bg-white/80 p-2 rounded border border-emerald-200">
              <span className="text-[10px] text-slate-500 block font-sans">{t('forms.coords.arpDistance')}</span>
              <strong className="text-emerald-800 text-sm">{formatLocaleNumber(evalResult.distanceFromArpKm, lang)} km</strong>
            </div>
            <div className="bg-white/80 p-2 rounded border border-emerald-200">
              <span className="text-[10px] text-slate-500 block font-sans">{t('forms.coords.maxLimit')}</span>
              <strong className="text-slate-800 text-sm">{formatLocaleNumber(evalResult.maxRadiusAllowedKm, lang)} km</strong>
            </div>
            <div className="bg-white/80 p-2 rounded border border-emerald-200">
              <span className="text-[10px] text-slate-500 block font-sans">{t('forms.coords.remainingMargin')}</span>
              <strong className="text-emerald-700 text-sm">+{formatLocaleNumber(evalResult.remainingMarginKm, lang)} km</strong>
            </div>
            <div className="bg-white/80 p-2 rounded border border-emerald-200">
              <span className="text-[10px] text-slate-500 block font-sans">{t('forms.coords.compassBearing')}</span>
              <strong className="text-slate-800 text-sm">{evalResult.cardinalDirection} ({evalResult.bearingDegree}°)</strong>
            </div>
          </div>

          <p className="text-[11px] text-emerald-800 flex items-center gap-1 font-sans">
            <Info className="w-3.5 h-3.5 shrink-0" />
            {t('forms.coords.validFooter', { lat: evalResult.latitude, lon: evalResult.longitude })}
          </p>
        </div>
      )}

      {/* OUT OF BOUNDS WARNING BANNER */}
      {evalResult.statusLevel === 'warning_outside' && (
        <div className="p-3.5 bg-rose-50 border-2 border-rose-400 rounded-lg text-rose-900 space-y-3 shadow-xs">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start space-x-2">
              <div className="w-8 h-8 rounded-full bg-rose-100 border border-rose-300 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4 text-rose-700 animate-pulse" />
              </div>
              <div>
                <h5 className="font-black text-sm text-rose-900 uppercase tracking-wide flex items-center gap-2">
                  <span>{t('forms.coords.outsideTitle')}</span>
                </h5>
                <p className="text-xs text-rose-800 mt-0.5">
                  {t('forms.coords.outsideSub', { km: formatLocaleNumber(evalResult.maxRadiusAllowedKm, lang) })}
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 bg-rose-700 text-white rounded font-bold text-[10px] uppercase font-mono tracking-wider shrink-0">
              {t('forms.coords.outsideBadge')}
            </span>
          </div>

          {/* Metric Comparison Badges */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
            <div className="bg-white p-2 rounded border border-rose-200 shadow-2xs">
              <span className="text-[10px] text-slate-500 block font-sans">{t('forms.coords.detectedDist')}</span>
              <strong className="text-rose-700 text-sm">{formatLocaleNumber(evalResult.distanceFromArpKm, lang)} km</strong>
            </div>
            <div className="bg-white p-2 rounded border border-rose-200 shadow-2xs">
              <span className="text-[10px] text-slate-500 block font-sans">{t('forms.coords.maxLimit')}</span>
              <strong className="text-slate-800 text-sm">{formatLocaleNumber(evalResult.maxRadiusAllowedKm, lang)} km</strong>
            </div>
            <div className="bg-white p-2 rounded border border-rose-300 shadow-2xs bg-rose-50/50">
              <span className="text-[10px] text-rose-700 block font-sans font-bold">{t('forms.coords.excessDist')}</span>
              <strong className="text-rose-700 text-sm font-black">+{formatLocaleNumber(evalResult.excessDistanceKm, lang)} km</strong>
            </div>
            <div className="bg-white p-2 rounded border border-rose-200 shadow-2xs">
              <span className="text-[10px] text-slate-500 block font-sans">{t('forms.coords.compassDir')}</span>
              <strong className="text-slate-800 text-sm">{evalResult.cardinalDirection} ({evalResult.bearingDegree}°)</strong>
            </div>
          </div>

          {/* Detailed Aviation Explanatory Warning */}
          <div className="bg-white/90 p-2.5 rounded border border-rose-200 text-xs text-slate-700 space-y-1 font-sans">
            <p className="font-semibold text-rose-900">
              {t('forms.coords.attentionOfficer')}
            </p>
            <p className="text-[11px] leading-relaxed">
              {t('forms.coords.outsideDetail1', {
                lat: evalResult.latitude,
                lon: evalResult.longitude,
                dist: formatLocaleNumber(evalResult.distanceFromArpKm, lang),
                max: formatLocaleNumber(evalResult.maxRadiusAllowedKm, lang)
              })}
            </p>
            <p className="text-[11px] text-slate-600">
              {t('forms.coords.outsideDetail2')}
            </p>
          </div>

          {/* Remedial Actions */}
          <div className="pt-1 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 border-t border-rose-200">
            <button
              type="button"
              onClick={handleResetToInfield}
              className="px-3 py-2 min-h-[44px] bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 rounded text-xs font-bold flex items-center justify-center gap-1.5 shadow-2xs transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-600" />
              <span>{t('forms.coords.resetInfieldBtn')}</span>
            </button>

            <button
              type="button"
              onClick={handleGetLiveGPS}
              className="px-3 py-2 min-h-[44px] bg-rose-700 hover:bg-rose-600 text-white rounded text-xs font-bold flex items-center justify-center gap-1.5 shadow-2xs transition cursor-pointer"
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span>{t('forms.coords.reDetectGpsBtn')}</span>
            </button>
          </div>

          {/* Justification input if this is legitimately an off-airport wildlife inspection */}
          <div className="p-2.5 bg-amber-50/80 border border-amber-300 rounded space-y-1.5">
            <label className="block text-xs font-bold text-amber-900">
              {t('forms.coords.offAirportReasonLabel')}
            </label>
            <input
              type="text"
              value={confirmedOutsideReason}
              onChange={(e) => onConfirmedOutsideReasonChange && onConfirmedOutsideReasonChange(e.target.value)}
              placeholder={t('forms.coords.offAirportReasonPlaceholder')}
              className="w-full px-2.5 py-1.5 text-xs border border-amber-300 rounded bg-white focus:ring-1 focus:ring-amber-500 font-sans"
            />
            <p className="text-[10px] text-amber-800">
              {t('forms.coords.offAirportReasonHint')}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
