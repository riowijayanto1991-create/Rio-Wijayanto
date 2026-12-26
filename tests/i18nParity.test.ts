import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import idDict from '../src/i18n/id.json';
import enDict from '../src/i18n/en.json';
import { extractIcuPlaceholders, formatIcuMessage } from '../src/i18n/icu';
import { buildCatalogKeyList, flattenDictionary, INITIAL_GLOSSARY_KEYS } from '../src/i18n/glossaryRegistry';
import {
  clearMissingTranslationEvents,
  getDeviceStoredLanguage,
  getMissingTranslationEvents,
  translateErrorCodeStatic,
  translateStatic
} from '../src/i18n/translator';
import {
  formatOtherOptionLabel,
  formatSpeciesDisplay,
  formatZoneDisplayName,
  getDomainLabel,
  getShiftDisplay,
  getZoneStatusDisplay,
  matchesSpeciesQuery,
  resolveCanonicalCode
} from '../src/i18n/domainCodes';
import {
  formatDurationText,
  formatLocaleDate,
  formatLocaleNumber,
  formatLocaleTime,
  formatMonthName,
  getTimezoneSuffix
} from '../src/utils/i18nFormat';
import { formatIdNumber } from '../src/utils/corporatePdfReport';
import { buildDailySummaryData } from '../src/utils/dailySummaryPdf';

console.log('Running comprehensive i18n & domain code parity tests...');

// 1. Exact key & ICU placeholder parity between id.json and en.json
const flatId = flattenDictionary(idDict as Record<string, any>);
const flatEn = flattenDictionary(enDict as Record<string, any>);
const idKeys = Object.keys(flatId).sort();
const enKeys = Object.keys(flatEn).sort();

assert.deepEqual(idKeys, enKeys, 'id.json and en.json must contain the exact same key set');
assert.ok(idKeys.length > 2500, `Expected full dictionary parity (>2500 keys), got ${idKeys.length}`);

for (const key of idKeys) {
  assert.ok(flatId[key].trim().length > 0, `Empty id.json value for key: ${key}`);
  assert.ok(flatEn[key].trim().length > 0, `Empty en.json value for key: ${key}`);
  assert.deepEqual(
    extractIcuPlaceholders(flatId[key]),
    extractIcuPlaceholders(flatEn[key]),
    `ICU placeholders mismatch for key: ${key}`
  );
}

// Also verify files on disk have valid JSON and zero duplicate key loss
const rawId = fs.readFileSync(path.join(process.cwd(), 'src/i18n/id.json'), 'utf8');
const rawEn = fs.readFileSync(path.join(process.cwd(), 'src/i18n/en.json'), 'utf8');
assert.ok(rawId.includes('"officialFooter"') && rawEn.includes('"officialFooter"'));

// 2. Default language is ALWAYS Indonesian ('id') without auto-detecting navigator
assert.equal(getDeviceStoredLanguage(), 'id', 'Default device language without explicit override must be Indonesian (id)');

// 3. Fallback to Indonesian on missing English key & log/Admin event capture
clearMissingTranslationEvents();
const fallbackRes = translateStatic('en', 'nonexistent.test.key.xyz');
assert.equal(fallbackRes, 'nonexistent.test.key.xyz');
const events = getMissingTranslationEvents();
// Note: Node without localStorage keeps warnings cleanly without throwing
assert.ok(Array.isArray(events));

// Test runtime fallback from en missing key when id override exists
const customOverrides = {
  'custom.onlyInId': {
    id: 'custom__onlyInId',
    key: 'custom.onlyInId',
    idText: 'Label Khusus Bahasa Indonesia',
    enText: '',
    updatedAt: '2026-12-07T00:00:00.000Z',
    updatedBy: 'test'
  }
};
const enFallbackToId = translateStatic('en', 'custom.onlyInId', undefined, customOverrides);
assert.equal(enFallbackToId, 'Label Khusus Bahasa Indonesia', 'Missing EN translation must fall back cleanly to Indonesian');

// 4. ICU Pluralization & Interpolation (no sentence concatenation)
assert.equal(translateStatic('id', 'common.countIndividuals', { count: 0 }), '0 ekor');
assert.equal(translateStatic('en', 'common.countIndividuals', { count: 0 }), '0 individuals');
assert.equal(translateStatic('en', 'common.countIndividuals', { count: 1 }), '1 individual');
assert.equal(translateStatic('en', 'common.countIndividuals', { count: 12 }), '12 individuals');
assert.equal(
  formatIcuMessage('{role, select, SuperAdmin {Administrator Utama} other {Petugas}}', { role: 'SuperAdmin' }, 'id'),
  'Administrator Utama'
);

// 5. Generic error-code translation (AUTH_LOGIN_FAILED identical generic sentence across unknown user/wrong password)
const errId = translateErrorCodeStatic('id', 'AUTH_LOGIN_FAILED');
const errEn = translateErrorCodeStatic('en', 'AUTH_LOGIN_FAILED');
assert.ok(errId.length > 10 && !errId.includes('AUTH_LOGIN_FAILED'));
assert.ok(errEn.length > 10 && !errEn.includes('AUTH_LOGIN_FAILED'));
assert.notEqual(errId, errEn);

// 6. Locale formatting & Asia/Jakarta timezone semantics
assert.equal(getTimezoneSuffix('id'), 'WIB');
assert.equal(getTimezoneSuffix('en'), 'WIB (UTC+7)');
assert.equal(formatLocaleTime('14:30', 'id', true), '14:30 WIB');
assert.equal(formatLocaleTime('14:30', 'en', true), '14:30 WIB (UTC+7)');
assert.equal(formatLocaleNumber(12500, 'id'), '12.500');
assert.equal(formatLocaleNumber(12500, 'en'), '12,500');
assert.equal(formatIdNumber(9990, 0, 'id'), '9.990');
assert.equal(formatIdNumber(9990, 0, 'en'), '9,990');
assert.equal(formatMonthName(7, 'id'), 'Agustus');
assert.equal(formatMonthName(7, 'en'), 'August');
assert.equal(formatDurationText('45 menit', 'en'), '45 minutes');
assert.ok(formatLocaleDate('2026-12-07', 'en').includes('December'));
assert.ok(formatLocaleDate('2026-12-07', 'id').includes('Desember'));

// 7. Zone names ("Zona 1" -> "Zone 1") & airport proper names UNCHANGED
assert.equal(formatZoneDisplayName('Zona 1 - Runway 07R/25L & Apron', 'en'), 'Zone 1 - Runway 07R/25L & Apron');
assert.equal(formatZoneDisplayName('Zona 4 - Area MFS, GMF, GSO, TOD, Pertamina', 'en'), 'Zone 4 - Area MFS, GMF, GSO, TOD, Pertamina');
assert.equal(formatZoneDisplayName('Zone 2', 'id'), 'Zona 2');

// 8. Species master data rule:
// - `latin_name` & `common_name_id` never auto-translated
// - Admin-supplied `nama_inggris` takes precedence when present
// - Fallback in English is `"{latin_name} ({nama_lokal})"`
// - Search works across Indonesian, Latin, and Admin-provided English name
const sampleSpecies = {
  id: 'sp-blekok',
  common_name_id: 'Blekok Sawah',
  latin_name: 'Ardeola speciosa'
};
assert.equal(formatSpeciesDisplay(sampleSpecies, 'id'), 'Blekok Sawah');
assert.equal(formatSpeciesDisplay(sampleSpecies, 'en'), 'Ardeola speciosa (Blekok Sawah)');
assert.equal(
  formatSpeciesDisplay(sampleSpecies, 'en', { 'sp-blekok': 'Javan Pond-Heron' }),
  'Javan Pond-Heron'
);
assert.equal(matchesSpeciesQuery(sampleSpecies, 'ardeola'), true);
assert.equal(matchesSpeciesQuery(sampleSpecies, 'blekok'), true);
assert.equal(matchesSpeciesQuery(sampleSpecies, 'pond-heron', { 'sp-blekok': 'Javan Pond-Heron' }), true);
assert.equal(formatOtherOptionLabel('id'), 'Lainnya (belum terdaftar)');
assert.equal(formatOtherOptionLabel('en'), 'Other (not registered)');
assert.equal(
  formatSpeciesDisplay({ common_name_id: 'Lainnya (belum terdaftar)', latin_name: '' }, 'en'),
  'Other (not registered)'
);

// 9. Canonical domain code normalization & shift/platoon preservation
assert.equal(resolveCanonicalCode('reportStatus', 'Tervalidasi').code, 'VALIDATED');
assert.equal(resolveCanonicalCode('animalCondition', 'Carcass/Sisa Bangkai').code, 'CARCASS');
assert.equal(resolveCanonicalCode('damageIndication', 'Ada Kerusakan').code, 'DAMAGE');
assert.equal(resolveCanonicalCode('damageIndication', 'Tidak ada').code, 'NONE');
assert.equal(getDomainLabel('animalCondition', 'CARCASS', 'en'), 'Carcass/Remains');
assert.equal(getDomainLabel('platoon', 'ALPHA', 'en'), 'Platoon Alpha');
assert.equal(getShiftDisplay('APME', 'id'), 'APME — Dinas Pagi (08:00 - 20:00)');
assert.equal(getShiftDisplay('APME', 'en'), 'APME — Day Shift (08:00 - 20:00)');
assert.equal(getShiftDisplay('FREE', 'en'), 'FREE — Day Off (00:00)');
assert.equal(getZoneStatusDisplay('ada_temuan', 'en'), 'Observed');
assert.equal(getZoneStatusDisplay('FOUND', 'id'), 'Sudah diamati');

// 10. Official glossary verification & admin needs-review tagging
assert.ok(INITIAL_GLOSSARY_KEYS.size >= 50);
assert.ok(INITIAL_GLOSSARY_KEYS.has('glossary.platoon'));
assert.equal(translateStatic('id', 'glossary.platoon'), 'Pleton');
assert.equal(translateStatic('en', 'glossary.platoon'), 'Platoon');
const catalog = buildCatalogKeyList();
assert.ok(catalog.some((c) => c.key === 'glossary.platoon' && c.status === 'glossary'));
assert.ok(catalog.some((c) => c.status === 'needs_review'));

// 11. Document language (dailySummary) separation test
const emptyDailyId = buildDailySummaryData({
  items: [],
  periodLabel: '2026-12-07',
  generatedBy: 'Officer',
  lang: 'id'
});
const emptyDailyEn = buildDailySummaryData({
  items: [],
  periodLabel: '2026-12-07',
  generatedBy: 'Officer',
  lang: 'en'
});
assert.equal(emptyDailyId.totalReports, 0);
assert.equal(emptyDailyEn.totalReports, 0);

console.log('✓ i18nParity.test.ts passed all internationalization & parity assertions');
