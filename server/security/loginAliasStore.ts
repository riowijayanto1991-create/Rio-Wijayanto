import fs from 'fs';
import path from 'path';
import { BOOTSTRAP_ADMIN_EMAIL } from './authMiddleware';

export interface LoginAliasEntry {
  email: string;
  fullName: string;
  nip?: string;
  username?: string;
  isActive: boolean;
  updatedAt: string;
}

const DATA_DIR = path.join(process.cwd(), 'data');
const ALIAS_STORE_PATH = path.join(DATA_DIR, 'loginAliases.json');

function normalizeNameCompact(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function normalizeUsernameCompact(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '')
    .trim();
}

class LoginAliasStore {
  private entries = new Map<string, LoginAliasEntry>();
  private loaded = false;

  private ensureLoaded(): void {
    if (this.loaded) return;
    this.loaded = true;

    try {
      if (fs.existsSync(ALIAS_STORE_PATH)) {
        const raw = fs.readFileSync(ALIAS_STORE_PATH, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (item && typeof item.email === 'string' && item.email.includes('@')) {
              const email = item.email.trim().toLowerCase();
              this.entries.set(email, {
                email,
                fullName: String(item.fullName || email),
                nip: item.nip ? String(item.nip).trim() : undefined,
                username: item.username ? String(item.username).trim().toLowerCase() : undefined,
                isActive: item.isActive !== false,
                updatedAt: String(item.updatedAt || new Date().toISOString())
              });
            }
          }
        }
      }
    } catch (err) {
      console.warn('Notice loading loginAliases.json:', err);
    }

    // Ensure bootstrap admin alias exists with official NIK 20243777
    const bootEmail = BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
    const existingBoot = this.entries.get(bootEmail);
    if (!existingBoot) {
      this.entries.set(bootEmail, {
        email: bootEmail,
        fullName: 'RIO WIJAYANTO',
        nip: '20243777',
        username: 'riowijayanto1991',
        isActive: true,
        updatedAt: new Date().toISOString()
      });
    } else if (!existingBoot.nip) {
      this.entries.set(bootEmail, {
        ...existingBoot,
        nip: '20243777',
        username: existingBoot.username || 'riowijayanto1991'
      });
    }
  }

  private persist(): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(
        ALIAS_STORE_PATH,
        JSON.stringify(Array.from(this.entries.values()), null, 2),
        'utf-8'
      );
    } catch (err) {
      console.warn('Notice persisting loginAliases.json:', err);
    }
  }

  upsertEntry(entry: LoginAliasEntry): void {
    this.ensureLoaded();
    const email = entry.email.trim().toLowerCase();
    if (!email || !email.includes('@')) return;
    const prev = this.entries.get(email);
    this.entries.set(email, {
      email,
      fullName: (entry.fullName || prev?.fullName || email).trim(),
      nip: entry.nip ? String(entry.nip).trim() : prev?.nip,
      username: entry.username
        ? normalizeUsernameCompact(entry.username)
        : prev?.username || normalizeUsernameCompact(email.split('@')[0]),
      isActive: entry.isActive !== false,
      updatedAt: entry.updatedAt || new Date().toISOString()
    });
    this.persist();
  }

  replaceAllFromAllowlist(list: LoginAliasEntry[]): void {
    this.ensureLoaded();
    const bootEmail = BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
    const bootEntry = this.entries.get(bootEmail);

    const nextMap = new Map<string, LoginAliasEntry>();
    for (const item of list) {
      if (!item || typeof item.email !== 'string' || !item.email.includes('@')) continue;
      const email = item.email.trim().toLowerCase();
      nextMap.set(email, {
        email,
        fullName: (item.fullName || email).trim(),
        nip: item.nip ? String(item.nip).trim() : undefined,
        username: item.username
          ? normalizeUsernameCompact(item.username)
          : normalizeUsernameCompact(email.split('@')[0]),
        isActive: item.isActive !== false,
        updatedAt: item.updatedAt || new Date().toISOString()
      });
    }

    if (!nextMap.has(bootEmail) && bootEntry) {
      nextMap.set(bootEmail, bootEntry);
    }

    this.entries = nextMap;
    this.persist();
  }

  resolveIdentifier(
    rawIdentifier: string
  ): { email: string; matchedBy: 'email' | 'nip' | 'username' | 'name' } | null {
    this.ensureLoaded();
    const trimmed = String(rawIdentifier || '').trim();
    if (!trimmed) return null;

    const lower = trimmed.toLowerCase();
    if (lower.includes('@')) {
      return { email: lower, matchedBy: 'email' };
    }

    const activeList = Array.from(this.entries.values()).filter((e) => e.isActive);

    // 1. Exact NIP / NIK match
    const nipMatches = activeList.filter(
      (e) => e.nip && e.nip.toLowerCase().trim() === lower
    );
    if (nipMatches.length === 1) {
      return { email: nipMatches[0].email, matchedBy: 'nip' };
    }

    // 2. Exact username or email local-part match
    const cleanUser = normalizeUsernameCompact(lower);
    const usernameMatches = activeList.filter((e) => {
      const localPart = normalizeUsernameCompact(e.email.split('@')[0]);
      return e.username === cleanUser || localPart === cleanUser;
    });
    if (usernameMatches.length === 1) {
      return { email: usernameMatches[0].email, matchedBy: 'username' };
    }

    // 3. Full name or unambiguous single-token first-name match
    const cleanName = normalizeNameCompact(lower);
    if (cleanName.length >= 3) {
      const exactNameMatches = activeList.filter(
        (e) => normalizeNameCompact(e.fullName) === cleanName
      );
      if (exactNameMatches.length === 1) {
        return { email: exactNameMatches[0].email, matchedBy: 'name' };
      }

      const tokenMatches = activeList.filter((e) => {
        const parts = normalizeNameCompact(e.fullName).split(' ').filter(Boolean);
        return parts[0] === cleanName;
      });
      if (tokenMatches.length === 1) {
        return { email: tokenMatches[0].email, matchedBy: 'name' };
      }
    }

    return null;
  }
}

export const loginAliasStore = new LoginAliasStore();
