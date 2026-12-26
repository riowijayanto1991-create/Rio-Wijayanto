export type AppLanguage = 'id' | 'en';

export const SUPPORTED_LANGUAGES: readonly AppLanguage[] = ['id', 'en'] as const;
export const DEFAULT_LANGUAGE: AppLanguage = 'id';

/**
 * Legal confirmation gate for the official document disclaimer in English reports:
 * Do NOT render "English version prepared for reference. The Indonesian version is the official document."
 * until Department Head / Legal explicitly confirms officialLanguageVerified = true.
 */
export const LEGAL_DOC_LANGUAGE_CONFIG = {
  officialLanguageVerified: false
} as const;

export interface MissingTranslationEvent {
  key: string;
  lang: AppLanguage;
  firstSeenAt: string;
  lastSeenAt: string;
  count: number;
}

export interface TranslationOverrideDoc {
  id: string; // Firestore-safe doc ID (matches ^[a-zA-Z0-9_-]+$)
  key: string; // Dotted translation key e.g. "nav.dashboard"
  idText?: string;
  enText?: string;
  needsReview?: boolean;
  reviewedBy?: string;
  reviewedAt?: string;
  updatedAt: string;
  updatedBy: string;
}

export interface TranslationAuditLogDoc {
  id: string;
  key: string;
  targetType: 'TRANSLATION_OVERRIDE' | 'SPECIES_ENGLISH_NAME';
  lang: AppLanguage | 'species';
  oldValue: string;
  newValue: string;
  actorUid: string;
  actorEmail: string;
  actorName: string;
  timestamp: string;
  createdAt?: unknown;
}

export interface SpeciesOverrideDoc {
  id: string; // Matches species id e.g. "whmp-sp-01"
  speciesId: string;
  nama_inggris: string;
  updatedAt: string;
  updatedBy: string;
}

export interface StandardApiErrorPayload {
  error: string;
  errorCode?: string;
  errorParams?: Record<string, string | number>;
}
