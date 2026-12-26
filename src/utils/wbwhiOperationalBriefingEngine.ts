/**
 * WBWHI Phase 8 — Operational Intelligence, Shift Decision Briefing & Field Form Weather Mapper
 *
 * Design Guarantees:
 * - Zero fabricated meteorological readings: actual METAR WIII is kept distinct from Open-Meteo model & TAF/BMKG forecasts.
 * - Zero opaque or invented risk scores: Zone patrol priorities derive transparently from
 *   verified Phase 4 24h/7d WOR/WHR/WSR evidence and meteorological outlook WIII.
 * - Deterministic mapping from METAR / Open-Meteo observations to existing WHU form fields (Cuaca & Suhu).
 */

import { Cuaca } from '../types';
import {
  OperationalChecklistItem,
  OperationalForecastOutlook12h,
  OperationalZoneFocusItem,
  OperationalZoneFocusTier,
  WbwhiOperationalBriefingResponse,
  WbwhiWeatherSummaryResponse,
  WeatherForecastRecord,
  WeatherObservationRecord,
  WildlifeEventRecord,
  WildlifeTimeOfDayBucket
} from '../types/wbwhi';
import { formatAirportTime } from './weatherCalculations';
import { computeWbwhiAnalyticsSummary } from './wbwhiAnalyticsEngine';

const WHMP_ZONE_LABELS: Record<number, string> = {
  1: 'Zona 1 (Runway Selatan 07R/25L & Strip)',
  2: 'Zona 2 (Runway Tengah 07L/25R & Apron)',
  3: 'Zona 3 (Runway Utara 06/24 & Approach)',
  4: 'Zona 4 (Perimeter Barat & Drainase)',
  5: 'Zona 5 (Lahan Basah, Rawa & Perimeter Timur)',
  6: 'Zona 6 (Kawasan Luar / 8–13 km Radius)'
};

export interface FormWeatherSuggestion {
  cuaca: Cuaca;
  suhu: string;
  visibilityText: string;
  arahAngin: string;
  variasiArahAngin: string;
  kecepatanAngin: string;
  awan: string;
  fenomenaCuaca: string;
  jamMetar: string;
  runwayConditionHint: string;
  sourceLabel: string;
  dataType: 'ACTUAL_OBSERVATION' | 'MODEL_OBSERVATION';
  observationTimestampWib: string;
  windSummary: string;
  rawMetar: string | null;
}

/**
 * Deterministically maps a real WBWHI WeatherObservationRecord into WHU form fields (Cuaca, Suhu, Visibility, Wind, Cloud, METAR time).
 * Returns null if observation is missing so callers never fabricate defaults.
 */
export function mapWeatherObservationToFormFields(
  obs: WeatherObservationRecord | null | undefined
): FormWeatherSuggestion | null {
  if (!obs) return null;

  const wx = (obs.weatherPhenomena || '').toUpperCase();
  const rain = obs.rainfallMm;
  const vis = obs.visibilityM;
  const oktas = obs.cloudCoverageOktas;
  const raw = (obs.rawReport || '').toUpperCase();

  let cuaca: Cuaca = 'Cerah';
  if (obs.thunderstorm || (rain !== null && rain >= 5) || wx.includes('+RA') || wx.includes('TS')) {
    cuaca = 'Hujan Lebat';
  } else if ((rain !== null && rain >= 0.2) || wx.includes('RA') || wx.includes('DZ') || wx.includes('SH')) {
    cuaca = 'Hujan Ringan';
  } else if ((vis !== null && vis < 3000) || wx.includes('FG') || wx.includes('BR') || wx.includes('HZ')) {
    cuaca = 'Berkabut';
  } else if (
    (oktas !== null && oktas >= 4) ||
    (obs.cloudCoveragePct !== null && obs.cloudCoveragePct >= 45) ||
    wx.includes('SCT') ||
    wx.includes('BKN') ||
    wx.includes('OVC')
  ) {
    cuaca = 'Berawan';
  }

  const suhu =
    obs.temperatureC !== null && Number.isFinite(obs.temperatureC)
      ? `${Math.round(obs.temperatureC)}°C`
      : '';

  let visibilityText = '';
  if (vis !== null && Number.isFinite(vis)) {
    visibilityText = vis >= 10000 ? '> 10 km' : vis >= 1000 ? `${(vis / 1000).toFixed(1)} km (${Math.round(vis)} m)` : `${Math.round(vis)} m`;
  }

  // Extract wind direction, variable wind sector (e.g. 240V300 or VRB), speed & clouds from observation/rawReport
  let arahAngin = '';
  if (raw.includes('VRB')) {
    arahAngin = 'VRB (Variabel)';
  } else if (obs.windSpeedKt === 0) {
    arahAngin = 'CALM (000°)';
  } else if (obs.windDirectionDeg !== null && Number.isFinite(obs.windDirectionDeg)) {
    arahAngin = `${String(Math.round(obs.windDirectionDeg)).padStart(3, '0')}°${obs.windDirectionCardinal ? ` (${obs.windDirectionCardinal})` : ''}`;
  } else if (obs.windDirectionCardinal) {
    arahAngin = obs.windDirectionCardinal;
  }

  const varMatch = raw.match(/\b(\d{3}V\d{3})\b/);
  const variasiArahAngin = varMatch ? varMatch[1] : raw.includes('VRB') ? 'VRB' : 'Tidak ada';

  const kecepatanAngin =
    obs.windSpeedKt !== null && Number.isFinite(obs.windSpeedKt)
      ? `${Math.round(obs.windSpeedKt)} kt${obs.windGustKt ? ` (gust ${Math.round(obs.windGustKt)} kt)` : ''}`
      : '';

  const cloudMatches = raw.match(/\b(FEW|SCT|BKN|OVC|VV)\d{3}(?:CB|TCU)?\b/g);
  const awan = cloudMatches && cloudMatches.length > 0
    ? cloudMatches.join(', ')
    : raw.includes('CAVOK')
    ? 'CAVOK (Tidak ada awan signifikan < 5000 ft)'
    : raw.includes('NSC') || raw.includes('NCD')
    ? 'NSC (No Significant Cloud)'
    : oktas !== null && Number.isFinite(oktas)
    ? `${oktas}/8 okta`
    : '';

  const fenomenaCuaca = (obs.weatherPhenomena || '').trim() || obs.weatherDescription || 'Nihil';

  const timeMatch = (obs.observationTimestampWib || '').match(/(\d{1,2}:\d{2})/);
  const jamMetar = timeMatch ? `${timeMatch[1]} WIB` : (obs.observationTimestampWib || '');

  const runwayConditionHint =
    obs.thunderstorm || (rain !== null && rain >= 0.5)
      ? 'Basah / Waspada Genangan Strip'
      : 'Kering';

  const windSummary =
    obs.windSpeedKt !== null
      ? `${obs.windDirectionCardinal || '--'} (${obs.windDirectionDeg ?? '--'}°) ${Math.round(obs.windSpeedKt)} kt${
          obs.windGustKt ? ` gust ${Math.round(obs.windGustKt)} kt` : ''
        }`
      : 'Angin tidak tersedia';

  return {
    cuaca,
    suhu,
    visibilityText,
    arahAngin,
    variasiArahAngin,
    kecepatanAngin,
    awan,
    fenomenaCuaca,
    jamMetar,
    runwayConditionHint,
    sourceLabel: obs.source === 'METAR_WIII' ? 'METAR WIII (Aktual)' : 'Open-Meteo (Model Suplemen)',
    dataType: obs.dataType,
    observationTimestampWib: obs.observationTimestampWib,
    windSummary,
    rawMetar: obs.rawReport || null
  };
}

function summarize12hForecastOutlook(
  forecasts: WeatherForecastRecord[],
  nowMs: number
): OperationalForecastOutlook12h {
  const cutoffMs = nowMs + 12 * 60 * 60 * 1000;
  const upcoming = forecasts.filter((fc) => {
    const startMs = Date.parse(fc.validFromUtc);
    const endMs = Date.parse(fc.validToUtc || fc.validFromUtc);
    if (!Number.isFinite(startMs)) return false;
    return endMs >= nowMs - 30 * 60 * 1000 && startMs <= cutoffMs;
  });

  if (upcoming.length === 0) {
    return {
      forecastSamples: 0,
      sourceLabels: [],
      hasThunderstormRisk: false,
      maxRainfallMm: null,
      maxPrecipProbabilityPct: null,
      maxWindSpeedKt: null,
      maxWindGustKt: null,
      minVisibilityM: null,
      summaryText: 'Belum ada data prakiraan 12 jam mendatang (TAF / BMKG / Open-Meteo) yang aktif.'
    };
  }

  const sources = Array.from(new Set(upcoming.map((f) => f.sourceName)));
  const hasThunderstormRisk = upcoming.some((f) => f.thunderstorm);

  const rainVals = upcoming.map((f) => f.rainfallMm).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const probVals = upcoming
    .map((f) => f.precipitationProbabilityPct)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const windVals = upcoming.map((f) => f.windSpeedKt).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const gustVals = upcoming.map((f) => f.windGustKt).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const visVals = upcoming.map((f) => f.visibilityM).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

  const maxRainfallMm = rainVals.length > 0 ? Math.round(Math.max(...rainVals) * 10) / 10 : null;
  const maxPrecipProbabilityPct = probVals.length > 0 ? Math.round(Math.max(...probVals)) : null;
  const maxWindSpeedKt = windVals.length > 0 ? Math.round(Math.max(...windVals) * 10) / 10 : null;
  const maxWindGustKt = gustVals.length > 0 ? Math.round(Math.max(...gustVals) * 10) / 10 : null;
  const minVisibilityM = visVals.length > 0 ? Math.round(Math.min(...visVals)) : null;

  const parts: string[] = [];
  if (hasThunderstormRisk) parts.push('potensi badai petir (TS)');
  if (maxRainfallMm !== null && maxRainfallMm > 0) parts.push(`hujan maks ${maxRainfallMm} mm`);
  if (maxPrecipProbabilityPct !== null && maxPrecipProbabilityPct >= 40) parts.push(`peluang presipitasi ${maxPrecipProbabilityPct}%`);
  if (maxWindSpeedKt !== null) parts.push(`angin puncak ${maxWindSpeedKt} kt${maxWindGustKt ? ` (gust ${maxWindGustKt} kt)` : ''}`);
  if (minVisibilityM !== null && minVisibilityM < 6000) parts.push(`visibilitas min ${minVisibilityM} m`);

  const summaryText =
    parts.length > 0
      ? `Proyeksi 12 jam ke depan (${upcoming.length} segmen TAF/BMKG/Model): ${parts.join(', ')}.`
      : `Proyeksi 12 jam ke depan (${upcoming.length} segmen prakiraan) tidak menunjukkan cuaca ekstrem signifikan.`;

  return {
    forecastSamples: upcoming.length,
    sourceLabels: sources,
    hasThunderstormRisk,
    maxRainfallMm,
    maxPrecipProbabilityPct,
    maxWindSpeedKt,
    maxWindGustKt,
    minVisibilityM,
    summaryText
  };
}

function computeWibTimeContext(nowMs: number): {
  timeBucketWib: WildlifeTimeOfDayBucket;
  isCrepuscularWib: boolean;
} {
  const wib = new Date(nowMs + 7 * 3600 * 1000);
  const hourWib = wib.getUTCHours();
  const minWib = wib.getUTCMinutes();
  const dec = hourWib + minWib / 60;

  let timeBucketWib: WildlifeTimeOfDayBucket = 'MALAM';
  if (hourWib >= 4 && hourWib <= 5) {
    timeBucketWib = 'SUBUH';
  } else if (hourWib >= 6 && hourWib <= 10) {
    timeBucketWib = 'PAGI';
  } else if (hourWib >= 11 && hourWib <= 14) {
    timeBucketWib = 'SIANG';
  } else if (hourWib >= 15 && (hourWib < 18 || (hourWib === 18 && minWib < 30))) {
    timeBucketWib = 'SORE';
  }

  const isCrepuscularWib = (dec >= 5.5 && dec <= 7.5) || (dec >= 17.5 && dec <= 18.75);
  return { timeBucketWib, isCrepuscularWib };
}

export function formatShiftBriefingWhatsApp(
  briefing: Omit<WbwhiOperationalBriefingResponse, 'whatsAppBriefingText'>,
  dutyLabel?: string
): string {
  const obs = briefing.actualMetar || briefing.supplementaryModel;
  const obsLine = obs
    ? `${obs.source === 'METAR_WIII' ? 'METAR WIII' : 'Open-Meteo'}: ${obs.weatherDescription}, Suhu ${
        obs.temperatureC ?? '--'
      }°C, Angin ${obs.windDirectionCardinal} ${obs.windSpeedKt ?? '--'} kt${
        obs.windGustKt ? ` (G${obs.windGustKt})` : ''
      }, Vis ${obs.visibilityM ?? '--'} m (${obs.observationTimestampWib})`
    : 'Observasi meteorologi terkini belum tersedia.';

  const highZones = briefing.zoneFocusList
    .filter((z) => z.focusTier !== 'RUTIN')
    .slice(0, 4)
    .map(
      (z) =>
        `• Zona ${z.zoneId} (${z.focusTier === 'PRIORITAS_TINGGI' ? 'Prioritas Tinggi' : 'Pantauan Aktif'}): ${z.evidenceReasons.join('; ')}`
    )
    .join('\n');

  const topActions = briefing.mitigationChecklist
    .slice(0, 5)
    .map((item, i) => `${i + 1}. [${item.sourceRef}] ${item.actionText}`)
    .join('\n');

  return `*BRIEFING OPERASIONAL SHIFT — WHU CGK (WIII)*
*PT Angkasa Pura Indonesia · Wildlife Hazard Intelligence*
${dutyLabel ? `• Jadwal Dinas Aktif: ${dutyLabel}\n` : ''}• Waktu Briefing: ${briefing.generatedAtWib}

*Kondisi Cuaca & Prakiraan WIII*
• ${obsLine}
• ${briefing.forecastOutlook12h.summaryText}

*Aktivitas Satwa 24 Jam & 7 Hari Terakhir*
• Total 24 Jam: ${briefing.wildlifeActivitySummary.eventsLast24h} event (${briefing.wildlifeActivitySummary.individualsLast24h} ekor), Strike 7 Hari: ${briefing.wildlifeActivitySummary.strikesLast7d}

*Fokus Pengawasan Zona Berbasis Bukti*
${highZones || '• Seluruh Zona 1–6 berada dalam pemantauan patroli rutin.'}

*Checklist Mitigasi Shift*
${topActions}

_Catatan: Rekomendasi operasional disusun dari observasi meteorologi WIII & rekaman WOR/WHR/WSR tanpa data sintetik._`;
}

export function computeWbwhiOperationalBriefing(params: {
  weatherSummary: WbwhiWeatherSummaryResponse;
  observations: WeatherObservationRecord[];
  forecasts: WeatherForecastRecord[];
  events: WildlifeEventRecord[];
  dutyLabel?: string;
  nowMs?: number;
}): WbwhiOperationalBriefingResponse {
  const nowMs = params.nowMs ?? Date.now();
  const generatedAtUtc = new Date(nowMs).toISOString();
  const generatedAtWib = `${formatAirportTime(generatedAtUtc, 'Asia/Jakarta', { showDate: true })} WIB`;

  const nonDraftEvents = params.events.filter((e) => !e.isDraft);
  const cutoff24h = nowMs - 24 * 60 * 60 * 1000;
  const cutoff7d = nowMs - 7 * 24 * 60 * 60 * 1000;

  const events24h = nonDraftEvents.filter((e) => {
    const t = Date.parse(e.eventTimestampUtc);
    return Number.isFinite(t) && t >= cutoff24h && t <= nowMs + 60_000;
  });

  const events7d = nonDraftEvents.filter((e) => {
    const t = Date.parse(e.eventTimestampUtc);
    return Number.isFinite(t) && t >= cutoff7d && t <= nowMs + 60_000;
  });

  const eventsLast24h = events24h.length;
  const individualsLast24h = events24h.reduce((acc, e) => acc + e.count, 0);
  const strikesLast24h = events24h.filter((e) => e.sourceReportType === 'WSR').length;
  const strikesLast7d = events7d.filter((e) => e.sourceReportType === 'WSR').length;
  const { timeBucketWib, isCrepuscularWib } = computeWibTimeContext(nowMs);

  // Reuse Phase 7 analytics for accurate Runway crosswind/headwind exposure table
  const analytics = computeWbwhiAnalyticsSummary({
    observations: params.observations,
    events: nonDraftEvents,
    days: 7,
    isStale: params.weatherSummary.isStale,
    staleReason: params.weatherSummary.staleReason,
    nowMs
  });

  const forecastOutlook12h = summarize12hForecastOutlook(params.forecasts, nowMs);

  // Evidence-based Zona 1..6 focus ranking (zero fabricated scores)
  const zoneFocusList: OperationalZoneFocusItem[] = [1, 2, 3, 4, 5, 6].map((zoneId) => {
    const z24 = events24h.filter((e) => e.zoneId === zoneId);
    const z7 = events7d.filter((e) => e.zoneId === zoneId);
    const zoneIndividuals24h = z24.reduce((acc, e) => acc + e.count, 0);
    const zoneStrikes7d = z7.filter((e) => e.sourceReportType === 'WSR').length;
    const hazards24h = z24.filter((e) => e.sourceReportType === 'WHR' || e.sourceReportType === 'WSR').length;

    const speciesTotals = new Map<string, number>();
    for (const ev of z7) {
      speciesTotals.set(ev.speciesCanonical, (speciesTotals.get(ev.speciesCanonical) || 0) + ev.count);
    }
    const dominantSpecies7d =
      [...speciesTotals.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;

    const reasons: string[] = [];
    if (zoneStrikes7d > 0) {
      reasons.push(`${zoneStrikes7d} strike 7 hari`);
    }
    if (hazards24h > 0) {
      reasons.push(`${hazards24h} hazard/strike 24 jam`);
    }
    if (z24.length > 0) {
      reasons.push(`${z24.length} event / ${zoneIndividuals24h} ekor 24 jam`);
    } else if (z7.length > 0) {
      reasons.push(`${z7.length} event 7 hari`);
    }
    if (reasons.length === 0) {
      reasons.push('Tidak ada lonjakan aktivitas satwa 24 jam');
    }

    let focusTier: OperationalZoneFocusTier = 'RUTIN';
    if (zoneStrikes7d > 0 || hazards24h > 0 || zoneIndividuals24h >= 15) {
      focusTier = 'PRIORITAS_TINGGI';
    } else if (z24.length > 0 || z7.length >= 3) {
      focusTier = 'PEMANTAUAN_AKTIF';
    }

    return {
      zoneId,
      zoneLabel: WHMP_ZONE_LABELS[zoneId] || `Zona ${zoneId}`,
      focusTier,
      eventsLast24h: z24.length,
      individualsLast24h: zoneIndividuals24h,
      eventsLast7d: z7.length,
      strikesLast7d: zoneStrikes7d,
      dominantSpecies7d,
      evidenceReasons: reasons
    };
  });

  const tierWeight: Record<OperationalZoneFocusTier, number> = {
    PRIORITAS_TINGGI: 0,
    PEMANTAUAN_AKTIF: 1,
    RUTIN: 2
  };
  zoneFocusList.sort((a, b) => {
    const tw = tierWeight[a.focusTier] - tierWeight[b.focusTier];
    if (tw !== 0) return tw;
    if (b.strikesLast7d !== a.strikesLast7d) return b.strikesLast7d - a.strikesLast7d;
    if (b.individualsLast24h !== a.individualsLast24h) return b.individualsLast24h - a.individualsLast24h;
    return a.zoneId - b.zoneId;
  });

  // Deduplicated shift mitigation checklist grounded in field reports & meteorological forecast
  const checklist: OperationalChecklistItem[] = [];
  const seenAction = new Set<string>();

  const pushAction = (item: OperationalChecklistItem) => {
    const norm = item.actionText.trim().toLowerCase();
    if (!norm || seenAction.has(norm)) return;
    seenAction.add(norm);
    checklist.push(item);
  };

  const priorityZones = zoneFocusList.filter((z) => z.focusTier === 'PRIORITAS_TINGGI');
  if (priorityZones.length > 0) {
    const zoneNums = priorityZones.map((z) => z.zoneId);
    pushAction({
      id: 'CHK_ZONE_PRIORITY',
      category: 'PATROLI_ZONA',
      priority: 'TINGGI',
      actionText: `Lakukan patroli fokus & sweeping visual intensif di Zona ${zoneNums.join(', ')} berdasarkan temuan WOR/WHR/WSR terbaru.`,
      sourceRef: 'Rekaman WOR/WHR/WSR',
      targetZones: zoneNums,
      targetRunways: ['07R/25L', '07L/25R', '06/24']
    });
  }

  if (strikesLast7d > 0) {
    pushAction({
      id: 'CHK_STRIKE_FOLLOWUP',
      category: 'KOORDINASI_ATC',
      priority: 'TINGGI',
      actionText: 'Tingkatkan koordinasi dengan ATC Tower & AMC serta evaluasi titik temuan insiden WSR dalam 7 hari terakhir.',
      sourceRef: `WSR 7H (${strikesLast7d})`,
      targetZones: [1, 2, 3],
      targetRunways: ['07R/25L', '07L/25R', '06/24']
    });
  }

  if (forecastOutlook12h.hasThunderstormRisk || (forecastOutlook12h.maxPrecipProbabilityPct ?? 0) >= 65) {
    pushAction({
      id: 'CHK_FC_WEATHER',
      category: 'MONITORING_CUACA',
      priority: 'SEDANG',
      actionText: 'Siagakan inspeksi drainase dan pemantauan area rawan genangan menjelang prakiraan hujan/petir 12 jam ke depan.',
      sourceRef: 'Prakiraan TAF/BMKG',
      targetZones: [1, 2, 3, 4, 5],
      targetRunways: ['07R/25L', '07L/25R', '06/24']
    });
  }

  // Baseline SOP items grounded in WIII operations
  pushAction({
    id: 'CHK_SOP_1',
    category: 'PATROLI_ZONA',
    priority: 'RUTIN',
    actionText: 'Laksanakan patroli inspeksi rutin Zona 1–3 (Runway Strips, Taxiway, Approach) dan Zona 4–5 (Drainase & Rawa).',
    sourceRef: 'SOP WHMP Bab II',
    targetZones: [1, 2, 3, 4, 5],
    targetRunways: ['07R/25L', '07L/25R', '06/24']
  });
  pushAction({
    id: 'CHK_SOP_2',
    category: 'MONITORING_CUACA',
    priority: 'RUTIN',
    actionText: 'Pantau pembaruan METAR/TAF WIII setiap pergantian jam serta kondisi genangan air pasca hujan di strip rumput.',
    sourceRef: 'WBWHI WIII',
    targetZones: [1, 2, 3],
    targetRunways: ['07R/25L', '07L/25R', '06/24']
  });

  if (params.weatherSummary.isStale) {
    pushAction({
      id: 'CHK_STALE',
      category: 'MONITORING_CUACA',
      priority: 'SEDANG',
      actionText: 'Data observasi cuaca terbaru melewati ambang stale; lakukan Refresh Data Cuaca atau verifikasi visual lapangan & koordinasi BMKG Stasiun Meteorologi Soekarno-Hatta.',
      sourceRef: 'Kualitas Data',
      targetZones: [1, 2, 3],
      targetRunways: ['07R/25L', '07L/25R', '06/24']
    });
  }

  const baseResponse: Omit<WbwhiOperationalBriefingResponse, 'whatsAppBriefingText'> = {
    airportIcao: 'WIII',
    airportIata: 'CGK',
    generatedAtUtc,
    generatedAtWib,
    actualMetar: params.weatherSummary.latestActualMetar,
    supplementaryModel: params.weatherSummary.latestModelObservation,
    isWeatherStale: params.weatherSummary.isStale,
    staleReason: params.weatherSummary.staleReason,
    forecastOutlook12h,
    wildlifeActivitySummary: {
      eventsLast24h,
      individualsLast24h,
      strikesLast24h,
      strikesLast7d,
      timeBucketWib,
      isCrepuscularWib
    },
    runwayAdvisories: analytics.runwayExposure,
    zoneFocusList,
    mitigationChecklist: checklist
  };

  return {
    ...baseResponse,
    whatsAppBriefingText: formatShiftBriefingWhatsApp(baseResponse, params.dutyLabel)
  };
}
