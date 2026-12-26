import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  useMap,
  useMapsLibrary
} from '@vis.gl/react-google-maps';
import {
  Play,
  Pause,
  Square,
  RotateCcw,
  Navigation,
  MapPin,
  Satellite,
  Map as MapIcon,
  AlertCircle,
  CheckCircle2,
  Compass,
  LocateFixed
} from 'lucide-react';
import { PatrolTrackData, PatrolTrackPoint, PatrolTrackStatus } from '../types';
import { DEFAULT_AIRPORT_ARP } from '../utils/geoUtils';
import {
  buildStravaTrackRouteNote,
  computeTrackMetrics,
  detectCrossedZonesFromTrack,
  downsampleTrackPoints,
  formatTrackDuration,
  shouldAppendTrackPoint
} from '../utils/patrolTrackUtils';
import { useI18n } from '../i18n/I18nContext';

interface StravaPatrolTrackerProps {
  initialTrack?: PatrolTrackData;
  onTrackChange: (track: PatrolTrackData | undefined) => void;
  onStartPatrol?: (info: { timestampMs: number; lat?: number; lng?: number }) => void;
  onPositionSample?: (info: { lat: number; lng: number }) => void;
  onFinishPatrol?: (track: PatrolTrackData, suggestedNote: string, detectedZoneIds: number[]) => void;
  onApplyRouteNote?: (note: string, detectedZoneIds: number[]) => void;
}

interface PatrolRoutePolylineProps {
  points: PatrolTrackPoint[];
  followLive: boolean;
  fitBoundsNonce: number;
}

const PatrolRoutePolyline: React.FC<PatrolRoutePolylineProps> = ({
  points,
  followLive,
  fitBoundsNonce
}) => {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const coreLib = useMapsLibrary('core');
  const polylineRef = useRef<google.maps.Polyline | null>(null);
  const lastFitNonceRef = useRef<number>(0);

  // Create imperative Polyline stored in useRef to prevent state mutation loops
  useEffect(() => {
    if (!map || !mapsLib) return;
    const line = new mapsLib.Polyline({
      path: [],
      geodesic: true,
      strokeColor: '#FC4C02',
      strokeOpacity: 0.95,
      strokeWeight: 5
    });
    line.setMap(map);
    polylineRef.current = line;

    return () => {
      line.setMap(null);
      polylineRef.current = null;
    };
  }, [map, mapsLib]);

  // Update path smoothly as GPS points change
  useEffect(() => {
    const line = polylineRef.current;
    if (!line) return;
    const path = points.map((pt) => ({ lat: pt.lat, lng: pt.lng }));
    line.setPath(path);

    if (followLive && path.length > 0 && map) {
      const latest = path[path.length - 1];
      map.panTo(latest);
    }
  }, [points, followLive, map]);

  // Fit bounds on explicit recenter request or when hydrating an existing saved route
  useEffect(() => {
    if (!map || !coreLib || points.length === 0) return;
    if (fitBoundsNonce === lastFitNonceRef.current) return;
    lastFitNonceRef.current = fitBoundsNonce;

    if (points.length === 1) {
      map.panTo({ lat: points[0].lat, lng: points[0].lng });
      map.setZoom(16);
      return;
    }

    const bounds = new coreLib.LatLngBounds();
    points.forEach((pt) => bounds.extend({ lat: pt.lat, lng: pt.lng }));
    map.fitBounds(bounds, 48);
  }, [fitBoundsNonce, points, map, coreLib]);

  return null;
};

export const StravaPatrolTracker: React.FC<StravaPatrolTrackerProps> = ({
  initialTrack,
  onTrackChange,
  onStartPatrol,
  onPositionSample,
  onFinishPatrol,
  onApplyRouteNote
}) => {
  const { lang, t } = useI18n();
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();

  const [status, setStatus] = useState<PatrolTrackStatus>(
    initialTrack?.status || 'idle'
  );
  const [points, setPoints] = useState<PatrolTrackPoint[]>(
    initialTrack?.points || []
  );
  const [startedAt, setStartedAt] = useState<string | undefined>(
    initialTrack?.startedAt
  );
  const [endedAt, setEndedAt] = useState<string | undefined>(
    initialTrack?.endedAt
  );
  const [durationSeconds, setDurationSeconds] = useState<number>(
    initialTrack?.durationSeconds || 0
  );
  const [currentSpeedKmh, setCurrentSpeedKmh] = useState<number>(0);
  const [latestAccuracyM, setLatestAccuracyM] = useState<number | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [mapTypeId, setMapTypeId] = useState<'hybrid' | 'roadmap'>('hybrid');
  const [followLive, setFollowLive] = useState<boolean>(true);
  const [fitBoundsNonce, setFitBoundsNonce] = useState<number>(
    initialTrack?.points && initialTrack.points.length > 0 ? 1 : 0
  );
  const [appliedBanner, setAppliedBanner] = useState<string | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const pointsRef = useRef<PatrolTrackPoint[]>(points);
  const durationRef = useRef<number>(durationSeconds);
  const startedAtRef = useRef<string | undefined>(startedAt);
  const onTrackChangeRef = useRef(onTrackChange);
  const onPositionSampleRef = useRef(onPositionSample);
  const hydratedIdRef = useRef<string>('');

  useEffect(() => {
    pointsRef.current = points;
  }, [points]);

  useEffect(() => {
    durationRef.current = durationSeconds;
  }, [durationSeconds]);

  useEffect(() => {
    startedAtRef.current = startedAt;
  }, [startedAt]);

  useEffect(() => {
    onTrackChangeRef.current = onTrackChange;
  }, [onTrackChange]);

  useEffect(() => {
    onPositionSampleRef.current = onPositionSample;
  }, [onPositionSample]);

  // Hydrate when switching between saved/draft reports in edit mode
  useEffect(() => {
    const sig = initialTrack
      ? `${initialTrack.startedAt || ''}-${initialTrack.points?.length || 0}-${initialTrack.status}`
      : 'empty';
    if (sig === hydratedIdRef.current) return;
    if (status === 'tracking') return;

    hydratedIdRef.current = sig;
    if (initialTrack) {
      setStatus(initialTrack.status || 'completed');
      setPoints(initialTrack.points || []);
      setStartedAt(initialTrack.startedAt);
      setEndedAt(initialTrack.endedAt);
      setDurationSeconds(initialTrack.durationSeconds || 0);
      if (initialTrack.points && initialTrack.points.length > 0) {
        setFitBoundsNonce((n) => n + 1);
      }
    } else {
      setStatus('idle');
      setPoints([]);
      setStartedAt(undefined);
      setEndedAt(undefined);
      setDurationSeconds(0);
    }
  }, [initialTrack, status]);

  const clearGeoWatch = useCallback(() => {
    if (
      watchIdRef.current !== null &&
      typeof navigator !== 'undefined' &&
      'geolocation' in navigator
    ) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  // Cleanup geolocation watch on unmount
  useEffect(() => {
    return () => {
      clearGeoWatch();
    };
  }, [clearGeoWatch]);

  // Live 1-second stopwatch timer while tracking
  useEffect(() => {
    if (status !== 'tracking') return;
    const timer = window.setInterval(() => {
      setDurationSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [status]);

  const metrics = useMemo(
    () => computeTrackMetrics(points, durationSeconds),
    [points, durationSeconds]
  );

  const crossedZones = useMemo(
    () => detectCrossedZonesFromTrack(points),
    [points]
  );

  const emitTrackSnapshot = useCallback(
    (
      nextStatus: PatrolTrackStatus,
      nextPoints: PatrolTrackPoint[],
      nextDurationSec: number,
      nextStartedAt?: string,
      nextEndedAt?: string
    ): PatrolTrackData => {
      const m = computeTrackMetrics(nextPoints, nextDurationSec);
      const zones = detectCrossedZonesFromTrack(nextPoints);
      const compactPoints = downsampleTrackPoints(nextPoints, 200);
      const payload: PatrolTrackData = {
        status: nextStatus,
        startedAt: nextStartedAt,
        endedAt: nextEndedAt,
        durationSeconds: nextDurationSec,
        distanceKm: m.distanceKm,
        avgSpeedKmh: m.avgSpeedKmh,
        maxSpeedKmh: m.maxSpeedKmh,
        pointsCount: nextPoints.length,
        points: compactPoints,
        zonesCrossed: zones.zoneLabels,
        detectedZoneIds: zones.zoneIds
      };
      onTrackChangeRef.current(payload);
      return payload;
    },
    []
  );

  // Sync parent report state periodically during active tracking
  useEffect(() => {
    if (status !== 'tracking') return;
    const syncTimer = window.setInterval(() => {
      emitTrackSnapshot(
        'tracking',
        pointsRef.current,
        durationRef.current,
        startedAtRef.current
      );
    }, 4000);
    return () => window.clearInterval(syncTimer);
  }, [status, emitTrackSnapshot]);

  const handleIncomingGpsFix = useCallback(
    (pos: GeolocationPosition) => {
      setGpsError(null);
      const accuracyM = Number.isFinite(pos.coords.accuracy)
        ? Math.round(pos.coords.accuracy)
        : undefined;
      if (accuracyM !== undefined) {
        setLatestAccuracyM(accuracyM);
      }
      const speedKmh =
        typeof pos.coords.speed === 'number' &&
        Number.isFinite(pos.coords.speed) &&
        pos.coords.speed >= 0
          ? Number((pos.coords.speed * 3.6).toFixed(1))
          : undefined;
      if (speedKmh !== undefined) {
        setCurrentSpeedKmh(speedKmh);
      }

      const candidate: PatrolTrackPoint = {
        lat: Number(pos.coords.latitude.toFixed(6)),
        lng: Number(pos.coords.longitude.toFixed(6)),
        timestamp: pos.timestamp || Date.now(),
        accuracyM,
        speedKmh
      };

      onPositionSampleRef.current?.({ lat: candidate.lat, lng: candidate.lng });

      setPoints((prev) => {
        const last = prev[prev.length - 1];
        if (!shouldAppendTrackPoint(last, candidate)) {
          return prev;
        }
        const next = [...prev, candidate];
        pointsRef.current = next;
        return next;
      });
    },
    []
  );

  const handleGeoError = useCallback(
    (err: GeolocationPositionError) => {
      if (err.code === 1) {
        setGpsError(t('forms.patrol.tracker.errPermission'));
      } else if (err.code === 2) {
        setGpsError(t('forms.patrol.tracker.errUnavailable'));
      } else if (err.code === 3) {
        setGpsError(t('forms.patrol.tracker.errTimeout'));
      } else {
        setGpsError(t('forms.patrol.tracker.errGeneric'));
      }
    },
    [t]
  );

  const startWatch = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsError(t('forms.patrol.tracker.errUnsupported'));
      return false;
    }
    clearGeoWatch();
    watchIdRef.current = navigator.geolocation.watchPosition(
      handleIncomingGpsFix,
      handleGeoError,
      {
        enableHighAccuracy: true,
        maximumAge: 3000,
        timeout: 15000
      }
    );
    return true;
  }, [clearGeoWatch, handleIncomingGpsFix, handleGeoError, t]);

  const handleStartPatrol = () => {
    setGpsError(null);
    setAppliedBanner(null);
    const nowMs = Date.now();
    const isoNow = startedAt || new Date(nowMs).toISOString();
    if (!startedAt) {
      setStartedAt(isoNow);
      startedAtRef.current = isoNow;
    }
    setEndedAt(undefined);
    setStatus('tracking');
    setFollowLive(true);

    const ok = startWatch();
    if (ok && typeof navigator !== 'undefined' && 'geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          handleIncomingGpsFix(pos);
          onStartPatrol?.({
            timestampMs: nowMs,
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6))
          });
        },
        () => {
          onStartPatrol?.({ timestampMs: nowMs });
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 }
      );
    } else {
      onStartPatrol?.({ timestampMs: nowMs });
    }

    emitTrackSnapshot('tracking', pointsRef.current, durationRef.current, isoNow);
  };

  const handlePausePatrol = () => {
    clearGeoWatch();
    setStatus('paused');
    emitTrackSnapshot(
      'paused',
      pointsRef.current,
      durationRef.current,
      startedAtRef.current
    );
  };

  const handleResumePatrol = () => {
    setGpsError(null);
    setStatus('tracking');
    setFollowLive(true);
    startWatch();
    emitTrackSnapshot(
      'tracking',
      pointsRef.current,
      durationRef.current,
      startedAtRef.current
    );
  };

  const handleMarkManualFix = () => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsError(t('forms.patrol.tracker.errUnsupported'));
      return;
    }
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const candidate: PatrolTrackPoint = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          timestamp: Date.now(),
          accuracyM: Number.isFinite(pos.coords.accuracy)
            ? Math.round(pos.coords.accuracy)
            : undefined
        };
        setPoints((prev) => {
          const last = prev[prev.length - 1];
          if (shouldAppendTrackPoint(last, candidate, { minDistanceMeters: 1, maxAccuracyMeters: 150 })) {
            const next = [...prev, candidate];
            pointsRef.current = next;
            return next;
          }
          return prev;
        });
        onPositionSampleRef.current?.({ lat: candidate.lat, lng: candidate.lng });
        setFitBoundsNonce((n) => n + 1);
      },
      handleGeoError,
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const handleFinishPatrol = () => {
    clearGeoWatch();
    const endedIso = new Date().toISOString();
    setEndedAt(endedIso);
    setStatus('completed');
    setFollowLive(false);
    setFitBoundsNonce((n) => n + 1);

    const snapshot = emitTrackSnapshot(
      'completed',
      pointsRef.current,
      durationRef.current,
      startedAtRef.current,
      endedIso
    );
    const note = buildStravaTrackRouteNote(snapshot, lang);
    onFinishPatrol?.(snapshot, note, snapshot.detectedZoneIds || []);
    setAppliedBanner(t('forms.patrol.tracker.finishedSyncedNotice'));
  };

  const handleResetTrack = () => {
    clearGeoWatch();
    setStatus('idle');
    setPoints([]);
    pointsRef.current = [];
    setStartedAt(undefined);
    startedAtRef.current = undefined;
    setEndedAt(undefined);
    setDurationSeconds(0);
    durationRef.current = 0;
    setCurrentSpeedKmh(0);
    setLatestAccuracyM(null);
    setGpsError(null);
    setAppliedBanner(null);
    hydratedIdRef.current = 'reset';
    onTrackChange(undefined);
  };

  const handleApplySummaryToRoute = () => {
    const snapshot = emitTrackSnapshot(
      status,
      points,
      durationSeconds,
      startedAt,
      endedAt
    );
    const note = buildStravaTrackRouteNote(snapshot, lang);
    onApplyRouteNote?.(note, snapshot.detectedZoneIds || []);
    setAppliedBanner(t('forms.patrol.tracker.appliedRouteNotice'));
  };

  const startPoint = points[0];
  const endPoint = points.length > 1 ? points[points.length - 1] : undefined;
  const latestPoint = points.length > 0 ? points[points.length - 1] : undefined;

  const statusLabel =
    status === 'tracking'
      ? t('forms.patrol.tracker.statusRecording')
      : status === 'paused'
      ? t('forms.patrol.tracker.statusPaused')
      : status === 'completed'
      ? t('forms.patrol.tracker.statusCompleted')
      : t('forms.patrol.tracker.statusReady');

  return (
    <div className="bg-slate-950 text-white rounded-xl border border-slate-800 overflow-hidden shadow-md">
      {/* Top Activity Bar */}
      <div className="px-4 py-3 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#FC4C02] text-white flex items-center justify-center shrink-0">
            <Navigation className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-sm font-extrabold text-white tracking-tight">
                {t('forms.patrol.tracker.title')}
              </h4>
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2 py-0.5 rounded-md ${
                  status === 'tracking'
                    ? 'bg-[#FC4C02]/20 text-[#FF7A3D] border border-[#FC4C02]/40'
                    : status === 'paused'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : status === 'completed'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'bg-slate-800 text-slate-300 border border-slate-700'
                }`}
              >
                {status === 'tracking' && (
                  <span className="w-2 h-2 rounded-full bg-[#FC4C02] animate-pulse" />
                )}
                <span>{statusLabel}</span>
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              {t('forms.patrol.tracker.subtitle')}
            </p>
          </div>
        </div>

        {/* Map View Type & Recenter Controls */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() =>
              setMapTypeId((prev) => (prev === 'hybrid' ? 'roadmap' : 'hybrid'))
            }
            className="min-h-[36px] px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            {mapTypeId === 'hybrid' ? (
              <>
                <MapIcon className="w-3.5 h-3.5 text-sky-400" />
                <span>{t('forms.patrol.tracker.viewRoadmap')}</span>
              </>
            ) : (
              <>
                <Satellite className="w-3.5 h-3.5 text-emerald-400" />
                <span>{t('forms.patrol.tracker.viewSatellite')}</span>
              </>
            )}
          </button>

          {points.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setFollowLive(false);
                setFitBoundsNonce((n) => n + 1);
              }}
              className="min-h-[36px] px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <Compass className="w-3.5 h-3.5 text-amber-400" />
              <span>{t('forms.patrol.tracker.fitRouteBtn')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Live Strava Telemetry Metrics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-800 bg-slate-950 border-b border-slate-800">
        <div className="px-4 py-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {t('forms.patrol.tracker.metricDuration')}
          </div>
          <div className="text-xl sm:text-2xl font-black font-mono tabular-nums text-white mt-0.5">
            {formatTrackDuration(durationSeconds)}
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {t('forms.patrol.tracker.metricDistance')}
          </div>
          <div className="text-xl sm:text-2xl font-black font-mono tabular-nums text-[#FF7A3D] mt-0.5">
            {metrics.distanceKm.toFixed(2)}{' '}
            <span className="text-xs font-semibold text-slate-400">km</span>
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {t('forms.patrol.tracker.metricSpeed')}
          </div>
          <div className="text-xl sm:text-2xl font-black font-mono tabular-nums text-white mt-0.5">
            {(status === 'tracking' ? currentSpeedKmh || metrics.avgSpeedKmh : metrics.avgSpeedKmh).toFixed(1)}{' '}
            <span className="text-xs font-semibold text-slate-400">km/j</span>
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {t('forms.patrol.tracker.metricPoints')}
          </div>
          <div className="text-xl sm:text-2xl font-black font-mono tabular-nums text-emerald-400 mt-0.5">
            {metrics.pointsCount}
            {latestAccuracyM !== null && (
              <span className="text-xs font-normal text-slate-400 ml-1.5">
                ±{latestAccuracyM}m
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Google Maps Viewport */}
      <div className="p-3 bg-slate-900/50">
        {apiKey ? (
          <div className="w-full h-[380px] sm:h-[420px] rounded-xl overflow-hidden border border-slate-800 relative bg-slate-900">
            <APIProvider
              apiKey={apiKey}
              libraries={['marker']}
              language={lang === 'en' ? 'en' : 'id'}
              region="ID"
            >
              <GoogleMap
                mapId="DEMO_MAP_ID"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                defaultCenter={{
                  lat: startPoint?.lat ?? DEFAULT_AIRPORT_ARP.latitude,
                  lng: startPoint?.lng ?? DEFAULT_AIRPORT_ARP.longitude
                }}
                defaultZoom={14}
                mapTypeId={mapTypeId}
                gestureHandling="greedy"
                fullscreenControl={false}
                streetViewControl={false}
                mapTypeControl={false}
                className="w-full h-full"
              >
                <PatrolRoutePolyline
                  points={points}
                  followLive={followLive && status === 'tracking'}
                  fitBoundsNonce={fitBoundsNonce}
                />

                {startPoint && (
                  <AdvancedMarker
                    position={{ lat: startPoint.lat, lng: startPoint.lng }}
                    title={t('forms.patrol.tracker.startPinTitle')}
                  >
                    <Pin
                      background="#059669"
                      borderColor="#ffffff"
                      glyphColor="#ffffff"
                      glyphText="S"
                      scale={1.0}
                    />
                  </AdvancedMarker>
                )}

                {status === 'completed' && endPoint && (
                  <AdvancedMarker
                    position={{ lat: endPoint.lat, lng: endPoint.lng }}
                    title={t('forms.patrol.tracker.finishPinTitle')}
                  >
                    <Pin
                      background="#DC2626"
                      borderColor="#ffffff"
                      glyphColor="#ffffff"
                      glyphText="F"
                      scale={1.0}
                    />
                  </AdvancedMarker>
                )}

                {(status === 'tracking' || status === 'paused') && latestPoint && (
                  <AdvancedMarker
                    position={{ lat: latestPoint.lat, lng: latestPoint.lng }}
                    title={t('forms.patrol.tracker.livePinTitle')}
                  >
                    <Pin
                      background="#FC4C02"
                      borderColor="#ffffff"
                      glyphColor="#ffffff"
                      glyphText="●"
                      scale={1.1}
                    />
                  </AdvancedMarker>
                )}
              </GoogleMap>
            </APIProvider>
          </div>
        ) : (
          <div className="w-full h-[260px] rounded-xl border border-slate-700 bg-slate-900 flex flex-col items-center justify-center p-6 text-center gap-2">
            <MapPin className="w-7 h-7 text-amber-400" />
            <p className="text-sm font-bold text-white">
              {t('forms.patrol.tracker.missingKeyTitle')}
            </p>
            <p className="text-xs text-slate-400 max-w-md">
              {t('forms.patrol.tracker.missingKeyDesc')}
            </p>
          </div>
        )}
      </div>

      {/* Notices & Detected Zones */}
      {(gpsError || appliedBanner || crossedZones.zoneLabels.length > 0) && (
        <div className="px-4 pb-3 space-y-2">
          {gpsError && (
            <div className="px-3 py-2 rounded-lg bg-rose-950/70 border border-rose-700/70 text-rose-200 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{gpsError}</span>
            </div>
          )}

          {appliedBanner && (
            <div className="px-3 py-2 rounded-lg bg-emerald-950/70 border border-emerald-700/70 text-emerald-200 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{appliedBanner}</span>
            </div>
          )}

          {crossedZones.zoneLabels.length > 0 && (
            <div className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-300">
              <span className="font-bold text-sky-300">
                {t('forms.patrol.tracker.crossedZonesLabel')}:{' '}
              </span>
              <span>{crossedZones.zoneLabels.join(' • ')}</span>
            </div>
          )}
        </div>
      )}

      {/* Strava Action Controls */}
      <div className="px-4 py-3 bg-slate-900/90 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {status === 'idle' && (
            <button
              type="button"
              onClick={handleStartPatrol}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#FC4C02] hover:bg-[#e34402] text-white text-sm font-extrabold inline-flex items-center gap-2 shadow-sm cursor-pointer transition"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>{t('forms.patrol.tracker.startBtn')}</span>
            </button>
          )}

          {status === 'tracking' && (
            <>
              <button
                type="button"
                onClick={handlePausePatrol}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition"
              >
                <Pause className="w-4 h-4 fill-current" />
                <span>{t('forms.patrol.tracker.pauseBtn')}</span>
              </button>

              <button
                type="button"
                onClick={handleMarkManualFix}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
              >
                <LocateFixed className="w-4 h-4 text-sky-400" />
                <span>{t('forms.patrol.tracker.markFixBtn')}</span>
              </button>

              <button
                type="button"
                onClick={handleFinishPatrol}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>{t('forms.patrol.tracker.finishBtn')}</span>
              </button>
            </>
          )}

          {status === 'paused' && (
            <>
              <button
                type="button"
                onClick={handleResumePatrol}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#FC4C02] hover:bg-[#e34402] text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>{t('forms.patrol.tracker.resumeBtn')}</span>
              </button>

              <button
                type="button"
                onClick={handleFinishPatrol}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>{t('forms.patrol.tracker.finishBtn')}</span>
              </button>
            </>
          )}

          {status === 'completed' && (
            <>
              <button
                type="button"
                onClick={handleStartPatrol}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#FC4C02] hover:bg-[#e34402] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>{t('forms.patrol.tracker.resumeMoreBtn')}</span>
              </button>

              <button
                type="button"
                onClick={handleApplySummaryToRoute}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-sky-700 hover:bg-sky-600 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{t('forms.patrol.tracker.applySummaryBtn')}</span>
              </button>
            </>
          )}
        </div>

        {(status !== 'idle' || points.length > 0) && (
          <button
            type="button"
            onClick={handleResetTrack}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{t('forms.patrol.tracker.resetBtn')}</span>
          </button>
        )}
      </div>
    </div>
  );
};
