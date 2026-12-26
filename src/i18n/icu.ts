import { AppLanguage } from './types';

function formatNumberForLocale(val: number, lang: AppLanguage): string {
  try {
    return val.toLocaleString(lang === 'en' ? 'en-US' : 'id-ID');
  } catch {
    return String(val);
  }
}

/**
 * Find matching closing brace for a `{...}` block starting at `openIndex`.
 */
function findMatchingBrace(str: string, openIndex: number): number {
  let depth = 0;
  for (let i = openIndex; i < str.length; i++) {
    const ch = str[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function parsePluralOrSelectBranches(body: string): Record<string, string> {
  const branches: Record<string, string> = {};
  let i = 0;
  const len = body.length;

  while (i < len) {
    while (i < len && /\s/.test(body[i])) i++;
    if (i >= len) break;

    let selectorEnd = i;
    while (selectorEnd < len && !/\s|\{/.test(body[selectorEnd])) selectorEnd++;
    const selector = body.slice(i, selectorEnd).trim();
    i = selectorEnd;

    while (i < len && /\s/.test(body[i])) i++;
    if (body[i] !== '{') break;

    const closeIdx = findMatchingBrace(body, i);
    if (closeIdx === -1) break;

    branches[selector] = body.slice(i + 1, closeIdx);
    i = closeIdx + 1;
  }

  return branches;
}

/**
 * Evaluates a lightweight ICU MessageFormat string:
 * - Simple placeholders: `Hello {name}`
 * - Plural rules: `{count, plural, =0 {No birds} one {# bird} other {# birds}}`
 * - Select rules: `{role, select, Admin {Administrator} other {Officer}}`
 */
export function formatIcuMessage(
  template: string,
  params: Record<string, string | number | boolean | null | undefined> = {},
  lang: AppLanguage = 'id'
): string {
  if (!template) return '';
  let out = '';
  let i = 0;

  while (i < template.length) {
    if (template[i] === '{') {
      const closeIdx = findMatchingBrace(template, i);
      if (closeIdx === -1) {
        out += template.slice(i);
        break;
      }

      const expr = template.slice(i + 1, closeIdx);
      const firstComma = expr.indexOf(',');

      if (firstComma === -1) {
        const key = expr.trim();
        const rawVal = params[key];
        const NO_GROUP_KEYS = new Set([
          'year',
          'tahun',
          'nip',
          'nik',
          'docNumber',
          'documentNumber',
          'noDokumen',
          'page',
          'totalPages',
          'pages'
        ]);
        if (rawVal === undefined || rawVal === null) {
          out += `{${key}}`;
        } else if (typeof rawVal === 'number') {
          out += NO_GROUP_KEYS.has(key) ? String(Math.trunc(rawVal)) : formatNumberForLocale(rawVal, lang);
        } else {
          out += String(rawVal);
        }
      } else {
        const key = expr.slice(0, firstComma).trim();
        const rest = expr.slice(firstComma + 1);
        const secondComma = rest.indexOf(',');
        const formatType = (secondComma === -1 ? rest : rest.slice(0, secondComma)).trim().toLowerCase();
        const body = secondComma === -1 ? '' : rest.slice(secondComma + 1);

        if (formatType === 'plural') {
          const numVal = Number(params[key] ?? 0);
          const branches = parsePluralOrSelectBranches(body);
          const exactKey = `=${numVal}`;
          let chosen = branches[exactKey];
          if (chosen === undefined) {
            if (lang === 'en') {
              chosen = numVal === 1 ? (branches.one ?? branches.other) : branches.other;
            } else {
              // Indonesian uses `other` (also support `one` if explicitly specified)
              chosen = numVal === 1 && branches.one !== undefined ? branches.one : branches.other;
            }
          }
          if (chosen === undefined) {
            chosen = Object.values(branches)[0] ?? '';
          }
          const formattedNum = Number.isFinite(numVal) ? formatNumberForLocale(numVal, lang) : String(params[key] ?? 0);
          const withPound = chosen.replace(/#/g, formattedNum);
          out += formatIcuMessage(withPound, params, lang);
        } else if (formatType === 'select') {
          const rawKey = String(params[key] ?? '');
          const branches = parsePluralOrSelectBranches(body);
          const chosen = branches[rawKey] ?? branches.other ?? '';
          out += formatIcuMessage(chosen, params, lang);
        } else {
          const rawVal = params[key];
          out += rawVal === undefined || rawVal === null ? `{${key}}` : String(rawVal);
        }
      }

      i = closeIdx + 1;
    } else {
      out += template[i];
      i++;
    }
  }

  return out;
}

/**
 * Extracts all top-level and nested placeholder variable names from an ICU template
 * for CI parity validation between Indonesian and English dictionaries.
 */
export function extractIcuPlaceholders(template: string): string[] {
  const vars = new Set<string>();
  const scan = (str: string) => {
    let i = 0;
    while (i < str.length) {
      if (str[i] === '{') {
        const closeIdx = findMatchingBrace(str, i);
        if (closeIdx === -1) break;
        const expr = str.slice(i + 1, closeIdx);
        const firstComma = expr.indexOf(',');
        if (firstComma === -1) {
          const key = expr.trim();
          if (key) vars.add(key);
        } else {
          const key = expr.slice(0, firstComma).trim();
          if (key) vars.add(key);
          const rest = expr.slice(firstComma + 1);
          const secondComma = rest.indexOf(',');
          if (secondComma !== -1) {
            const branches = parsePluralOrSelectBranches(rest.slice(secondComma + 1));
            Object.values(branches).forEach((branchContent) => scan(branchContent));
          }
        }
        i = closeIdx + 1;
      } else {
        i++;
      }
    }
  };
  scan(template);
  return Array.from(vars).sort();
}
