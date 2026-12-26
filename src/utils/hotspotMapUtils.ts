import { OccurrenceReport, PatrolReport, WildlifeStrikeReport } from '../types';
import { KkopSurface } from '../types/kkop';
import {
  DEFAULT_AIRPORT_ARP,
  calculateHaversineDistanceKm,
  calculateBearingDegree,
  getCardinalDirectionIndonesian
} from './geoUtils';
import { getGridCellCoordinates } from './airsideGeoData';
import { findCoveringKkopSurfaces } from './kkopGeoUtils';

export type CoordinateSourceType = 'firebase-gps' | 'grid-estimate';

export type RadiusZoneCode =
  | 'CRITICAL_3KM'
  | 'KKOP_IHS_4KM'
  | 'AIRSIDE_5KM'
  | 'ICAO_13KM'
  | 'OUTSIDE_13KM';

export interface RadiusZoneClassification {
  code: RadiusZoneCode;
  label: string;
  shortLabel: string;
  color: string;
}

export interface HotspotKkopCoverageSummary {
  isInsideKkopSurface: boolean;
  isWithinKkop4KmIhs: boolean;
  surfaceNames: string[];
  runways: string[];
  strictestLimitLabel: string | null;
}

export interface EnrichedHotspotIncident {
  id: string;
  type: 'strike' | 'occurrence';
  reportNumber: string;
  createdAt: string;
  date: string;
  time: string;
  pleton: string;
  dinas: string;
  location: string;
  gridLocation: string;
  runwayTaxiway: string;
  species: string;
  count: number;
  condition: string;
  damage: string;
  coords: [number, number];
  hasExplicitFirebaseGps: boolean;
  coordinateSource: CoordinateSourceType;
  distanceFromArpKm: number;
  bearingDegree: number;
  cardinalDirection: string;
  radiusZone: RadiusZoneClassification;
  kkopCoverage: HotspotKkopCoverageSummary;
  rawReport: WildlifeStrikeReport | OccurrenceReport;
  searchBlob: string;
}

export interface HotspotTelemetrySummary {
  totalIncidents: number;
  totalStrikes: number;
  totalOccurrences: number;
  firebaseGpsCount: number;
  estimatedGridCount: number;
  inside3KmCount: number;
  insideKkopOr4KmCount: number;
  insideKkopSurfaceCount: number;
}

export const KKOP_INNER_HORIZONTAL_RADIUS_KM = 4.0;

/**
 * Extract valid WGS84 coordinates stored explicitly on a Firebase report document.
 * Accepts finite numbers or numeric strings, rejects (0, 0), NaN, and out-of-range values.
 */
export function extractExplicitFirebaseCoords(
  report: {
    coordinates?: { latitude?: number | string | null; longitude?: number | string | null } | null;
  } | null | undefined
): [number, number] | null {
  if (!report?.coordinates) return null;
  const rawLat = report.coordinates.latitude;
  const rawLon = report.coordinates.longitude;
  if (rawLat === undefined || rawLat === null || rawLat === '') return null;
  if (rawLon === undefined || rawLon === null || rawLon === '') return null;

  const lat = typeof rawLat === 'number' ? rawLat : Number(String(rawLat).replace(',', '.'));
  const lon = typeof rawLon === 'number' ? rawLon : Number(String(rawLon).replace(',', '.'));

  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  if (lat === 0 && lon === 0) return null;

  return [Number(lat.toFixed(6)), Number(lon.toFixed(6))];
}

/**
 * Deterministic micro-offset around ARP when no explicit GPS or recognizable airside keyword exists,
 * preventing markers from jumping randomly across Firestore real-time snapshots.
 */
export function deterministicOffsetFromId(seed: string): [number, number] {
  const input = seed || 'default-arp-seed';
  let hashA = 2166136261;
  let hashB = 16777619;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    hashA ^= c;
    hashA = Math.imul(hashA, 16777619);
    hashB += c * (i + 1);
    hashB = Math.imul(hashB, 2654435761);
  }
  const normA = ((hashA >>> 0) % 1000) / 1000 - 0.5;
  const normB = ((hashB >>> 0) % 1000) / 1000 - 0.5;
  return [
    Number((DEFAULT_AIRPORT_ARP.latitude + normA * 0.0036).toFixed(5)),
    Number((DEFAULT_AIRPORT_ARP.longitude + normB * 0.0036).toFixed(5))
  ];
}

/**
 * Resolve map [lat, lng] + whether the coordinates originated directly from Firebase GPS
 * or fallback airside grid/keyword heuristics.
 */
export function resolveHotspotReportPosition(report: {
  id?: string;
  reportNumber?: string;
  coordinates?: { latitude?: number | string | null; longitude?: number | string | null } | null;
  gridLocation?: string;
  runwayTaxiway?: string;
  runwayTaxiwayArea?: string;
  lokasi?: string;
  rutePatroli?: string;
}): {
  coords: [number, number];
  hasExplicitFirebaseGps: boolean;
  coordinateSource: CoordinateSourceType;
} {
  const explicit = extractExplicitFirebaseCoords(report);
  if (explicit) {
    return {
      coords: explicit,
      hasExplicitFirebaseGps: true,
      coordinateSource: 'firebase-gps'
    };
  }

  if (report?.gridLocation) {
    const gridMatch = report.gridLocation.match(/([A-Ga-g])\s*[-_./\s]?\s*([1-9]|1[0-4])/);
    if (gridMatch) {
      return {
        coords: getGridCellCoordinates(`${gridMatch[1].toUpperCase()}${gridMatch[2]}`),
        hasExplicitFirebaseGps: false,
        coordinateSource: 'grid-estimate'
      };
    }
  }

  const searchStr = `${report?.runwayTaxiway || ''} ${report?.runwayTaxiwayArea || ''} ${report?.lokasi || ''} ${report?.rutePatroli || ''}`.toLowerCase();

  let fallback: [number, number] | null = null;
  if (searchStr.includes('06') || searchStr.includes('24') || searchStr.includes('rwy 3') || searchStr.includes('runway 3')) {
    if (searchStr.includes('06') || searchStr.includes('barat')) fallback = [-6.109, 106.645];
    else if (searchStr.includes('24') || searchStr.includes('timur')) fallback = [-6.106, 106.668];
    else fallback = [-6.108, 106.657];
  } else if (searchStr.includes('07l') || searchStr.includes('25r') || searchStr.includes('rwy 2') || searchStr.includes('runway 2')) {
    if (searchStr.includes('07l') || searchStr.includes('barat')) fallback = [-6.12, 106.638];
    else if (searchStr.includes('25r') || searchStr.includes('timur')) fallback = [-6.1165, 106.664];
    else fallback = [-6.118, 106.651];
  } else if (searchStr.includes('07r') || searchStr.includes('25l') || searchStr.includes('rwy 1') || searchStr.includes('runway 1')) {
    if (searchStr.includes('07r') || searchStr.includes('barat')) fallback = [-6.134, 106.642];
    else if (searchStr.includes('25l') || searchStr.includes('timur')) fallback = [-6.131, 106.667];
    else fallback = [-6.1325, 106.655];
  } else if (searchStr.includes('terminal 3') || searchStr.includes('t3')) {
    fallback = [-6.119, 106.662];
  } else if (searchStr.includes('terminal 2') || searchStr.includes('t2')) {
    fallback = [-6.1255, 106.655];
  } else if (searchStr.includes('terminal 1') || searchStr.includes('t1')) {
    fallback = [-6.1305, 106.653];
  } else if (searchStr.includes('kolam') || searchStr.includes('drainase')) {
    fallback = [-6.129, 106.638];
  }

  return {
    coords: fallback || deterministicOffsetFromId(report?.id || report?.reportNumber || ''),
    hasExplicitFirebaseGps: false,
    coordinateSource: 'grid-estimate'
  };
}

export function classifyRadiusZone(distanceKm: number): RadiusZoneClassification {
  if (distanceKm <= 3.0) {
    return {
      code: 'CRITICAL_3KM',
      label: 'Radius 3.0 km (Zona Bahaya Kritis)',
      shortLabel: '≤ 3 km Kritis',
      color: '#dc2626'
    };
  }
  if (distanceKm <= KKOP_INNER_HORIZONTAL_RADIUS_KM) {
    return {
      code: 'KKOP_IHS_4KM',
      label: 'Radius 4.0 km (KKOP Horizontal Dalam)',
      shortLabel: '≤ 4 km KKOP IHS',
      color: '#4f46e5'
    };
  }
  if (distanceKm <= 5.0) {
    return {
      code: 'AIRSIDE_5KM',
      label: 'Radius 5.0 km (Perimeter Operasional)',
      shortLabel: '≤ 5 km Perimeter',
      color: '#ca8a04'
    };
  }
  if (distanceKm <= 13.0) {
    return {
      code: 'ICAO_13KM',
      label: 'Radius 13.0 km (ICAO Doc 9137 7 NM)',
      shortLabel: '≤ 13 km ICAO',
      color: '#ea580c'
    };
  }
  return {
    code: 'OUTSIDE_13KM',
    label: 'Di Luar Radius 13.0 km',
    shortLabel: '> 13 km Luar',
    color: '#64748b'
  };
}

export function evaluatePointKkopCoverage(
  lat: number,
  lng: number,
  distanceFromArpKm: number,
  kkopSurfaces: KkopSurface[],
  storedKkopNames?: string[],
  storedKkopRunways?: string[]
): HotspotKkopCoverageSummary {
  const activeSurfaces = kkopSurfaces.filter((s) => s.aktif);
  if (activeSurfaces.length > 0) {
    const covering = findCoveringKkopSurfaces(lat, lng, activeSurfaces);
    const sorted = [...covering].sort((a, b) => a.batasKetinggian.nilai - b.batasKetinggian.nilai);
    const strictest = sorted[0];
    return {
      isInsideKkopSurface: covering.length > 0,
      isWithinKkop4KmIhs: distanceFromArpKm <= KKOP_INNER_HORIZONTAL_RADIUS_KM,
      surfaceNames: Array.from(new Set(covering.map((c) => c.jenisKawasan))),
      runways: Array.from(new Set(covering.map((c) => c.runwayTerkait))),
      strictestLimitLabel: strictest
        ? `${strictest.batasKetinggian.nilai} m ${strictest.batasKetinggian.datum}`
        : null
    };
  }

  const fallbackNames = storedKkopNames?.filter(Boolean) || [];
  return {
    isInsideKkopSurface: fallbackNames.length > 0,
    isWithinKkop4KmIhs: distanceFromArpKm <= KKOP_INNER_HORIZONTAL_RADIUS_KM,
    surfaceNames: fallbackNames,
    runways: storedKkopRunways?.filter(Boolean) || [],
    strictestLimitLabel: null
  };
}

export function buildEnrichedHotspotIncidents(
  strikes: WildlifeStrikeReport[],
  occurrences: OccurrenceReport[],
  kkopSurfaces: KkopSurface[]
): EnrichedHotspotIncident[] {
  const strikeItems: EnrichedHotspotIncident[] = strikes.map((s) => {
    const resolved = resolveHotspotReportPosition(s);
    const [lat, lon] = resolved.coords;
    const distanceFromArpKm = Number(
      calculateHaversineDistanceKm(
        DEFAULT_AIRPORT_ARP.latitude,
        DEFAULT_AIRPORT_ARP.longitude,
        lat,
        lon
      ).toFixed(2)
    );
    const bearingDegree = calculateBearingDegree(
      DEFAULT_AIRPORT_ARP.latitude,
      DEFAULT_AIRPORT_ARP.longitude,
      lat,
      lon
    );
    const cardinalDirection = getCardinalDirectionIndonesian(bearingDegree);
    const radiusZone = classifyRadiusZone(distanceFromArpKm);
    const kkopCoverage = evaluatePointKkopCoverage(
      lat,
      lon,
      distanceFromArpKm,
      kkopSurfaces,
      s.kkopInfo?.matchedSurfaceNames,
      s.kkopInfo?.matchedRunways
    );
    const locationStr = `${s.lokasi} ${s.runwayTaxiway} ${s.gridLocation || ''}`.toLowerCase();

    return {
      id: s.id,
      type: 'strike',
      reportNumber: s.reportNumber,
      createdAt: s.createdAt || s.hariTanggal,
      date: s.hariTanggal,
      time: s.waktuKejadian,
      pleton: s.pleton,
      dinas: s.dinas,
      location: s.lokasi || s.runwayTaxiway,
      gridLocation: s.gridLocation || 'Sektor RWY',
      runwayTaxiway: s.runwayTaxiway,
      species: s.jenisWildlife,
      count: s.jumlahWildlife || 1,
      condition: s.kondisiWildlife,
      damage: s.indikasiKerusakan,
      coords: [lat, lon],
      hasExplicitFirebaseGps: resolved.hasExplicitFirebaseGps,
      coordinateSource: resolved.coordinateSource,
      distanceFromArpKm,
      bearingDegree,
      cardinalDirection,
      radiusZone,
      kkopCoverage,
      rawReport: s,
      searchBlob: `${s.reportNumber} ${s.jenisWildlife} ${locationStr} ${s.operatorAirline} ${s.flightNumber}`.toLowerCase()
    };
  });

  const occItems: EnrichedHotspotIncident[] = occurrences.map((o) => {
    const resolved = resolveHotspotReportPosition(o);
    const [lat, lon] = resolved.coords;
    const distanceFromArpKm = Number(
      calculateHaversineDistanceKm(
        DEFAULT_AIRPORT_ARP.latitude,
        DEFAULT_AIRPORT_ARP.longitude,
        lat,
        lon
      ).toFixed(2)
    );
    const bearingDegree = calculateBearingDegree(
      DEFAULT_AIRPORT_ARP.latitude,
      DEFAULT_AIRPORT_ARP.longitude,
      lat,
      lon
    );
    const cardinalDirection = getCardinalDirectionIndonesian(bearingDegree);
    const radiusZone = classifyRadiusZone(distanceFromArpKm);
    const kkopCoverage = evaluatePointKkopCoverage(
      lat,
      lon,
      distanceFromArpKm,
      kkopSurfaces,
      o.kkopInfo?.matchedSurfaceNames,
      o.kkopInfo?.matchedRunways
    );
    const locationStr = `${o.lokasi} ${o.runwayTaxiwayArea} ${o.gridLocation || ''}`.toLowerCase();

    return {
      id: o.id,
      type: 'occurrence',
      reportNumber: o.reportNumber,
      createdAt: o.createdAt || o.hariTanggal,
      date: o.hariTanggal,
      time: o.waktuKejadian,
      pleton: o.pleton,
      dinas: o.dinas,
      location: o.lokasi || o.runwayTaxiwayArea,
      gridLocation: o.gridLocation || 'Area Patroli WHU',
      runwayTaxiway: o.runwayTaxiwayArea,
      species: o.jenisSatwa,
      count: o.jumlahSatwa || 1,
      condition: o.kondisiSatwa,
      damage: 'Tidak ada',
      coords: [lat, lon],
      hasExplicitFirebaseGps: resolved.hasExplicitFirebaseGps,
      coordinateSource: resolved.coordinateSource,
      distanceFromArpKm,
      bearingDegree,
      cardinalDirection,
      radiusZone,
      kkopCoverage,
      rawReport: o,
      searchBlob: `${o.reportNumber} ${o.jenisSatwa} ${locationStr} ${o.jenisOccurrence}`.toLowerCase()
    };
  });

  return [...strikeItems, ...occItems];
}

export function summarizeHotspotTelemetry(incidents: EnrichedHotspotIncident[]): HotspotTelemetrySummary {
  let totalStrikes = 0;
  let totalOccurrences = 0;
  let firebaseGpsCount = 0;
  let estimatedGridCount = 0;
  let inside3KmCount = 0;
  let insideKkopOr4KmCount = 0;
  let insideKkopSurfaceCount = 0;

  for (const inc of incidents) {
    if (inc.type === 'strike') totalStrikes++;
    else totalOccurrences++;

    if (inc.hasExplicitFirebaseGps) firebaseGpsCount++;
    else estimatedGridCount++;

    if (inc.distanceFromArpKm <= 3.0) inside3KmCount++;
    if (inc.kkopCoverage.isInsideKkopSurface) insideKkopSurfaceCount++;
    if (inc.kkopCoverage.isInsideKkopSurface || inc.kkopCoverage.isWithinKkop4KmIhs) {
      insideKkopOr4KmCount++;
    }
  }

  return {
    totalIncidents: incidents.length,
    totalStrikes,
    totalOccurrences,
    firebaseGpsCount,
    estimatedGridCount,
    inside3KmCount,
    insideKkopOr4KmCount,
    insideKkopSurfaceCount
  };
}

export interface WorObservationMapPoint {
  id: string;
  reportNumber: string;
  date: string;
  time: string;
  pleton: string;
  dinas: string;
  rutePatroli: string;
  gridLocation: string;
  totalPopulasi: number;
  speciesSummary: string;
  speciesCount: number;
  coords: [number, number];
  hasExplicitFirebaseGps: boolean;
  distanceFromArpKm: number;
  cardinalDirection: string;
  kkopCoverage: HotspotKkopCoverageSummary;
  rawReport: PatrolReport;
  searchBlob: string;
}

export interface HabitatAttractantMapPoint {
  id: string;
  sourceType: 'patrol' | 'occurrence';
  sourceReportId: string;
  reportNumber: string;
  date: string;
  areaLabel: string;
  gridLocation: string;
  attractantSummary: string;
  drainageOrVegetation: string;
  severityHint: 'TINGGI' | 'SEDANG';
  coords: [number, number];
  hasExplicitFirebaseGps: boolean;
  distanceFromArpKm: number;
  rawReport: PatrolReport | OccurrenceReport;
  searchBlob: string;
}

const NEUTRAL_ATTRACTANT_PATTERN =
  /^(?:-|nihil|tidak ada|aman|terkendali|rendah|lancar|bersih|normal|none|n\/a|low)$/i;

function isSignificantHabitatAttractant(value?: string | null): boolean {
  const cleaned = (value || '').trim();
  if (!cleaned) return false;
  if (NEUTRAL_ATTRACTANT_PATTERN.test(cleaned)) return false;
  if (/(?:^|\b)(?:tidak\s+ada|tidak\s+ditemukan|nihil|bebas)\s+(?:genangan|atraktan|sarang|sampah|masalah|hambatan)/i.test(cleaned)) {
    return false;
  }
  if (/^(?:nihil|tidak ada|aman|terkendali|lancar|bersih|normal)\b/i.test(cleaned) && cleaned.length < 40) {
    return false;
  }
  return true;
}

export function buildWorObservationMapPoints(
  patrols: PatrolReport[],
  kkopSurfaces: KkopSurface[]
): WorObservationMapPoint[] {
  return patrols.map((p) => {
    const resolved = resolveHotspotReportPosition({
      id: p.id,
      reportNumber: p.reportNumber,
      coordinates: p.coordinates,
      gridLocation: p.gridLocation,
      rutePatroli: p.rutePatroli,
      lokasi: p.whmpZoneName || p.areaPerhatian
    });
    const [lat, lon] = resolved.coords;
    const distanceFromArpKm = Number(
      calculateHaversineDistanceKm(
        DEFAULT_AIRPORT_ARP.latitude,
        DEFAULT_AIRPORT_ARP.longitude,
        lat,
        lon
      ).toFixed(2)
    );
    const bearingDegree = calculateBearingDegree(
      DEFAULT_AIRPORT_ARP.latitude,
      DEFAULT_AIRPORT_ARP.longitude,
      lat,
      lon
    );
    const cardinalDirection = getCardinalDirectionIndonesian(bearingDegree);
    const kkopCoverage = evaluatePointKkopCoverage(
      lat,
      lon,
      distanceFromArpKm,
      kkopSurfaces,
      p.kkopInfo?.matchedSurfaceNames,
      p.kkopInfo?.matchedRunways
    );

    const speciesNames = new Set<string>();
    let findingsSum = 0;
    (p.zoneFindings || []).forEach((zf) => {
      const name = (zf.speciesNama || '').trim();
      if (name) speciesNames.add(name);
      findingsSum += Number(zf.count || 0);
    });
    (p.temuanSatwa || []).forEach((ts) => {
      const name = (ts.spesies || '').trim();
      if (name) speciesNames.add(name);
      if (!p.zoneFindings || p.zoneFindings.length === 0) {
        findingsSum += Number(ts.jumlah || 0);
      }
    });

    const totalPopulasi = Math.max(Number(p.totalPopulasiTeramati || 0), findingsSum);
    const speciesList = Array.from(speciesNames);
    const speciesSummary =
      speciesList.length > 0
        ? speciesList.slice(0, 3).join(', ') + (speciesList.length > 3 ? ` (+${speciesList.length - 3})` : '')
        : 'Nihil temuan satwa';

    return {
      id: p.id,
      reportNumber: p.reportNumber,
      date: p.hariTanggal,
      time: p.waktuPatroli,
      pleton: p.pleton || '-',
      dinas: p.dinas || '-',
      rutePatroli: p.rutePatroli || '-',
      gridLocation: p.gridLocation || 'Area Patroli WHU',
      totalPopulasi,
      speciesSummary,
      speciesCount: speciesList.length,
      coords: [lat, lon],
      hasExplicitFirebaseGps: resolved.hasExplicitFirebaseGps,
      distanceFromArpKm,
      cardinalDirection,
      kkopCoverage,
      rawReport: p,
      searchBlob: `${p.reportNumber} ${p.rutePatroli} ${speciesList.join(' ')} ${p.gridLocation || ''}`.toLowerCase()
    };
  });
}

export function buildHabitatAttractantPoints(
  patrols: PatrolReport[],
  occurrences: OccurrenceReport[]
): HabitatAttractantMapPoint[] {
  const results: HabitatAttractantMapPoint[] = [];

  for (const p of patrols) {
    const hasAttractant = isSignificantHabitatAttractant(p.potensiAttractant);
    const hasAttention = isSignificantHabitatAttractant(p.areaPerhatian);
    const hasDrainageIssue =
      isSignificantHabitatAttractant(p.kondisiDrainase) &&
      /(genang|banjir|kolam|sampah|sumbat|basah|rumput tinggi|lebat)/i.test(
        `${p.kondisiDrainase} ${p.kondisiVegetasi}`
      );
    if (!hasAttractant && !hasAttention && !hasDrainageIssue) continue;

    const resolved = resolveHotspotReportPosition({
      id: `hab-wor-${p.id}`,
      reportNumber: p.reportNumber,
      coordinates: p.coordinates,
      gridLocation: p.gridLocation,
      lokasi: p.areaPerhatian || p.rutePatroli,
      rutePatroli: p.rutePatroli
    });
    const [lat, lon] = resolved.coords;
    const distanceFromArpKm = Number(
      calculateHaversineDistanceKm(
        DEFAULT_AIRPORT_ARP.latitude,
        DEFAULT_AIRPORT_ARP.longitude,
        lat,
        lon
      ).toFixed(2)
    );
    const attractantText = [p.potensiAttractant, p.areaPerhatian]
      .filter((v) => isSignificantHabitatAttractant(v))
      .join(' • ');
    const habCond = [
      p.kondisiVegetasi ? `Vegetasi: ${p.kondisiVegetasi}` : '',
      p.kondisiDrainase ? `Drainase: ${p.kondisiDrainase}` : ''
    ]
      .filter(Boolean)
      .join(' | ');
    const highSeverity = /(tinggi|kritis|kolam|sampah|genang|sarang|rwy|runway)/i.test(
      `${attractantText} ${habCond}`
    );

    results.push({
      id: `hab-wor-${p.id}`,
      sourceType: 'patrol',
      sourceReportId: p.id,
      reportNumber: p.reportNumber,
      date: p.hariTanggal,
      areaLabel: p.areaPerhatian || p.rutePatroli || 'Area Patroli WHU',
      gridLocation: p.gridLocation || 'Area Patroli WHU',
      attractantSummary: attractantText || p.kondisiDrainase || 'Potensi atraktan habitat',
      drainageOrVegetation: habCond || '-',
      severityHint: highSeverity ? 'TINGGI' : 'SEDANG',
      coords: [lat, lon],
      hasExplicitFirebaseGps: resolved.hasExplicitFirebaseGps,
      distanceFromArpKm,
      rawReport: p,
      searchBlob: `${p.reportNumber} ${attractantText} ${habCond} ${p.gridLocation || ''}`.toLowerCase()
    });
  }

  for (const o of occurrences) {
    const habFactor = o.hazardFactors?.habitatAttractants || '';
    const drainFactor = o.hazardFactors?.drainageWasteVegetation || '';
    const feedFactor = o.hazardFactors?.feedingRoostingActivity || '';
    const hasFactor =
      isSignificantHabitatAttractant(habFactor) ||
      isSignificantHabitatAttractant(drainFactor) ||
      isSignificantHabitatAttractant(feedFactor);
    if (!hasFactor) continue;

    const resolved = resolveHotspotReportPosition(o);
    const [lat, lon] = resolved.coords;
    const distanceFromArpKm = Number(
      calculateHaversineDistanceKm(
        DEFAULT_AIRPORT_ARP.latitude,
        DEFAULT_AIRPORT_ARP.longitude,
        lat,
        lon
      ).toFixed(2)
    );
    const summaryParts = [habFactor, drainFactor, feedFactor].filter((v) =>
      isSignificantHabitatAttractant(v)
    );
    const attractantText = summaryParts.join(' • ');
    const highSeverity =
      o.riskAssessment?.residualTier === 'High' ||
      o.riskAssessment?.residualTier === 'Extreme' ||
      /(tinggi|kritis|runway|sarang|kolam|sampah)/i.test(attractantText);

    results.push({
      id: `hab-whr-${o.id}`,
      sourceType: 'occurrence',
      sourceReportId: o.id,
      reportNumber: o.reportNumber,
      date: o.hariTanggal,
      areaLabel: o.lokasi || o.runwayTaxiwayArea,
      gridLocation: o.gridLocation || 'Area Hazard WHU',
      attractantSummary: attractantText,
      drainageOrVegetation: drainFactor || o.kondisiRunwayTaxiway || '-',
      severityHint: highSeverity ? 'TINGGI' : 'SEDANG',
      coords: [lat, lon],
      hasExplicitFirebaseGps: resolved.hasExplicitFirebaseGps,
      distanceFromArpKm,
      rawReport: o,
      searchBlob: `${o.reportNumber} ${attractantText} ${o.lokasi} ${o.gridLocation || ''}`.toLowerCase()
    });
  }

  return results;
}
