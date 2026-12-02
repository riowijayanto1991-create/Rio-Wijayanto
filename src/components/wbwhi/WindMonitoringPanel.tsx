import React, { useMemo, useState } from 'react';
import {
  Compass,
  Wind,
  Plane,
  Info
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import { WeatherObservationRecord } from '../../types/wbwhi';
import {
  COMPASS_16_SECTORS,
  computeRunwayWindComponents,
  computeWindRoseData,
  filterObservationsByRange,
  formatWibDateTime,
  HistoryTimePreset
} from '../../utils/wbwhiChartUtils';

interface WindMonitoringPanelProps {
  latestActualMetar: WeatherObservationRecord | null;
  latestModelObservation: WeatherObservationRecord | null;
  observations: WeatherObservationRecord[];
  loading?: boolean;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number): { x: number; y: number } {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad)
  };
}

function describeAnnularSector(
  cx: number,
  cy: number,
  innerR: number,
  outerR: number,
  startDeg: number,
  endDeg: number
): string {
  const p1 = polarToCartesian(cx, cy, outerR, startDeg);
  const p2 = polarToCartesian(cx, cy, outerR, endDeg);
  const p3 = polarToCartesian(cx, cy, innerR, endDeg);
  const p4 = polarToCartesian(cx, cy, innerR, startDeg);
  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 0 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 0 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    'Z'
  ].join(' ');
}

export const WindMonitoringPanel: React.FC<WindMonitoringPanelProps> = ({
  latestActualMetar,
  latestModelObservation,
  observations,
  loading = false
}) => {
  const [windowPreset, setWindowPreset] = useState<'24h' | '7d' | '30d'>('24h');
  const [sourceFilter, setSourceFilter] = useState<'ALL' | 'METAR_WIII' | 'OPEN_METEO'>('METAR_WIII');

  const activeObs = latestActualMetar || latestModelObservation;
  const currentWindDeg = activeObs?.windDirectionDeg ?? null;
  const currentWindCardinal = activeObs?.windDirectionCardinal ?? '--';
  const currentWindKt = activeObs?.windSpeedKt ?? null;
  const currentGustKt = activeObs?.windGustKt ?? null;

  const runwayComponents = useMemo(
    () => computeRunwayWindComponents(currentWindDeg, currentWindKt),
    [currentWindDeg, currentWindKt]
  );

  const filteredObservations = useMemo(() => {
    const bySource =
      sourceFilter === 'ALL' ? observations : observations.filter((o) => o.source === sourceFilter);
    return filterObservationsByRange(bySource, windowPreset as HistoryTimePreset);
  }, [observations, sourceFilter, windowPreset]);

  const windRose = useMemo(() => computeWindRoseData(filteredObservations), [filteredObservations]);

  const windTrendData = useMemo(
    () =>
      filteredObservations.map((o) => ({
        timeLabel: formatWibDateTime(o.observationTimestampUtc, { timeOnly: true }).replace(' WIB', ''),
        fullWib: formatWibDateTime(o.observationTimestampUtc),
        windKt: o.windSpeedKt,
        gustKt: o.windGustKt,
        dirDeg: o.windDirectionDeg
      })),
    [filteredObservations]
  );

  if (loading && observations.length === 0 && !activeObs) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 animate-pulse space-y-4">
        <div className="h-6 w-64 bg-slate-200 dark:bg-slate-800 rounded" />
        <div className="h-72 bg-slate-100 dark:bg-slate-800/60 rounded-lg" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Controls Bar */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Wind className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <span>Pemantauan Angin &amp; Wind Rose Bandara (WIII / CGK)</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Kompas vektor angin terhadap orientasi runway 068°/248°, komponen crosswind/headwind, dan distribusi Wind Rose dari rekaman historis.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            {(['METAR_WIII', 'OPEN_METEO', 'ALL'] as const).map((src) => (
              <button
                key={src}
                type="button"
                onClick={() => setSourceFilter(src)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition ${
                  sourceFilter === src
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {src === 'METAR_WIII' ? 'METAR WIII' : src === 'OPEN_METEO' ? 'Open-Meteo' : 'Semua Sumber'}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            {(['24h', '7d', '30d'] as const).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setWindowPreset(preset)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition ${
                  windowPreset === preset
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {preset === '24h' ? '24 Jam' : preset === '7d' ? '7 Hari' : '30 Hari'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Compass + Wind Rose Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Interactive Wind Compass with CGK Runway Alignment */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Compass className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>Kompas Arah Angin &amp; Orientasi Runway</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {activeObs ? `${activeObs.sourceName} · ${formatWibDateTime(activeObs.observationTimestampUtc)}` : 'Belum ada data'}
              </p>
            </div>
            <div className="text-right font-mono tabular-nums">
              <div className="text-xl font-bold text-slate-900 dark:text-white">
                {currentWindKt !== null ? `${currentWindKt} kt` : '-- kt'}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {currentWindCardinal === 'VRB'
                  ? 'VRB (Variabel)'
                  : currentWindDeg !== null
                  ? `${String(Math.round(currentWindDeg)).padStart(3, '0')}° ${currentWindCardinal}`
                  : '--'}
              </div>
            </div>
          </div>

          {/* SVG Compass */}
          <div className="flex justify-center py-2">
            <svg viewBox="0 0 280 280" className="w-64 h-64 sm:w-72 sm:h-72 select-none" role="img" aria-label="Kompas arah angin terhadap runway CGK">
              {/* Outer Rings */}
              <circle cx="140" cy="140" r="118" fill="none" stroke="currentColor" className="text-slate-200 dark:text-slate-700" strokeWidth="1.5" />
              <circle cx="140" cy="140" r="88" fill="none" stroke="currentColor" className="text-slate-200 dark:text-slate-800" strokeWidth="1" strokeDasharray="3 3" />
              <circle cx="140" cy="140" r="52" fill="none" stroke="currentColor" className="text-slate-200 dark:text-slate-800" strokeWidth="1" />

              {/* Degree Ticks */}
              {Array.from({ length: 36 }).map((_, idx) => {
                const deg = idx * 10;
                const isMajor = deg % 30 === 0;
                const pOut = polarToCartesian(140, 140, 118, deg);
                const pIn = polarToCartesian(140, 140, isMajor ? 109 : 114, deg);
                return (
                  <line
                    key={deg}
                    x1={pIn.x}
                    y1={pIn.y}
                    x2={pOut.x}
                    y2={pOut.y}
                    stroke="currentColor"
                    className={isMajor ? 'text-slate-400 dark:text-slate-500' : 'text-slate-300 dark:text-slate-700'}
                    strokeWidth={isMajor ? 1.5 : 1}
                  />
                );
              })}

              {/* Cardinal Labels */}
              {[
                { label: 'N', deg: 0 },
                { label: 'E', deg: 90 },
                { label: 'S', deg: 180 },
                { label: 'W', deg: 270 }
              ].map((c) => {
                const pt = polarToCartesian(140, 140, 130, c.deg);
                return (
                  <text
                    key={c.label}
                    x={pt.x}
                    y={pt.y}
                    textAnchor="middle"
                    dominantBaseline="central"
                    className="fill-slate-700 dark:fill-slate-300 text-[11px] font-bold font-mono"
                  >
                    {c.label}
                  </text>
                );
              })}

              {/* CGK Runway Axis (068.3° / 248.3° True) */}
              {(() => {
                const rwyA = polarToCartesian(140, 140, 96, 248.3);
                const rwyB = polarToCartesian(140, 140, 96, 68.3);
                const lblA = polarToCartesian(140, 140, 102, 248.3);
                const lblB = polarToCartesian(140, 140, 102, 68.3);
                return (
                  <g>
                    <line
                      x1={rwyA.x}
                      y1={rwyA.y}
                      x2={rwyB.x}
                      y2={rwyB.y}
                      stroke="#64748b"
                      strokeWidth="10"
                      strokeOpacity="0.28"
                      strokeLinecap="butt"
                    />
                    <line
                      x1={rwyA.x}
                      y1={rwyA.y}
                      x2={rwyB.x}
                      y2={rwyB.y}
                      stroke="#475569"
                      strokeWidth="1.5"
                      strokeDasharray="6 4"
                    />
                    <text x={lblA.x} y={lblA.y} textAnchor="middle" dominantBaseline="central" className="fill-slate-500 dark:fill-slate-400 text-[9px] font-mono font-bold">
                      07/06
                    </text>
                    <text x={lblB.x} y={lblB.y} textAnchor="middle" dominantBaseline="central" className="fill-slate-500 dark:fill-slate-400 text-[9px] font-mono font-bold">
                      25/24
                    </text>
                  </g>
                );
              })()}

              {/* Wind Direction Vector (points FROM wind direction TOWARD center) */}
              {currentWindDeg !== null && currentWindCardinal !== 'VRB' ? (
                (() => {
                  const fromOuter = polarToCartesian(140, 140, 106, currentWindDeg);
                  const tip = polarToCartesian(140, 140, 32, currentWindDeg);
                  const barb1 = polarToCartesian(140, 140, 44, (currentWindDeg + 10) % 360);
                  const barb2 = polarToCartesian(140, 140, 44, (currentWindDeg + 350) % 360);
                  return (
                    <g>
                      <line
                        x1={fromOuter.x}
                        y1={fromOuter.y}
                        x2={tip.x}
                        y2={tip.y}
                        stroke="#0284c7"
                        strokeWidth="3"
                        strokeLinecap="round"
                      />
                      <polygon
                        points={`${tip.x},${tip.y} ${barb1.x},${barb1.y} ${barb2.x},${barb2.y}`}
                        fill="#0284c7"
                      />
                      <circle cx={fromOuter.x} cy={fromOuter.y} r="5" fill="#0284c7" />
                    </g>
                  );
                })()
              ) : (
                <circle
                  cx="140"
                  cy="140"
                  r="42"
                  fill="none"
                  stroke="#0284c7"
                  strokeWidth="2"
                  strokeDasharray="4 4"
                />
              )}

              {/* Center Hub */}
              <circle cx="140" cy="140" r="24" className="fill-white dark:fill-slate-900 stroke-slate-300 dark:stroke-slate-700" strokeWidth="1.5" />
              <text x="140" y="136" textAnchor="middle" className="fill-slate-900 dark:fill-white text-[11px] font-bold font-mono">
                {currentWindKt !== null ? `${currentWindKt} kt` : '--'}
              </text>
              <text x="140" y="149" textAnchor="middle" className="fill-sky-600 dark:fill-sky-400 text-[9px] font-mono font-semibold">
                {currentWindCardinal}
              </text>
            </svg>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-3 gap-2 text-center text-xs font-mono tabular-nums">
            <div>
              <span className="text-slate-400 block text-[10.5px]">Rata-rata</span>
              <span className="font-bold text-slate-900 dark:text-white">{currentWindKt ?? '--'} kt</span>
            </div>
            <div>
              <span className="text-slate-400 block text-[10.5px]">Gust Terkini</span>
              <span className="font-bold text-slate-900 dark:text-white">{currentGustKt !== null ? `${currentGustKt} kt` : 'Nihil'}</span>
            </div>
            <div>
              <span className="text-slate-400 block text-[10.5px]">Arah True</span>
              <span className="font-bold text-slate-900 dark:text-white">
                {currentWindCardinal === 'VRB' ? 'VRB' : currentWindDeg !== null ? `${Math.round(currentWindDeg)}°` : '--'}
              </span>
            </div>
          </div>
        </div>

        {/* Right: 16-Sector Wind Rose SVG */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Wind Rose 16-Sektor ({windowPreset === '24h' ? '24 Jam' : windowPreset === '7d' ? '7 Hari' : '30 Hari'})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Distribusi frekuensi arah &amp; kelas kecepatan angin dari {windRose.totalRecords} observasi tersimpan
                {windRose.dominantSector ? ` · Dominan: ${windRose.dominantSector} (${windRose.dominantPct}%)` : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-xs bg-sky-300 inline-block" />0–5 kt</span>
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-xs bg-sky-500 inline-block" />6–10 kt</span>
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />11–15 kt</span>
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-xs bg-rose-600 inline-block" />&gt;15 kt</span>
            </div>
          </div>

          {windRose.totalDirectionalSamples === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400 space-y-1">
              <p className="font-semibold text-slate-700 dark:text-slate-300">
                Belum cukup observasi terarah untuk merender kelopak Wind Rose pada filter ini.
              </p>
              <p>
                Observasi VRB: {windRose.vrbCount} · Calm (0 kt): {windRose.calmCount}. Coba ubah sumber ke &quot;Semua Sumber&quot; atau perlebar rentang waktu.
              </p>
            </div>
          ) : (
            <div className="flex flex-col md:flex-row items-center gap-6">
              <svg viewBox="0 0 320 320" className="w-68 h-68 sm:w-76 sm:h-76 shrink-0 select-none" role="img" aria-label="Wind Rose 16 sektor">
                {/* Concentric Frequency Rings */}
                {[0.25, 0.5, 0.75, 1].map((frac) => (
                  <circle
                    key={frac}
                    cx="160"
                    cy="160"
                    r={22 + frac * 102}
                    fill="none"
                    stroke="currentColor"
                    className="text-slate-200 dark:text-slate-800"
                    strokeWidth="1"
                    strokeDasharray={frac < 1 ? '3 3' : undefined}
                  />
                ))}

                {/* Radial Axes */}
                {COMPASS_16_SECTORS.map((sec, i) => {
                  const angle = i * 22.5;
                  const pIn = polarToCartesian(160, 160, 22, angle);
                  const pOut = polarToCartesian(160, 160, 124, angle);
                  const pLbl = polarToCartesian(160, 160, 140, angle);
                  const showLabel = i % 2 === 0;
                  return (
                    <g key={sec}>
                      <line x1={pIn.x} y1={pIn.y} x2={pOut.x} y2={pOut.y} stroke="currentColor" className="text-slate-100 dark:text-slate-800/80" strokeWidth="1" />
                      {showLabel && (
                        <text
                          x={pLbl.x}
                          y={pLbl.y}
                          textAnchor="middle"
                          dominantBaseline="central"
                          className="fill-slate-600 dark:fill-slate-400 text-[10px] font-mono font-semibold"
                        >
                          {sec}
                        </text>
                      )}
                    </g>
                  );
                })}

                {/* Stacked Wind Rose Petals */}
                {windRose.sectors.map((bin) => {
                  if (bin.total === 0 || windRose.maxSectorCount === 0) return null;
                  const maxLen = 102;
                  const baseR = 22;
                  const halfWidth = 9.5;
                  const startDeg = bin.centerAngleDeg - halfWidth;
                  const endDeg = bin.centerAngleDeg + halfWidth;

                  const r0 = baseR;
                  const r1 = r0 + (bin.b0_5 / windRose.maxSectorCount) * maxLen;
                  const r2 = r1 + (bin.b6_10 / windRose.maxSectorCount) * maxLen;
                  const r3 = r2 + (bin.b11_15 / windRose.maxSectorCount) * maxLen;
                  const r4 = r3 + (bin.bOver15 / windRose.maxSectorCount) * maxLen;

                  return (
                    <g key={bin.sector}>
                      <title>{`${bin.sector}: ${bin.total} obs (${bin.pct}%) | 0-5kt: ${bin.b0_5}, 6-10kt: ${bin.b6_10}, 11-15kt: ${bin.b11_15}, >15kt: ${bin.bOver15}`}</title>
                      {bin.b0_5 > 0 && <path d={describeAnnularSector(160, 160, r0, r1, startDeg, endDeg)} fill="#7dd3fc" stroke="#ffffff" strokeWidth="0.6" />}
                      {bin.b6_10 > 0 && <path d={describeAnnularSector(160, 160, r1, r2, startDeg, endDeg)} fill="#0ea5e9" stroke="#ffffff" strokeWidth="0.6" />}
                      {bin.b11_15 > 0 && <path d={describeAnnularSector(160, 160, r2, r3, startDeg, endDeg)} fill="#f59e0b" stroke="#ffffff" strokeWidth="0.6" />}
                      {bin.bOver15 > 0 && <path d={describeAnnularSector(160, 160, r3, r4, startDeg, endDeg)} fill="#e11d48" stroke="#ffffff" strokeWidth="0.6" />}
                    </g>
                  );
                })}

                <circle cx="160" cy="160" r="22" className="fill-white dark:fill-slate-900 stroke-slate-300 dark:stroke-slate-700" strokeWidth="1" />
                <text x="160" y="157" textAnchor="middle" className="fill-slate-700 dark:fill-slate-200 text-[9px] font-mono font-bold">
                  n={windRose.totalDirectionalSamples}
                </text>
                <text x="160" y="168" textAnchor="middle" className="fill-slate-400 text-[8px] font-mono">
                  terarah
                </text>
              </svg>

              {/* Wind Rose Breakdown Summary */}
              <div className="flex-1 w-full space-y-2.5 text-xs">
                <div className="grid grid-cols-2 gap-2.5 font-mono tabular-nums">
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10.5px] text-slate-500 block font-sans">Rata-rata Kecepatan</span>
                    <span className="text-sm font-bold text-slate-900 dark:text-white">{windRose.meanSpeedKt ?? '--'} kt</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10.5px] text-slate-500 block font-sans">Puncak Gust / Angin</span>
                    <span className="text-sm font-bold text-slate-900 dark:text-white">{windRose.maxGustKt ?? '--'} kt</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10.5px] text-slate-500 block font-sans">Arah Variabel (VRB)</span>
                    <span className="text-sm font-bold text-slate-900 dark:text-white">{windRose.vrbCount} obs</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10.5px] text-slate-500 block font-sans">Calm (0 kt)</span>
                    <span className="text-sm font-bold text-slate-900 dark:text-white">{windRose.calmCount} obs</span>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    3 Sektor Arah Terbanyak
                  </div>
                  <div className="space-y-1">
                    {[...windRose.sectors]
                      .filter((s) => s.total > 0)
                      .sort((a, b) => b.total - a.total)
                      .slice(0, 3)
                      .map((s) => (
                        <div key={s.sector} className="flex items-center justify-between font-mono tabular-nums text-xs">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">{s.sector} ({s.centerAngleDeg}°)</span>
                          <span className="text-slate-600 dark:text-slate-400">{s.total} obs · {s.pct}%</span>
                        </div>
                      ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Runway Wind Component Table (CGK 3 Runways) */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Plane className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <span>Komponen Angin Runway CGK (Headwind / Crosswind)</span>
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Orientasi AIP WIII AD 2.12: 068.3° / 248.3° True
          </span>
        </div>

        {runwayComponents.length === 0 ? (
          <div className="p-5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
            <Info className="w-4 h-4 text-sky-500 shrink-0" />
            <span>
              Komponen headwind/crosswind tidak dihitung saat arah angin bersifat variabel (VRB) atau belum memiliki sudut derajat spesifik.
            </span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Runway</th>
                  <th className="py-2.5 px-3 font-semibold">Koridor</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Heading True</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Headwind / Tailwind</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Crosswind</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                {runwayComponents.map((r) => (
                  <tr key={r.runwayId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white">RWY {r.runwayId}</td>
                    <td className="py-2.5 px-3 font-sans text-slate-600 dark:text-slate-300">{r.runwayPair}</td>
                    <td className="py-2.5 px-3 text-right text-slate-600 dark:text-slate-400">{r.trueHeadingDeg.toFixed(1)}°</td>
                    <td className={`py-2.5 px-3 text-right font-semibold ${r.headwindKt >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                      {r.headwindKt >= 0 ? `+${r.headwindKt} kt (Head)` : `${Math.abs(r.headwindKt)} kt (Tail)`}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-800 dark:text-slate-200">
                      {r.crosswindKt} kt ({r.crosswindFrom})
                    </td>
                    <td className="py-2.5 px-3 font-sans font-medium text-slate-700 dark:text-slate-300">
                      {r.windStatus}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Wind Speed & Gust Trend Chart */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Tren Kecepatan Angin &amp; Wind Gust (kt)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Sumber: {sourceFilter === 'ALL' ? 'Semua Observasi Tersimpan' : sourceFilter} · {windTrendData.length} titik data
            </p>
          </div>
        </div>

        {windTrendData.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            Tidak ada rangkaian data angin pada periode terpilih.
          </div>
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={windTrendData} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                <XAxis dataKey="timeLabel" tick={{ fontSize: 11 }} minTickGap={18} />
                <YAxis tick={{ fontSize: 11 }} unit=" kt" />
                <Tooltip
                  labelFormatter={(_, payload) => payload?.[0]?.payload?.fullWib || ''}
                  contentStyle={{ fontSize: '12px', borderRadius: '8px' }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Area type="monotone" dataKey="windKt" name="Kecepatan Angin (kt)" stroke="#0284c7" fill="#0284c7" fillOpacity={0.18} strokeWidth={2} />
                <Area type="monotone" dataKey="gustKt" name="Wind Gust (kt)" stroke="#e11d48" fill="#e11d48" fillOpacity={0.12} strokeWidth={2} connectNulls={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
};
