import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  ReactNode
} from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, db } from '../lib/firebase';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  setDoc
} from 'firebase/firestore';
import {
  AppLanguage,
  DEFAULT_LANGUAGE,
  MissingTranslationEvent,
  SpeciesOverrideDoc,
  TranslationOverrideDoc
} from './types';
import {
  clearMissingTranslationEvents,
  getDeviceStoredLanguage,
  getMissingTranslationEvents,
  recordMissingTranslationKey,
  setDeviceStoredLanguage,
  setRuntimeSpeciesOverrides,
  setRuntimeTranslationOverrides,
  subscribeMissingTranslationEvents,
  translateErrorCodeStatic,
  translateStatic
} from './translator';
import { toSafeFirestoreKeyId } from './glossaryRegistry';

const OVERRIDES_LOCAL_CACHE_KEY = 'whu_i18n_overrides_cache_v1';
const SPECIES_OVERRIDES_CACHE_KEY = 'whu_species_overrides_cache_v1';

interface I18nContextValue {
  lang: AppLanguage;
  setLanguage: (next: AppLanguage) => Promise<void>;
  t: (key: string, params?: Record<string, string | number | boolean | null | undefined>) => string;
  tFor: (targetLang: AppLanguage, key: string, params?: Record<string, string | number | boolean | null | undefined>) => string;
  translateError: (errorCode?: string | null, fallbackMessage?: string, params?: Record<string, string | number>) => string;
  overrides: Record<string, TranslationOverrideDoc>;
  speciesOverrides: Record<string, string>;
  missingKeys: MissingTranslationEvent[];
  clearMissingKeys: () => void;
  recordMissingKey: (key: string, targetLang?: AppLanguage) => void;
  saveUserLanguagePreference: (targetLang: AppLanguage) => Promise<void>;
  getSafeDocId: (key: string) => string;
}

const I18nContext = createContext<I18nContextValue | undefined>(undefined);

function readCachedMap<T>(key: string): Record<string, T> {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Record<string, T>) : {};
  } catch {
    return {};
  }
}

function writeCachedMap<T>(key: string, value: Record<string, T>): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore
  }
}

export const I18nProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<AppLanguage>(() => getDeviceStoredLanguage());
  const [overrides, setOverrides] = useState<Record<string, TranslationOverrideDoc>>(() => {
    const cached = readCachedMap<TranslationOverrideDoc>(OVERRIDES_LOCAL_CACHE_KEY);
    setRuntimeTranslationOverrides(cached);
    return cached;
  });
  const [speciesOverrides, setSpeciesOverrides] = useState<Record<string, string>>(() => {
    const cached = readCachedMap<string>(SPECIES_OVERRIDES_CACHE_KEY);
    setRuntimeSpeciesOverrides(cached);
    return cached;
  });
  const [missingKeys, setMissingKeys] = useState<MissingTranslationEvent[]>(() => getMissingTranslationEvents());
  const userToggledBeforeAuthRef = useRef<boolean>(false);

  // Sync missing key listener
  useEffect(() => {
    return subscribeMissingTranslationEvents((events) => {
      setMissingKeys([...events]);
    });
  }, []);

  // Update HTML lang & document title metadata on language switch
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang === 'en' ? 'en-US' : 'id';
    }
    setDeviceStoredLanguage(lang);
  }, [lang]);

  const persistUserPreferenceToFirestore = useCallback(async (uid: string, email: string, nextLang: AppLanguage) => {
    const nowIso = new Date().toISOString();
    // 1. Always persist to user_preferences/{uid} (works for Bootstrap Admin + all active users)
    try {
      await setDoc(
        doc(db, 'user_preferences', uid),
        {
          uid,
          bahasa: nextLang,
          updatedAt: nowIso
        },
        { merge: true }
      );
    } catch {
      // Non-blocking if offline or rules reject unactivated user
    }

    // 2. Also persist users.bahasa inside user_allowlist/{email} when profile doc exists
    if (email) {
      const emailLower = email.trim().toLowerCase();
      try {
        const allowRef = doc(db, 'user_allowlist', emailLower);
        const snap = await getDoc(allowRef);
        if (snap.exists()) {
          await setDoc(
            allowRef,
            {
              bahasa: nextLang,
              updatedAt: nowIso
            },
            { merge: true }
          );
        }
      } catch {
        // Non-blocking fallback
      }
    }
  }, []);

  // Subscribe to Firestore per-user language preference & live translation/species overrides when authenticated
  useEffect(() => {
    let unsubOverrides: (() => void) | null = null;
    let unsubSpecies: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (unsubOverrides) {
        unsubOverrides();
        unsubOverrides = null;
      }
      if (unsubSpecies) {
        unsubSpecies();
        unsubSpecies = null;
      }

      if (!fbUser || !fbUser.emailVerified) {
        return;
      }

      const emailLower = (fbUser.email || '').trim().toLowerCase();

      // Load user's saved language preference from Firestore unless user explicitly switched right before login
      if (!userToggledBeforeAuthRef.current) {
        try {
          let resolvedDbLang: AppLanguage | null = null;
          if (emailLower) {
            const allowSnap = await getDoc(doc(db, 'user_allowlist', emailLower));
            const allowBahasa = allowSnap.exists() ? allowSnap.data()?.bahasa : null;
            if (allowBahasa === 'id' || allowBahasa === 'en') {
              resolvedDbLang = allowBahasa;
            }
          }
          if (!resolvedDbLang) {
            const prefSnap = await getDoc(doc(db, 'user_preferences', fbUser.uid));
            const prefBahasa = prefSnap.exists() ? prefSnap.data()?.bahasa : null;
            if (prefBahasa === 'id' || prefBahasa === 'en') {
              resolvedDbLang = prefBahasa;
            }
          }
          if (resolvedDbLang) {
            setLangState(resolvedDbLang);
            setDeviceStoredLanguage(resolvedDbLang);
          }
        } catch {
          // Fallback to device preference silently
        }
      } else {
        // Persist pre-login explicit toggle choice to signed-in profile
        userToggledBeforeAuthRef.current = false;
        void persistUserPreferenceToFirestore(fbUser.uid, emailLower, getDeviceStoredLanguage());
      }

      // Live listener for Admin translation overrides
      try {
        unsubOverrides = onSnapshot(
          collection(db, 'i18n_overrides'),
          (snap) => {
            const nextMap: Record<string, TranslationOverrideDoc> = {};
            snap.forEach((d) => {
              const data = d.data() as TranslationOverrideDoc;
              if (data?.key) {
                nextMap[data.key] = data;
              }
            });
            setOverrides(nextMap);
            setRuntimeTranslationOverrides(nextMap);
            writeCachedMap(OVERRIDES_LOCAL_CACHE_KEY, nextMap);
          },
          () => {
            // Silently keep cached overrides if unallowlisted or offline
          }
        );
      } catch {
        // ignore
      }

      // Live listener for Admin optional BAB 2 species English names
      try {
        unsubSpecies = onSnapshot(
          collection(db, 'species_catalog_overrides'),
          (snap) => {
            const nextMap: Record<string, string> = {};
            snap.forEach((d) => {
              const data = d.data() as SpeciesOverrideDoc;
              if (data?.speciesId && typeof data.nama_inggris === 'string' && data.nama_inggris.trim()) {
                nextMap[data.speciesId] = data.nama_inggris.trim();
              }
            });
            setSpeciesOverrides(nextMap);
            setRuntimeSpeciesOverrides(nextMap);
            writeCachedMap(SPECIES_OVERRIDES_CACHE_KEY, nextMap);
          },
          () => {
            // Silently keep cached overrides
          }
        );
      } catch {
        // ignore
      }
    });

    return () => {
      unsubAuth();
      if (unsubOverrides) unsubOverrides();
      if (unsubSpecies) unsubSpecies();
    };
  }, [persistUserPreferenceToFirestore]);

  const setLanguage = useCallback(
    async (next: AppLanguage) => {
      const normalized: AppLanguage = next === 'en' ? 'en' : DEFAULT_LANGUAGE;
      setLangState(normalized);
      setDeviceStoredLanguage(normalized);

      const currentFbUser = auth.currentUser;
      if (currentFbUser && currentFbUser.emailVerified) {
        await persistUserPreferenceToFirestore(
          currentFbUser.uid,
          (currentFbUser.email || '').toLowerCase(),
          normalized
        );
      } else {
        userToggledBeforeAuthRef.current = true;
      }
    },
    [persistUserPreferenceToFirestore]
  );

  const t = useCallback(
    (key: string, params?: Record<string, string | number | boolean | null | undefined>) => {
      return translateStatic(lang, key, params, overrides);
    },
    [lang, overrides]
  );

  const tFor = useCallback(
    (
      targetLang: AppLanguage,
      key: string,
      params?: Record<string, string | number | boolean | null | undefined>
    ) => {
      return translateStatic(targetLang, key, params, overrides);
    },
    [overrides]
  );

  const translateError = useCallback(
    (errorCode?: string | null, fallbackMessage?: string, params?: Record<string, string | number>) => {
      return translateErrorCodeStatic(lang, errorCode, fallbackMessage, params);
    },
    [lang]
  );

  const saveUserLanguagePreference = useCallback(
    async (targetLang: AppLanguage) => {
      await setLanguage(targetLang);
    },
    [setLanguage]
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      lang,
      setLanguage,
      t,
      tFor,
      translateError,
      overrides,
      speciesOverrides,
      missingKeys,
      clearMissingKeys: clearMissingTranslationEvents,
      recordMissingKey: (key: string, targetLang: AppLanguage = lang) => recordMissingTranslationKey(key, targetLang),
      saveUserLanguagePreference,
      getSafeDocId: toSafeFirestoreKeyId
    }),
    [lang, setLanguage, t, tFor, translateError, overrides, speciesOverrides, missingKeys, saveUserLanguagePreference]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within an I18nProvider');
  }
  return ctx;
}

export function useOptionalI18n(): I18nContextValue | undefined {
  return useContext(I18nContext);
}
