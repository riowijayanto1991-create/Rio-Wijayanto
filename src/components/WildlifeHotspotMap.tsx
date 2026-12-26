import React, { useState, useEffect, useRef, useMemo } from 'react';
import L from 'leaflet';
import { 
  MapPin, 
  Layers, 
  Flame, 
  AlertTriangle, 
  ShieldAlert, 
  Crosshair, 
  Compass, 
  Filter, 
  Eye, 
  Share2, 
  Plus, 
  CheckCircle2, 
  Info, 
  Plane, 
  Bird, 
  Navigation,
  Sparkles,
  Maximize2,
  Minimize2,
  Search,
  Radio,
  RefreshCw,
  ExternalLink,
  GripHorizontal,
  ChevronDown,
  ChevronUp,
  Move,
  X,
  RotateCcw,
  Sliders,
  EyeOff,
  Ruler
} from 'lucide-react';
import { PatrolReport, OccurrenceReport, WildlifeStrikeReport } from '../types';
import {
  KKOP_DISCLAIMER_TEXT,
  KkopConfigDocument,
  KkopHatchPatternType,
  KkopRunwayCode,
  KkopSurface,
  KkopSurfaceTypeConfig
} from '../types/kkop';
import { cloneDefaultKkopConfig, matchSurfaceTypeConfig } from '../config/defaultKkopConfig';
import {
  findCoveringKkopSurfaces,
  geoJsonGeometryToLeafletLatLngs,
  getSimplificationToleranceByZoom
} from '../utils/kkopGeoUtils';
import { subscribeToKkopLayer } from '../services/kkopService';
import { KkopPointCheckDrawer } from './KkopPointCheckDrawer';
import { DEFAULT_AIRPORT_ARP } from '../utils/geoUtils';
import { 
  CGK_RUNWAYS, 
  CGK_AIRSIDE_ZONES, 
  identifyLocationFromCoordinates
} from '../utils/airsideGeoData';
import {
  EnrichedHotspotIncident,
  HabitatAttractantMapPoint,
  KKOP_INNER_HORIZONTAL_RADIUS_KM,
  WorObservationMapPoint,
  buildEnrichedHotspotIncidents,
  buildHabitatAttractantPoints,
  buildWorObservationMapPoints,
  summarizeHotspotTelemetry
} from '../utils/hotspotMapUtils';
import { sanitizeCorporateText } from '../utils/corporateTextRules';
import { useI18n } from '../i18n/I18nContext';
import { getDomainLabel, resolveCanonicalCode, formatZoneDisplayName } from '../i18n/domainCodes';
import { formatLocaleDateTime, formatLocaleNumber } from '../utils/i18nFormat';

const escapeHtml = (value: unknown): string => {
  const str = String(value ?? '');
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

// Injeksi pola arsir SVG diagonal untuk Radius 3 km (Merah), 5 km (Kuning), dan 13 km (Orange)
const injectLeafletHatchPattern = (map: L.Map) => {
  try {
    const overlayPane = map.getPanes().overlayPane;
    if (!overlayPane) return;
    let svg = overlayPane.querySelector('svg');
    if (!svg) return;

    let defs = svg.querySelector('defs');
    if (!defs) {
      defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
      svg.insertBefore(defs, svg.firstChild);
    }

    // 1. Pola Arsir Radius 3 km (Merah - Zona Bahaya Kritis)
    if (!defs.querySelector('#hatch-radius-3km')) {
      const pattern3 = document.createElementNS('http://www.w3.org/2000/svg', 'pattern');
      pattern3.setAttribute('id', 'hatch-radius-3km');
      pattern3.setAttribute('patternUnits', 'userSpaceOnUse');
      pattern3.setAttribute('width', '18');
      pattern3.setAttribute('height', '18');
      pattern3.setAttribute('patternTransform', 'rotate(45 0 0)');

      const bg3 = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      bg3.setAttribute('width', '18');
      bg3.setAttribute('height', '18');
      bg3.setAttribute('fill', '#ef4444');
      bg3.setAttribute('fill-opacity', '0.18');

      const line3a = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line3a.setAttribute('x1', '0');
      line3a.setAttribute('y1', '0');
      line3a.setAttribute('x2', '0');
      line3a.setAttribute('y2', '18');
      line3a.setAttribute('stroke', '#dc2626');
      line3a.setAttribute('stroke-width', '3.5');
      line3a.setAttribute('stroke-opacity', '0.85');

      const line3b = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line3b.setAttribute('x1', '9');
      line3b.setAttribute('y1', '0');
      line3b.setAttribute('x2', '9');
      line3b.setAttribute('y2', '18');
      line3b.setAttribute('stroke', '#b91c1c');
      line3b.setAttribute('stroke-width', '1.8');
      line3b.setAttribute('stroke-opacity', '0.65');

      pattern3.appendChild(bg3);
      pattern3.appendChild(line3a);
      pattern3.appendChild(line3b);
      defs.appendChild(pattern3);
    }

    // 2. Pola Arsir Radius 5 km (Kuning - Perimeter Airside)
    if (!defs.querySelector('#hatch-radius-5km')) {
      const pattern5 = document.createElementNS('http://www.w3.org/2000/svg', 'pattern');
      pattern5.setAttribute('id', 'hatch-radius-5km');
      pattern5.setAttribute('patternUnits', 'userSpaceOnUse');
      pattern5.setAttribute('width', '20');
      pattern5.setAttribute('height', '20');
      pattern5.setAttribute('patternTransform', 'rotate(45 0 0)');

      const bg5 = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      bg5.setAttribute('width', '20');
      bg5.setAttribute('height', '20');
      bg5.setAttribute('fill', '#eab308');
      bg5.setAttribute('fill-opacity', '0.15');

      const line5a = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line5a.setAttribute('x1', '0');
      line5a.setAttribute('y1', '0');
      line5a.setAttribute('x2', '0');
      line5a.setAttribute('y2', '20');
      line5a.setAttribute('stroke', '#ca8a04');
      line5a.setAttribute('stroke-width', '3.5');
      line5a.setAttribute('stroke-opacity', '0.85');

      const line5b = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line5b.setAttribute('x1', '10');
      line5b.setAttribute('y1', '0');
      line5b.setAttribute('x2', '10');
      line5b.setAttribute('y2', '20');
      line5b.setAttribute('stroke', '#eab308');
      line5b.setAttribute('stroke-width', '1.8');
      line5b.setAttribute('stroke-opacity', '0.65');

      pattern5.appendChild(bg5);
      pattern5.appendChild(line5a);
      pattern5.appendChild(line5b);
      defs.appendChild(pattern5);
    }

    // 3. Pola Arsir Radius 13 km (Orange - ICAO Doc 9137 7 NM)
    if (!defs.querySelector('#hatch-radius-13km')) {
      const pattern13 = document.createElementNS('http://www.w3.org/2000/svg', 'pattern');
      pattern13.setAttribute('id', 'hatch-radius-13km');
      pattern13.setAttribute('patternUnits', 'userSpaceOnUse');
      pattern13.setAttribute('width', '22');
      pattern13.setAttribute('height', '22');
      pattern13.setAttribute('patternTransform', 'rotate(45 0 0)');

      const bg13 = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      bg13.setAttribute('width', '22');
      bg13.setAttribute('height', '22');
      bg13.setAttribute('fill', '#f97316');
      bg13.setAttribute('fill-opacity', '0.14');

      const line13a = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line13a.setAttribute('x1', '0');
      line13a.setAttribute('y1', '0');
      line13a.setAttribute('x2', '0');
      line13a.setAttribute('y2', '22');
      line13a.setAttribute('stroke', '#ea580c');
      line13a.setAttribute('stroke-width', '3.5');
      line13a.setAttribute('stroke-opacity', '0.8');

      const line13b = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line13b.setAttribute('x1', '11');
      line13b.setAttribute('y1', '0');
      line13b.setAttribute('x2', '11');
      line13b.setAttribute('y2', '22');
      line13b.setAttribute('stroke', '#c2410c');
      line13b.setAttribute('stroke-width', '1.8');
      line13b.setAttribute('stroke-opacity', '0.55');

      pattern13.appendChild(bg13);
      pattern13.appendChild(line13a);
      pattern13.appendChild(line13b);
      defs.appendChild(pattern13);
    }
  } catch (err) {
    console.error('Error injecting SVG hatch patterns:', err);
  }
};

// Injeksi pola arsir SVG berbeda untuk tiap jenis kawasan KKOP pada kkopPane SVG renderer
const injectKkopHatchPatterns = (
  map: L.Map,
  surfaceTypes: KkopSurfaceTypeConfig[],
  fillOpacity: number
) => {
  try {
    const kkopPane = map.getPane('kkopPane');
    if (!kkopPane) return;
    const svg = kkopPane.querySelector('svg');
    if (!svg) return;

    let defs = svg.querySelector('defs');
    if (!defs) {
      defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
      svg.insertBefore(defs, svg.firstChild);
    }

    // Rebuild KKOP hatch pattern defs cleanly so opacity & color changes reflect immediately
    Array.from(defs.querySelectorAll('[data-kkop-pattern="true"]')).forEach((el) => el.remove());

    const buildPattern = (id: string, color: string, style: KkopHatchPatternType) => {
      const pattern = document.createElementNS('http://www.w3.org/2000/svg', 'pattern');
      pattern.setAttribute('id', id);
      pattern.setAttribute('data-kkop-pattern', 'true');
      pattern.setAttribute('patternUnits', 'userSpaceOnUse');
      pattern.setAttribute('width', '14');
      pattern.setAttribute('height', '14');

      const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      bg.setAttribute('width', '14');
      bg.setAttribute('height', '14');
      bg.setAttribute('fill', color);
      bg.setAttribute('fill-opacity', String(Math.max(0.08, fillOpacity * 0.45)));
      pattern.appendChild(bg);

      if (style === 'diagonal-pos' || style === 'diagonal-neg') {
        pattern.setAttribute('patternTransform', style === 'diagonal-pos' ? 'rotate(45 0 0)' : 'rotate(-45 0 0)');
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('x1', '0');
        line.setAttribute('y1', '0');
        line.setAttribute('x2', '0');
        line.setAttribute('y2', '14');
        line.setAttribute('stroke', color);
        line.setAttribute('stroke-width', '2.4');
        line.setAttribute('stroke-opacity', String(Math.min(1, fillOpacity + 0.35)));
        pattern.appendChild(line);
      } else if (style === 'crosshatch') {
        const l1 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        l1.setAttribute('x1', '0');
        l1.setAttribute('y1', '0');
        l1.setAttribute('x2', '14');
        l1.setAttribute('y2', '14');
        l1.setAttribute('stroke', color);
        l1.setAttribute('stroke-width', '2');
        l1.setAttribute('stroke-opacity', String(Math.min(1, fillOpacity + 0.35)));
        const l2 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        l2.setAttribute('x1', '14');
        l2.setAttribute('y1', '0');
        l2.setAttribute('x2', '0');
        l2.setAttribute('y2', '14');
        l2.setAttribute('stroke', color);
        l2.setAttribute('stroke-width', '2');
        l2.setAttribute('stroke-opacity', String(Math.min(1, fillOpacity + 0.35)));
        pattern.appendChild(l1);
        pattern.appendChild(l2);
      } else if (style === 'horizontal') {
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('x1', '0');
        line.setAttribute('y1', '7');
        line.setAttribute('x2', '14');
        line.setAttribute('y2', '7');
        line.setAttribute('stroke', color);
        line.setAttribute('stroke-width', '2.2');
        line.setAttribute('stroke-opacity', String(Math.min(1, fillOpacity + 0.35)));
        pattern.appendChild(line);
      } else if (style === 'vertical') {
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('x1', '7');
        line.setAttribute('y1', '0');
        line.setAttribute('x2', '7');
        line.setAttribute('y2', '14');
        line.setAttribute('stroke', color);
        line.setAttribute('stroke-width', '2.2');
        line.setAttribute('stroke-opacity', String(Math.min(1, fillOpacity + 0.35)));
        pattern.appendChild(line);
      } else {
        const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        circle.setAttribute('cx', '7');
        circle.setAttribute('cy', '7');
        circle.setAttribute('r', '2.5');
        circle.setAttribute('fill', color);
        circle.setAttribute('fill-opacity', String(Math.min(1, fillOpacity + 0.4)));
        pattern.appendChild(circle);
      }

      defs!.appendChild(pattern);
    };

    surfaceTypes.forEach((st) => {
      buildPattern(`kkop-hatch-${st.id}`, st.color, st.hatchPattern);
    });
    buildPattern('kkop-hatch-default', '#0284c7', 'diagonal-pos');
  } catch (err) {
    console.error('Error injecting KKOP SVG hatch patterns:', err);
  }
};

interface WildlifeHotspotMapProps {
  patrols: PatrolReport[];
  occurrences: OccurrenceReport[];
  strikes: WildlifeStrikeReport[];
  allPatrols?: PatrolReport[];
  allOccurrences?: OccurrenceReport[];
  allStrikes?: WildlifeStrikeReport[];
  initialSelectedId?: string;
  onPreviewReport?: (type: 'patrol' | 'occurrence' | 'strike', id: string) => void;
  onOpenBroadcast?: (type: 'PATROL' | 'OCCURRENCE' | 'STRIKE', report: any) => void;
  onOpenKkopAdmin?: () => void;
  onCreateReportWithLocation?: (
    type: 'occurrence' | 'strike', 
    locationData: { 
      latitude: number; 
      longitude: number; 
      gridLocation: string; 
      runwayTaxiway: string; 
      lokasi: string;
      distanceFromArpKm?: number;
    }
  ) => void;
}

export const WildlifeHotspotMap: React.FC<WildlifeHotspotMapProps> = ({
  patrols,
  occurrences,
  strikes,
  allPatrols,
  allOccurrences,
  allStrikes,
  initialSelectedId,
  onPreviewReport,
  onOpenBroadcast,
  onOpenKkopAdmin,
  onCreateReportWithLocation
}) => {
  const { t, lang } = useI18n();
  const tRef = useRef(t);
  const langRef = useRef(lang);
  tRef.current = t;
  langRef.current = lang;

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const layersGroupRef = useRef<L.LayerGroup | null>(null);
  const kkopLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const kkopRendererRef = useRef<L.SVG | null>(null);
  const pinMarkerRef = useRef<L.Marker | null>(null);

  // Map tile mode & zoom state (zoom drives geometry simplification)
  const [mapTileMode, setMapTileMode] = useState<'osm' | 'satellite'>('osm');
  const [mapZoom, setMapZoom] = useState<number>(14);

  // Interactive Pinpoint Mode state
  const [isPinpointMode, setIsPinpointMode] = useState<boolean>(false);
  const [selectedPoint, setSelectedPoint] = useState<{
    latitude: number;
    longitude: number;
    nearestZone: string;
    estimatedGrid: string;
    distanceFromArpKm: number;
    bearingDegree: number;
    cardinalDirection: string;
    isWithinAirsidePerimeter: boolean;
  } | null>(null);

  // Filters
  const [selectedType, setSelectedType] = useState<'ALL' | 'STRIKE' | 'OCCURRENCE'>('ALL');
  const [selectedArea, setSelectedArea] = useState<string>('ALL');
  const [coordSourceFilter, setCoordSourceFilter] = useState<'ALL' | 'GPS_ONLY'>('ALL');
  const [useAllFirebasePeriod, setUseAllFirebasePeriod] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [timeFilter, setTimeFilter] = useState<'ALL' | '24H' | '7D' | '30D'>('ALL');
  const [showHeatHalos, setShowHeatHalos] = useState<boolean>(true);
  const [showWorLayer, setShowWorLayer] = useState<boolean>(true);
  const [showHabitatAttractantsLayer, setShowHabitatAttractantsLayer] = useState<boolean>(true);
  const [showRunwayLines, setShowRunwayLines] = useState<boolean>(true);
  const [showRadiusRings, setShowRadiusRings] = useState<boolean>(true);
  const [showZoneOverlay, setShowZoneOverlay] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  // KKOP Layer State (aktif langsung agar poligon & radius KKOP tampil real-time dari Firestore)
  const [showKkopLayer, setShowKkopLayer] = useState<boolean>(true);
  const [isKkopPanelOpen, setIsKkopPanelOpen] = useState<boolean>(false);
  const [isKkopCheckerOpen, setIsKkopCheckerOpen] = useState<boolean>(false);
  const [kkopSurfaces, setKkopSurfaces] = useState<KkopSurface[]>([]);
  const [kkopConfig, setKkopConfig] = useState<KkopConfigDocument>(() => cloneDefaultKkopConfig());
  const [kkopLoaded, setKkopLoaded] = useState<boolean>(false);
  const [kkopIsStale, setKkopIsStale] = useState<boolean>(false);
  const [kkopCachedAt, setKkopCachedAt] = useState<string | null>(null);
  const [kkopOpacity, setKkopOpacity] = useState<number>(0.42);
  const [enabledKkopTypeIds, setEnabledKkopTypeIds] = useState<Record<string, boolean>>({});
  const [enabledKkopRunways, setEnabledKkopRunways] = useState<Record<KkopRunwayCode, boolean>>({
    '06/24': true,
    '07L/25R': true,
    '07R/25L': true,
    UMUM: true
  });

  // Refs for fresh KKOP state inside Leaflet map click listener
  const kkopSurfacesRef = useRef<KkopSurface[]>(kkopSurfaces);
  const kkopConfigRef = useRef<KkopConfigDocument>(kkopConfig);
  const showKkopLayerRef = useRef<boolean>(showKkopLayer);
  kkopSurfacesRef.current = kkopSurfaces;
  kkopConfigRef.current = kkopConfig;
  showKkopLayerRef.current = showKkopLayer;

  // Floating & Non-Fixed Legend State (Tidak fix agar tidak mengganggu peta)
  const [isLegendOpen, setIsLegendOpen] = useState<boolean>(true);
  const [isLegendCollapsed, setIsLegendCollapsed] = useState<boolean>(false);
  const [legendCorner, setLegendCorner] = useState<'bottom-left' | 'bottom-right' | 'top-left' | 'top-right'>('bottom-left');
  const [legendPosition, setLegendPosition] = useState<{ x: number; y: number } | null>(null);
  const [isDraggingLegend, setIsDraggingLegend] = useState<boolean>(false);
  const dragStartRef = useRef<{ startX: number; startY: number; initialLeft: number; initialTop: number } | null>(null);
  const legendRef = useRef<HTMLDivElement | null>(null);

  const activeSourcePatrols = useMemo(
    () => (useAllFirebasePeriod && allPatrols ? allPatrols : patrols),
    [useAllFirebasePeriod, allPatrols, patrols]
  );

  const activeSourceStrikes = useMemo(
    () => (useAllFirebasePeriod && allStrikes ? allStrikes : strikes),
    [useAllFirebasePeriod, allStrikes, strikes]
  );

  const activeSourceOccurrences = useMemo(
    () => (useAllFirebasePeriod && allOccurrences ? allOccurrences : occurrences),
    [useAllFirebasePeriod, allOccurrences, occurrences]
  );

  const enrichedAllIncidents = useMemo<EnrichedHotspotIncident[]>(
    () => buildEnrichedHotspotIncidents(activeSourceStrikes, activeSourceOccurrences, kkopSurfaces),
    [activeSourceStrikes, activeSourceOccurrences, kkopSurfaces]
  );

  const worMapPoints = useMemo<WorObservationMapPoint[]>(
    () => buildWorObservationMapPoints(activeSourcePatrols, kkopSurfaces),
    [activeSourcePatrols, kkopSurfaces]
  );

  const habitatAttractantPoints = useMemo<HabitatAttractantMapPoint[]>(
    () => buildHabitatAttractantPoints(activeSourcePatrols, activeSourceOccurrences),
    [activeSourcePatrols, activeSourceOccurrences]
  );

  const filteredWorPoints = useMemo<WorObservationMapPoint[]>(() => {
    let list = worMapPoints;
    if (coordSourceFilter === 'GPS_ONLY') {
      list = list.filter((w) => w.hasExplicitFirebaseGps);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((w) => w.searchBlob.includes(q));
    }
    return list;
  }, [worMapPoints, coordSourceFilter, searchQuery]);

  const filteredHabitatPoints = useMemo<HabitatAttractantMapPoint[]>(() => {
    let list = habitatAttractantPoints;
    if (coordSourceFilter === 'GPS_ONLY') {
      list = list.filter((h) => h.hasExplicitFirebaseGps);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((h) => h.searchBlob.includes(q));
    }
    return list;
  }, [habitatAttractantPoints, coordSourceFilter, searchQuery]);

  const telemetrySummary = useMemo(
    () => summarizeHotspotTelemetry(enrichedAllIncidents),
    [enrichedAllIncidents]
  );

  // Filter incident datasets (Wildlife Strike / WSR & Occurrence / WHR yang diplot di peta)
  const filteredIncidents = useMemo<EnrichedHotspotIncident[]>(() => {
    const now = new Date().getTime();

    const isWithinTime = (dateStr: string) => {
      if (timeFilter === 'ALL') return true;
      try {
        const itemDate = new Date(dateStr).getTime();
        if (isNaN(itemDate)) return true;
        const diffHours = (now - itemDate) / (1000 * 60 * 60);
        if (timeFilter === '24H') return diffHours <= 24;
        if (timeFilter === '7D') return diffHours <= 24 * 7;
        if (timeFilter === '30D') return diffHours <= 24 * 30;
      } catch {
        return true;
      }
      return true;
    };

    let combined = enrichedAllIncidents.filter((item) => isWithinTime(item.createdAt));

    // Filter by type
    if (selectedType === 'STRIKE') combined = combined.filter(i => i.type === 'strike');
    else if (selectedType === 'OCCURRENCE') combined = combined.filter(i => i.type === 'occurrence');

    // Filter by Firebase GPS coordinate source
    if (coordSourceFilter === 'GPS_ONLY') {
      combined = combined.filter((i) => i.hasExplicitFirebaseGps);
    }

    // Filter by runway / area
    if (selectedArea !== 'ALL') {
      combined = combined.filter(i => {
        const blob = `${i.location} ${i.runwayTaxiway} ${i.gridLocation}`.toLowerCase();
        if (selectedArea === 'RWY_07L_25R') return blob.includes('07l') || blob.includes('25r') || blob.includes('rwy 2') || blob.includes('runway 2');
        if (selectedArea === 'RWY_07R_25L') return blob.includes('07r') || blob.includes('25l') || blob.includes('rwy 1') || blob.includes('runway 1');
        if (selectedArea === 'RWY_06_24') return blob.includes('06') || blob.includes('24') || blob.includes('rwy 3') || blob.includes('runway 3');
        if (selectedArea === 'TAXIWAY') return blob.includes('twy') || blob.includes('taxiway') || blob.includes('november') || blob.includes('papa');
        if (selectedArea === 'APRON') return blob.includes('apron') || blob.includes('terminal') || blob.includes('stand');
        return true;
      });
    }

    // Filter by search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      combined = combined.filter(i => i.searchBlob.includes(q));
    }

    return combined;
  }, [enrichedAllIncidents, selectedType, coordSourceFilter, selectedArea, searchQuery, timeFilter]);

  // Aggregate hotspot clusters / summary (berdasarkan insiden strike & occurrence)
  const hotspotAnalysis = useMemo(() => {
    const areaCounts: Record<string, { label: string; strikes: number; occurrences: number }> = {
      RWY_07L_25R: { label: t('maps.hotspot.areaRwy07L'), strikes: 0, occurrences: 0 },
      RWY_07R_25L: { label: t('maps.hotspot.areaRwy07R'), strikes: 0, occurrences: 0 },
      RWY_06_24: { label: t('maps.hotspot.areaRwy06'), strikes: 0, occurrences: 0 },
      TAXIWAY_INFIELD: { label: t('maps.hotspot.areaTaxiwayInfield'), strikes: 0, occurrences: 0 },
      RETENTION_DRAINAGE: { label: t('maps.hotspot.areaRetention'), strikes: 0, occurrences: 0 }
    };

    filteredIncidents.forEach(inc => {
      const text = `${inc.location} ${inc.runwayTaxiway}`.toLowerCase();
      let target = 'TAXIWAY_INFIELD';

      if (text.includes('07l') || text.includes('25r') || text.includes('rwy 2')) target = 'RWY_07L_25R';
      else if (text.includes('07r') || text.includes('25l') || text.includes('rwy 1')) target = 'RWY_07R_25L';
      else if (text.includes('06') || text.includes('24') || text.includes('rwy 3')) target = 'RWY_06_24';
      else if (text.includes('kolam') || text.includes('drainase') || text.includes('retensi')) target = 'RETENTION_DRAINAGE';

      if (inc.type === 'strike') areaCounts[target].strikes++;
      else if (inc.type === 'occurrence') areaCounts[target].occurrences++;
    });

    return Object.entries(areaCounts)
      .map(([id, counts]) => ({
        id,
        name: counts.label,
        strikes: counts.strikes,
        occurrences: counts.occurrences,
        totalHazard: counts.strikes * 3 + counts.occurrences * 2
      }))
      .sort((a, b) => b.totalHazard - a.totalHazard);
  }, [filteredIncidents, t]);

  // Initialize Leaflet Map
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current, {
        center: [DEFAULT_AIRPORT_ARP.latitude, DEFAULT_AIRPORT_ARP.longitude],
        zoom: 14,
        minZoom: 9,
        maxZoom: 18,
        zoomControl: false
      });

      // Add Zoom Control at bottom-right
      L.control.zoom({ position: 'bottomright' }).addTo(map);

      // Add scale control
      L.control.scale({ imperial: false, metric: true, position: 'bottomleft' }).addTo(map);

      // Custom low z-index pane so KKOP polygons always sit BELOW ICAO Radius (400) & Markers (600)
      const kkopPane = map.createPane('kkopPane');
      kkopPane.style.zIndex = '350';
      kkopRendererRef.current = L.svg({ pane: 'kkopPane' });
      const kkopGroup = L.layerGroup().addTo(map);
      kkopLayerGroupRef.current = kkopGroup;

      // Create Layer Group for Radius ICAO, Runways, and Incident Markers
      const layerGroup = L.layerGroup().addTo(map);
      layersGroupRef.current = layerGroup;
      mapInstanceRef.current = map;

      map.on('zoomend', () => {
        setMapZoom(map.getZoom());
      });

      // Click event for interactive pinpoint marking & KKOP area popup inspection
      map.on('click', (e: L.LeafletMouseEvent) => {
        const { lat, lng } = e.latlng;
        const locInfo = identifyLocationFromCoordinates(lat, lng);
        const roundedLat = parseFloat(lat.toFixed(5));
        const roundedLng = parseFloat(lng.toFixed(5));
        setSelectedPoint({
          latitude: roundedLat,
          longitude: roundedLng,
          ...locInfo
        });

        const activeKkopSurfaces = kkopSurfacesRef.current.filter((s) => s.aktif);
        if (showKkopLayerRef.current && activeKkopSurfaces.length > 0) {
          const covering = findCoveringKkopSurfaces(roundedLat, roundedLng, activeKkopSurfaces);
          if (covering.length > 0) {
            const distinctDatums = Array.from(
              new Set(covering.map((s) => s.batasKetinggian.datum))
            );
            const sortedByHeight = [...covering].sort(
              (a, b) => a.batasKetinggian.nilai - b.batasKetinggian.nilai
            );
            const strictest = sortedByHeight[0];
            const versionNum = kkopConfigRef.current.activeVersion || strictest.versi || 1;

            const surfaceListHtml = covering
              .map(
                (s) => `
                  <li style="margin-bottom:4px;">
                    <strong>${s.jenisKawasan}</strong> (${s.runwayTerkait}) —
                    <span style="font-family:monospace;font-weight:700;">${s.batasKetinggian.nilai} m ${s.batasKetinggian.datum}</span>
                  </li>`
              )
              .join('');

            const popupBtnId = `btn-cek-kkop-popup-${Date.now()}`;
            const tt = tRef.current;
            const kkopPopupHtml = `
              <div style="font-size:16px;line-height:1.4;min-width:250px;max-width:320px;color:#0f172a;">
                <div style="font-weight:800;font-size:16px;margin-bottom:6px;border-bottom:1px solid #cbd5e1;padding-bottom:6px;">
                  ${escapeHtml(tt('maps.hotspot.kkopPopupTitle', { lat: roundedLat, lng: roundedLng }))}
                </div>
                <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:8px;margin-bottom:8px;">
                  <div style="font-size:16px;">${escapeHtml(tt('maps.hotspot.kkopStrictestLimit'))}</div>
                  <div style="font-weight:800;color:#b91c1c;font-size:18px;font-family:monospace;">
                    ${
                      distinctDatums.length === 1
                        ? `${strictest.batasKetinggian.nilai} m (${strictest.batasKetinggian.datum})`
                        : escapeHtml(tt('maps.hotspot.kkopSeeDatumList', { datums: distinctDatums.join(' / ') }))
                    }
                  </div>
                  <div style="font-size:16px;color:#334155;">
                    ${escapeHtml(tt('maps.hotspot.kkopRelatedRunways'))} <strong>${escapeHtml(Array.from(new Set(covering.map((c) => c.runwayTerkait))).join(', '))}</strong>
                  </div>
                </div>
                <div style="font-weight:700;margin-bottom:4px;">${escapeHtml(tt('maps.hotspot.kkopCoveringZones', { count: covering.length }))}</div>
                <ul style="padding-left:18px;margin:0 0 8px 0;">${surfaceListHtml}</ul>
                <div style="font-size:16px;color:#334155;margin-bottom:6px;">
                  ${tt('maps.hotspot.kkopDocVersion', { nomor: escapeHtml(strictest.sumberDokumen.nomor), tanggal: escapeHtml(strictest.sumberDokumen.tanggal), version: versionNum })}
                </div>
                <div style="background:#fffbeb;border:1px solid #fcd34d;color:#78350f;padding:6px 8px;border-radius:8px;font-size:16px;margin-bottom:8px;">
                  ${escapeHtml(tt('maps.hotspot.kkopDisclaimer'))}
                </div>
                <button
                  id="${popupBtnId}"
                  type="button"
                  style="width:100%;padding:8px 12px;border-radius:8px;background:#0284c7;color:#ffffff;font-weight:700;font-size:16px;border:none;cursor:pointer;"
                >
                  ${escapeHtml(tt('maps.hotspot.checkKkopHereBtn'))}
                </button>
              </div>
            `;

            const popup = L.popup({ maxWidth: 340 })
              .setLatLng(e.latlng)
              .setContent(kkopPopupHtml)
              .openOn(map);

            setTimeout(() => {
              const btn = document.getElementById(popupBtnId);
              if (btn) {
                btn.onclick = () => {
                  map.closePopup(popup);
                  setIsKkopCheckerOpen(true);
                };
              }
            }, 40);
          }
        }
      });
    }

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
      layersGroupRef.current = null;
      kkopLayerGroupRef.current = null;
      kkopRendererRef.current = null;
      pinMarkerRef.current = null;
    };
  }, []);

  // Lazy-load & subscribe to KKOP layer only when KKOP is toggled ON, Cek KKOP is opened, or after idle
  useEffect(() => {
    if (!showKkopLayer && !isKkopCheckerOpen && !kkopLoaded) {
      return;
    }

    setKkopLoaded(true);
    const unsubscribe = subscribeToKkopLayer((snap) => {
      setKkopSurfaces(snap.surfaces);
      setKkopConfig(snap.config);
      setKkopIsStale(snap.isStaleOrOffline);
      setKkopCachedAt(snap.cachedAt);
      setEnabledKkopTypeIds((prev) => {
        const next = { ...prev };
        snap.config.surfaceTypes.forEach((t) => {
          if (next[t.id] === undefined) next[t.id] = t.aktif;
        });
        return next;
      });
    });

    return () => {
      unsubscribe();
    };
  }, [showKkopLayer, isKkopCheckerOpen, kkopLoaded]);

  // Handler untuk mengarahkan kamera langsung ke seluruh luasan Radius 13 km ICAO
  const handleFocus13km = () => {
    const map = mapInstanceRef.current;
    if (!map) return;
    setShowRadiusRings(true);
    const latDelta = 13 / 111.32;
    const lngDelta = 13 / (111.32 * Math.cos(DEFAULT_AIRPORT_ARP.latitude * (Math.PI / 180)));
    const southWest = L.latLng(DEFAULT_AIRPORT_ARP.latitude - latDelta * 1.08, DEFAULT_AIRPORT_ARP.longitude - lngDelta * 1.08);
    const northEast = L.latLng(DEFAULT_AIRPORT_ARP.latitude + latDelta * 1.08, DEFAULT_AIRPORT_ARP.longitude + lngDelta * 1.08);
    map.flyToBounds(L.latLngBounds(southWest, northEast), { duration: 1.2, padding: [25, 25] });
  };

  // Handler untuk mengarahkan kamera ke Radius 4.0 km (KKOP Permukaan Horizontal Dalam)
  const handleFocus4km = () => {
    const map = mapInstanceRef.current;
    if (!map) return;
    setShowRadiusRings(true);
    setShowKkopLayer(true);
    const r = KKOP_INNER_HORIZONTAL_RADIUS_KM;
    const latDelta = r / 111.32;
    const lngDelta = r / (111.32 * Math.cos(DEFAULT_AIRPORT_ARP.latitude * (Math.PI / 180)));
    const southWest = L.latLng(DEFAULT_AIRPORT_ARP.latitude - latDelta * 1.08, DEFAULT_AIRPORT_ARP.longitude - lngDelta * 1.08);
    const northEast = L.latLng(DEFAULT_AIRPORT_ARP.latitude + latDelta * 1.08, DEFAULT_AIRPORT_ARP.longitude + lngDelta * 1.08);
    map.flyToBounds(L.latLngBounds(southWest, northEast), { duration: 1.2, padding: [25, 25] });
  };

  // Handler untuk mengarahkan kamera langsung ke luasan Radius 5 km Kuning
  const handleFocus5km = () => {
    const map = mapInstanceRef.current;
    if (!map) return;
    setShowRadiusRings(true);
    const latDelta = 5 / 111.32;
    const lngDelta = 5 / (111.32 * Math.cos(DEFAULT_AIRPORT_ARP.latitude * (Math.PI / 180)));
    const southWest = L.latLng(DEFAULT_AIRPORT_ARP.latitude - latDelta * 1.08, DEFAULT_AIRPORT_ARP.longitude - lngDelta * 1.08);
    const northEast = L.latLng(DEFAULT_AIRPORT_ARP.latitude + latDelta * 1.08, DEFAULT_AIRPORT_ARP.longitude + lngDelta * 1.08);
    map.flyToBounds(L.latLngBounds(southWest, northEast), { duration: 1.2, padding: [25, 25] });
  };

  // Handler untuk mengarahkan kamera langsung ke luasan Radius 3 km Merah
  const handleFocus3km = () => {
    const map = mapInstanceRef.current;
    if (!map) return;
    setShowRadiusRings(true);
    const latDelta = 3 / 111.32;
    const lngDelta = 3 / (111.32 * Math.cos(DEFAULT_AIRPORT_ARP.latitude * (Math.PI / 180)));
    const southWest = L.latLng(DEFAULT_AIRPORT_ARP.latitude - latDelta * 1.08, DEFAULT_AIRPORT_ARP.longitude - lngDelta * 1.08);
    const northEast = L.latLng(DEFAULT_AIRPORT_ARP.latitude + latDelta * 1.08, DEFAULT_AIRPORT_ARP.longitude + lngDelta * 1.08);
    map.flyToBounds(L.latLngBounds(southWest, northEast), { duration: 1.2, padding: [25, 25] });
  };

  // Fokus otomatis ke seluruh titik koordinat kejadian satwa yang aktif
  const handleFitAllIncidents = () => {
    const map = mapInstanceRef.current;
    if (!map || filteredIncidents.length === 0) return;
    if (filteredIncidents.length === 1) {
      map.flyTo(filteredIncidents[0].coords, 15, { duration: 1.0 });
      return;
    }
    const bounds = L.latLngBounds(filteredIncidents.map((i) => i.coords));
    map.flyToBounds(bounds, { duration: 1.0, padding: [45, 45], maxZoom: 16 });
  };

  // Dragging event handlers untuk legenda floating agar tidak fixed dan tidak menghalangi peta
  const handleLegendMouseDown = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    const rect = legendRef.current?.getBoundingClientRect();
    const containerRect = mapContainerRef.current?.getBoundingClientRect();
    if (!rect || !containerRect) return;

    dragStartRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      initialLeft: rect.left - containerRect.left,
      initialTop: rect.top - containerRect.top
    };
    setIsDraggingLegend(true);
  };

  const handleLegendTouchStart = (e: React.TouchEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    const rect = legendRef.current?.getBoundingClientRect();
    const containerRect = mapContainerRef.current?.getBoundingClientRect();
    if (!rect || !containerRect) return;

    dragStartRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      initialLeft: rect.left - containerRect.left,
      initialTop: rect.top - containerRect.top
    };
    setIsDraggingLegend(true);
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDraggingLegend || !dragStartRef.current || !mapContainerRef.current) return;
      const containerRect = mapContainerRef.current.getBoundingClientRect();
      const deltaX = e.clientX - dragStartRef.current.startX;
      const deltaY = e.clientY - dragStartRef.current.startY;

      const newLeft = Math.max(10, Math.min(containerRect.width - 250, dragStartRef.current.initialLeft + deltaX));
      const newTop = Math.max(10, Math.min(containerRect.height - 80, dragStartRef.current.initialTop + deltaY));

      setLegendPosition({ x: newLeft, y: newTop });
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!isDraggingLegend || !dragStartRef.current || !mapContainerRef.current || e.touches.length !== 1) return;
      const touch = e.touches[0];
      const containerRect = mapContainerRef.current.getBoundingClientRect();
      const deltaX = touch.clientX - dragStartRef.current.startX;
      const deltaY = touch.clientY - dragStartRef.current.startY;

      const newLeft = Math.max(10, Math.min(containerRect.width - 250, dragStartRef.current.initialLeft + deltaX));
      const newTop = Math.max(10, Math.min(containerRect.height - 80, dragStartRef.current.initialTop + deltaY));

      setLegendPosition({ x: newLeft, y: newTop });
    };

    const handleEnd = () => {
      setIsDraggingLegend(false);
      dragStartRef.current = null;
    };

    if (isDraggingLegend) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleEnd);
      window.addEventListener('touchmove', handleTouchMove);
      window.addEventListener('touchend', handleEnd);
    }

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleEnd);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleEnd);
    };
  }, [isDraggingLegend]);

  // Update Base Tile Layer
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    // Find and remove existing tile layer
    map.eachLayer((layer) => {
      if (layer instanceof L.TileLayer) {
        map.removeLayer(layer);
      }
    });

    if (mapTileMode === 'satellite') {
      // ESRI World Imagery (High-Res Airfield Satellite Imagery)
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        attribution: '&copy; Esri &amp; Airfield Satellite Data',
        maxZoom: 18
      }).addTo(map);
    } else {
      // OpenStreetMap Carto Standard
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 18,
        subdomains: ['a', 'b', 'c']
      }).addTo(map);
    }
  }, [mapTileMode]);

  // Update Airside Geometries & Incident Markers
  useEffect(() => {
    const map = mapInstanceRef.current;
    const layerGroup = layersGroupRef.current;
    if (!map || !layerGroup) return;

    // Clear previous drawings in layer group
    layerGroup.clearLayers();

    // 1. Draw Operational Radius Rings with Hatched Patterns (13km Orange, 5km Kuning, 3km Merah)
    if (showRadiusRings) {
      injectLeafletHatchPattern(map);

      // --- A. RADIUS 13.0 KM (ORANGE - ICAO DOC 9137 7 NM) ---
      const casing13km = L.circle([DEFAULT_AIRPORT_ARP.latitude, DEFAULT_AIRPORT_ARP.longitude], {
        radius: 13000,
        color: '#7c2d12',
        weight: 6,
        opacity: 0.35,
        fill: false,
        interactive: false
      });
      layerGroup.addLayer(casing13km);

      const perimeter13km = L.circle([DEFAULT_AIRPORT_ARP.latitude, DEFAULT_AIRPORT_ARP.longitude], {
        radius: 13000,
        color: '#ea580c', // Orange
        weight: 3.5,
        dashArray: '14, 8',
        opacity: 0.95,
        fill: false
      });
      perimeter13km.bindTooltip(
        t('maps.hotspot.radius13Tooltip'),
        { sticky: true, className: 'leaflet-custom-tooltip' }
      );
      layerGroup.addLayer(perimeter13km);

      const hatch13km = L.circle([DEFAULT_AIRPORT_ARP.latitude, DEFAULT_AIRPORT_ARP.longitude], {
        radius: 13000,
        color: '#ea580c',
        weight: 1,
        fillColor: '#f97316',
        fillOpacity: 0.18,
        className: 'leaflet-13km-hatch-circle'
      });
      hatch13km.bindPopup(`
        <div class="p-3 text-xs font-sans min-w-[270px] space-y-2">
          <div class="flex items-center gap-2 border-b border-orange-200 pb-2">
            <span class="px-2 py-0.5 rounded bg-orange-600 text-white font-bold text-xs">ICAO DOC 9137</span>
            <div>
              <h4 class="font-bold text-slate-900 text-sm">${escapeHtml(t('maps.hotspot.radius13Title'))}</h4>
              <p class="text-[10px] text-orange-700 font-medium">${escapeHtml(t('maps.hotspot.radius13Sub'))}</p>
            </div>
          </div>
          <p class="text-slate-600 text-[11px] leading-relaxed">
            ${t('maps.hotspot.radius13Body')}
          </p>
          <div class="bg-orange-50 p-2.5 rounded-lg border border-orange-200 text-[10px] space-y-1 font-mono text-orange-900">
            <div>${escapeHtml(t('maps.hotspot.radius13Center', { lat: DEFAULT_AIRPORT_ARP.latitude, lng: DEFAULT_AIRPORT_ARP.longitude }))}</div>
            <div>${escapeHtml(t('maps.hotspot.radius13Area'))}</div>
            <div>${escapeHtml(t('maps.hotspot.radius13Hatch'))}</div>
          </div>
        </div>
      `);
      layerGroup.addLayer(hatch13km);
      const hatchEl13 = hatch13km.getElement();
      if (hatchEl13) {
        hatchEl13.setAttribute('fill', 'url(#hatch-radius-13km)');
        hatchEl13.setAttribute('fill-opacity', '1');
      }

      // Pin arah mata angin di lingkar 13 km
      const cardinalPoints13 = [
        { label: t('maps.hotspot.radius13North'), lat: DEFAULT_AIRPORT_ARP.latitude + (13 / 111.32), lng: DEFAULT_AIRPORT_ARP.longitude },
        { label: t('maps.hotspot.radius13South'), lat: DEFAULT_AIRPORT_ARP.latitude - (13 / 111.32), lng: DEFAULT_AIRPORT_ARP.longitude },
        { label: t('maps.hotspot.radius13East'), lat: DEFAULT_AIRPORT_ARP.latitude, lng: DEFAULT_AIRPORT_ARP.longitude + (13 / (111.32 * Math.cos(DEFAULT_AIRPORT_ARP.latitude * (Math.PI / 180)))) },
        { label: t('maps.hotspot.radius13West'), lat: DEFAULT_AIRPORT_ARP.latitude, lng: DEFAULT_AIRPORT_ARP.longitude - (13 / (111.32 * Math.cos(DEFAULT_AIRPORT_ARP.latitude * (Math.PI / 180)))) }
      ];

      cardinalPoints13.forEach(pt => {
        const marker = L.marker([pt.lat, pt.lng], {
          icon: L.divIcon({
            className: 'cardinal-13km-icon',
            html: `
              <div class="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-orange-600/95 text-white font-bold text-[10px] shadow-lg border border-orange-200 whitespace-nowrap backdrop-blur-sm pointer-events-auto transform -translate-x-1/2 -translate-y-1/2 cursor-pointer hover:scale-105 transition-transform">
                <span class="w-1.5 h-1.5 rounded-full bg-orange-200 animate-pulse"></span>
                <span>${escapeHtml(t('maps.hotspot.radius13Badge'))}</span>
              </div>
            `,
            iconSize: [0, 0]
          }),
          interactive: true
        });
        marker.bindTooltip(pt.label, { sticky: true, className: 'leaflet-custom-tooltip' });
        layerGroup.addLayer(marker);
      });

      // --- B. RADIUS 5.0 KM (KUNING - PERIMETER AIRSIDE & FASILITAS) ---
      const casing5km = L.circle([DEFAULT_AIRPORT_ARP.latitude, DEFAULT_AIRPORT_ARP.longitude], {
        radius: 5000,
        color: '#713f12',
        weight: 5,
        opacity: 0.35,
        fill: false,
        interactive: false
      });
      layerGroup.addLayer(casing5km);

      const perimeter5km = L.circle([DEFAULT_AIRPORT_ARP.latitude, DEFAULT_AIRPORT_ARP.longitude], {
        radius: 5000,
        color: '#ca8a04', // Kuning
        weight: 3.5,
        dashArray: '10, 6',
        opacity: 0.95,
        fill: false
      });
      perimeter5km.bindTooltip(
        t('maps.hotspot.radius5Tooltip'),
        { sticky: true, className: 'leaflet-custom-tooltip' }
      );
      layerGroup.addLayer(perimeter5km);

      const hatch5km = L.circle([DEFAULT_AIRPORT_ARP.latitude, DEFAULT_AIRPORT_ARP.longitude], {
        radius: 5000,
        color: '#ca8a04',
        weight: 1,
        fillColor: '#eab308',
        fillOpacity: 0.2,
        className: 'leaflet-5km-hatch-circle'
      });
      hatch5km.bindPopup(`
        <div class="p-3 text-xs font-sans min-w-[260px] space-y-2">
          <div class="flex items-center gap-2 border-b border-yellow-200 pb-2">
            <span class="px-2 py-0.5 rounded bg-yellow-500 text-slate-900 font-bold text-xs">RADIUS 5 KM</span>
            <div>
              <h4 class="font-bold text-slate-900 text-sm">${escapeHtml(t('maps.hotspot.radius5Title'))}</h4>
              <p class="text-[10px] text-yellow-800 font-medium">${escapeHtml(t('maps.hotspot.radius5Sub'))}</p>
            </div>
          </div>
          <p class="text-slate-600 text-[11px] leading-relaxed">
            ${escapeHtml(t('maps.hotspot.radius5Body'))}
          </p>
          <div class="bg-yellow-50 p-2 rounded-lg border border-yellow-200 text-[10px] space-y-1 font-mono text-yellow-900">
            <div>${escapeHtml(t('maps.hotspot.radius5Area'))}</div>
            <div>${escapeHtml(t('maps.hotspot.radius5Hatch'))}</div>
          </div>
        </div>
      `);
      layerGroup.addLayer(hatch5km);
      const hatchEl5 = hatch5km.getElement();
      if (hatchEl5) {
        hatchEl5.setAttribute('fill', 'url(#hatch-radius-5km)');
        hatchEl5.setAttribute('fill-opacity', '1');
      }

      // Pin arah mata angin di lingkar 5 km (Utara & Selatan)
      const cardinalPoints5 = [
        { label: t('maps.hotspot.radius5North'), lat: DEFAULT_AIRPORT_ARP.latitude + (5 / 111.32), lng: DEFAULT_AIRPORT_ARP.longitude },
        { label: t('maps.hotspot.radius5South'), lat: DEFAULT_AIRPORT_ARP.latitude - (5 / 111.32), lng: DEFAULT_AIRPORT_ARP.longitude }
      ];
      cardinalPoints5.forEach(pt => {
        const marker = L.marker([pt.lat, pt.lng], {
          icon: L.divIcon({
            className: 'cardinal-5km-icon',
            html: `
              <div class="flex items-center gap-1 px-2 py-0.5 rounded-full bg-yellow-500 text-slate-900 font-bold text-[9.5px] shadow-md border border-yellow-200 whitespace-nowrap transform -translate-x-1/2 -translate-y-1/2 pointer-events-auto">
                <span class="w-1.5 h-1.5 rounded-full bg-yellow-900"></span>
                <span>${escapeHtml(t('maps.hotspot.radius5Badge'))}</span>
              </div>
            `,
            iconSize: [0, 0]
          }),
          interactive: true
        });
        marker.bindTooltip(pt.label, { sticky: true, className: 'leaflet-custom-tooltip' });
        layerGroup.addLayer(marker);
      });

      // --- B2. RADIUS 4.0 KM (INDIGO - KKOP PERMUKAAN HORIZONTAL DALAM / IHS) ---
      if (showKkopLayer) {
        const kkopIhsRadiusM = KKOP_INNER_HORIZONTAL_RADIUS_KM * 1000;
        const kkopIhsRing = L.circle([DEFAULT_AIRPORT_ARP.latitude, DEFAULT_AIRPORT_ARP.longitude], {
          radius: kkopIhsRadiusM,
          color: '#4f46e5',
          weight: 2.5,
          dashArray: '6, 6',
          opacity: 0.9,
          fill: false
        });
        kkopIhsRing.bindTooltip(
          t('maps.hotspot.radius4Tooltip'),
          { sticky: true, className: 'leaflet-custom-tooltip' }
        );
        layerGroup.addLayer(kkopIhsRing);

        const kkopNorthMarker = L.marker(
          [DEFAULT_AIRPORT_ARP.latitude + KKOP_INNER_HORIZONTAL_RADIUS_KM / 111.32, DEFAULT_AIRPORT_ARP.longitude],
          {
            icon: L.divIcon({
              className: 'cardinal-4km-kkop-icon',
              html: `
                <div class="flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-600 text-white font-bold text-[9.5px] shadow-md border border-indigo-200 whitespace-nowrap transform -translate-x-1/2 -translate-y-1/2 pointer-events-auto">
                  <span class="w-1.5 h-1.5 rounded-full bg-indigo-200"></span>
                  <span>${escapeHtml(t('maps.hotspot.radius4Badge'))}</span>
                </div>
              `,
              iconSize: [0, 0]
            }),
            interactive: true
          }
        );
        kkopNorthMarker.bindTooltip(t('maps.hotspot.radius4MarkerTooltip'), {
          sticky: true,
          className: 'leaflet-custom-tooltip'
        });
        layerGroup.addLayer(kkopNorthMarker);
      }

      // --- C. RADIUS 3.0 KM (MERAH - ZONA BAHAYA KRITIS & RUNWAY INFIELD) ---
      const casing3km = L.circle([DEFAULT_AIRPORT_ARP.latitude, DEFAULT_AIRPORT_ARP.longitude], {
        radius: 3000,
        color: '#450a0a',
        weight: 5,
        opacity: 0.35,
        fill: false,
        interactive: false
      });
      layerGroup.addLayer(casing3km);

      const perimeter3km = L.circle([DEFAULT_AIRPORT_ARP.latitude, DEFAULT_AIRPORT_ARP.longitude], {
        radius: 3000,
        color: '#dc2626', // Merah
        weight: 3.5,
        dashArray: '8, 6',
        opacity: 0.95,
        fill: false
      });
      perimeter3km.bindTooltip(
        t('maps.hotspot.radius3Tooltip'),
        { sticky: true, className: 'leaflet-custom-tooltip' }
      );
      layerGroup.addLayer(perimeter3km);

      const hatch3km = L.circle([DEFAULT_AIRPORT_ARP.latitude, DEFAULT_AIRPORT_ARP.longitude], {
        radius: 3000,
        color: '#dc2626',
        weight: 1,
        fillColor: '#ef4444',
        fillOpacity: 0.24,
        className: 'leaflet-3km-hatch-circle'
      });
      hatch3km.bindPopup(`
        <div class="p-3 text-xs font-sans min-w-[260px] space-y-2">
          <div class="flex items-center gap-2 border-b border-red-200 pb-2">
            <span class="px-2 py-0.5 rounded bg-red-600 text-white font-bold text-xs">${escapeHtml(t('maps.hotspot.radius3Tag'))}</span>
            <div>
              <h4 class="font-bold text-slate-900 text-sm">${escapeHtml(t('maps.hotspot.radius3Title'))}</h4>
              <p class="text-[10px] text-red-700 font-medium">${escapeHtml(t('maps.hotspot.radius3Sub'))}</p>
            </div>
          </div>
          <p class="text-slate-600 text-[11px] leading-relaxed">
            ${escapeHtml(t('maps.hotspot.radius3Body'))}
          </p>
          <div class="bg-red-50 p-2 rounded-lg border border-red-200 text-[10px] space-y-1 font-mono text-red-900">
            <div>${escapeHtml(t('maps.hotspot.radius3Area'))}</div>
            <div>${escapeHtml(t('maps.hotspot.radius3Hatch'))}</div>
          </div>
        </div>
      `);
      layerGroup.addLayer(hatch3km);
      const hatchEl3 = hatch3km.getElement();
      if (hatchEl3) {
        hatchEl3.setAttribute('fill', 'url(#hatch-radius-3km)');
        hatchEl3.setAttribute('fill-opacity', '1');
      }

      // Pin arah mata angin di lingkar 3 km (Timur & Barat)
      const cardinalPoints3 = [
        { label: t('maps.hotspot.radius3East'), lat: DEFAULT_AIRPORT_ARP.latitude, lng: DEFAULT_AIRPORT_ARP.longitude + (3 / (111.32 * Math.cos(DEFAULT_AIRPORT_ARP.latitude * (Math.PI / 180)))) },
        { label: t('maps.hotspot.radius3West'), lat: DEFAULT_AIRPORT_ARP.latitude, lng: DEFAULT_AIRPORT_ARP.longitude - (3 / (111.32 * Math.cos(DEFAULT_AIRPORT_ARP.latitude * (Math.PI / 180)))) }
      ];
      cardinalPoints3.forEach(pt => {
        const marker = L.marker([pt.lat, pt.lng], {
          icon: L.divIcon({
            className: 'cardinal-3km-icon',
            html: `
              <div class="flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-600 text-white font-bold text-[9.5px] shadow-md border border-red-200 whitespace-nowrap transform -translate-x-1/2 -translate-y-1/2 pointer-events-auto">
                <span class="w-1.5 h-1.5 rounded-full bg-red-200 animate-ping"></span>
                <span>${escapeHtml(t('maps.hotspot.radius3Badge'))}</span>
              </div>
            `,
            iconSize: [0, 0]
          }),
          interactive: true
        });
        marker.bindTooltip(pt.label, { sticky: true, className: 'leaflet-custom-tooltip' });
        layerGroup.addLayer(marker);
      });
    }

    // 2. Draw Runway & Taxiway Centerlines / Polygons if enabled
    if (showRunwayLines) {
      CGK_RUNWAYS.forEach(rwy => {
        // 1. Semi-transparent geo-referenced casing matching runway physical width (allows OSM grey runway to show through)
        const runwayCasing = L.polyline(rwy.coordinates, {
          color: '#1e293b',
          weight: 12,
          opacity: 0.35,
          lineCap: 'square',
          lineJoin: 'miter'
        });
        layerGroup.addLayer(runwayCasing);

        // 2. High-contrast geo-referenced colored centerline perfectly superimposed
        const runwayLine = L.polyline(rwy.coordinates, {
          color: rwy.color,
          weight: 3.5,
          opacity: 0.95,
          lineCap: 'round'
        });

        const startCoord = rwy.thresholds?.startCoord || rwy.coordinates[0];
        const endCoord = rwy.thresholds?.endCoord || rwy.coordinates[1];
        const startCode = rwy.thresholds?.startCode || 'THR-A';
        const endCode = rwy.thresholds?.endCode || 'THR-B';

        runwayLine.bindPopup(`
          <div class="p-2.5 text-xs font-sans min-w-[260px]">
            <div class="flex items-center justify-between gap-2 border-b border-slate-200 pb-1.5 mb-2">
              <span class="font-bold text-slate-900 text-sm">${rwy.name}</span>
              <span class="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-sky-100 text-sky-800 border border-sky-300">
                ${rwy.lengthMeters ? `${rwy.lengthMeters.toLocaleString()}m` : 'ICAO Runway'}
              </span>
            </div>
            <div class="space-y-1.5 text-slate-700 text-[11px]">
              <div class="flex items-center justify-between text-[10px] text-slate-500">
                <span>True Heading:</span>
                <span class="font-mono font-bold text-slate-800">${rwy.headingText || '068° / 248° True'}</span>
              </div>
              <div class="flex items-center justify-between">
                <span class="text-slate-500 font-medium">Threshold ${startCode}:</span>
                <span class="font-mono font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                  ${startCoord[0].toFixed(6)}, ${startCoord[1].toFixed(6)}
                </span>
              </div>
              <div class="flex items-center justify-between">
                <span class="text-slate-500 font-medium">Threshold ${endCode}:</span>
                <span class="font-mono font-semibold text-sky-700 bg-sky-50 px-1.5 py-0.5 rounded border border-sky-200">
                  ${endCoord[0].toFixed(6)}, ${endCoord[1].toFixed(6)}
                </span>
              </div>
              <div class="pt-1 text-[10px] text-slate-500 border-t border-slate-100 flex items-center justify-between">
                <span>Ref: AIP WIII AD 2.12</span>
                <strong class="text-emerald-700">WGS84 Calibrated</strong>
              </div>
            </div>
          </div>
        `);
        layerGroup.addLayer(runwayLine);

        // 3. Threshold Badges at physical runway endpoints
        if (rwy.thresholds) {
          // Threshold Start Marker (e.g. 07R, 07L, 06)
          const startThreshIcon = L.divIcon({
            className: 'rwy-thresh-start-div',
            html: `<div class="px-1.5 py-0.5 rounded-md bg-emerald-800 text-emerald-100 text-[9px] font-mono font-bold tracking-tight shadow-md border border-emerald-400/60 pointer-events-auto cursor-pointer flex items-center gap-0.5" title="Threshold ${rwy.thresholds.startCode} (${rwy.thresholds.startCoord.join(', ')})"><span>${rwy.thresholds.startCode}</span></div>`,
            iconSize: [32, 18],
            iconAnchor: [16, 9]
          });
          const startMarker = L.marker(rwy.thresholds.startCoord, { icon: startThreshIcon });
          startMarker.bindTooltip(`Threshold ${rwy.thresholds.startCode}: [${rwy.thresholds.startCoord[0]}, ${rwy.thresholds.startCoord[1]}]`, { sticky: true });
          layerGroup.addLayer(startMarker);

          // Threshold End Marker (e.g. 25L, 25R, 24)
          const endThreshIcon = L.divIcon({
            className: 'rwy-thresh-end-div',
            html: `<div class="px-1.5 py-0.5 rounded-md bg-sky-800 text-sky-100 text-[9px] font-mono font-bold tracking-tight shadow-md border border-sky-400/60 pointer-events-auto cursor-pointer flex items-center gap-0.5" title="Threshold ${rwy.thresholds.endCode} (${rwy.thresholds.endCoord.join(', ')})"><span>${rwy.thresholds.endCode}</span></div>`,
            iconSize: [32, 18],
            iconAnchor: [16, 9]
          });
          const endMarker = L.marker(rwy.thresholds.endCoord, { icon: endThreshIcon });
          endMarker.bindTooltip(`Threshold ${rwy.thresholds.endCode}: [${rwy.thresholds.endCoord[0]}, ${rwy.thresholds.endCoord[1]}]`, { sticky: true });
          layerGroup.addLayer(endMarker);
        }
      });

      // Draw Key Taxiways & Zones
      CGK_AIRSIDE_ZONES.forEach(zone => {
        if (zone.category === 'taxiway') {
          const twyLine = L.polyline(zone.coordinates, {
            color: zone.color,
            weight: 3.5,
            dashArray: '4, 4',
            opacity: 0.75
          });
          twyLine.bindTooltip(zone.name, { sticky: true });
          layerGroup.addLayer(twyLine);
        } else if (zone.category === 'apron' || zone.category === 'water') {
          const polygon = L.polygon(zone.coordinates, {
            color: zone.color,
            weight: 1.5,
            fillColor: zone.color,
            fillOpacity: zone.category === 'water' ? 0.25 : 0.12
          });
          polygon.bindTooltip(zone.name, { sticky: true });
          layerGroup.addLayer(polygon);
        }
      });
    }

    // 3. Draw ARP Center Point
    const arpIcon = L.divIcon({
      className: 'arp-pin-icon',
      html: `
        <div class="w-6 h-6 rounded-full bg-sky-600 border-2 border-white shadow-md flex items-center justify-center text-white text-[10px] font-bold">
          ARP
        </div>
      `,
      iconSize: [24, 24],
      iconAnchor: [12, 12]
    });
    const arpMarker = L.marker([DEFAULT_AIRPORT_ARP.latitude, DEFAULT_AIRPORT_ARP.longitude], { icon: arpIcon });
    arpMarker.bindPopup(`
      <div class="p-2 text-xs font-sans">
        <div class="font-bold text-slate-900">${escapeHtml(DEFAULT_AIRPORT_ARP.name)}</div>
        <div class="text-sky-700 font-semibold font-mono">${escapeHtml(t('maps.hotspot.arpRefLabel'))}</div>
        <div class="text-[11px] text-slate-500 mt-1">Lat: ${DEFAULT_AIRPORT_ARP.latitude}, Lon: ${DEFAULT_AIRPORT_ARP.longitude}</div>
        <div class="text-[10px] text-slate-400">${escapeHtml(t('maps.hotspot.arpElevLabel', { elev: DEFAULT_AIRPORT_ARP.elevationMeters }))}</div>
      </div>
    `);
    layerGroup.addLayer(arpMarker);

    // 4. Draw Incidents & Hotspot Heat Halos (Khusus WSR Wildlife Strike & WHR Occurrence)
    filteredIncidents.forEach(inc => {
      const [lat, lon] = inc.coords;

      // Draw Heat Halo if enabled
      if (showHeatHalos) {
        const radiusMeters = inc.type === 'strike' ? 220 : 150;
        const color = inc.type === 'strike' ? '#e11d48' : '#f59e0b';
        const halo = L.circle([lat, lon], {
          radius: radiusMeters,
          color,
          weight: 1,
          opacity: 0.4,
          fillColor: color,
          fillOpacity: inc.type === 'strike' ? 0.22 : 0.16
        });
        layerGroup.addLayer(halo);
      }

      const gpsBadgeDot = inc.hasExplicitFirebaseGps
        ? `<span style="position:absolute;top:-2px;right:-2px;width:9px;height:9px;border-radius:9999px;background:#10b981;border:1.5px solid #ffffff;" title="${escapeHtml(t('maps.hotspot.gpsFirebase'))}"></span>`
        : '';

      // Marker Icon creation
      let markerHtml = '';
      if (inc.type === 'strike') {
        markerHtml = `
          <div class="relative flex items-center justify-center cursor-pointer group">
            <span class="absolute w-8 h-8 rounded-full bg-rose-500/40 animate-ping"></span>
            <div class="w-7 h-7 rounded-full bg-rose-700 border-2 border-white shadow-xl flex items-center justify-center text-white text-xs font-bold ring-2 ring-rose-500/50">
              ✈
            </div>
            ${gpsBadgeDot}
          </div>
        `;
      } else {
        markerHtml = `
          <div class="relative flex items-center justify-center cursor-pointer group">
            <div class="w-6 h-6 rounded-full bg-amber-500 border-2 border-white shadow-lg flex items-center justify-center text-white text-xs font-bold">
              ⚠
            </div>
            ${gpsBadgeDot}
          </div>
        `;
      }

      const icon = L.divIcon({
        className: `incident-marker-${inc.type}`,
        html: markerHtml,
        iconSize: [28, 28],
        iconAnchor: [14, 14]
      });

      const marker = L.marker([lat, lon], { icon });

      const typeLabel = inc.type === 'strike' ? 'WSR • WILDLIFE STRIKE' : 'WHR • OCCURRENCE';
      const sourceText = inc.hasExplicitFirebaseGps ? t('maps.hotspot.gpsFirebase') : t('maps.hotspot.gridAreaEstimate');
      const kkopText = inc.kkopCoverage.isInsideKkopSurface
        ? `${inc.kkopCoverage.surfaceNames.join(', ')}${inc.kkopCoverage.strictestLimitLabel ? ` (${inc.kkopCoverage.strictestLimitLabel})` : ''}`
        : inc.kkopCoverage.isWithinKkop4KmIhs
        ? t('maps.hotspot.popupInsideKkop4km')
        : t('maps.hotspot.popupOutsideKkop');

      const radiusShortText =
        inc.radiusZone.code === 'CRITICAL_3KM' ? t('maps.hotspot.radius3kmShort') :
        inc.radiusZone.code === 'KKOP_IHS_4KM' ? t('maps.hotspot.radius4kmShort') :
        inc.radiusZone.code === 'AIRSIDE_5KM' ? t('maps.hotspot.radius5kmShort') :
        inc.radiusZone.code === 'ICAO_13KM' ? t('maps.hotspot.radius13kmShort') :
        t('maps.hotspot.radiusOutsideShort');

      const condCode = resolveCanonicalCode('animalCondition', inc.condition).code;
      const conditionDisplay = getDomainLabel('animalCondition', condCode || inc.condition, lang);
      const dmgCode = resolveCanonicalCode('damageIndication', inc.damage).code;
      const damageDisplay = getDomainLabel('damageIndication', dmgCode || inc.damage, lang);
      const isCriticalCondition = condCode === 'DEAD' || condCode === 'CARCASS' || inc.condition === 'Mati' || inc.condition === 'Carcass/Sisa';
      const isDamagePresent = dmgCode === 'DAMAGE' || inc.damage === 'Ada';

      marker.bindTooltip(
        `<div style="font-size:11px;"><strong>${escapeHtml(typeLabel)}</strong> — ${escapeHtml(inc.species)} (${inc.count})<br/><span style="font-family:monospace;">${lat.toFixed(5)}, ${lon.toFixed(5)}</span> • ${inc.distanceFromArpKm} km</div>`,
        { sticky: true, className: 'leaflet-custom-tooltip' }
      );

      // Build popup content (XSS-safe)
      const typeBadge = inc.type === 'strike'
        ? '<span class="px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-bold text-[10px] border border-rose-300">WSR • WILDLIFE STRIKE</span>'
        : '<span class="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[10px] border border-amber-300">WHR • OCCURRENCE</span>';

      const sourcePill = inc.hasExplicitFirebaseGps
        ? `<span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px] border border-emerald-300">${escapeHtml(t('maps.hotspot.gpsFirebase'))}</span>`
        : `<span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold text-[10px] border border-slate-300">${escapeHtml(t('maps.hotspot.areaEstimate'))}</span>`;

      const popupHtml = `
        <div class="p-3 text-xs font-sans min-w-[260px] max-w-[300px]">
          <div class="flex items-center justify-between gap-2 mb-1.5">
            ${typeBadge}
            <span class="text-[10px] font-mono text-slate-500 font-semibold">${escapeHtml(inc.reportNumber)}</span>
          </div>

          <div class="font-bold text-slate-900 text-sm mb-1">${escapeHtml(inc.species)} (${escapeHtml(t('common.countIndividuals', { count: inc.count || 0 }))})</div>

          <div class="bg-slate-50 border border-slate-200 rounded-lg p-2 mb-2 space-y-1">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[10px] text-slate-500">${escapeHtml(t('maps.hotspot.popupWgs84'))}</span>
              ${sourcePill}
            </div>
            <div class="font-mono font-bold text-slate-900 text-[11px]">
              ${lat.toFixed(5)}, ${lon.toFixed(5)}
            </div>
            <div class="flex items-center justify-between text-[10px] text-slate-600">
              <span>${escapeHtml(t('maps.hotspot.popupDistArp'))} <strong>${inc.distanceFromArpKm} km</strong> (${escapeHtml(inc.cardinalDirection)})</span>
              <span class="font-semibold" style="color:${inc.radiusZone.color}">${escapeHtml(radiusShortText)}</span>
            </div>
            <div class="text-[10px] text-indigo-900 border-t border-slate-200 pt-1">
              KKOP: <strong>${escapeHtml(kkopText)}</strong>
            </div>
          </div>

          <div class="space-y-1 text-slate-600 text-[11px] mb-2.5">
            <div class="flex items-center justify-between">
              <span class="text-slate-400">${escapeHtml(t('maps.hotspot.popupDateTime'))}</span>
              <span class="font-medium text-slate-800">${escapeHtml(inc.date)} ${escapeHtml(inc.time)}</span>
            </div>
            <div class="flex items-center justify-between">
              <span class="text-slate-400">${escapeHtml(t('maps.hotspot.popupPlatoonShift'))}</span>
              <span class="font-medium text-slate-800">${escapeHtml(inc.pleton)}</span>
            </div>
            <div class="flex items-center justify-between gap-2">
              <span class="text-slate-400">${escapeHtml(t('maps.hotspot.popupAreaRunway'))}</span>
              <span class="font-semibold text-sky-900 text-right">${escapeHtml(inc.runwayTaxiway || inc.location)}</span>
            </div>
            <div class="flex items-center justify-between">
              <span class="text-slate-400">${escapeHtml(t('maps.hotspot.popupGridSource'))}</span>
              <span class="font-mono font-bold text-amber-900 bg-amber-50 px-1 rounded">${escapeHtml(inc.gridLocation)} • ${escapeHtml(sourceText)}</span>
            </div>
            <div class="flex items-center justify-between">
              <span class="text-slate-400">${escapeHtml(t('maps.hotspot.popupCondition'))}</span>
              <span class="font-medium ${isCriticalCondition ? 'text-rose-600 font-bold' : 'text-emerald-700'}">${escapeHtml(conditionDisplay)}</span>
            </div>
            ${inc.type === 'strike' ? `
              <div class="flex items-center justify-between pt-1 border-t border-slate-100">
                <span class="text-slate-400">${escapeHtml(t('maps.hotspot.popupDamage'))}</span>
                <span class="font-bold ${isDamagePresent ? 'text-rose-600' : 'text-slate-700'}">${escapeHtml(damageDisplay)}</span>
              </div>
            ` : ''}
          </div>

          <div class="pt-2 border-t border-slate-200 flex items-center justify-between gap-1.5">
            <button 
              id="btn-view-rep-${escapeHtml(inc.id)}" 
              class="w-full py-1.5 px-2.5 bg-sky-600 hover:bg-sky-500 text-white rounded font-medium text-center text-xs transition cursor-pointer shadow-sm"
            >
              ${escapeHtml(t('maps.hotspot.popupOpenDoc'))}
            </button>
          </div>
        </div>
      `;

      marker.bindPopup(popupHtml, { maxWidth: 320 });

      marker.on('popupopen', () => {
        setTimeout(() => {
          const btn = document.getElementById(`btn-view-rep-${inc.id}`);
          if (btn && onPreviewReport) {
            btn.onclick = () => {
              onPreviewReport(inc.type, inc.rawReport.id);
            };
          }
        }, 50);
      });

      layerGroup.addLayer(marker);
    });

    // 4B. Draw WOR Observation Layer Markers (Sky Blue)
    if (showWorLayer) {
      filteredWorPoints.forEach((wor) => {
        const [lat, lon] = wor.coords;
        const worGpsDot = wor.hasExplicitFirebaseGps
          ? `<span style="position:absolute;top:-2px;right:-2px;width:8px;height:8px;border-radius:9999px;background:#10b981;border:1.5px solid #ffffff;"></span>`
          : '';
        const worIcon = L.divIcon({
          className: 'wor-observation-marker',
          html: `
            <div class="relative flex items-center justify-center cursor-pointer">
              <div class="w-6 h-6 rounded-full bg-sky-600 border-2 border-white shadow-md flex items-center justify-center text-white text-[10px] font-bold">
                👁
              </div>
              ${worGpsDot}
            </div>
          `,
          iconSize: [24, 24],
          iconAnchor: [12, 12]
        });

        const worMarker = L.marker([lat, lon], { icon: worIcon });
        worMarker.bindTooltip(
          `<div style="font-size:11px;"><strong>WOR • ${escapeHtml(t('maps.hotspot.worLayerLabel'))}</strong> (${escapeHtml(wor.reportNumber)})<br/>${escapeHtml(sanitizeCorporateText(wor.rutePatroli))} • ${wor.totalPopulasi} ind</div>`,
          { sticky: true, className: 'leaflet-custom-tooltip' }
        );

        const worBtnId = `btn-view-wor-${wor.id}`;
        worMarker.bindPopup(`
          <div class="p-3 text-xs font-sans min-w-[250px] max-w-[290px]">
            <div class="flex items-center justify-between gap-2 mb-1.5">
              <span class="px-2 py-0.5 rounded bg-sky-100 text-sky-800 font-bold text-[10px] border border-sky-300">WOR • ${escapeHtml(t('maps.hotspot.worLayerLabel'))}</span>
              <span class="text-[10px] font-mono text-slate-500 font-semibold">${escapeHtml(wor.reportNumber)}</span>
            </div>
            <div class="font-bold text-slate-900 text-sm mb-1">${escapeHtml(sanitizeCorporateText(wor.rutePatroli))}</div>
            <div class="bg-slate-50 border border-slate-200 rounded-lg p-2 mb-2 space-y-1 text-[11px]">
              <div>${escapeHtml(t('maps.hotspot.worTotalPop'))}: <strong>${wor.totalPopulasi}</strong></div>
              <div>${escapeHtml(t('maps.hotspot.worSpecies'))}: <strong>${escapeHtml(wor.speciesSummary)}</strong></div>
              <div class="font-mono text-[10px] text-slate-500">${lat.toFixed(5)}, ${lon.toFixed(5)} (${wor.distanceFromArpKm} km)</div>
            </div>
            <button id="${escapeHtml(worBtnId)}" class="w-full py-1.5 px-2.5 bg-sky-600 hover:bg-sky-500 text-white rounded font-medium text-xs transition cursor-pointer">
              ${escapeHtml(t('maps.hotspot.popupOpenDoc'))}
            </button>
          </div>
        `, { maxWidth: 300 });

        worMarker.on('popupopen', () => {
          setTimeout(() => {
            const btn = document.getElementById(worBtnId);
            if (btn && onPreviewReport) {
              btn.onclick = () => onPreviewReport('patrol', wor.id);
            }
          }, 50);
        });

        layerGroup.addLayer(worMarker);
      });
    }

    // 4C. Draw Habitat Attractants Layer Markers (Teal Diamond)
    if (showHabitatAttractantsLayer) {
      filteredHabitatPoints.forEach((hab) => {
        const [lat, lon] = hab.coords;
        const badgeBg = hab.severityHint === 'TINGGI' ? 'bg-teal-700 ring-2 ring-amber-400' : 'bg-teal-600';
        const habIcon = L.divIcon({
          className: 'habitat-attractant-marker',
          html: `
            <div class="relative flex items-center justify-center cursor-pointer">
              <div class="w-5 h-5 rotate-45 ${badgeBg} border-2 border-white shadow-md flex items-center justify-center text-white text-[10px] font-bold">
                <span class="-rotate-45">✦</span>
              </div>
            </div>
          `,
          iconSize: [22, 22],
          iconAnchor: [11, 11]
        });

        const habMarker = L.marker([lat, lon], { icon: habIcon });
        habMarker.bindTooltip(
          `<div style="font-size:11px;"><strong>${escapeHtml(t('maps.hotspot.habitatLayerLabel'))}</strong> — ${escapeHtml(sanitizeCorporateText(hab.areaLabel))}<br/>${escapeHtml(sanitizeCorporateText(hab.attractantSummary))}</div>`,
          { sticky: true, className: 'leaflet-custom-tooltip' }
        );

        const habBtnId = `btn-view-hab-${hab.id}`;
        habMarker.bindPopup(`
          <div class="p-3 text-xs font-sans min-w-[250px] max-w-[290px]">
            <div class="flex items-center justify-between gap-2 mb-1.5">
              <span class="px-2 py-0.5 rounded bg-teal-100 text-teal-800 font-bold text-[10px] border border-teal-300">${escapeHtml(t('maps.hotspot.habitatLayerLabel'))}</span>
              <span class="text-[10px] font-mono text-slate-500 font-semibold">${escapeHtml(hab.reportNumber)}</span>
            </div>
            <div class="font-bold text-slate-900 text-sm mb-1">${escapeHtml(sanitizeCorporateText(hab.areaLabel))}</div>
            <div class="bg-teal-50/70 border border-teal-200 rounded-lg p-2 mb-2 space-y-1 text-[11px] text-slate-700">
              <div><strong>${escapeHtml(t('maps.hotspot.habitatAttractantDetail'))}:</strong> ${escapeHtml(sanitizeCorporateText(hab.attractantSummary))}</div>
              <div><strong>${escapeHtml(t('maps.hotspot.habitatConditionDetail'))}:</strong> ${escapeHtml(sanitizeCorporateText(hab.drainageOrVegetation))}</div>
              <div class="font-mono text-[10px] text-slate-500">${lat.toFixed(5)}, ${lon.toFixed(5)} (${hab.distanceFromArpKm} km)</div>
            </div>
            <button id="${escapeHtml(habBtnId)}" class="w-full py-1.5 px-2.5 bg-teal-600 hover:bg-teal-500 text-white rounded font-medium text-xs transition cursor-pointer">
              ${escapeHtml(t('maps.hotspot.popupOpenDoc'))}
            </button>
          </div>
        `, { maxWidth: 300 });

        habMarker.on('popupopen', () => {
          setTimeout(() => {
            const btn = document.getElementById(habBtnId);
            if (btn && onPreviewReport) {
              btn.onclick = () => onPreviewReport(hab.sourceType, hab.sourceReportId);
            }
          }, 50);
        });

        layerGroup.addLayer(habMarker);
      });
    }

    // 5. Optional Zona 1–6 Indicator Overlay (compatible alongside KKOP & 3/5/13km radii)
    if (showZoneOverlay) {
      const zoneBadges: Array<{ lat: number; lng: number; label: string; color: string }> = [
        { lat: -6.1364, lng: 106.6590, label: `${formatZoneDisplayName('Zona 1', lang)}: RWY 07R/25L (${t('maps.hotspot.zoneSouth')})`, color: '#0d9488' },
        { lat: -6.1150, lng: 106.6539, label: `${formatZoneDisplayName('Zona 2', lang)}: RWY 07L/25R (${t('maps.hotspot.zoneCentral')})`, color: '#0284c7' },
        { lat: -6.1088, lng: 106.6572, label: `${formatZoneDisplayName('Zona 3', lang)}: RWY 06/24 (${t('maps.hotspot.zoneNorth')})`, color: '#6366f1' },
        { lat: -6.1256, lng: 106.6435, label: `${formatZoneDisplayName('Zona 4', lang)}: Taxiway West & East`, color: '#d97706' },
        { lat: -6.1135, lng: 106.6660, label: `${formatZoneDisplayName('Zona 5', lang)}: MFS / Apron J / GMF / TOD`, color: '#7c3aed' },
        { lat: -6.1270, lng: 106.6565, label: `${formatZoneDisplayName('Zona 6', lang)}: Terminal 1-3, Apron A-I, ${t('maps.hotspot.zoneCargo')}`, color: '#be185d' }
      ];
      zoneBadges.forEach((zb) => {
        const zMarker = L.marker([zb.lat, zb.lng], {
          interactive: true,
          icon: L.divIcon({
            className: 'whu-zone-badge',
            html: `<div style="background:${zb.color};color:#fff;padding:2px 8px;border-radius:6px;font-size:12px;font-weight:700;white-space:nowrap;border:1px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.3);transform:translate(-50%,-50%);">${escapeHtml(zb.label)}</div>`,
            iconSize: [0, 0]
          })
        });
        layerGroup.addLayer(zMarker);
      });
    }

  }, [filteredIncidents, filteredWorPoints, filteredHabitatPoints, showWorLayer, showHabitatAttractantsLayer, showRunwayLines, showHeatHalos, showRadiusRings, showKkopLayer, showZoneOverlay, onPreviewReport, t, lang]);

  // Render KKOP Polygons in dedicated low z-index `kkopPane` with zoom-based simplification
  useEffect(() => {
    const map = mapInstanceRef.current;
    const kkopGroup = kkopLayerGroupRef.current;
    const kkopRenderer = kkopRendererRef.current;
    if (!map || !kkopGroup || !kkopRenderer) return;

    kkopGroup.clearLayers();
    if (!showKkopLayer || kkopSurfaces.length === 0) return;

    const toleranceDeg = getSimplificationToleranceByZoom(mapZoom);
    const activeSurfaces = kkopSurfaces.filter((s) => {
      if (!s.aktif) return false;
      const typeCfg = matchSurfaceTypeConfig(kkopConfig.surfaceTypes, s.jenisKawasanId || s.jenisKawasan);
      const typeKey = typeCfg?.id || s.jenisKawasanId;
      if (enabledKkopTypeIds[typeKey] === false) return false;
      if (enabledKkopRunways[s.runwayTerkait] === false) return false;
      return true;
    });

    // Inject SVG hatch defs inside kkopPane
    injectKkopHatchPatterns(map, kkopConfig.surfaceTypes, kkopOpacity);

    activeSurfaces.forEach((surface) => {
      const typeCfg = matchSurfaceTypeConfig(kkopConfig.surfaceTypes, surface.jenisKawasanId || surface.jenisKawasan);
      const color = typeCfg?.color || '#0284c7';
      const patternId = typeCfg ? `kkop-hatch-${typeCfg.id}` : 'kkop-hatch-default';
      const latLngs = geoJsonGeometryToLeafletLatLngs(surface.geometry, toleranceDeg);

      const poly = L.polygon(latLngs as any, {
        pane: 'kkopPane',
        renderer: kkopRenderer,
        color,
        weight: 2,
        opacity: Math.min(1, kkopOpacity + 0.35),
        fillColor: color,
        fillOpacity: kkopOpacity,
        interactive: false // map click handler resolves ALL overlapping surfaces + strictest limit cleanly
      });

      kkopGroup.addLayer(poly);
      const el = poly.getElement();
      if (el) {
        el.setAttribute('fill', `url(#${patternId})`);
        el.setAttribute('fill-opacity', '1');
      }
    });

    // Re-run pattern injection if SVG element was mounted after adding polygons
    injectKkopHatchPatterns(map, kkopConfig.surfaceTypes, kkopOpacity);
    activeSurfaces.forEach((surface, idx) => {
      const typeCfg = matchSurfaceTypeConfig(kkopConfig.surfaceTypes, surface.jenisKawasanId || surface.jenisKawasan);
      const patternId = typeCfg ? `kkop-hatch-${typeCfg.id}` : 'kkop-hatch-default';
      const layers = kkopGroup.getLayers() as L.Polygon[];
      const targetEl = layers[idx]?.getElement();
      if (targetEl) {
        targetEl.setAttribute('fill', `url(#${patternId})`);
        targetEl.setAttribute('fill-opacity', '1');
      }
    });
  }, [
    showKkopLayer,
    kkopSurfaces,
    kkopConfig,
    kkopOpacity,
    enabledKkopTypeIds,
    enabledKkopRunways,
    mapZoom
  ]);

  // Handle Pinpoint marker display
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (selectedPoint) {
      if (!pinMarkerRef.current) {
        const pinIcon = L.divIcon({
          className: 'pinpoint-user-icon',
          html: `
            <div class="relative flex items-center justify-center cursor-move">
              <span class="absolute -top-1 w-9 h-9 rounded-full bg-emerald-500/30 animate-ping"></span>
              <div class="w-8 h-8 rounded-full bg-emerald-600 border-2 border-white shadow-2xl flex items-center justify-center text-white font-bold ring-4 ring-emerald-400/40">
                📍
              </div>
            </div>
          `,
          iconSize: [32, 32],
          iconAnchor: [16, 28]
        });

        const newMarker = L.marker([selectedPoint.latitude, selectedPoint.longitude], {
          icon: pinIcon,
          draggable: true
        }).addTo(map);

        newMarker.on('dragend', (ev) => {
          const pos = ev.target.getLatLng();
          const info = identifyLocationFromCoordinates(pos.lat, pos.lng);
          setSelectedPoint({
            latitude: parseFloat(pos.lat.toFixed(5)),
            longitude: parseFloat(pos.lng.toFixed(5)),
            ...info
          });
        });

        pinMarkerRef.current = newMarker;
      } else {
        pinMarkerRef.current.setLatLng([selectedPoint.latitude, selectedPoint.longitude]);
      }
    } else {
      if (pinMarkerRef.current) {
        map.removeLayer(pinMarkerRef.current);
        pinMarkerRef.current = null;
      }
    }
  }, [selectedPoint]);

  // Center on Airport Reference Point
  const handleResetView = () => {
    if (mapInstanceRef.current) {
      mapInstanceRef.current.setView([DEFAULT_AIRPORT_ARP.latitude, DEFAULT_AIRPORT_ARP.longitude], 14, {
        animate: true
      });
    }
  };

  const [gpsErrorMsg, setGpsErrorMsg] = useState<string | null>(null);

  // User live GPS pinpoint
  const handleGetLiveGPS = () => {
    setGpsErrorMsg(null);
    if (!navigator.geolocation) {
      setGpsErrorMsg(t('maps.hotspot.gpsUnsupported'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = parseFloat(pos.coords.latitude.toFixed(5));
        const lon = parseFloat(pos.coords.longitude.toFixed(5));
        const info = identifyLocationFromCoordinates(lat, lon);
        setSelectedPoint({
          latitude: lat,
          longitude: lon,
          ...info
        });
        if (mapInstanceRef.current) {
          mapInstanceRef.current.setView([lat, lon], 16, { animate: true });
        }
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGpsErrorMsg(t('maps.hotspot.gpsDenied'));
        } else {
          setGpsErrorMsg(t('maps.hotspot.gpsError', { message: err.message }));
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  // Jump to specific runway (fit complete polyline bounds)
  const handleJumpToRunway = (rwyId: string) => {
    const rwy = CGK_RUNWAYS.find(r => r.id === rwyId);
    if (rwy && mapInstanceRef.current) {
      mapInstanceRef.current.fitBounds(rwy.coordinates, { padding: [60, 60], maxZoom: 16 });
    }
  };

  // Jump to specific runway threshold endpoint at high zoom level for OSM visual comparison
  const handleJumpToThreshold = (lat: number, lon: number) => {
    if (mapInstanceRef.current) {
      mapInstanceRef.current.setView([lat, lon], 17, { animate: true });
    }
  };

  return (
    <div className={`space-y-4 ${isFullscreen ? 'fixed inset-0 z-50 bg-slate-900 p-4 overflow-y-auto' : ''}`}>
      {gpsErrorMsg && (
        <div className="p-3 bg-rose-50 border border-rose-300 rounded-xl text-xs text-rose-800 flex items-center justify-between gap-2">
          <span>{gpsErrorMsg}</span>
          <button
            type="button"
            onClick={() => setGpsErrorMsg(null)}
            className="px-2 py-1 text-rose-700 font-bold hover:text-rose-900 cursor-pointer"
          >
            {t('common.close')}
          </button>
        </div>
      )}

      {/* Header Bar */}
      <div className="bg-slate-900 text-white rounded-2xl p-4 sm:p-5 border border-slate-800 shadow-xl flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-500/20 text-sky-300 border border-sky-500/30 flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5" />
              {t('maps.hotspot.badgeGeo')}
            </span>
            <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
              ICAO GIS Hotspot WHMS
            </span>
          </div>
          <h2 className="text-lg sm:text-2xl font-bold tracking-tight text-white mt-1">
            {t('maps.hotspot.title')}
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            {t('maps.hotspot.subtitle')}
          </p>
        </div>

        {/* Quick controls on header */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Tile Toggle: OSM vs Satellite */}
          <div className="bg-slate-800 p-1 rounded-xl border border-slate-700 flex items-center text-xs">
            <button
              onClick={() => setMapTileMode('osm')}
              className={`px-2.5 py-2 min-h-[44px] rounded-lg font-semibold transition cursor-pointer ${
                mapTileMode === 'osm' 
                  ? 'bg-sky-600 text-white shadow' 
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              🗺️ {t('maps.hotspot.vectorMapBtn')}
            </button>
            <button
              onClick={() => setMapTileMode('satellite')}
              className={`px-2.5 py-2 min-h-[44px] rounded-lg font-semibold transition cursor-pointer ${
                mapTileMode === 'satellite' 
                  ? 'bg-sky-600 text-white shadow' 
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              🛰️ {t('maps.hotspot.satelliteMapBtn')}
            </button>
          </div>

          {/* Reset Center */}
          <button
            onClick={handleResetView}
            className="px-3 py-2 min-h-[44px] bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl border border-slate-700 text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer shadow-sm"
            title={t('maps.hotspot.resetArpTitle')}
          >
            <Navigation className="w-3.5 h-3.5 text-sky-400" />
            <span>{t('maps.hotspot.resetArpBtn')}</span>
          </button>

          {/* GPS Live Pinpoint */}
          <button
            onClick={handleGetLiveGPS}
            className="px-3 py-2 min-h-[44px] bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl border border-slate-700 text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer shadow-sm"
            title={t('maps.hotspot.gpsBtnTitle')}
          >
            <Crosshair className="w-3.5 h-3.5 text-emerald-400" />
            <span>{t('maps.hotspot.gpsBtn')}</span>
          </button>

          {/* Fullscreen toggle */}
          <button
            onClick={() => setIsFullscreen(!isFullscreen)}
            className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl border border-slate-700 text-xs transition cursor-pointer"
            title={isFullscreen ? t('maps.hotspot.exitFullscreenTitle') : t('maps.hotspot.fullscreenTitle')}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Filter & Interactive Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-sm space-y-3">
        {/* Ringkasan Spasial Real-Time Firebase (Unboxed Editorial Strip) */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              {t('maps.hotspot.totalMapped')} <strong className="text-slate-900">{telemetrySummary.totalIncidents}</strong> ({telemetrySummary.totalOccurrences} WHR · {telemetrySummary.totalStrikes} WSR)
            </span>
            <span className="text-slate-300">|</span>
            <span>
              {t('maps.hotspot.gpsFirebase')}: <strong className="text-emerald-700">{telemetrySummary.firebaseGpsCount}</strong> · {t('maps.hotspot.areaEstimate')}: <strong className="text-slate-800">{telemetrySummary.estimatedGridCount}</strong>
            </span>
            <span className="text-slate-300">|</span>
            <span>
              {t('maps.hotspot.withinKkop4km')} <strong className="text-indigo-700">{telemetrySummary.insideKkopOr4KmCount}</strong> ({t('maps.hotspot.kkopPolygonsCount', { version: kkopConfig.activeVersion || 0, count: kkopSurfaces.filter((s) => s.aktif).length })})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {allOccurrences && allStrikes && (allOccurrences.length > occurrences.length || allStrikes.length > strikes.length) && (
              <button
                type="button"
                onClick={() => setUseAllFirebasePeriod((prev) => !prev)}
                className={`px-2.5 py-1 rounded-lg font-semibold transition cursor-pointer border ${
                  useAllFirebasePeriod
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {useAllFirebasePeriod
                  ? t('maps.hotspot.allFirebasePeriodBtn', { count: allOccurrences.length + allStrikes.length })
                  : t('maps.hotspot.dashboardPeriodBtn', { count: occurrences.length + strikes.length })}
              </button>
            )}
            {filteredIncidents.length > 0 && (
              <button
                type="button"
                onClick={handleFitAllIncidents}
                className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 font-semibold transition cursor-pointer"
                title={t('maps.hotspot.fitIncidentsTitle')}
              >
                {t('maps.hotspot.fitIncidentsBtn', { count: filteredIncidents.length })}
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Type Filter Tabs (Wildlife Strike & Occurrence) */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-slate-500 font-semibold mr-1 flex items-center gap-1">
              <Filter className="w-3.5 h-3.5" /> {t('maps.hotspot.filterLabel')}
            </span>
            <button
              onClick={() => setSelectedType('ALL')}
              className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                selectedType === 'ALL'
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {t('maps.hotspot.allIncidentsBtn', { count: telemetrySummary.totalIncidents })}
            </button>
            <button
              onClick={() => setSelectedType('STRIKE')}
              className={`px-3 py-1.5 rounded-lg font-bold transition flex items-center gap-1.5 cursor-pointer ${
                selectedType === 'STRIKE'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'bg-rose-50 text-rose-800 hover:bg-rose-100 border border-rose-200'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-rose-500"></span>
              {t('maps.hotspot.wsrBtn', { count: telemetrySummary.totalStrikes })}
            </button>
            <button
              onClick={() => setSelectedType('OCCURRENCE')}
              className={`px-3 py-1.5 rounded-lg font-bold transition flex items-center gap-1.5 cursor-pointer ${
                selectedType === 'OCCURRENCE'
                  ? 'bg-amber-600 text-white shadow-sm'
                  : 'bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-amber-500"></span>
              {t('maps.hotspot.whrBtn', { count: telemetrySummary.totalOccurrences })}
            </button>
          </div>

          {/* Pinpoint Mode Trigger */}
          <button
            onClick={() => {
              setIsPinpointMode(!isPinpointMode);
              if (!selectedPoint) {
                // Seed with initial ARP point
                setSelectedPoint({
                  latitude: DEFAULT_AIRPORT_ARP.latitude,
                  longitude: DEFAULT_AIRPORT_ARP.longitude,
                  nearestZone: t('maps.hotspot.arpCenterLabel'),
                  estimatedGrid: 'Grid C8',
                  distanceFromArpKm: 0,
                  bearingDegree: 0,
                  cardinalDirection: 'N',
                  isWithinAirsidePerimeter: true
                });
              }
            }}
            className={`px-3.5 py-1.5 rounded-xl font-bold text-xs transition flex items-center gap-2 cursor-pointer shadow-sm ${
              isPinpointMode
                ? 'bg-emerald-600 text-white ring-2 ring-emerald-500/50'
                : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-300'
            }`}
          >
            <Crosshair className="w-4 h-4" />
            <span>{isPinpointMode ? t('maps.hotspot.pinpointActiveBtn') : `📍 ${t('maps.hotspot.pinpointInactiveBtn')}`}</span>
          </button>
        </div>

        {/* Secondary Filter Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-slate-100 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {/* Coordinate Source Filter */}
            <select
              value={coordSourceFilter}
              onChange={(e) => setCoordSourceFilter(e.target.value as 'ALL' | 'GPS_ONLY')}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-700 font-semibold focus:ring-1 focus:ring-sky-500"
              aria-label={t('maps.hotspot.coordSourceAria')}
            >
              <option value="ALL">{t('maps.hotspot.coordSourceAll', { count: telemetrySummary.totalIncidents })}</option>
              <option value="GPS_ONLY">{t('maps.hotspot.coordSourceGpsOnly', { count: telemetrySummary.firebaseGpsCount })}</option>
            </select>

            {/* Area Dropdown */}
            <select
              value={selectedArea}
              onChange={e => setSelectedArea(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-700 font-semibold focus:ring-1 focus:ring-sky-500"
            >
              <option value="ALL">{t('maps.hotspot.allRunwaysOpt')}</option>
              <option value="RWY_07L_25R">{t('maps.hotspot.rwy07LOpt')}</option>
              <option value="RWY_07R_25L">{t('maps.hotspot.rwy07ROpt')}</option>
              <option value="RWY_06_24">{t('maps.hotspot.rwy06Opt')}</option>
              <option value="TAXIWAY">{t('maps.hotspot.twyOpt')}</option>
              <option value="APRON">{t('maps.hotspot.apronOpt')}</option>
            </select>

            {/* Time Filter */}
            <select
              value={timeFilter}
              onChange={e => setTimeFilter(e.target.value as any)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-700 font-semibold focus:ring-1 focus:ring-sky-500"
            >
              <option value="ALL">{t('maps.hotspot.timeAllOpt')}</option>
              <option value="24H">{t('maps.hotspot.time24hOpt')}</option>
              <option value="7D">{t('maps.hotspot.time7dOpt')}</option>
              <option value="30D">{t('maps.hotspot.time30dOpt')}</option>
            </select>

            {/* Runway quick jumps */}
            <div className="hidden sm:flex items-center gap-1 text-[11px] text-slate-500">
              <span>{t('maps.hotspot.jumpToLabel')}</span>
              <button
                onClick={() => handleJumpToRunway('rwy-07l-25r')}
                className="px-2 py-0.5 rounded bg-slate-100 hover:bg-sky-50 text-sky-800 font-mono font-bold border border-slate-200 cursor-pointer"
              >
                RWY 07L/25R
              </button>
              <button
                onClick={() => handleJumpToRunway('rwy-07r-25l')}
                className="px-2 py-0.5 rounded bg-slate-100 hover:bg-emerald-50 text-emerald-800 font-mono font-bold border border-slate-200 cursor-pointer"
              >
                RWY 07R/25L
              </button>
              <button
                onClick={() => handleJumpToRunway('rwy-06-24')}
                className="px-2 py-0.5 rounded bg-slate-100 hover:bg-indigo-50 text-indigo-800 font-mono font-bold border border-slate-200 cursor-pointer"
              >
                RWY 06/24 (R3)
              </button>
            </div>
          </div>

          {/* Layer toggles & search */}
          <div className="flex flex-wrap items-center gap-3">
            {/* Search */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder={t('maps.hotspot.searchPlaceholder')}
                className="pl-8 pr-3 py-1 rounded-lg border border-slate-300 text-xs w-48 focus:ring-1 focus:ring-sky-500"
              />
            </div>

            {/* Observasi (WOR) Layer Toggle */}
            <label className="flex items-center gap-1.5 cursor-pointer text-sky-800 font-semibold">
              <input
                type="checkbox"
                checked={showWorLayer}
                onChange={e => setShowWorLayer(e.target.checked)}
                className="rounded text-sky-600 focus:ring-sky-500 cursor-pointer"
              />
              <span>{t('maps.hotspot.worToggleLabel', { count: filteredWorPoints.length })}</span>
            </label>

            {/* Habitat Attractants Layer Toggle */}
            <label className="flex items-center gap-1.5 cursor-pointer text-teal-800 font-semibold">
              <input
                type="checkbox"
                checked={showHabitatAttractantsLayer}
                onChange={e => setShowHabitatAttractantsLayer(e.target.checked)}
                className="rounded text-teal-600 focus:ring-teal-500 cursor-pointer"
              />
              <span>{t('maps.hotspot.habitatToggleLabel', { count: filteredHabitatPoints.length })}</span>
            </label>

            {/* Heat Halos Toggle */}
            <label className="flex items-center gap-1.5 cursor-pointer text-slate-700 font-medium">
              <input
                type="checkbox"
                checked={showHeatHalos}
                onChange={e => setShowHeatHalos(e.target.checked)}
                className="rounded text-rose-600 focus:ring-rose-500 cursor-pointer"
              />
              <span>{t('maps.hotspot.heatHotspotLabel')}</span>
            </label>

            {/* Operational Radius Toggle */}
            <label className="flex items-center gap-1.5 cursor-pointer text-slate-700 font-medium">
              <input
                type="checkbox"
                checked={showRadiusRings}
                onChange={e => setShowRadiusRings(e.target.checked)}
                className="rounded text-sky-600 focus:ring-sky-500 cursor-pointer"
              />
              <span>{t('maps.hotspot.radiusIcaoLabel')}</span>
            </label>

            {/* KKOP Toggle (beside Heat Hotspot & Radius ICAO) */}
            <label className="flex items-center gap-1.5 cursor-pointer text-slate-900 font-bold text-base">
              <input
                type="checkbox"
                checked={showKkopLayer}
                onChange={e => {
                  const checked = e.target.checked;
                  setShowKkopLayer(checked);
                  if (checked) setIsKkopPanelOpen(true);
                }}
                className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer"
              />
              <span>KKOP</span>
            </label>

            {/* Zona 1-6 Toggle */}
            <label className="flex items-center gap-1.5 cursor-pointer text-slate-700 font-medium">
              <input
                type="checkbox"
                checked={showZoneOverlay}
                onChange={e => setShowZoneOverlay(e.target.checked)}
                className="rounded text-teal-600 focus:ring-teal-500 cursor-pointer"
              />
              <span>{t('maps.hotspot.zonesToggleLabel')}</span>
            </label>

            {/* Cek KKOP Button */}
            <button
              type="button"
              onClick={() => setIsKkopCheckerOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-base font-bold flex items-center gap-1.5 transition cursor-pointer shadow-xs"
            >
              <Ruler className="w-4 h-4" />
              <span>{t('maps.hotspot.checkKkopBtn')}</span>
            </button>

            {/* Quick Focus Radius Presets: 3km, 4km KKOP, 5km, 13km */}
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700">
              <span className="text-[10px] text-slate-400 font-bold px-1.5 hidden sm:inline">{t('maps.hotspot.focusLabel')}</span>
              <button
                onClick={handleFocus3km}
                className="px-2 py-0.5 rounded text-[11px] font-bold bg-red-50 hover:bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300 border border-red-200 dark:border-red-800 transition cursor-pointer"
                title={t('maps.hotspot.focus3kmTitle')}
              >
                3 km
              </button>
              <button
                onClick={handleFocus4km}
                className="px-2 py-0.5 rounded text-[11px] font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 transition cursor-pointer"
                title={t('maps.hotspot.focus4kmTitle')}
              >
                4 km KKOP
              </button>
              <button
                onClick={handleFocus5km}
                className="px-2 py-0.5 rounded text-[11px] font-bold bg-yellow-50 hover:bg-yellow-100 text-yellow-800 dark:bg-yellow-950/50 dark:text-yellow-300 border border-yellow-200 dark:border-yellow-800 transition cursor-pointer"
                title={t('maps.hotspot.focus5kmTitle')}
              >
                5 km
              </button>
              <button
                onClick={handleFocus13km}
                className="px-2 py-0.5 rounded text-[11px] font-bold bg-orange-50 hover:bg-orange-100 text-orange-800 dark:bg-orange-950/50 dark:text-orange-300 border border-orange-200 dark:border-orange-800 transition cursor-pointer"
                title={t('maps.hotspot.focus13kmTitle')}
              >
                13 km
              </button>
            </div>

            {/* Toggle Legenda Peta (Floating & Bebas Digeser) */}
            <button
              onClick={() => {
                setIsLegendOpen(prev => !prev);
                setIsLegendCollapsed(false);
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold border flex items-center gap-1.5 transition cursor-pointer shadow-xs ${
                isLegendOpen
                  ? 'bg-slate-800 text-amber-300 border-amber-500/50'
                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-50'
              }`}
              title={t('maps.hotspot.legendToggleTitle')}
            >
              <Flame className="w-3.5 h-3.5 text-rose-500" />
              <span>{isLegendOpen ? t('maps.hotspot.legendActive') : t('maps.hotspot.legendHidden')}</span>
            </button>
          </div>
        </div>

        {/* KKOP Controls Sub-Panel (>= 16px mobile-first) */}
        {(showKkopLayer || isKkopPanelOpen) && (
          <div className="pt-3 mt-2 border-t border-slate-200 space-y-3 text-base">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-slate-900 flex items-center gap-1.5 text-base">
                  <Layers className="w-5 h-5 text-indigo-600" />
                  <span>{t('maps.hotspot.kkopLayerTitle', { version: kkopConfig.activeVersion || 0 })}</span>
                </span>
                {kkopIsStale && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-100 border border-amber-400 text-amber-950 font-bold text-base">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>{t('maps.hotspot.kkopStaleBadge')}</span>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {onOpenKkopAdmin && (
                  <button
                    type="button"
                    onClick={onOpenKkopAdmin}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold text-base cursor-pointer"
                  >
                    {t('maps.hotspot.manageKkopBtn')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsKkopPanelOpen((p) => !p)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 font-semibold text-base cursor-pointer"
                >
                  {isKkopPanelOpen ? t('maps.hotspot.collapseKkopPanel') : t('maps.hotspot.filterKkopPanel')}
                </button>
              </div>
            </div>

            {kkopSurfaces.length === 0 ? (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-base flex items-start gap-2">
                <Info className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  {t('maps.hotspot.kkopEmptyNotice')} <code className="font-mono">kkop_surfaces</code>.
                  {kkopCachedAt ? ` ${t('maps.hotspot.kkopLastCache')} ${formatLocaleDateTime(kkopCachedAt, lang)}.` : ''}
                </div>
              </div>
            ) : (
              isKkopPanelOpen && (
                <div className="space-y-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                  {/* Transparency slider */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <label htmlFor="kkop-opacity-slider" className="font-semibold text-slate-800 text-base">
                      {t('maps.hotspot.kkopOpacityLabel')} <strong>{Math.round(kkopOpacity * 100)}%</strong>
                    </label>
                    <input
                      id="kkop-opacity-slider"
                      type="range"
                      min={10}
                      max={90}
                      value={Math.round(kkopOpacity * 100)}
                      onChange={(e) => setKkopOpacity(Number(e.target.value) / 100)}
                      className="w-full sm:w-64 cursor-pointer"
                    />
                  </div>

                  {/* Per-Runway Sub-Toggles */}
                  <div className="space-y-1.5">
                    <div className="font-semibold text-slate-800 text-base">{t('maps.hotspot.kkopFilterRunway')}</div>
                    <div className="flex flex-wrap gap-3">
                      {(['07R/25L', '07L/25R', '06/24', 'UMUM'] as KkopRunwayCode[]).map((rwy) => (
                        <label key={rwy} className="inline-flex items-center gap-1.5 cursor-pointer text-base font-medium text-slate-800">
                          <input
                            type="checkbox"
                            checked={enabledKkopRunways[rwy] !== false}
                            onChange={(e) =>
                              setEnabledKkopRunways((prev) => ({ ...prev, [rwy]: e.target.checked }))
                            }
                            className="w-4 h-4 rounded text-indigo-600 cursor-pointer"
                          />
                          <span>{rwy === 'UMUM' ? t('maps.hotspot.kkopAirportGeneral') : `RWY ${rwy}`}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Per-Surface Type Sub-Toggles */}
                  <div className="space-y-1.5">
                    <div className="font-semibold text-slate-800 text-base">{t('maps.hotspot.kkopFilterSurfaceType')}</div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {kkopConfig.surfaceTypes.map((st) => (
                        <label
                          key={st.id}
                          className="flex items-center gap-2 p-2 rounded-lg bg-white border border-slate-200 cursor-pointer text-base text-slate-800"
                        >
                          <input
                            type="checkbox"
                            checked={enabledKkopTypeIds[st.id] !== false}
                            onChange={(e) =>
                              setEnabledKkopTypeIds((prev) => ({
                                ...prev,
                                [st.id]: e.target.checked
                              }))
                            }
                            className="w-4 h-4 rounded cursor-pointer"
                          />
                          <span
                            className="w-4 h-4 rounded shrink-0 border border-slate-400"
                            style={{ backgroundColor: st.color }}
                          />
                          <span className="leading-snug">{st.nama}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              )
            )}
          </div>
        )}
      </div>

      {/* Main Map Visual Canvas */}
      <div className="relative rounded-2xl overflow-hidden border border-slate-300 shadow-md bg-slate-900">
        {/* Leaflet DOM container */}
        <div 
          ref={mapContainerRef} 
          className="w-full h-[540px] sm:h-[600px] z-10"
        />

        {/* Floating, Draggable, & Collapsible Legend Overlay (Tidak Fix Agar Tidak Mengganggu Peta) */}
        {isLegendOpen && (
          <div
            ref={legendRef}
            style={
              legendPosition
                ? { left: `${legendPosition.x}px`, top: `${legendPosition.y}px` }
                : undefined
            }
            className={`absolute z-20 select-none pointer-events-auto transition-all ${
              !legendPosition
                ? legendCorner === 'bottom-left'
                  ? 'bottom-6 left-4'
                  : legendCorner === 'bottom-right'
                  ? 'bottom-6 right-4'
                  : legendCorner === 'top-right'
                  ? 'top-16 right-4'
                  : 'top-16 left-4'
                : ''
            }`}
          >
            {isLegendCollapsed ? (
              /* Minimized Floating Pill: Sangat Ringkas & Tidak Mengganggu Peta */
              <button
                onClick={() => setIsLegendCollapsed(false)}
                className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900/95 hover:bg-slate-800 text-white shadow-2xl border border-slate-700/80 backdrop-blur-md text-xs font-semibold cursor-pointer transition hover:scale-105 active:scale-95"
                title={t('maps.hotspot.legendExpandTitle')}
              >
                <Flame className="w-3.5 h-3.5 text-rose-500 animate-pulse" />
                <span>{t('maps.hotspot.legendCollapsedBtn')}</span>
                <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
              </button>
            ) : (
              /* Expanded Card yang Bebas Digeser ke Mana Saja */
              <div
                className={`bg-slate-900/95 text-white rounded-2xl border border-slate-700/80 shadow-2xl backdrop-blur-md text-[11px] w-64 overflow-hidden transition-all duration-150 ${
                  isDraggingLegend ? 'opacity-85 ring-2 ring-sky-500 scale-[1.01]' : ''
                }`}
              >
                {/* Draggable Grip Header */}
                <div
                  onMouseDown={handleLegendMouseDown}
                  onTouchStart={handleLegendTouchStart}
                  className="px-3 py-2 bg-slate-800/80 border-b border-slate-700/80 flex items-center justify-between cursor-grab active:cursor-grabbing text-slate-200"
                  title={t('maps.hotspot.legendDragTitle')}
                >
                  <div className="flex items-center gap-1.5 font-bold text-xs text-slate-100">
                    <GripHorizontal className="w-3.5 h-3.5 text-slate-400" />
                    <Flame className="w-3.5 h-3.5 text-rose-500" />
                    <span>{t('maps.hotspot.legendTitle')}</span>
                  </div>

                  <div className="flex items-center gap-1 text-slate-400">
                    {/* Snap corner button */}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setLegendPosition(null);
                        setLegendCorner(prev => 
                          prev === 'bottom-left' ? 'bottom-right' :
                          prev === 'bottom-right' ? 'top-right' :
                          prev === 'top-right' ? 'top-left' : 'bottom-left'
                        );
                      }}
                      className="p-1 hover:text-white rounded hover:bg-slate-700/60 cursor-pointer"
                      title={t('maps.hotspot.legendSnapTitle')}
                    >
                      <RotateCcw className="w-3 h-3" />
                    </button>

                    {/* Minimize button */}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsLegendCollapsed(true);
                      }}
                      className="p-1 hover:text-white rounded hover:bg-slate-700/60 cursor-pointer"
                      title={t('maps.hotspot.legendMinTitle')}
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>

                    {/* Close button */}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsLegendOpen(false);
                      }}
                      className="p-1 hover:text-rose-400 rounded hover:bg-slate-700/60 cursor-pointer"
                      title={t('maps.hotspot.legendCloseTitle')}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Legend Items Body */}
                <div className="p-3 space-y-2 max-h-[340px] overflow-y-auto">
                  {/* Incident markers (WSR, WHR, WOR & Habitat Attractants) */}
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                      {t('maps.hotspot.legendPointsTitle')}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded-full bg-rose-600 border border-white shrink-0 shadow-sm"></span>
                      <span>WSR — Wildlife Strike</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded-full bg-amber-500 border border-white shrink-0 shadow-sm"></span>
                      <span>WHR — Occurrence</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded-full bg-sky-500 border border-white shrink-0 shadow-sm"></span>
                      <span>{t('maps.hotspot.legendWorLabel')}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-3 h-3 rotate-45 bg-teal-600 border border-white shrink-0 shadow-sm"></span>
                      <span>{t('maps.hotspot.legendHabitatLabel')}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 border border-white shrink-0 shadow-sm"></span>
                      <span>{t('maps.hotspot.legendPrecisionGps')}</span>
                    </div>
                  </div>

                  {/* Radius Zones with Hatched Patterns (3km, 4km KKOP, 5km, 13km) */}
                  <div className="pt-2 border-t border-slate-800 space-y-2">
                    <div className="text-[10px] font-semibold text-amber-400 uppercase tracking-wider flex items-center justify-between">
                      <span>{t('maps.hotspot.legendZonesTitle')}</span>
                      <span className="text-[9px] text-slate-400 font-normal">KKOP / ICAO</span>
                    </div>

                    {/* Radius 3 km Merah */}
                    <div className="flex items-start gap-2 bg-red-950/40 p-1.5 rounded-lg border border-red-500/40">
                      <span className="w-4 h-4 rounded mini-hatch-swatch-red border border-red-400 shrink-0 mt-0.5 shadow-sm"></span>
                      <div>
                        <div className="font-bold text-red-300">{t('maps.hotspot.legend3kmTitle')}</div>
                        <div className="text-[9.5px] text-slate-300 leading-tight">
                          {t('maps.hotspot.legend3kmDesc')}
                        </div>
                      </div>
                    </div>

                    {/* Radius 4 km KKOP Indigo */}
                    <div className="flex items-start gap-2 bg-indigo-950/50 p-1.5 rounded-lg border border-indigo-400/50">
                      <span className="w-4 h-4 rounded border-2 border-dashed border-indigo-400 bg-indigo-900/40 shrink-0 mt-0.5 shadow-sm"></span>
                      <div>
                        <div className="font-bold text-indigo-300">{t('maps.hotspot.legend4kmTitle')}</div>
                        <div className="text-[9.5px] text-slate-300 leading-tight">
                          {t('maps.hotspot.legend4kmDesc')}
                        </div>
                      </div>
                    </div>

                    {/* Radius 5 km Kuning */}
                    <div className="flex items-start gap-2 bg-yellow-950/40 p-1.5 rounded-lg border border-yellow-500/40">
                      <span className="w-4 h-4 rounded mini-hatch-swatch-yellow border border-yellow-400 shrink-0 mt-0.5 shadow-sm"></span>
                      <div>
                        <div className="font-bold text-yellow-300">{t('maps.hotspot.legend5kmTitle')}</div>
                        <div className="text-[9.5px] text-slate-300 leading-tight">
                          {t('maps.hotspot.legend5kmDesc')}
                        </div>
                      </div>
                    </div>

                    {/* Radius 13 km Orange */}
                    <div className="flex items-start gap-2 bg-orange-950/40 p-1.5 rounded-lg border border-orange-500/40">
                      <span className="w-4 h-4 rounded mini-hatch-swatch-orange border border-orange-400 shrink-0 mt-0.5 shadow-sm"></span>
                      <div>
                        <div className="font-bold text-orange-300">{t('maps.hotspot.legend13kmTitle')}</div>
                        <div className="text-[9.5px] text-slate-300 leading-tight">
                          {t('maps.hotspot.legend13kmDesc')}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Runways & ARP */}
                  <div className="pt-2 border-t border-slate-800 space-y-1.5 text-slate-300">
                    <div className="flex items-center gap-2">
                      <span className="w-4 h-1.5 bg-sky-400 rounded-full shrink-0"></span>
                      <span>{t('maps.hotspot.legendRunwayStrip')}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded-full bg-indigo-500 border border-indigo-200 shrink-0"></span>
                      <span>ARP WIII Soekarno-Hatta</span>
                    </div>
                  </div>

                  {/* KKOP Legend Section (loads from active official surfaces & includes source doc date + number) */}
                  {(showKkopLayer || kkopSurfaces.length > 0) && (
                    <div className="pt-2.5 border-t border-slate-700 space-y-2 text-base">
                      <div className="font-bold text-sky-300">
                        KKOP CGK (v{kkopConfig.activeVersion || 0})
                      </div>
                      {kkopConfig.sumberDokumen && (
                        <div className="text-base text-slate-200 leading-snug">
                          {t('maps.hotspot.legendDocPrefix')} <strong>{kkopConfig.sumberDokumen.nomor}</strong> ({kkopConfig.sumberDokumen.tanggal})
                        </div>
                      )}
                      {kkopConfig.surfaceTypes.map((st) => {
                        const matching = kkopSurfaces.filter(
                          (s) =>
                            s.aktif &&
                            (s.jenisKawasanId === st.id ||
                              s.jenisKawasan.toLowerCase() === st.nama.toLowerCase())
                        );
                        const limitsText =
                          matching.length === 0
                            ? t('maps.hotspot.legendNoData')
                            : Array.from(
                                new Set(
                                  matching.map(
                                    (m) => `${m.batasKetinggian.nilai} m ${m.batasKetinggian.datum}`
                                  )
                                )
                              ).join(', ');
                        return (
                          <div key={st.id} className="flex items-start gap-2">
                            <span
                              className="w-4 h-4 rounded shrink-0 mt-1 border border-white/60"
                              style={{ backgroundColor: st.color }}
                            />
                            <div className="leading-snug">
                              <div className="font-semibold text-white text-base">{st.nama}</div>
                              <div className="text-slate-300 font-mono text-base">{t('maps.hotspot.legendLimitPrefix')} {limitsText}</div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Footer Controls */}
                <div className="px-3 py-2 bg-slate-800/60 border-t border-slate-700/60 flex items-center justify-between text-[10px]">
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-400">{t('maps.hotspot.focusLabel')}</span>
                    <button
                      onClick={handleFocus3km}
                      className="text-red-400 hover:text-red-300 font-bold cursor-pointer"
                      title={t('maps.hotspot.focus3kmTitle')}
                    >
                      3km
                    </button>
                    <span className="text-slate-600">•</span>
                    <button
                      onClick={handleFocus4km}
                      className="text-indigo-400 hover:text-indigo-300 font-bold cursor-pointer"
                      title={t('maps.hotspot.focus4kmTitle')}
                    >
                      4km
                    </button>
                    <span className="text-slate-600">•</span>
                    <button
                      onClick={handleFocus5km}
                      className="text-yellow-400 hover:text-yellow-300 font-bold cursor-pointer"
                      title={t('maps.hotspot.focus5kmTitle')}
                    >
                      5km
                    </button>
                    <span className="text-slate-600">•</span>
                    <button
                      onClick={handleFocus13km}
                      className="text-orange-400 hover:text-orange-300 font-bold cursor-pointer"
                      title={t('maps.hotspot.focus13kmTitle')}
                    >
                      13km
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-[9.5px] text-slate-500">{t('maps.hotspot.legendDragHint')}</span>
                    {legendPosition && (
                      <button
                        onClick={() => setLegendPosition(null)}
                        className="text-slate-400 hover:text-slate-200 flex items-center gap-1 cursor-pointer"
                        title={t('maps.hotspot.legendResetTitle')}
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{t('maps.hotspot.legendResetBtn')}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Floating Active Inspector Card when Point is Marked */}
        {selectedPoint && (
          <div className="absolute top-4 right-4 z-20 bg-white/95 backdrop-blur-md rounded-2xl p-4 border border-slate-200 shadow-2xl max-w-sm w-full animate-in fade-in slide-in-from-top-3 text-xs">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
              <div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                  📍 {t('maps.hotspot.selectedPointBadge')}
                </span>
                <h4 className="font-bold text-slate-900 text-sm mt-1">
                  {selectedPoint.nearestZone}
                </h4>
              </div>
              <button
                onClick={() => setSelectedPoint(null)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
                title={t('maps.hotspot.closePanelTitle')}
              >
                ✕
              </button>
            </div>

            {/* Spatial Details */}
            <div className="grid grid-cols-2 gap-2 my-2.5 text-slate-700">
              <div className="bg-slate-50 p-2 rounded-lg border border-slate-100 font-mono">
                <span className="text-[10px] text-slate-400 block">{t('maps.hotspot.latLabel')}</span>
                <span className="font-bold text-slate-900">{selectedPoint.latitude}°</span>
              </div>
              <div className="bg-slate-50 p-2 rounded-lg border border-slate-100 font-mono">
                <span className="text-[10px] text-slate-400 block">{t('maps.hotspot.lonLabel')}</span>
                <span className="font-bold text-slate-900">{selectedPoint.longitude}°</span>
              </div>
              <div className="bg-amber-50 p-2 rounded-lg border border-amber-100 font-mono">
                <span className="text-[10px] text-amber-700 block">{t('maps.hotspot.gridMapLabel')}</span>
                <span className="font-bold text-amber-900">{selectedPoint.estimatedGrid}</span>
              </div>
              <div className="bg-sky-50 p-2 rounded-lg border border-sky-100">
                <span className="text-[10px] text-sky-700 block">{t('maps.hotspot.distanceArpLabel')}</span>
                <span className="font-bold text-sky-900">
                  {selectedPoint.distanceFromArpKm} km ({selectedPoint.cardinalDirection})
                </span>
              </div>
            </div>

            <p className="text-[11px] text-slate-500 mb-3">
              {t('maps.hotspot.pinpointHelp')}
            </p>

            {/* Quick Action Buttons */}
            <div className="space-y-1.5">
              {onCreateReportWithLocation && (
                <>
                  <button
                    onClick={() => {
                      onCreateReportWithLocation('occurrence', {
                        latitude: selectedPoint.latitude,
                        longitude: selectedPoint.longitude,
                        gridLocation: selectedPoint.estimatedGrid,
                        runwayTaxiway: selectedPoint.nearestZone,
                        lokasi: selectedPoint.nearestZone,
                        distanceFromArpKm: selectedPoint.distanceFromArpKm
                      });
                    }}
                    className="w-full py-2 px-3 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-semibold text-xs transition flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                    title={t('maps.hotspot.logWhrHereTitle')}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t('maps.hotspot.logWhrHereBtn')}</span>
                  </button>

                  <button
                    onClick={() => {
                      onCreateReportWithLocation('strike', {
                        latitude: selectedPoint.latitude,
                        longitude: selectedPoint.longitude,
                        gridLocation: selectedPoint.estimatedGrid,
                        runwayTaxiway: selectedPoint.nearestZone,
                        lokasi: selectedPoint.nearestZone,
                        distanceFromArpKm: selectedPoint.distanceFromArpKm
                      });
                    }}
                    className="w-full py-2 px-3 rounded-xl bg-rose-700 hover:bg-rose-600 text-white font-semibold text-xs transition flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                    title={t('maps.hotspot.logWsrHereTitle')}
                  >
                    <Plane className="w-3.5 h-3.5" />
                    <span>{t('maps.hotspot.logWsrHereBtn')}</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => setIsKkopCheckerOpen(true)}
                className="w-full py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-base transition flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Ruler className="w-4 h-4" />
                <span>{t('maps.hotspot.checkKkopHereBtn')}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Point Screening Drawer ("Cek KKOP") */}
      <KkopPointCheckDrawer
        isOpen={isKkopCheckerOpen}
        onClose={() => setIsKkopCheckerOpen(false)}
        surfaces={kkopSurfaces}
        kkopVersion={kkopConfig.activeVersion || 0}
        initialLat={selectedPoint?.latitude}
        initialLng={selectedPoint?.longitude}
        isStaleOrOffline={kkopIsStale}
        onPickFromMap={() => setIsPinpointMode(true)}
        onCreateHazardReport={
          onCreateReportWithLocation
            ? ({ latitude, longitude }) => {
                const info = identifyLocationFromCoordinates(latitude, longitude);
                onCreateReportWithLocation('occurrence', {
                  latitude,
                  longitude,
                  gridLocation: info.estimatedGrid,
                  runwayTaxiway: info.nearestZone,
                  lokasi: info.nearestZone,
                  distanceFromArpKm: info.distanceFromArpKm
                });
              }
            : undefined
        }
      />

      {/* Hotspot Analytic Cards & Priority Zones */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Metric 1 */}
        <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-sm flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-rose-50 border border-rose-100 flex items-center justify-center text-rose-600 shrink-0">
            <Flame className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
              {t('maps.hotspot.cardStrikeTitle')}
            </span>
            <div className="text-xl font-bold text-slate-900 mt-0.5">
              {t('maps.hotspot.cardStrikeCount', { count: telemetrySummary.totalStrikes })}
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {t('maps.hotspot.cardStrikeDamage', {
                count: activeSourceStrikes.filter(s => s.indikasiKerusakanCode === 'DAMAGE' || s.indikasiKerusakan === 'Ada').length
              })}
            </p>
          </div>
        </div>

        {/* Metric 2 */}
        <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-sm flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-100 flex items-center justify-center text-amber-600 shrink-0">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
              {t('maps.hotspot.cardOccTitle')}
            </span>
            <div className="text-xl font-bold text-slate-900 mt-0.5">
              {t('maps.hotspot.cardOccCount', { count: telemetrySummary.totalOccurrences })}
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {t('maps.hotspot.cardOccGps', { count: telemetrySummary.firebaseGpsCount })}
            </p>
          </div>
        </div>

        {/* Metric 3 */}
        <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-sm flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-sky-50 border border-sky-100 flex items-center justify-center text-sky-600 shrink-0">
            <Compass className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-sky-700">
              {t('maps.hotspot.cardTopZoneTitle')}
            </span>
            <div className="text-sm font-bold text-slate-900 mt-0.5 truncate">
              {hotspotAnalysis[0]?.name || 'Runway 07L / 25R'}
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {t('maps.hotspot.cardTopZoneDesc')}
            </p>
          </div>
        </div>
      </div>

      {/* Runway WGS84 Calibration & Visual Overlay Verification Panel */}
      <div className="bg-slate-900 text-white rounded-2xl p-5 border border-slate-800 shadow-md">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-800 pb-4 mb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                AIP WIII AD 2.12 (AIRAC AMDT 151)
              </span>
              <span className="text-xs text-slate-400">{t('maps.hotspot.calibValidity')}</span>
            </div>
            <h3 className="text-base sm:text-lg font-bold text-white mt-1 flex items-center gap-2">
              <Plane className="w-5 h-5 text-sky-400" />
              {t('maps.hotspot.calibTitle')}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {t('maps.hotspot.calibSubtitle')}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[11px] text-slate-400">{t('maps.hotspot.baseMapMode')}</span>
            <button
              onClick={() => setMapTileMode('osm')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                mapTileMode === 'osm' 
                  ? 'bg-sky-600 text-white shadow-sm' 
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {t('maps.hotspot.osmTileBtn')}
            </button>
            <button
              onClick={() => setMapTileMode('satellite')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                mapTileMode === 'satellite' 
                  ? 'bg-sky-600 text-white shadow-sm' 
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {t('maps.hotspot.esriSatBtn')}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {CGK_RUNWAYS.map(rwy => {
            const startC = rwy.thresholds?.startCoord || rwy.coordinates[0];
            const endC = rwy.thresholds?.endCoord || rwy.coordinates[1];
            const startCode = rwy.thresholds?.startCode || 'Start';
            const endCode = rwy.thresholds?.endCode || 'End';

            return (
              <div 
                key={rwy.id} 
                className="bg-slate-800/80 rounded-xl p-4 border border-slate-700/80 flex flex-col justify-between hover:border-slate-600 transition-colors"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="font-bold text-white text-sm flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: rwy.color }}></span>
                      {rwy.name.split(' (')[0]}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-900 text-slate-300 border border-slate-700">
                        {rwy.headingText || '068° / 248°'}
                      </span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-900 text-sky-400 border border-slate-700">
                        {rwy.lengthMeters ? `${formatLocaleNumber(rwy.lengthMeters, lang)}m` : `${formatLocaleNumber(3600, lang)}m`}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2 text-xs mb-4">
                    <div className="bg-slate-900/90 rounded-lg p-2.5 border border-slate-700/60">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-slate-400 font-medium">Threshold {startCode}:</span>
                        <button
                          onClick={() => handleJumpToThreshold(startC[0], startC[1])}
                          className="text-[10px] text-emerald-400 hover:text-emerald-300 underline font-semibold cursor-pointer"
                        >
                          {t('maps.hotspot.zoomPointBtn')}
                        </button>
                      </div>
                      <div className="font-mono text-[11px] text-emerald-300 bg-emerald-950/40 px-2 py-1 rounded border border-emerald-800/50">
                        lat: {startC[0].toFixed(6)}, lon: {startC[1].toFixed(6)}
                      </div>
                    </div>

                    <div className="bg-slate-900/90 rounded-lg p-2.5 border border-slate-700/60">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-slate-400 font-medium">Threshold {endCode}:</span>
                        <button
                          onClick={() => handleJumpToThreshold(endC[0], endC[1])}
                          className="text-[10px] text-sky-400 hover:text-sky-300 underline font-semibold cursor-pointer"
                        >
                          {t('maps.hotspot.zoomPointBtn')}
                        </button>
                      </div>
                      <div className="font-mono text-[11px] text-sky-300 bg-sky-900/40 px-2 py-1 rounded border border-sky-800/50">
                        lat: {endC[0].toFixed(6)}, lon: {endC[1].toFixed(6)}
                      </div>
                    </div>
                  </div>
                </div>

                <button
                  onClick={() => handleJumpToRunway(rwy.id)}
                  className="w-full py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  <span>{t('maps.hotspot.inspectRunwayBtn', { id: rwy.id.replace('rwy-', 'RWY ').toUpperCase() })}</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Hotspot Ranking Summary Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden text-xs">
        <div className="p-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-rose-600" />
            <span className="font-bold text-slate-900">
              {t('maps.hotspot.rankingTitle')}
            </span>
          </div>
          <span className="text-[11px] text-slate-500 font-mono">
            {t('maps.hotspot.rankingCount', { count: filteredIncidents.length })}
          </span>
        </div>

        <div className="divide-y divide-slate-100">
          {hotspotAnalysis.map((area, idx) => (
            <div key={area.id} className="p-3 hover:bg-slate-50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <span className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-xs ${
                  idx === 0 
                    ? 'bg-rose-600 text-white' 
                    : idx === 1 
                    ? 'bg-amber-500 text-white' 
                    : 'bg-slate-200 text-slate-700'
                }`}>
                  {idx + 1}
                </span>
                <div>
                  <div className="font-bold text-slate-900 text-sm">{area.name}</div>
                  <div className="text-slate-500 text-[11px]">
                    {t('maps.hotspot.rankingSub', { strikes: area.strikes, occurrences: area.occurrences })}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
                <span className={`px-2.5 py-1 rounded-full font-bold text-[11px] ${
                  area.strikes > 0 
                    ? 'bg-rose-100 text-rose-800 border border-rose-300' 
                    : area.occurrences > 0 
                    ? 'bg-amber-100 text-amber-800 border border-amber-300' 
                    : 'bg-slate-100 text-slate-700'
                }`}>
                  {t('maps.hotspot.hazardScore', { score: area.totalHazard })}
                </span>

                <button
                  onClick={() => {
                    if (area.id === 'RWY_07L_25R') handleJumpToRunway('rwy-07l-25r');
                    else if (area.id === 'RWY_07R_25L') handleJumpToRunway('rwy-07r-25l');
                    else if (area.id === 'RWY_06_24') handleJumpToRunway('rwy-06-24');
                    else handleResetView();
                  }}
                  className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-300 rounded font-semibold text-slate-700 transition cursor-pointer"
                >
                  {t('maps.hotspot.focusMapBtn')}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
