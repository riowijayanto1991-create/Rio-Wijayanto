import React from 'react';
import { computeNiceChartAxisMax } from '../utils/corporatePdfReport';
import { classifyMonthRowData, MonthRowDisplayMeta } from '../utils/monthlyReportStatus';
import { useOptionalI18n } from '../i18n/I18nContext';
import { translateStatic } from '../i18n/translator';
import { AppLanguage, DEFAULT_LANGUAGE } from '../i18n/types';
import { formatLocaleNumber } from '../utils/i18nFormat';

export type StaticPrintMetric = 'strikes' | 'occurrences' | 'patrols' | 'satwa' | 'multi';

export interface StaticMonthlyBarRow {
  monthIndex: number;
  shortMonth: string;
  monthName: string;
  totalStrike: number;
  strikeWithDamage: number;
  strikeNoDamage: number;
  confirmedNoDamage?: number;
  damageUnknown?: number;
  totalOccurrence: number;
  totalPatroli: number;
  totalSatwa: number;
  notes?: string;
}

export interface StaticComparisonBarRow {
  monthIndex: number;
  monthShort: string;
  monthName: string;
  strikes2025: number;
  strikes2026: number;
  strikes2027: number;
  occurrences2025: number;
  occurrences2026: number;
  occurrences2027: number;
  birds2025: number;
  birds2026: number;
  birds2027: number;
  manualStrike: number;
  manualOccurrence: number;
  manualSatwa: number;
}

export interface StaticSpeciesBarRow {
  name: string;
  populasi2025: number;
  populasi2026: number;
  populasi2027: number;
}

interface PrintStaticBarChartProps {
  title: string;
  yearLabel: string;
  metric: StaticPrintMetric;
  rows: StaticMonthlyBarRow[];
  referenceDate?: Date;
  lang?: AppLanguage;
}

/**
 * Grafik Batang SVG Inline Statis Khusus Cetak Browser (Chrome Skia/PDF).
 * - Bebas ResizeObserver, bebas animasi, lebar/viewBox tetap A4 Landscape (980x314).
 * - Pola arsir <pattern> SVG berbeda untuk cetak hitam-putih (B&W readable).
 * - Memisahkan secara tegas Ada Kerusakan, No Damage (Terkonfirmasi), dan Damage Unknown (Belum Terverifikasi).
 * - Bulan tanpa data atau bulan berjalan ditandai sesuai kamus bahasa aktif.
 */
export const PrintStaticBarChart: React.FC<PrintStaticBarChartProps> = ({
  title,
  yearLabel,
  metric,
  rows,
  referenceDate,
  lang
}) => {
  const i18nCtx = useOptionalI18n();
  const activeLang = lang ?? i18nCtx?.lang ?? DEFAULT_LANGUAGE;
  const tr = (k: string, params?: Record<string, string | number>) => translateStatic(activeLang, k, params);

  const metricUnitLabels: Record<StaticPrintMetric, string> = {
    strikes: tr('charts.staticUnitStrikes'),
    occurrences: tr('charts.staticUnitOccurrences'),
    patrols: tr('charts.staticUnitPatrols'),
    satwa: tr('charts.staticUnitSatwa'),
    multi: tr('charts.staticUnitMulti')
  };

  const yearNum = Number(yearLabel) || 2026;
  const W = 980;
  const H = 314;
  const plotLeft = 64;
  const plotRight = 958;
  const plotTop = 58;
  const plotBottom = 228;
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;

  const rowStates: MonthRowDisplayMeta[] = rows.map((r) =>
    classifyMonthRowData(r, yearNum, referenceDate, activeLang)
  );
  const anyPopulated = rowStates.some((s) => s.hasData);

  const getStrikeSplit = (r: StaticMonthlyBarRow) => {
    const dmgVal = Math.max(0, r.strikeWithDamage);
    const hasExplicitSplit = r.confirmedNoDamage !== undefined || r.damageUnknown !== undefined;
    const noDmgVal = hasExplicitSplit ? Math.max(0, r.confirmedNoDamage ?? 0) : 0;
    const unkVal = hasExplicitSplit
      ? Math.max(0, r.damageUnknown ?? Math.max(0, r.totalStrike - dmgVal - noDmgVal))
      : Math.max(0, r.totalStrike - dmgVal);
    return {
      dmgVal,
      noDmgVal,
      unkVal,
      totalVal: Math.max(r.totalStrike, dmgVal + noDmgVal + unkVal)
    };
  };

  // Collect all series values for axis scaling (matching table values 1:1)
  const allValues: number[] = [];
  rows.forEach((r, idx) => {
    if (!rowStates[idx].hasData) return;
    if (metric === 'strikes') {
      allValues.push(getStrikeSplit(r).totalVal);
    } else if (metric === 'occurrences') {
      allValues.push(r.totalOccurrence);
    } else if (metric === 'patrols') {
      allValues.push(r.totalPatroli);
    } else if (metric === 'satwa') {
      allValues.push(r.totalSatwa);
    } else {
      allValues.push(r.totalStrike, r.totalOccurrence, r.totalPatroli);
    }
  });

  const { max, ticks } = computeNiceChartAxisMax(allValues);
  const groupW = plotW / Math.max(1, rows.length);

  // Legend definition (with exact same pattern fills as bars for B&W clarity)
  const legendItems =
    metric === 'strikes'
      ? [
          {
            label: activeLang === 'en' ? 'Damaging (Confirmed)' : 'Ada Kerusakan (Terkonfirmasi)',
            fill: 'url(#whu-pat-damage)',
            stroke: '#881337'
          },
          {
            label: activeLang === 'en' ? 'No Damage (Confirmed)' : 'No Damage (Terkonfirmasi)',
            fill: 'url(#whu-pat-nodamage)',
            stroke: '#047857'
          },
          {
            label: activeLang === 'en' ? 'Damage Unknown (Unverified)' : 'Damage Unknown (Belum Terverifikasi)',
            fill: 'url(#whu-pat-unknown)',
            stroke: '#475569'
          },
          {
            label: tr('charts.staticLegendEmpty'),
            fill: 'url(#whu-pat-empty)',
            stroke: '#64748b'
          }
        ]
      : metric === 'multi'
      ? [
          { label: tr('population.seriesTotalStrike'), fill: 'url(#whu-pat-damage)', stroke: '#881337' },
          { label: tr('population.seriesOcc'), fill: 'url(#whu-pat-nodamage)', stroke: '#92400e' },
          { label: tr('population.seriesPatrol'), fill: 'url(#whu-pat-patrol)', stroke: '#075985' }
        ]
      : metric === 'occurrences'
      ? [{ label: tr('population.seriesOcc'), fill: 'url(#whu-pat-patrol)', stroke: '#075985' }]
      : metric === 'patrols'
      ? [{ label: tr('population.seriesPatrol'), fill: 'url(#whu-pat-indigo)', stroke: '#312e81' }]
      : [{ label: tr('population.seriesSatwa'), fill: 'url(#whu-pat-emerald)', stroke: '#065f46' }];

  return (
    <div
      className="print-static-chart-wrapper w-full bg-white rounded-xl border border-slate-300 p-2"
      data-chart-ready="true"
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        xmlns="http://www.w3.org/2000/svg"
        className="print-static-chart-svg block w-full h-auto"
        role="img"
        aria-label={title}
        style={{ printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' }}
      >
        <defs>
          {/* Pola arsir diagonal padat untuk Strike Ada Kerusakan — kontras tinggi di B&W */}
          <pattern id="whu-pat-damage" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="8" height="8" fill="#be123c" />
            <line x1="0" y1="0" x2="0" y2="8" stroke="#ffffff" strokeWidth="2.4" />
          </pattern>

          {/* Pola titik renggang untuk Strike No Damage (Terkonfirmasi) — jelas berbeda di B&W */}
          <pattern id="whu-pat-nodamage" width="8" height="8" patternUnits="userSpaceOnUse">
            <rect width="8" height="8" fill="#10b981" />
            <circle cx="4" cy="4" r="1.4" fill="#064e3b" />
          </pattern>

          {/* Pola silang netral untuk Strike Damage Unknown (Belum Terverifikasi) */}
          <pattern id="whu-pat-unknown" width="7" height="7" patternUnits="userSpaceOnUse">
            <rect width="7" height="7" fill="#cbd5e1" />
            <path d="M 0 0 L 7 7 M 7 0 L 0 7" stroke="#64748b" strokeWidth="0.9" />
          </pattern>

          {/* Pola horizontal garis untuk WHR / Patroli Sky Blue */}
          <pattern id="whu-pat-patrol" width="8" height="6" patternUnits="userSpaceOnUse">
            <rect width="8" height="6" fill="#0284c7" />
            <line x1="0" y1="3" x2="8" y2="3" stroke="#bae6fd" strokeWidth="1.2" />
          </pattern>

          {/* Pola silang untuk Patroli Indigo */}
          <pattern id="whu-pat-indigo" width="8" height="8" patternUnits="userSpaceOnUse">
            <rect width="8" height="8" fill="#4f46e5" />
            <path d="M 0 0 L 8 8 M 8 0 L 0 8" stroke="#c7d2fe" strokeWidth="0.9" />
          </pattern>

          {/* Pola arsir halus untuk Populasi Satwa */}
          <pattern id="whu-pat-emerald" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
            <rect width="7" height="7" fill="#059669" />
            <line x1="0" y1="0" x2="0" y2="7" stroke="#a7f3d0" strokeWidth="1.5" />
          </pattern>

          {/* Pola abu-abu pudar untuk Bulan Tanpa Data / Bulan Berjalan */}
          <pattern id="whu-pat-empty" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="#f1f5f9" />
            <line x1="0" y1="0" x2="0" y2="6" stroke="#cbd5e1" strokeWidth="1.5" />
          </pattern>
        </defs>

        {/* Background bersih */}
        <rect x="0" y="0" width={W} height={H} fill="#ffffff" />

        {/* Judul & Satuan di bagian atas SVG */}
        <text x="18" y="24" fontSize="14" fontWeight="700" fill="#0f172a" fontFamily="Arial, Helvetica, sans-serif">
          {title}
        </text>
        <text x="18" y="40" fontSize="10.5" fontWeight="600" fill="#475569" fontFamily="Arial, Helvetica, sans-serif">
          {tr('charts.staticPeriodLine', { year: yearLabel })}
        </text>
        <text
          x={plotRight}
          y="24"
          textAnchor="end"
          fontSize="11"
          fontWeight="700"
          fill="#0369a1"
          fontFamily="Arial, Helvetica, sans-serif"
        >
          {metricUnitLabels[metric]}
        </text>

        {/* Garis Grid Horizontal & Skala Sumbu Y */}
        {ticks.map((tickVal) => {
          const ratio = tickVal / max;
          const yPos = plotBottom - ratio * plotH;
          return (
            <g key={`tick-${tickVal}`}>
              <line
                x1={plotLeft}
                y1={yPos}
                x2={plotRight}
                y2={yPos}
                stroke={tickVal === 0 ? '#475569' : '#cbd5e1'}
                strokeWidth={tickVal === 0 ? 1.5 : 1}
                strokeDasharray={tickVal === 0 ? undefined : '4 3'}
              />
              <text
                x={plotLeft - 8}
                y={yPos + 4}
                textAnchor="end"
                fontSize="10.5"
                fontWeight="600"
                fill="#334155"
                fontFamily="Arial, Helvetica, sans-serif"
              >
                {formatLocaleNumber(tickVal, activeLang)}
              </text>
            </g>
          );
        })}

        {/* Garis Sumbu Y kiri */}
        <line x1={plotLeft} y1={plotTop} x2={plotLeft} y2={plotBottom} stroke="#64748b" strokeWidth="1.2" />

        {/* Batang per Bulan (Januari - Desember) */}
        {rows.map((r, idx) => {
          const meta = rowStates[idx];
          const slotCenterX = plotLeft + idx * groupW + groupW / 2;
          const barW = metric === 'multi' ? 15 : 34;

          if (!meta.hasData) {
            const slotW = Math.min(44, groupW - 14);
            const tagText = meta.isCurrentMonth ? tr('charts.staticTagCurrent') : tr('charts.staticTagEmpty');
            return (
              <g key={`bar-${r.monthIndex}`}>
                <rect
                  x={slotCenterX - slotW / 2}
                  y={plotBottom - 18}
                  width={slotW}
                  height={18}
                  rx="3"
                  fill="url(#whu-pat-empty)"
                  stroke="#94a3b8"
                  strokeWidth="0.9"
                  strokeDasharray="2 2"
                />
                <text
                  x={slotCenterX}
                  y={plotBottom - 6}
                  textAnchor="middle"
                  fontSize="8"
                  fontWeight="700"
                  fill={meta.isCurrentMonth ? '#0369a1' : '#64748b'}
                  fontFamily="Arial, Helvetica, sans-serif"
                >
                  {tagText}
                </text>
                <text
                  x={slotCenterX}
                  y={plotBottom + 16}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="700"
                  fill="#0f172a"
                  fontFamily="Arial, Helvetica, sans-serif"
                >
                  {r.shortMonth}
                </text>
              </g>
            );
          }

          if (metric === 'strikes') {
            const { dmgVal, noDmgVal, unkVal, totalVal } = getStrikeSplit(r);
            const dmgH = (dmgVal / max) * plotH;
            const noDmgH = (noDmgVal / max) * plotH;
            const unkH = (unkVal / max) * plotH;
            const bx = slotCenterX - barW / 2;
            const dmgY = plotBottom - dmgH;
            const noDmgY = dmgY - noDmgH;
            const unkY = noDmgY - unkH;
            const topY = totalVal > 0 ? unkY : plotBottom;

            return (
              <g key={`bar-${r.monthIndex}`}>
                {dmgVal > 0 && dmgH > 0.5 && (
                  <g>
                    <rect
                      x={bx}
                      y={dmgY}
                      width={barW}
                      height={dmgH}
                      fill="url(#whu-pat-damage)"
                      stroke="#881337"
                      strokeWidth="1.1"
                    />
                    {dmgH >= 15 && (
                      <g>
                        <rect
                          x={slotCenterX - 8}
                          y={dmgY + dmgH / 2 - 6}
                          width="16"
                          height="11"
                          rx="2"
                          fill="#ffffff"
                          fillOpacity="0.92"
                        />
                        <text
                          x={slotCenterX}
                          y={dmgY + dmgH / 2 + 3}
                          textAnchor="middle"
                          fontSize="9.5"
                          fontWeight="800"
                          fill="#881337"
                          fontFamily="Arial, Helvetica, sans-serif"
                        >
                          {dmgVal}
                        </text>
                      </g>
                    )}
                  </g>
                )}

                {noDmgVal > 0 && noDmgH > 0.5 && (
                  <rect
                    x={bx}
                    y={noDmgY}
                    width={barW}
                    height={noDmgH}
                    rx={dmgVal === 0 && unkVal === 0 ? 3 : 0}
                    fill="url(#whu-pat-nodamage)"
                    stroke="#047857"
                    strokeWidth="1.1"
                  />
                )}

                {unkVal > 0 && unkH > 0.5 && (
                  <rect
                    x={bx}
                    y={unkY}
                    width={barW}
                    height={unkH}
                    rx={3}
                    fill="url(#whu-pat-unknown)"
                    stroke="#475569"
                    strokeWidth="1.1"
                  />
                )}

                {/* Label angka total selalu identik dengan kolom Total Strike tabel */}
                <text
                  x={slotCenterX}
                  y={Math.max(plotTop + 10, topY - 5)}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="800"
                  fill="#0f172a"
                  fontFamily="Arial, Helvetica, sans-serif"
                >
                  {totalVal}
                </text>

                <text
                  x={slotCenterX}
                  y={plotBottom + 16}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="700"
                  fill="#0f172a"
                  fontFamily="Arial, Helvetica, sans-serif"
                >
                  {r.shortMonth}
                </text>
              </g>
            );
          }

          if (metric === 'multi') {
            const subBars = [
              { val: r.totalStrike, fill: 'url(#whu-pat-damage)', stroke: '#881337' },
              { val: r.totalOccurrence, fill: 'url(#whu-pat-nodamage)', stroke: '#92400e' },
              { val: r.totalPatroli, fill: 'url(#whu-pat-patrol)', stroke: '#075985' }
            ];
            const gap = 3;
            const totalW = subBars.length * barW + (subBars.length - 1) * gap;
            const startX = slotCenterX - totalW / 2;

            return (
              <g key={`bar-${r.monthIndex}`}>
                {subBars.map((sb, sIdx) => {
                  const bh = (sb.val / max) * plotH;
                  const bx = startX + sIdx * (barW + gap);
                  const by = plotBottom - bh;
                  return (
                    <g key={`sub-${sIdx}`}>
                      {sb.val > 0 && (
                        <rect
                          x={bx}
                          y={by}
                          width={barW}
                          height={Math.max(1, bh)}
                          rx="2"
                          fill={sb.fill}
                          stroke={sb.stroke}
                          strokeWidth="1"
                        />
                      )}
                      <text
                        x={bx + barW / 2}
                        y={Math.max(plotTop + 10, by - 4)}
                        textAnchor="middle"
                        fontSize="8.8"
                        fontWeight="800"
                        fill="#0f172a"
                        fontFamily="Arial, Helvetica, sans-serif"
                      >
                        {sb.val}
                      </text>
                    </g>
                  );
                })}
                <text
                  x={slotCenterX}
                  y={plotBottom + 16}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="700"
                  fill="#0f172a"
                  fontFamily="Arial, Helvetica, sans-serif"
                >
                  {r.shortMonth}
                </text>
              </g>
            );
          }

          // Single-series metrics: occurrences, patrols, satwa
          const val =
            metric === 'occurrences'
              ? r.totalOccurrence
              : metric === 'patrols'
              ? r.totalPatroli
              : r.totalSatwa;
          const fill =
            metric === 'occurrences'
              ? 'url(#whu-pat-patrol)'
              : metric === 'patrols'
              ? 'url(#whu-pat-indigo)'
              : 'url(#whu-pat-emerald)';
          const stroke =
            metric === 'occurrences' ? '#075985' : metric === 'patrols' ? '#312e81' : '#065f46';

          const bh = (val / max) * plotH;
          const bx = slotCenterX - barW / 2;
          const by = plotBottom - bh;

          return (
            <g key={`bar-${r.monthIndex}`}>
              {val > 0 && (
                <rect
                  x={bx}
                  y={by}
                  width={barW}
                  height={Math.max(1, bh)}
                  rx="3"
                  fill={fill}
                  stroke={stroke}
                  strokeWidth="1.1"
                />
              )}
              <text
                x={slotCenterX}
                y={Math.max(plotTop + 10, by - 5)}
                textAnchor="middle"
                fontSize="10.5"
                fontWeight="800"
                fill="#0f172a"
                fontFamily="Arial, Helvetica, sans-serif"
              >
                {formatLocaleNumber(val, activeLang)}
              </text>
              <text
                x={slotCenterX}
                y={plotBottom + 16}
                textAnchor="middle"
                fontSize="11"
                fontWeight="700"
                fill="#0f172a"
                fontFamily="Arial, Helvetica, sans-serif"
              >
                {r.shortMonth}
              </text>
            </g>
          );
        })}

        {/* Banner informasi jelas saat 12 bulan kosong seluruhnya (uji tanpa data) */}
        {!anyPopulated && (
          <g>
            <rect
              x={plotLeft + plotW / 2 - 210}
              y={plotTop + plotH / 2 - 18}
              width="420"
              height="32"
              rx="6"
              fill="#f8fafc"
              stroke="#94a3b8"
              strokeWidth="1"
            />
            <text
              x={plotLeft + plotW / 2}
              y={plotTop + plotH / 2 + 2}
              textAnchor="middle"
              fontSize="11.5"
              fontWeight="700"
              fill="#334155"
              fontFamily="Arial, Helvetica, sans-serif"
            >
              {tr('charts.staticNoDataYear', { year: yearLabel })}
            </text>
          </g>
        )}

        {/* Pita Legenda Terisolasi di Bawah — Tidak Pernah Menimpa Garis Bawah Kotak Grafik */}
        <line
          x1="16"
          y1={legendItems.length >= 4 ? 255 : 262}
          x2={W - 16}
          y2={legendItems.length >= 4 ? 255 : 262}
          stroke="#e2e8f0"
          strokeWidth="1"
        />
        <g transform={`translate(20, ${legendItems.length >= 4 ? 263 : 274})`}>
          {legendItems.map((item, i) => {
            const isGrid = legendItems.length >= 4;
            const col = isGrid ? i % 2 : i;
            const row = isGrid ? Math.floor(i / 2) : 0;
            const xOff = isGrid ? col * 370 : i * (legendItems.length <= 2 ? 290 : 300);
            const yOff = row * 18;
            return (
              <g key={`leg-${i}`} transform={`translate(${xOff}, ${yOff})`}>
                <rect
                  x="0"
                  y="0"
                  width="18"
                  height="13"
                  rx="2.5"
                  fill={item.fill}
                  stroke={item.stroke}
                  strokeWidth="1.1"
                />
                <text
                  x="25"
                  y="10.5"
                  fontSize="11"
                  fontWeight="700"
                  fill="#1e293b"
                  fontFamily="Arial, Helvetica, sans-serif"
                >
                  {item.label}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
};

interface PrintStaticComparisonChartProps {
  title: string;
  selectedYear: string;
  metric: 'strikes' | 'occurrences' | 'birds';
  rows: StaticComparisonBarRow[];
  lang?: AppLanguage;
}

export const PrintStaticComparisonChart: React.FC<PrintStaticComparisonChartProps> = ({
  title,
  selectedYear,
  metric,
  rows,
  lang
}) => {
  const i18nCtx = useOptionalI18n();
  const activeLang = lang ?? i18nCtx?.lang ?? DEFAULT_LANGUAGE;
  const tr = (k: string, params?: Record<string, string | number>) => translateStatic(activeLang, k, params);

  const W = 980;
  const H = 306;
  const plotLeft = 64;
  const plotRight = 958;
  const plotTop = 56;
  const plotBottom = 224;
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;

  const seriesMeta =
    metric === 'strikes'
      ? [
          { key: 'strikes2025' as const, label: tr('population.seriesStrike2025'), fill: 'url(#cmp-pat-25)', stroke: '#475569' },
          { key: 'strikes2026' as const, label: tr('population.seriesStrike2026'), fill: 'url(#cmp-pat-26)', stroke: '#075985' },
          { key: 'manualStrike' as const, label: tr('population.seriesManualYear', { year: selectedYear }), fill: 'url(#cmp-pat-man)', stroke: '#92400e' },
          { key: 'strikes2027' as const, label: tr('population.seriesTarget2027'), fill: 'url(#cmp-pat-27)', stroke: '#5b21b6' }
        ]
      : metric === 'occurrences'
      ? [
          { key: 'occurrences2025' as const, label: tr('population.seriesOcc2025'), fill: 'url(#cmp-pat-25)', stroke: '#475569' },
          { key: 'occurrences2026' as const, label: tr('population.seriesOcc2026'), fill: 'url(#cmp-pat-26)', stroke: '#075985' },
          { key: 'manualOccurrence' as const, label: tr('population.seriesManualYear', { year: selectedYear }), fill: 'url(#cmp-pat-man)', stroke: '#92400e' },
          { key: 'occurrences2027' as const, label: tr('population.seriesTarget2027'), fill: 'url(#cmp-pat-27)', stroke: '#5b21b6' }
        ]
      : [
          { key: 'birds2025' as const, label: tr('population.seriesBirds2025'), fill: 'url(#cmp-pat-25)', stroke: '#475569' },
          { key: 'birds2026' as const, label: tr('population.seriesBirds2026'), fill: 'url(#cmp-pat-26)', stroke: '#065f46' },
          { key: 'manualSatwa' as const, label: tr('population.seriesManualYear', { year: selectedYear }), fill: 'url(#cmp-pat-man)', stroke: '#92400e' },
          { key: 'birds2027' as const, label: tr('population.seriesTarget2027'), fill: 'url(#cmp-pat-27)', stroke: '#5b21b6' }
        ];

  const allVals = rows.flatMap((r) => seriesMeta.map((s) => Number(r[s.key] || 0)));
  const { max, ticks } = computeNiceChartAxisMax(allVals);
  const groupW = plotW / Math.max(1, rows.length);

  return (
    <div
      className="print-static-chart-wrapper w-full bg-white rounded-xl border border-slate-300 p-2"
      data-chart-ready="true"
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        xmlns="http://www.w3.org/2000/svg"
        className="print-static-chart-svg block w-full h-auto"
        role="img"
        aria-label={title}
        style={{ printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' }}
      >
        <defs>
          <pattern id="cmp-pat-25" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="#94a3b8" />
            <line x1="0" y1="0" x2="0" y2="6" stroke="#ffffff" strokeWidth="1.6" />
          </pattern>
          <pattern id="cmp-pat-26" width="6" height="6" patternUnits="userSpaceOnUse">
            <rect width="6" height="6" fill="#0284c7" />
          </pattern>
          <pattern id="cmp-pat-man" width="7" height="7" patternUnits="userSpaceOnUse">
            <rect width="7" height="7" fill="#f59e0b" />
            <circle cx="3.5" cy="3.5" r="1.2" fill="#78350f" />
          </pattern>
          <pattern id="cmp-pat-27" width="6" height="6" patternUnits="userSpaceOnUse">
            <rect width="6" height="6" fill="#7c3aed" />
            <line x1="0" y1="3" x2="6" y2="3" stroke="#ddd6fe" strokeWidth="1.2" />
          </pattern>
        </defs>

        <rect x="0" y="0" width={W} height={H} fill="#ffffff" />
        <text x="18" y="24" fontSize="14" fontWeight="700" fill="#0f172a" fontFamily="Arial, Helvetica, sans-serif">
          {title}
        </text>
        <text x={plotRight} y="24" textAnchor="end" fontSize="11" fontWeight="700" fill="#0369a1" fontFamily="Arial, Helvetica, sans-serif">
          {metric === 'birds' ? tr('charts.staticUnitEkor') : tr('charts.staticUnitKejadian')}
        </text>

        {ticks.map((t) => {
          const yPos = plotBottom - (t / max) * plotH;
          return (
            <g key={t}>
              <line
                x1={plotLeft}
                y1={yPos}
                x2={plotRight}
                y2={yPos}
                stroke={t === 0 ? '#475569' : '#cbd5e1'}
                strokeWidth={t === 0 ? 1.5 : 1}
                strokeDasharray={t === 0 ? undefined : '4 3'}
              />
              <text x={plotLeft - 8} y={yPos + 4} textAnchor="end" fontSize="10.5" fontWeight="600" fill="#334155">
                {formatLocaleNumber(t, activeLang)}
              </text>
            </g>
          );
        })}

        {rows.map((r, rIdx) => {
          const centerX = plotLeft + rIdx * groupW + groupW / 2;
          const barW = 12;
          const gap = 2;
          const startX = centerX - (seriesMeta.length * barW + (seriesMeta.length - 1) * gap) / 2;

          return (
            <g key={r.monthIndex}>
              {seriesMeta.map((s, sIdx) => {
                const v = Number(r[s.key] || 0);
                const bh = (v / max) * plotH;
                const bx = startX + sIdx * (barW + gap);
                const by = plotBottom - bh;
                return (
                  <g key={s.key}>
                    {v > 0 && (
                      <rect x={bx} y={by} width={barW} height={Math.max(1, bh)} fill={s.fill} stroke={s.stroke} strokeWidth="0.8" />
                    )}
                    {v > 0 && metric !== 'birds' && (
                      <text x={bx + barW / 2} y={Math.max(plotTop + 9, by - 3)} textAnchor="middle" fontSize="8" fontWeight="700" fill="#0f172a">
                        {v}
                      </text>
                    )}
                  </g>
                );
              })}
              <text x={centerX} y={plotBottom + 16} textAnchor="middle" fontSize="11" fontWeight="700" fill="#0f172a">
                {r.monthShort}
              </text>
            </g>
          );
        })}

        <line x1="16" y1="256" x2={W - 16} y2="256" stroke="#e2e8f0" strokeWidth="1" />
        <g transform="translate(24, 268)">
          {seriesMeta.map((s, idx) => (
            <g key={s.key} transform={`translate(${idx * 225}, 0)`}>
              <rect x="0" y="0" width="16" height="12" rx="2" fill={s.fill} stroke={s.stroke} strokeWidth="1" />
              <text x="22" y="10" fontSize="11" fontWeight="700" fill="#1e293b">
                {s.label}
              </text>
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
};

interface PrintStaticSpeciesChartProps {
  title: string;
  species: StaticSpeciesBarRow[];
  lang?: AppLanguage;
}

export const PrintStaticSpeciesChart: React.FC<PrintStaticSpeciesChartProps> = ({ title, species, lang }) => {
  const i18nCtx = useOptionalI18n();
  const activeLang = lang ?? i18nCtx?.lang ?? DEFAULT_LANGUAGE;
  const tr = (k: string, params?: Record<string, string | number>) => translateStatic(activeLang, k, params);

  const list = species.slice(0, 10);
  const W = 980;
  const rowH = 26;
  const plotLeft = 220;
  const plotRight = 930;
  const plotTop = 52;
  const plotBottom = plotTop + list.length * rowH;
  const H = plotBottom + 56;
  const plotW = plotRight - plotLeft;

  const maxPop = Math.max(1, ...list.flatMap((s) => [s.populasi2025, s.populasi2026, s.populasi2027]));

  return (
    <div
      className="print-static-chart-wrapper w-full bg-white rounded-xl border border-slate-300 p-2"
      data-chart-ready="true"
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        xmlns="http://www.w3.org/2000/svg"
        className="print-static-chart-svg block w-full h-auto"
        role="img"
        aria-label={title}
        style={{ printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' }}
      >
        <defs>
          <pattern id="sp-pat-25" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="#94a3b8" />
            <line x1="0" y1="0" x2="0" y2="6" stroke="#ffffff" strokeWidth="1.5" />
          </pattern>
        </defs>
        <rect x="0" y="0" width={W} height={H} fill="#ffffff" />
        <text x="18" y="24" fontSize="14" fontWeight="700" fill="#0f172a">
          {title}
        </text>
        <text x={plotRight} y="24" textAnchor="end" fontSize="11" fontWeight="700" fill="#059669">
          {tr('charts.staticUnitTop10')}
        </text>

        {list.map((sp, idx) => {
          const ry = plotTop + idx * rowH;
          const w25 = (sp.populasi2025 / maxPop) * plotW;
          const w26 = (sp.populasi2026 / maxPop) * plotW;
          return (
            <g key={sp.name}>
              {idx % 2 === 0 && <rect x="14" y={ry} width={W - 28} height={rowH} fill="#f8fafc" />}
              <text x={plotLeft - 10} y={ry + 17} textAnchor="end" fontSize="10.5" fontWeight="700" fill="#0f172a">
                {sp.name}
              </text>
              <rect x={plotLeft} y={ry + 4} width={Math.max(1, w25)} height="8" fill="url(#sp-pat-25)" stroke="#475569" strokeWidth="0.7" />
              <rect x={plotLeft} y={ry + 14} width={Math.max(1, w26)} height="9" fill="#059669" stroke="#064e3b" strokeWidth="0.7" />
              <text x={plotLeft + Math.max(w25, w26) + 8} y={ry + 17} fontSize="10" fontWeight="700" fill="#0f172a">
                {formatLocaleNumber(sp.populasi2025, activeLang)} / {formatLocaleNumber(sp.populasi2026, activeLang)}
              </text>
            </g>
          );
        })}

        <line x1="16" y1={plotBottom + 12} x2={W - 16} y2={plotBottom + 12} stroke="#e2e8f0" strokeWidth="1" />
        <g transform={`translate(24, ${plotBottom + 24})`}>
          <rect x="0" y="0" width="16" height="12" fill="url(#sp-pat-25)" stroke="#475569" strokeWidth="0.9" />
          <text x="22" y="10" fontSize="11" fontWeight="700" fill="#1e293b">
            {tr('charts.staticPop25Legend')}
          </text>
          <rect x="260" y="0" width="16" height="12" fill="#059669" stroke="#064e3b" strokeWidth="0.9" />
          <text x="282" y="10" fontSize="11" fontWeight="700" fill="#1e293b">
            {tr('charts.staticPop26Legend')}
          </text>
        </g>
      </svg>
    </div>
  );
};
