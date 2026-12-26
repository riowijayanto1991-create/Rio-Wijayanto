/**
 * Shared rate-limit cooldown & fresh-sync coordinator for Open-Meteo across
 * weatherService.ts and wbwhi/weatherAdapters.ts.
 * Prevents duplicate upstream calls on shared egress IPs and avoids HTTP 429 storms.
 */

const DEFAULT_429_COOLDOWN_SECONDS = 300; // 5 minutes
const MAX_429_COOLDOWN_SECONDS = 900; // 15 minutes

let openMeteoCooldownUntilMs = 0;
let lastOpenMeteoFreshSyncMs = 0;

export function getOpenMeteoCooldownRemainingSec(nowMs: number = Date.now()): number {
  if (nowMs >= openMeteoCooldownUntilMs) {
    return 0;
  }
  return Math.max(1, Math.ceil((openMeteoCooldownUntilMs - nowMs) / 1000));
}

export function markOpenMeteoRateLimited(
  retryAfterHeader?: string | null,
  defaultSeconds: number = DEFAULT_429_COOLDOWN_SECONDS
): number {
  let cooldownSec = defaultSeconds;
  if (retryAfterHeader && /^\d+$/.test(retryAfterHeader.trim())) {
    const parsed = parseInt(retryAfterHeader.trim(), 10);
    cooldownSec = Math.min(MAX_429_COOLDOWN_SECONDS, Math.max(30, parsed));
  }
  const nextUntil = Date.now() + cooldownSec * 1000;
  if (nextUntil > openMeteoCooldownUntilMs) {
    openMeteoCooldownUntilMs = nextUntil;
  }
  return cooldownSec;
}

export function recordOpenMeteoFreshSync(timestampMs: number = Date.now()): void {
  lastOpenMeteoFreshSyncMs = timestampMs;
}

export function getLastOpenMeteoFreshSyncMs(): number {
  return lastOpenMeteoFreshSyncMs;
}

export function resetOpenMeteoStateForTests(): void {
  openMeteoCooldownUntilMs = 0;
  lastOpenMeteoFreshSyncMs = 0;
}
