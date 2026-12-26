import idDict from './id.json';
import enDict from './en.json';
import { formatIcuMessage } from './icu';
import { AppLanguage, DEFAULT_LANGUAGE, MissingTranslationEvent, TranslationOverrideDoc } from './types';

export const DEVICE_LANG_STORAGE_KEY = 'whu_device_lang_v1';
export const MISSING_KEYS_STORAGE_KEY = 'whu_missing_i18n_keys_v1';

type DictTree = Record<string, any>;

const DICTIONARIES: Record<AppLanguage, DictTree> = {
  id: idDict as DictTree,
  en: enDict as DictTree
};

let runtimeOverrides: Record<string, TranslationOverrideDoc> = {};
let runtimeSpeciesOverrides: Record<string, string> = {};
const loggedMissingSession = new Set<string>();
const missingListeners = new Set<(events: MissingTranslationEvent[]) => void>();

function lookupNested(tree: DictTree, key: string): string | undefined {
  const parts = key.split('.');
  let cur: any = tree;
  for (const part of parts) {
    if (!cur || typeof cur !== 'object') return undefined;
    cur = cur[part];
  }
  return typeof cur === 'string' ? cur : undefined;
}

export function getDeviceStoredLanguage(): AppLanguage {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_LANGUAGE;
    const raw = localStorage.getItem(DEVICE_LANG_STORAGE_KEY);
    if (raw === 'id' || raw === 'en') return raw;
  } catch {
    // ignore storage restrictions
  }
  // Requirement: NEVER auto-detect browser language; default to 'id'
  return DEFAULT_LANGUAGE;
}

export function setDeviceStoredLanguage(lang: AppLanguage): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(DEVICE_LANG_STORAGE_KEY, lang);
    }
  } catch {
    // ignore storage errors
  }
}

export function setRuntimeTranslationOverrides(overrides: Record<string, TranslationOverrideDoc>): void {
  runtimeOverrides = overrides;
}

export function getRuntimeTranslationOverrides(): Record<string, TranslationOverrideDoc> {
  return runtimeOverrides;
}

export function setRuntimeSpeciesOverrides(overrides: Record<string, string>): void {
  runtimeSpeciesOverrides = overrides;
}

export function getRuntimeSpeciesOverrides(): Record<string, string> {
  return runtimeSpeciesOverrides;
}

export function getMissingTranslationEvents(): MissingTranslationEvent[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(MISSING_KEYS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as MissingTranslationEvent[]) : [];
  } catch {
    return [];
  }
}

export function clearMissingTranslationEvents(): void {
  loggedMissingSession.clear();
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(MISSING_KEYS_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
  missingListeners.forEach((cb) => cb([]));
}

export function subscribeMissingTranslationEvents(
  cb: (events: MissingTranslationEvent[]) => void
): () => void {
  missingListeners.add(cb);
  return () => {
    missingListeners.delete(cb);
  };
}

export function recordMissingTranslationKey(key: string, lang: AppLanguage): void {
  const now = new Date().toISOString();
  const composite = `${lang}:${key}`;
  if (!loggedMissingSession.has(composite)) {
    loggedMissingSession.add(composite);
    console.warn(`[i18n] Missing translation key "${key}" for language "${lang}". Falling back to Indonesian (id).`);
  }

  try {
    const existing = getMissingTranslationEvents();
    const idx = existing.findIndex((item) => item.key === key && item.lang === lang);
    if (idx >= 0) {
      existing[idx] = {
        ...existing[idx],
        lastSeenAt: now,
        count: existing[idx].count + 1
      };
    } else {
      existing.unshift({
        key,
        lang,
        firstSeenAt: now,
        lastSeenAt: now,
        count: 1
      });
    }
    const capped = existing.slice(0, 200);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(MISSING_KEYS_STORAGE_KEY, JSON.stringify(capped));
    }
    missingListeners.forEach((cb) => cb(capped));
  } catch {
    // ignore storage errors
  }
}

/**
 * Pure deterministic translation function usable across React components, PDF/Excel generators,
 * API error handlers, and unit tests. Falls back cleanly to Indonesian (`id`) if an English key
 * is missing and records the missing key for Admin visibility.
 */
export function translateStatic(
  lang: AppLanguage,
  key: string,
  params?: Record<string, string | number | boolean | null | undefined>,
  overrides: Record<string, TranslationOverrideDoc> = runtimeOverrides
): string {
  const override = overrides[key];

  let template: string | undefined;
  if (lang === 'en') {
    const ovEn = override?.enText?.trim();
    template = ovEn || lookupNested(DICTIONARIES.en, key);
    if (!template || template.trim() === '') {
      recordMissingTranslationKey(key, 'en');
      const ovId = override?.idText?.trim();
      template = ovId || lookupNested(DICTIONARIES.id, key) || key;
    }
  } else {
    const ovId = override?.idText?.trim();
    template = ovId || lookupNested(DICTIONARIES.id, key);
    if (!template || template.trim() === '') {
      recordMissingTranslationKey(key, 'id');
      template = key;
    }
  }

  return formatIcuMessage(template, params, lang);
}

/**
 * Translates standardized backend or Firebase error codes into the requested language.
 * Enforces identical single generic sentence semantics on credential/login failures.
 */
export function translateErrorCodeStatic(
  lang: AppLanguage,
  errorCode: string | undefined | null,
  fallbackMessage?: string,
  params?: Record<string, string | number>
): string {
  const cleanCode = (errorCode || '').trim();
  if (cleanCode) {
    const key = `errors.${cleanCode}`;
    const hasKey = Boolean(lookupNested(DICTIONARIES.id, key) || lookupNested(DICTIONARIES.en, key));
    if (hasKey) {
      return translateStatic(lang, key, params);
    }
  }
  return fallbackMessage || translateStatic(lang, 'errors.UNKNOWN_ERROR');
}
