import fs from 'fs';
import path from 'path';
import {
  buildStravaTrackRouteNote,
  computeTrackMetrics,
  detectCrossedZonesFromTrack,
  downsampleTrackPoints,
  formatShortDurationLabel,
  formatTimeHHMM,
  formatTrackDuration,
  shouldAppendTrackPoint
} from '../src/utils/patrolTrackUtils';
import { PatrolTrackData, PatrolTrackPoint } from '../src/types';

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`PATROL TRACK TEST FAILED: ${message}`);
  }
  console.log(`  ✓ ${message}`);
}

console.log('\n======================================================');
console.log(' STRAVA PATROL TRACKER & GOOGLE MAPS CONFIG VERIFICATION ');
console.log('======================================================\n');

// 1. Duration formatting
assert(formatTrackDuration(0) === '00:00:00', 'formatTrackDuration(0) === 00:00:00');
assert(formatTrackDuration(3665) === '01:01:05', 'formatTrackDuration(3665) === 01:01:05');
assert(formatShortDurationLabel(1500, 'id') === '25 menit', 'formatShortDurationLabel(1500, id) === 25 menit');
assert(formatShortDurationLabel(4500, 'en') === '1 hr 15 mins', 'formatShortDurationLabel(4500, en) === 1 hr 15 mins');

const sampleTime = new Date('2026-10-15T07:05:00').getTime();
assert(formatTimeHHMM(sampleTime) === '07:05', 'formatTimeHHMM formats HH:MM cleanly');

// 2. GPS jitter & accuracy filter
const p1: PatrolTrackPoint = { lat: -6.121017, lng: 106.638825, timestamp: 1000, accuracyM: 12 };
assert(shouldAppendTrackPoint(undefined, p1) === true, 'Accepts initial accurate GPS fix');
assert(
  shouldAppendTrackPoint(undefined, { ...p1, accuracyM: 220 }) === false,
  'Rejects coarse initial GPS fix (> 150m accuracy)'
);
assert(
  shouldAppendTrackPoint(p1, { lat: -6.12102, lng: 106.638827, timestamp: 5000, accuracyM: 10 }) === false,
  'Filters stationary jitter (< 4 meters displacement)'
);

// 3. Cumulative Haversine distance & average speed along RWY 2 (07L -> 25R ~ 3.6 km)
const p2: PatrolTrackPoint = { lat: -6.115, lng: 106.654, timestamp: 181_000, accuracyM: 8 };
const p3: PatrolTrackPoint = { lat: -6.108964, lng: 106.669061, timestamp: 361_000, accuracyM: 8 };
assert(shouldAppendTrackPoint(p1, p2) === true, 'Accepts valid mid-runway movement point');
const metrics = computeTrackMetrics([p1, p2, p3], 360);
assert(metrics.pointsCount === 3, 'Counts 3 breadcrumb points');
assert(metrics.distanceKm >= 3.4 && metrics.distanceKm <= 3.8, `Computes runway traverse distance accurately (${metrics.distanceKm} km)`);
assert(metrics.avgSpeedKmh > 30 && metrics.avgSpeedKmh < 45, `Computes realistic patrol average speed (${metrics.avgSpeedKmh} km/h)`);

// 4. Downsampling preserves endpoints & caps array size
const dense: PatrolTrackPoint[] = Array.from({ length: 500 }, (_, i) => ({
  lat: -6.12 + i * 0.00001,
  lng: 106.64 + i * 0.00002,
  timestamp: 1000 + i * 1000
}));
const sampled = downsampleTrackPoints(dense, 120);
assert(sampled.length <= 120, `Downsamples 500 GPS fixes to ${sampled.length} points (<= 120)`);
assert(sampled[0].timestamp === dense[0].timestamp, 'Preserves exact start breadcrumb');
assert(sampled[sampled.length - 1].timestamp === dense[dense.length - 1].timestamp, 'Preserves exact finish breadcrumb');

// 5. Zone detection across CGK runways & aprons
const multiZoneTrack: PatrolTrackPoint[] = [
  { lat: -6.1425, lng: 106.644, timestamp: 1000 }, // RWY 1 (Zona 1)
  { lat: -6.121, lng: 106.639, timestamp: 2000 },  // RWY 2 (Zona 2)
  { lat: -6.126, lng: 106.654, timestamp: 3000 }   // Terminal 2 / Apron (Zona 6)
];
const detected = detectCrossedZonesFromTrack(multiZoneTrack);
assert(detected.zoneIds.includes(1) && detected.zoneIds.includes(2) && detected.zoneIds.includes(6), `Detects traversed zones 1, 2, 6 (${detected.zoneIds.join(',')})`);

// 6. Summary note & Zero forbidden strings check
const trackPayload: PatrolTrackData = {
  status: 'completed',
  startedAt: new Date(1000).toISOString(),
  endedAt: new Date(361_000).toISOString(),
  durationSeconds: 360,
  distanceKm: metrics.distanceKm,
  avgSpeedKmh: metrics.avgSpeedKmh,
  maxSpeedKmh: metrics.maxSpeedKmh,
  pointsCount: 3,
  points: [p1, p2, p3],
  zonesCrossed: detected.zoneLabels,
  detectedZoneIds: detected.zoneIds
};
const routeNoteId = buildStravaTrackRouteNote(trackPayload, 'id');
const routeNoteEn = buildStravaTrackRouteNote(trackPayload, 'en');
assert(routeNoteId.startsWith('[GPS Track] Jarak:'), 'Builds Indonesian route track note');
assert(routeNoteEn.startsWith('[GPS Track] Distance:'), 'Builds English route track note');

const trackerSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/StravaPatrolTracker.tsx'), 'utf-8');
assert(trackerSrc.includes('@vis.gl/react-google-maps'), 'Uses official @vis.gl/react-google-maps library');
assert(trackerSrc.includes('internalUsageAttributionIds'), 'Includes mandatory Google Maps internalUsageAttributionIds');
assert(trackerSrc.includes('gmp_mcp_codeassist_v1_aistudio'), 'Uses required gmp_mcp_codeassist_v1_aistudio attribution ID');
assert(trackerSrc.includes('mapId="DEMO_MAP_ID"'), 'Configures mapId for AdvancedMarker support');
assert(!/\b(airside|sisi\s+udara|kp\s*326|kp326)\b|2\.026/i.test(trackerSrc), 'Zero forbidden terms in StravaPatrolTracker.tsx');

const rulesText = fs.readFileSync(path.join(process.cwd(), 'firestore.rules'), 'utf-8');
assert(rulesText.includes("'patrolTrack'") && rulesText.includes("isOptionalMap(data, 'patrolTrack')"), 'Firestore rules whitelist and validate patrolTrack');

console.log('\nALL STRAVA PATROL TRACKER TESTS PASSED!\n');
