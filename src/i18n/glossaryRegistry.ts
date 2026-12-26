import idDict from './id.json';
import enDict from './en.json';
import { TranslationOverrideDoc } from './types';

export type KeyReviewStatus = 'glossary' | 'needs_review' | 'admin_reviewed';

export interface CatalogKeyItem {
  key: string;
  idText: string;
  enText: string;
  source: 'glossary' | 'ui_non_glossary';
  status: KeyReviewStatus;
}

/**
 * Converts a dotted dictionary key (e.g. "nav.dashboard") into a Firestore-safe doc ID
 * matching `^[a-zA-Z0-9_-]+$` (max 128 chars).
 */
export function toSafeFirestoreKeyId(key: string): string {
  return key
    .replace(/\./g, '__')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
}

/**
 * Keys anchored in the approved Section 7 Initial Glossary (subject to aviation/WHU final verification).
 * All keys outside this set are tagged `needs_review` ("perlu terjemahan") in the Admin panel
 * until explicitly reviewed by an Administrator.
 */
export const INITIAL_GLOSSARY_KEYS = new Set<string>([
  'glossary.platoon',
  'glossary.dayShift',
  'glossary.nightShift',
  'glossary.pod',
  'glossary.verifiedBy',
  'glossary.reporterDutyOfficer',
  'glossary.dayDate',
  'glossary.patrolTime',
  'glossary.patrolDuration',
  'glossary.weatherTemp',
  'glossary.visibility',
  'glossary.operationalSituation',
  'glossary.patrolRoute',
  'glossary.wildlifeFindings',
  'glossary.zone',
  'glossary.observationStatus',
  'glossary.notObserved',
  'glossary.observed',
  'glossary.effort',
  'glossary.species',
  'glossary.count',
  'glossary.subtotal',
  'glossary.totalObservedPopulation',
  'glossary.summary',
  'glossary.habitatVegetationMonitoring',
  'glossary.wildlifeControlActions',
  'glossary.conclusion',
  'glossary.mitigationPlan',
  'glossary.recommendations',
  'glossary.chronology',
  'glossary.animalCondition',
  'glossary.alive',
  'glossary.dead',
  'glossary.injured',
  'glossary.carcassRemains',
  'glossary.notFound',
  'glossary.identified',
  'glossary.notIdentified',
  'glossary.damageIndication',
  'glossary.noDamage',
  'glossary.damage',
  'glossary.unknown',
  'glossary.flightPhase',
  'glossary.followUp',
  'glossary.reportStatus',
  'glossary.validated',
  'glossary.pendingVerification',
  'glossary.completed',
  'glossary.underMonitoring',
  'glossary.followUpRequired',
  'glossary.notEntered',
  'glossary.none',
  'glossary.individualsUnit',
  'glossary.nik',
  'glossary.password',
  'glossary.login',
  'glossary.logout',
  'glossary.changePassword',
  'glossary.accountNotActivated',
  'glossary.administrator',
  'glossary.deptHeadTitle',
  'common.officialFooter',
  'common.freeTextOfficialNote',
  'common.otherNotRegistered',
  'common.none',
  'common.notEntered',
  'common.pageXofY'
]);

export function flattenDictionary(obj: Record<string, any>, prefix = ''): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    const nextKey = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      Object.assign(result, flattenDictionary(v as Record<string, any>, nextKey));
    } else if (typeof v === 'string') {
      result[nextKey] = v;
    }
  }
  return result;
}

export function buildCatalogKeyList(
  overrides: Record<string, TranslationOverrideDoc> = {}
): CatalogKeyItem[] {
  const flatId = flattenDictionary(idDict as Record<string, any>);
  const flatEn = flattenDictionary(enDict as Record<string, any>);
  const allKeys = Array.from(new Set([...Object.keys(flatId), ...Object.keys(flatEn)])).sort();

  return allKeys.map((key) => {
    const override = overrides[key];
    const idText = override?.idText ?? flatId[key] ?? '';
    const enText = override?.enText ?? flatEn[key] ?? '';
    const isGlossary = INITIAL_GLOSSARY_KEYS.has(key);

    let status: KeyReviewStatus;
    if (override && override.needsReview === false) {
      status = 'admin_reviewed';
    } else if (isGlossary) {
      status = 'glossary';
    } else {
      status = 'needs_review';
    }

    return {
      key,
      idText,
      enText,
      source: isGlossary ? 'glossary' : 'ui_non_glossary',
      status
    };
  });
}
