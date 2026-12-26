import fs from 'node:fs';
import path from 'node:path';
import { extractIcuPlaceholders } from '../src/i18n/icu';
import { flattenDictionary } from '../src/i18n/glossaryRegistry';

const ROOT = process.cwd();
const ID_PATH = path.join(ROOT, 'src/i18n/id.json');
const EN_PATH = path.join(ROOT, 'src/i18n/en.json');

function main() {
  const idRaw = JSON.parse(fs.readFileSync(ID_PATH, 'utf8'));
  const enRaw = JSON.parse(fs.readFileSync(EN_PATH, 'utf8'));

  const flatId = flattenDictionary(idRaw);
  const flatEn = flattenDictionary(enRaw);

  const idKeys = new Set(Object.keys(flatId));
  const enKeys = new Set(Object.keys(flatEn));

  const missingInEn: string[] = [];
  const missingInId: string[] = [];
  const emptyValues: string[] = [];
  const placeholderMismatches: Array<{ key: string; idVars: string[]; enVars: string[] }> = [];

  for (const key of idKeys) {
    if (!enKeys.has(key)) {
      missingInEn.push(key);
    }
    if (!flatId[key] || !flatId[key].trim()) {
      emptyValues.push(`id:${key}`);
    }
  }

  for (const key of enKeys) {
    if (!idKeys.has(key)) {
      missingInId.push(key);
    }
    if (!flatEn[key] || !flatEn[key].trim()) {
      emptyValues.push(`en:${key}`);
    }
  }

  for (const key of idKeys) {
    if (!enKeys.has(key)) continue;
    const idVars = extractIcuPlaceholders(flatId[key]);
    const enVars = extractIcuPlaceholders(flatEn[key]);
    if (JSON.stringify(idVars) !== JSON.stringify(enVars)) {
      placeholderMismatches.push({ key, idVars, enVars });
    }
  }

  if (missingInEn.length > 0 || missingInId.length > 0 || emptyValues.length > 0 || placeholderMismatches.length > 0) {
    console.error('✗ i18n parity check FAILED:');
    if (missingInEn.length > 0) {
      console.error('  Missing keys in en.json:', missingInEn);
    }
    if (missingInId.length > 0) {
      console.error('  Missing keys in id.json:', missingInId);
    }
    if (emptyValues.length > 0) {
      console.error('  Empty translation values:', emptyValues);
    }
    if (placeholderMismatches.length > 0) {
      console.error('  ICU placeholder mismatches:', placeholderMismatches);
    }
    process.exit(1);
  }

  console.log(`✓ i18n parity check PASSED (${idKeys.size} keys matched between id.json and en.json, all ICU placeholders identical)`);
}

main();
