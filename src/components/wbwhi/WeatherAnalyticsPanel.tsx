import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Compass,
  Download,
  FileText,
  Info,
  Layers,
  MapPin,
  Plane,
  RefreshCw,
  Wind
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import {
  AnalyticsGeoIncidentPoint,
  AnalyticsWeatherRegimeId,
  WbwhiAnalyticsSummaryResponse,
  WeatherObservationRecord,
  WildlifeEventRecord,
  WildlifeSourceReportType
} from '../../types/wbwhi';
import { fetchWbwhiAnalyticsSummary } from '../../services/wbwhiService';
import { computeWbwhiAnalyticsSummary } from '../../utils/wbwhiAnalyticsEngine';
import { exportWbwhiAnalyticsCsv, exportWbwhiAnalyticsPdf } from '../../utils/wbwhiPdfExport';
import { CGK_RUNWAYS } from '../../utils/airsideGeoData';
import { DEFAULT_AIRPORT_ARP } from '../../utils/geoUtils';
import { useAuth } from '../../context/AuthContext';

interface WeatherAnalyticsPanelProps {
  observations: WeatherObservationRecord[];
  events: WildlifeEventRecord[];
  isStale?: boolean;
  staleReason?: string | null;
  loadingParent?: boolean;
  externalRefreshKey?: number;
}

const REGIME_META: Record<
  AnalyticsWeatherRegimeId,
  { label: string; color: string; stroke: string; shortTag: string }
> = {
  THUNDERSTORM: { label: 'Badai Petir (TS)', color: '#dc2626', stroke: '#7f1d1d', shortTag: 'TS' },
  RAIN: { label: 'Hujan (≥ 0,5 mm)', color: '#0284c7', stroke: '#0c4a6e', shortTag: 'HUJAN' },
  LOW_VIS: { label: 'Visibilitas < 5 km', color: '#d97706', stroke: '#78350f', shortTag: 'VIS<' },
  HIGH_WIND: { label: 'Angin ≥ 12 kt / Gust', color: '#7c3aed', stroke: '#4c1d95', shortTag: 'ANGIN' },
  CLEAR_CALM: { label: 'Kondusif / Cerah-Berawan', color: '#059669', stroke: '#064e3b', shortTag: 'CERAH' },
  UNMATCHED: { label: 'Tanpa Data Cuaca ±90m', color: '#64748b', stroke: '#334155', shortTag: 'N/A' }
};

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const WeatherAnalyticsPanel: React.FC<WeatherAnalyticsPanelProps> = ({
  observations,
  events,
  isStale = false,
  staleReason = null,
  loadingParent = false,
  externalRefreshKey = 0
}) => {
  const { user } = useAuth();

  // Filter state
  const [periodDays, setPeriodDays] = useState<'7' | '30' | '90' | 'ALL'>('30');
  const [sourceType, setSourceType] = useState<'ALL' | WildlifeSourceReportType>('ALL');
  const [zoneFilter, setZoneFilter] = useState<'ALL' | number>('ALL');
  const [regimeMapFilter, setRegimeMapFilter] = useState<'ALL' | AnalyticsWeatherRegimeId>('ALL');

  // Server analytics state
  const [serverAnalytics, setServerAnalytics] = useState<WbwhiAnalyticsSummaryResponse | null>(null);
  const [loadingServer, setLoadingServer] = useState<boolean>(true);
  const [serverError, setServerError] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState<boolean>(false);

  // GIS Map state & refs
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);

  const [mapTileMode, setMapTileMode] = useState<'osm' | 'satellite'>('osm');
  const [showRunways, setShowRunways] = useState<boolean>(true);
  const [showRadiusRings, setShowRadiusRings] = useState<boolean>(true);
  const [showWindVector, setShowWindVector] = useState<boolean>(true);
  const [selectedGeoPoint, setSelectedGeoPoint] = useState<AnalyticsGeoIncidentPoint | null>(null);

  const numericDays = periodDays === 'ALL' ? null : parseInt(periodDays, 10);
  const numericZone = zoneFilter === 'ALL' ? null : zoneFilter;

  const loadAnalytics = useCallback(async () => {
    try {
      setLoadingServer(true);
      setServerError(null);
      const res = await fetchWbwhiAnalyticsSummary({
        days: numericDays,
        sourceType,
        zoneId: numericZone
      });
      setServerAnalytics(res);
    } catch (err: any) {
      setServerError(err?.message || 'Gagal memuat ringkasan analitik terpadu dari server.');
    } finally {
      setLoadingServer(false);
    }
  }, [numericDays, sourceType, numericZone]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics, externalRefreshKey]);

  // Deterministic client fallback synced with local state when server payload is loading or unavailable
  const localFallbackAnalytics = useMemo(() => {
    return computeWbwhiAnalyticsSummary({
      observations,
      events,
      days: numericDays,
      sourceType,
      zoneId: numericZone,
      isStale,
      staleReason
    });
  }, [observations, events, numericDays, sourceType, numericZone, isStale, staleReason]);

  const analytics = serverAnalytics ?? localFallbackAnalytics;

  const filteredGeoPoints = useMemo(() => {
    if (regimeMapFilter === 'ALL') return analytics.geoPoints;
    return analytics.geoPoints.filter((p) => p.weatherRegime === regimeMapFilter);
  }, [analytics.geoPoints, regimeMapFilter]);

  // Initialize Leaflet Map cleanly (with full removal on unmount)
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [DEFAULT_AIRPORT_ARP.latitude, DEFAULT_AIRPORT_ARP.longitude],
      zoom: 13,
      minZoom: 10,
      maxZoom: 18,
      zoomControl: true
    });

    L.control.scale({ imperial: false, metric: true, position: 'bottomleft' }).addTo(map);
    const overlayGroup = L.layerGroup().addTo(map);

    mapInstanceRef.current = map;
    overlayGroupRef.current = overlayGroup;

    return () => {
      tileLayerRef.current = null;
      overlayGroupRef.current = null;
      mapInstanceRef.current = null;
      map.remove();
    };
  }, []);

  // Switch tile layer cleanly
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    const tileUrl =
      mapTileMode === 'satellite'
        ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
        : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

    const attribution =
      mapTileMode === 'satellite'
        ? '&copy; Esri Airfield Imagery'
        : '&copy; OpenStreetMap contributors';

    const layer = L.tileLayer(tileUrl, {
      attribution,
      maxZoom: 18
    }).addTo(map);

    tileLayerRef.current = layer;
  }, [mapTileMode]);

  // Render GIS layers: ICAO rings, CGK runways, WIII Wind Vector, and geo-tagged weather-wildlife incidents
  useEffect(() => {
    const map = mapInstanceRef.current;
    const group = overlayGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    // 1. Operational ICAO Radius Rings (13km, 5km, 3km)
    if (showRadiusRings) {
      const rings: Array<{ radius: number; color: string; dash: string; label: string }> = [
        { radius: 13000, color: '#ea580c', dash: '10,6', label: 'Radius 13.0 km (ICAO Doc 9137 7 NM)' },
        { radius: 5000, color: '#ca8a04', dash: '8,5', label: 'Radius 5.0 km (Perimeter Operasional)' },
        { radius: 3000, color: '#dc2626', dash: '5,5', label: 'Radius 3.0 km (Zona Kritis Runway)' }
      ];
      for (const r of rings) {
        L.circle([DEFAULT_AIRPORT_ARP.latitude, DEFAULT_AIRPORT_ARP.longitude], {
          radius: r.radius,
          color: r.color,
          weight: 1.8,
          dashArray: r.dash,
          opacity: 0.75,
          fill: false,
          interactive: true
        })
          .bindTooltip(escapeHtml(r.label), { sticky: true })
          .addTo(group);
      }
    }

    // 2. Official AIP WIII Runways (07R/25L, 07L/25R, 06/24)
    if (showRunways) {
      for (const rwy of CGK_RUNWAYS) {
        L.polyline(rwy.coordinates, {
          color: rwy.color,
          weight: 6,
          opacity: 0.9
        })
          .bindTooltip(escapeHtml(`${rwy.name} (${rwy.headingText || '068°/248°'})`), { sticky: true })
          .addTo(group);

        if (rwy.thresholds) {
          const thrList = [
            { code: rwy.thresholds.startCode, coord: rwy.thresholds.startCoord },
            { code: rwy.thresholds.endCode, coord: rwy.thresholds.endCoord }
          ];
          for (const thr of thrList) {
            L.marker(thr.coord, {
              icon: L.divIcon({
                className: 'wbwhi-rwy-label',
                html: `<div style="background:#0f172a;color:#f8fafc;padding:1px 5px;border-radius:4px;font-size:10px;font-weight:700;font-family:monospace;border:1px solid #475569;white-space:nowrap;transform:translate(-50%,-50%);">${escapeHtml(thr.code)}</div>`,
                iconSize: [0, 0]
              }),
              interactive: false
            }).addTo(group);
          }
        }
      }
    }

    // 3. Active WIII ARP Marker & Meteorological Wind Vector Overlay
    const arpLat = DEFAULT_AIRPORT_ARP.latitude;
    const arpLng = DEFAULT_AIRPORT_ARP.longitude;

    L.circleMarker([arpLat, arpLng], {
      radius: 5,
      color: '#0f172a',
      weight: 2,
      fillColor: '#0284c7',
      fillOpacity: 1
    })
      .bindPopup(
        `<div style="font-size:12px;line-height:1.4;">
          <strong>ARP Bandara Soekarno-Hatta (WIII)</strong><br/>
          Koordinat: ${arpLat}, ${arpLng}<br/>
          Angin: ${escapeHtml(
            analytics.activeWindVector.windSpeedKt !== null
              ? `${analytics.activeWindVector.windDirectionCardinal} (${analytics.activeWindVector.windDirectionDeg ?? '--'}°) ${analytics.activeWindVector.windSpeedKt} kt`
              : 'Data angin belum tersedia'
          )}
        </div>`
      )
      .addTo(group);

    if (
      showWindVector &&
      analytics.activeWindVector.windDirectionDeg !== null &&
      analytics.activeWindVector.windSpeedKt !== null &&
      analytics.activeWindVector.windSpeedKt > 0
    ) {
      // Meteorological wind direction = direction wind comes FROM. Flow blows toward (+180 deg).
      const fromDeg = analytics.activeWindVector.windDirectionDeg;
      const flowDeg = (fromDeg + 180) % 360;
      const flowRad = (flowDeg * Math.PI) / 180;
      const kmLen = Math.min(4.2, Math.max(1.4, analytics.activeWindVector.windSpeedKt * 0.16));
      const dLat = (kmLen * Math.cos(flowRad)) / 111.32;
      const dLng = (kmLen * Math.sin(flowRad)) / (111.32 * Math.cos((arpLat * Math.PI) / 180));
      const tipLat = arpLat + dLat;
      const tipLng = arpLng + dLng;

      L.polyline(
        [
          [arpLat, arpLng],
          [tipLat, tipLng]
        ],
        {
          color: '#0369a1',
          weight: 3,
          dashArray: '6,4',
          opacity: 0.95
        }
      ).addTo(group);

      L.marker([tipLat, tipLng], {
        icon: L.divIcon({
          className: 'wbwhi-wind-vector-badge',
          html: `<div style="background:#0369a1;color:#fff;padding:2px 6px;border-radius:4px;font-size:10px;font-weight:700;font-family:monospace;white-space:nowrap;border:1px solid #bae6fd;transform:translate(-50%,-50%);box-shadow:0 2px 6px rgba(0,0,0,0.25);">ANGIN ${escapeHtml(analytics.activeWindVector.windDirectionCardinal)} ${escapeHtml(analytics.activeWindVector.windSpeedKt)} kt →</div>`,
          iconSize: [0, 0]
        }),
        interactive: true
      })
        .bindTooltip(
          escapeHtml(
            `Angin bertiup dari ${fromDeg}° (${analytics.activeWindVector.windDirectionCardinal}) kecepatan ${analytics.activeWindVector.windSpeedKt} kt · Sumber: ${analytics.activeWindVector.sourceLabel || 'WIII'}`
          )
        )
        .addTo(group);
    }

    // 4. Geo-tagged Wildlife Events (WOR / WHR / WSR) colored by weather regime
    for (const pt of filteredGeoPoints) {
      const style = REGIME_META[pt.weatherRegime];
      const isStrike = pt.sourceReportType === 'WSR';
      const radius = isStrike ? 8.5 : Math.min(9, Math.max(5.5, 4.5 + Math.log2(Math.max(1, pt.count))));

      const marker = L.circleMarker([pt.latitude, pt.longitude], {
        radius,
        color: isStrike ? '#0f172a' : style.stroke,
        weight: isStrike ? 2.5 : 1.5,
        fillColor: style.color,
        fillOpacity: isStrike ? 0.95 : 0.8
      });

      const popupHtml = `
        <div style="font-size:12px;line-height:1.45;min-width:215px;color:#0f172a;">
          <div style="font-weight:700;border-bottom:1px solid #e2e8f0;padding-bottom:4px;margin-bottom:5px;">
            ${escapeHtml(pt.sourceReportType)} · ${escapeHtml(pt.reportNumber)}
          </div>
          <div><strong>Spesies:</strong> ${escapeHtml(pt.speciesCanonical)} (${pt.count} ekor)</div>
          <div><strong>Lokasi:</strong> ${escapeHtml(pt.zoneName)}${pt.runwayOrGrid ? ` · ${escapeHtml(pt.runwayOrGrid)}` : ''}</div>
          <div><strong>Waktu:</strong> ${escapeHtml(pt.eventTimestampWib)}</div>
          <div><strong>Rezim Cuaca:</strong> ${escapeHtml(style.label)}</div>
          <div><strong>Cuaca Saat Kejadian:</strong> ${escapeHtml(pt.weatherSummaryText)}</div>
          ${pt.weatherSource ? `<div><strong>Sumber Cuaca:</strong> ${escapeHtml(pt.weatherSource)}</div>` : ''}
          ${isStrike ? `<div><strong>Indikasi Kerusakan:</strong> ${pt.hasDamage ? 'Ya' : 'Tidak / Belum Dilaporkan'}</div>` : ''}
        </div>
      `;

      marker.bindPopup(popupHtml);
      marker.on('click', () => setSelectedGeoPoint(pt));
      marker.addTo(group);
    }
  }, [analytics, filteredGeoPoints, showRunways, showRadiusRings, showWindVector]);

  const handleFocusAirport = (radiusKm: 4 | 13) => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (radiusKm === 4) {
      map.setView([DEFAULT_AIRPORT_ARP.latitude, DEFAULT_AIRPORT_ARP.longitude], 13);
      return;
    }
    const latDelta = 13 / 111.32;
    const lngDelta = 13 / (111.32 * Math.cos((DEFAULT_AIRPORT_ARP.latitude * Math.PI) / 180));
    map.fitBounds([
      [DEFAULT_AIRPORT_ARP.latitude - latDelta, DEFAULT_AIRPORT_ARP.longitude - lngDelta],
      [DEFAULT_AIRPORT_ARP.latitude + latDelta, DEFAULT_AIRPORT_ARP.longitude + lngDelta]
    ]);
  };

  const handleExportPdf = () => {
    try {
      setExportingPdf(true);
      const periodLabel =
        periodDays === 'ALL' ? 'Seluruh Periode Tersimpan' : `${periodDays} Hari Terakhir`;
      const operatorName = user ? `${user.fullName} (${user.role})` : undefined;
      exportWbwhiAnalyticsPdf(analytics, { periodLabel, operatorName });
    } finally {
      setExportingPdf(false);
    }
  };

  const regimeCounts = useMemo(() => {
    const counts: Record<AnalyticsWeatherRegimeId, number> = {
      THUNDERSTORM: 0,
      RAIN: 0,
      LOW_VIS: 0,
      HIGH_WIND: 0,
      CLEAR_CALM: 0,
      UNMATCHED: 0
    };
    for (const p of analytics.geoPoints) {
      counts[p.weatherRegime]++;
    }
    return counts;
  }, [analytics.geoPoints]);

  return (
    <div className="space-y-5">
      {/* Control & Export Header Card */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-sky-700 dark:text-sky-400">
                Weather Analytics &amp; GIS Reporting
              </span>
              <span aria-hidden="true">·</span>
              <span>CGK / WIII (-6.1256, 106.6559)</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">Pembaruan: {analytics.generatedAtWib}</span>
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
              <span>Analitik Terpadu Cuaca, Spasial GIS &amp; Pelaporan Eksekutif WIII</span>
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={loadAnalytics}
              disabled={loadingServer || loadingParent}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingServer ? 'animate-spin' : ''}`} />
              <span>Segarkan Analitik</span>
            </button>

            <button
              type="button"
              onClick={() => exportWbwhiAnalyticsCsv(analytics)}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Ekspor CSV</span>
            </button>

            <button
              type="button"
              onClick={handleExportPdf}
              disabled={exportingPdf}
              className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{exportingPdf ? 'Menyusun PDF...' : 'Unduh Laporan PDF'}</span>
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Rentang Waktu Evaluasi
            </label>
            <select
              value={periodDays}
              onChange={(e) => setPeriodDays(e.target.value as '7' | '30' | '90' | 'ALL')}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              <option value="7">7 Hari Terakhir</option>
              <option value="30">30 Hari Terakhir</option>
              <option value="90">90 Hari Terakhir</option>
              <option value="ALL">Seluruh Rekaman Tersimpan</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Sumber Laporan Satwa
            </label>
            <select
              value={sourceType}
              onChange={(e) => setSourceType(e.target.value as 'ALL' | WildlifeSourceReportType)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              <option value="ALL">Semua Sumber (WOR + WHR + WSR)</option>
              <option value="WOR">WOR — Wildlife Observation</option>
              <option value="WHR">WHR — Hazard / Patrol Report</option>
              <option value="WSR">WSR — Wildlife Strike Report</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Cakupan Zona Operasional WHU
            </label>
            <select
              value={zoneFilter === 'ALL' ? 'ALL' : String(zoneFilter)}
              onChange={(e) => setZoneFilter(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              <option value="ALL">Semua Zona (Zona 1 – Zona 6)</option>
              <option value="1">Zona 1 (Runway Selatan 07R/25L)</option>
              <option value="2">Zona 2 (Runway Tengah 07L/25R)</option>
              <option value="3">Zona 3 (Runway Utara 06/24)</option>
              <option value="4">Zona 4 (Taxiway &amp; Apron)</option>
              <option value="5">Zona 5 (Area Penunjang Operasional)</option>
              <option value="6">Zona 6 (Terminal, Kargo &amp; Buffer)</option>
            </select>
          </div>
        </div>

        {/* Non-blocking notices */}
        {serverError && (
          <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              Koneksi endpoint analitik server terkendala ({serverError}). Menampilkan perhitungan langsung dari data lokal tersinkron.
            </span>
          </div>
        )}

        {analytics.dataQuality.unmappedGeoCount > 0 && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-300 flex items-center gap-2">
            <Info className="w-4 h-4 text-sky-600 shrink-0" />
            <span>
              Transparansi Geospasial: <strong>{analytics.dataQuality.mappedGeoCount}</strong> kejadian memiliki koordinat GPS valid dan diplot di peta GIS; <strong>{analytics.dataQuality.unmappedGeoCount}</strong> kejadian tanpa koordinat tetap dihitung dalam metrik, matriks zona, dan laporan PDF/CSV.
            </span>
          </div>
        )}
      </div>

      {/* 4 Primary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Observasi Meteorologi WIII</span>
            <Wind className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">
            {analytics.dataQuality.totalObservations}
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-400 font-mono tabular-nums">
            {analytics.dataQuality.actualMetarCount} METAR Aktual · {analytics.dataQuality.modelOpenMeteoCount} Open-Meteo
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Suhu {analytics.kpis.avgTempC ?? '--'}°C · Hujan {analytics.kpis.cumulativeRainfallMm} mm
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Aktivitas &amp; Strike Satwa</span>
            <Plane className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">
            {analytics.kpis.totalEvents} <span className="text-sm font-normal text-slate-500">laporan</span>
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-400 font-mono tabular-nums">
            {analytics.kpis.totalIndividuals.toLocaleString('id-ID')} ekor · {analytics.kpis.totalStrikes} strike WSR
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Tertaut cuaca: {analytics.dataQuality.matchedWeatherEvents}/{analytics.dataQuality.totalEventsEvaluated}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Vektor Angin &amp; Visibilitas WIII</span>
            <Compass className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">
            {analytics.activeWindVector.windSpeedKt !== null
              ? `${analytics.activeWindVector.windDirectionCardinal} ${analytics.activeWindVector.windSpeedKt} kt`
              : '-- kt'}
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-400 font-mono tabular-nums">
            Angin rata-rata {analytics.kpis.avgWindKt ?? '--'} kt · {analytics.kpis.thunderstormObsCount} obs TS
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {analytics.activeWindVector.timestampWib
              ? `Aktual: ${analytics.activeWindVector.timestampWib}`
              : 'Menunggu sinkronisasi vektor angin'}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Cakupan Spasial GIS</span>
            <MapPin className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">
            {analytics.dataQuality.mappedGeoCount} <span className="text-sm font-normal text-slate-500">titik</span>
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-400 font-mono tabular-nums">
            {analytics.dataQuality.unmappedGeoCount} laporan tanpa GPS
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Vis min {analytics.kpis.minVisibilityM ?? '--'} m · {analytics.kpis.thunderstormObsCount} obs TS
          </div>
        </div>
      </div>

      {/* Interactive GIS Weather-Wildlife Hazard Map */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Layers className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span>Peta GIS Terpadu Cuaca &amp; Sebaran Bahaya Satwa WIII</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Overlay Runway 07R/25L, 07L/25R, 06/24, radius ICAO 3/5/13 km, vektor angin aktual WIII, dan titik insiden berdasar rezim cuaca saat kejadian.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setMapTileMode((m) => (m === 'osm' ? 'satellite' : 'osm'))}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              Base: {mapTileMode === 'osm' ? 'Peta Jalan' : 'Satelit'}
            </button>
            <button
              type="button"
              onClick={() => handleFocusAirport(4)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              Fokus Runway
            </button>
            <button
              type="button"
              onClick={() => handleFocusAirport(13)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              Radius 13 km
            </button>
            <button
              type="button"
              onClick={() => setShowRunways((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                showRunways
                  ? 'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200'
                  : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
              }`}
            >
              Runway
            </button>
            <button
              type="button"
              onClick={() => setShowRadiusRings((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                showRadiusRings
                  ? 'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200'
                  : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
              }`}
            >
              Radius ICAO
            </button>
            <button
              type="button"
              onClick={() => setShowWindVector((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                showWindVector
                  ? 'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200'
                  : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>Vektor Angin</span>
            </button>
          </div>
        </div>

        {/* Weather Regime Filter Strip */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setRegimeMapFilter('ALL')}
            className={`px-2.5 py-1 rounded-md border font-medium cursor-pointer transition ${
              regimeMapFilter === 'ALL'
                ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            Semua Rezim ({analytics.geoPoints.length})
          </button>
          {(Object.keys(REGIME_META) as AnalyticsWeatherRegimeId[]).map((key) => {
            const meta = REGIME_META[key];
            const count = regimeCounts[key];
            const active = regimeMapFilter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setRegimeMapFilter(key)}
                className={`px-2.5 py-1 rounded-md border font-medium inline-flex items-center gap-1.5 cursor-pointer transition ${
                  active
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: meta.color }}
                  aria-hidden="true"
                />
                <span>{meta.label}</span>
                <span className="font-mono tabular-nums opacity-75">({count})</span>
              </button>
            );
          })}
        </div>

        {/* Leaflet Container + Selected Point Inspector */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-3">
          <div className="lg:col-span-3 relative rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 h-[390px] sm:h-[430px] bg-slate-100 dark:bg-slate-800">
            <div ref={mapContainerRef} className="w-full h-full z-10" />
            {filteredGeoPoints.length === 0 && (
              <div className="absolute bottom-3 right-3 z-20 bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-600 dark:text-slate-300 shadow-sm">
                Tidak ada titik insiden berkoordinat GPS untuk filter rezim cuaca ini.
              </div>
            )}
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 flex flex-col justify-between space-y-3 text-xs">
            <div className="space-y-3">
              <div className="font-bold text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-700 pb-2">
                Inspektor Titik &amp; Legenda Peta
              </div>

              {selectedGeoPoint ? (
                <div className="space-y-1.5 text-slate-700 dark:text-slate-300">
                  <div className="font-semibold text-sky-700 dark:text-sky-400">
                    {selectedGeoPoint.sourceReportType} · {selectedGeoPoint.reportNumber}
                  </div>
                  <div>
                    <span className="text-slate-500">Spesies:</span>{' '}
                    <strong>{selectedGeoPoint.speciesCanonical}</strong> ({selectedGeoPoint.count} ekor)
                  </div>
                  <div>
                    <span className="text-slate-500">Area:</span> {selectedGeoPoint.zoneName}
                  </div>
                  <div className="font-mono tabular-nums text-[11px]">
                    GPS: {selectedGeoPoint.latitude.toFixed(5)}, {selectedGeoPoint.longitude.toFixed(5)}
                  </div>
                  <div>
                    <span className="text-slate-500">Waktu:</span> {selectedGeoPoint.eventTimestampWib}
                  </div>
                  <div>
                    <span className="text-slate-500">Cuaca:</span> {selectedGeoPoint.weatherSummaryText}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedGeoPoint(null)}
                    className="text-[11px] text-sky-700 dark:text-sky-400 underline cursor-pointer pt-1"
                  >
                    Tutup detail titik
                  </button>
                </div>
              ) : (
                <p className="text-slate-500 dark:text-slate-400 leading-relaxed">
                  Klik penanda pada peta untuk melihat detail laporan satwa, koordinat GPS, dan kondisi cuaca saat kejadian.
                </p>
              )}
            </div>

            <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-400">
              <div className="font-semibold text-slate-800 dark:text-slate-200">Simbol Penanda:</div>
              <div className="flex items-center gap-2">
                <span className="w-3.5 h-3.5 rounded-full border-2 border-slate-900 bg-rose-600 inline-block shrink-0" />
                <span>Lingkaran Bertepi Tebal = Strike (WSR)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-sky-600 inline-block shrink-0" />
                <span>Lingkaran Standar = Patroli / Bahaya (WOR / WHR)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-4 h-0.5 bg-sky-700 inline-block shrink-0" />
                <span>Garis Putus Biru = Arah Aliran Angin WIII</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Charts Row: Daily Weather-Wildlife Trend + Time-of-Day Diurnal Profile */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Tren Harian Cuaca &amp; Aktivitas Satwa (WIB)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Batang menunjukkan jumlah kejadian satwa per hari; garis menampilkan suhu rata-rata (°C) dan curah hujan harian terdeduplikasi (mm).
            </p>
          </div>

          {analytics.dailyTrends.length === 0 ? (
            <div className="h-64 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 flex items-center justify-center text-xs text-slate-500">
              Belum ada rekaman harian cuaca atau satwa pada filter periode ini.
            </div>
          ) : (
            <div className="h-68 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={analytics.dailyTrends} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis yAxisId="left" tick={{ fontSize: 11 }} allowDecimals={false} />
                  <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar
                    yAxisId="left"
                    dataKey="wildlifeEvents"
                    name="Kejadian Satwa"
                    fill="#0284c7"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="avgTempC"
                    name="Suhu Rata (°C)"
                    stroke="#ea580c"
                    strokeWidth={2}
                    dot={{ r: 2.5 }}
                    connectNulls
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="rainfallTotalMm"
                    name="Hujan (mm)"
                    stroke="#0d9488"
                    strokeWidth={2}
                    dot={{ r: 2.5 }}
                    connectNulls
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Distribusi Waktu Harian (WIB) &amp; Kejadian Saat Hujan
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Perbandingan total kejadian satwa dan kejadian yang bertepatan dengan kondisi hujan/badai pada 5 segmen waktu Jakarta.
            </p>
          </div>

          <div className="h-68 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.timeBucketStats} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="bucket" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="eventsCount" name="Total Kejadian" fill="#0f172a" radius={[4, 4, 0, 0]} maxBarSize={32} />
                <Bar dataKey="rainyEventsCount" name="Saat Hujan / TS" fill="#0284c7" radius={[4, 4, 0, 0]} maxBarSize={32} />
                <Bar dataKey="strikeCount" name="Strike (WSR)" fill="#dc2626" radius={[4, 4, 0, 0]} maxBarSize={32} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Runway Wind & Hazard Exposure Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Paparan Angin &amp; Kejadian Satwa per Runway CGK (WIII)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Komponen headwind/crosswind dihitung menggunakan bearing sejati AIP WIII (068,3° / 248,3° True) terhadap angin permukaan terbaru.
            </p>
          </div>
          {analytics.activeWindVector.timestampWib && (
            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Angin acuan: {analytics.activeWindVector.timestampWib}
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2 pr-3 font-semibold">Runway</th>
                <th className="py-2 px-3 font-semibold text-right">Headwind ({`Ujung Utama`})</th>
                <th className="py-2 px-3 font-semibold text-right">Crosswind</th>
                <th className="py-2 px-3 font-semibold">Status Angin</th>
                <th className="py-2 px-3 font-semibold text-right">Event Angin ≥10 kt</th>
                <th className="py-2 px-3 font-semibold text-right">Total Event</th>
                <th className="py-2 pl-3 font-semibold text-right">Strike WSR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
              {analytics.runwayExposure.map((rw) => (
                <tr key={rw.runwayId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 pr-3 font-sans font-semibold text-slate-900 dark:text-white">
                    {rw.runwayLabel}
                    <div className="text-[11px] font-normal font-mono text-slate-500">{rw.trueBearings}</div>
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-800 dark:text-slate-200">
                    {rw.currentHeadwindKt !== null ? `${rw.currentHeadwindKt} kt (${rw.primaryEndId})` : 'N/A'}
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-800 dark:text-slate-200">
                    {rw.currentCrosswindKt !== null
                      ? `${rw.currentCrosswindKt} kt (${rw.crosswindFrom || '-'})`
                      : 'N/A'}
                  </td>
                  <td className="py-2.5 px-3 font-sans text-slate-700 dark:text-slate-300">{rw.windStatus}</td>
                  <td className="py-2.5 px-3 text-right text-slate-700 dark:text-slate-300">{rw.historicalHighWindEvents}</td>
                  <td className="py-2.5 px-3 text-right font-semibold text-slate-900 dark:text-white">
                    {rw.wildlifeEventsNearRunway}
                  </td>
                  <td className="py-2.5 pl-3 text-right text-rose-700 dark:text-rose-400 font-semibold">
                    {rw.strikesOnRunway}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Zone 1-6 x Weather Matrix Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Matriks Zona 1–6 Operasional WHU terhadap Parameter Meteorologi
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Ringkasan seluruh zona operasional CGK berdasarkan laporan terintegrasi dan snapshot cuaca pada rentang waktu pencocokan ±90 menit.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2 pr-3 font-semibold">Zona</th>
                <th className="py-2 px-2.5 font-semibold text-right">Event</th>
                <th className="py-2 px-2.5 font-semibold text-right">Ekor</th>
                <th className="py-2 px-2.5 font-semibold text-right">Strike</th>
                <th className="py-2 px-2.5 font-semibold text-right">Hujan</th>
                <th className="py-2 px-2.5 font-semibold text-right">Vis &lt;5 km</th>
                <th className="py-2 px-2.5 font-semibold text-right">TS</th>
                <th className="py-2 px-2.5 font-semibold text-right">Suhu Rata</th>
                <th className="py-2 px-2.5 font-semibold text-right">Angin Rata</th>
                <th className="py-2 pl-2.5 font-semibold">Spesies Terbanyak</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
              {analytics.zoneMatrix.map((z) => (
                <tr key={String(z.zoneId ?? 'other')} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 pr-3 font-sans font-medium text-slate-900 dark:text-white">{z.zoneLabel}</td>
                  <td className="py-2.5 px-2.5 text-right font-semibold text-slate-900 dark:text-white">{z.eventsCount}</td>
                  <td className="py-2.5 px-2.5 text-right text-slate-700 dark:text-slate-300">
                    {z.individualsCount.toLocaleString('id-ID')}
                  </td>
                  <td className="py-2.5 px-2.5 text-right text-rose-700 dark:text-rose-400 font-semibold">{z.strikeCount}</td>
                  <td className="py-2.5 px-2.5 text-right text-sky-700 dark:text-sky-400">{z.rainyEventsCount}</td>
                  <td className="py-2.5 px-2.5 text-right text-amber-700 dark:text-amber-400">{z.lowVisEventsCount}</td>
                  <td className="py-2.5 px-2.5 text-right text-slate-700 dark:text-slate-300">{z.thunderstormEventsCount}</td>
                  <td className="py-2.5 px-2.5 text-right text-slate-700 dark:text-slate-300">
                    {z.avgTempC !== null ? `${z.avgTempC}°C` : 'N/A'}
                  </td>
                  <td className="py-2.5 px-2.5 text-right text-slate-700 dark:text-slate-300">
                    {z.avgWindKt !== null ? `${z.avgWindKt} kt` : 'N/A'}
                  </td>
                  <td className="py-2.5 pl-2.5 font-sans text-slate-700 dark:text-slate-300">{z.topSpecies || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Executive Factual Insights & Correlation Summary */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>Ringkasan Analitis Faktual &amp; Atribusi Sumber Data</span>
        </h3>
        <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300 list-disc pl-5 leading-relaxed">
          {analytics.executiveNarratives.map((item, idx) => (
            <li key={idx}>{item}</li>
          ))}
        </ul>
      </div>
    </div>
  );
};
