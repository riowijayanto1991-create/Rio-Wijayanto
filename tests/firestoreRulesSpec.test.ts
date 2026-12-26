import fs from 'fs';
import path from 'path';

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`FIRESTORE RULES SPEC FAILED: ${message}`);
  }
  console.log(`  ✓ ${message}`);
}

const rulesPath = path.join(process.cwd(), 'firestore.rules');
const rulesText = fs.readFileSync(rulesPath, 'utf-8');
const blueprintPath = path.join(process.cwd(), 'firebase-blueprint.json');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf-8'));

console.log('\n======================================================');
console.log(' FIRESTORE SECURITY RULES & BLUEPRINT PARITY CHECKS ');
console.log('======================================================\n');

assert(rulesText.includes("rules_version = '2';"), 'Uses Firestore rules_version 2');
assert(rulesText.includes('match /{document=**} {\n      allow read, write: if false;'), 'Global default-deny catch-all present');
assert(!rulesText.includes('allow read, write: if true;'), 'Zero open read/write wildcards');
assert(!rulesText.includes('allow read: if true;'), 'Zero public allow read: if true');
assert(rulesText.includes('request.auth.token.email_verified == true'), 'Enforces email_verified == true');
assert(rulesText.includes("authEmail() == 'riowijayanto1991@gmail.com'"), 'Bootstrapped primary Administrator configured');
assert(rulesText.includes('emailKey != authEmail()'), 'Blocks self-role / self-status modification in user_allowlist');
assert(rulesText.includes('supervisorSignatureUnchangedOnUpdate()'), 'Blocks Petugas self-approval of supervisor signatures');
assert(rulesText.includes('match /audit_logs/{logId}') && rulesText.includes('allow update, delete: if false;'), 'Audit logs are strictly immutable append-only');

// Verify every collection defined in firebase-blueprint.json has a match block in firestore.rules
const collections = Object.keys(blueprint.firestore || {});
for (const colPath of collections) {
  const colName = colPath.split('/')[1];
  assert(
    rulesText.includes(`match /${colName}/{`),
    `Blueprint collection "${colName}" has an explicit match block in firestore.rules`
  );
}

assert(
  rulesText.includes("'bbmPersen'") && rulesText.includes("'itemKeterangan'") && rulesText.includes("'revisionHistory'"),
  'vehicle_reports validation supports bbmPersen, itemKeterangan, and revisionHistory'
);

assert(
  rulesText.includes("'damageStatus'") &&
    rulesText.includes("'damageConfirmationSource'") &&
    rulesText.includes("'strikeCost'") &&
    rulesText.includes("'monthlyMovementDetails'") &&
    rulesText.includes("'periodMovementTotals'") &&
    rulesText.includes('match /strike_rate_proposals/{proposalId}'),
  'Strike Rate damage classification, movements details, and strike_rate_proposals rules present'
);

assert(
  rulesText.includes('allow create: if (isOfficer() || isSupervisor() || isAdmin())') &&
    rulesText.includes('(isOfficer() || isSupervisor()) && isOwnerResource()'),
  'Supervisor (DataReviewer) is authorized to create and update own operational reports'
);

assert(
  rulesText.includes("isValidString(data.lokasi, ('isDraft' in data && data.isDraft == true) ? 0 : 1, 500)") &&
    rulesText.includes("isValidString(data.operatorAirline, ('isDraft' in data && data.isDraft == true) ? 0 : 1, 200)"),
  'Draft mode relaxes required string fields on Occurrence and Strike reports'
);

assert(
  rulesText.includes('function isViewer()') &&
    rulesText.includes("'Viewer'") &&
    rulesText.includes('!isViewer()') &&
    rulesText.includes('isReaderRole()'),
  'Viewer role is strictly read-only across operational reports and audit logs'
);

assert(
  rulesText.includes('match /report_counters/{counterId}') &&
    rulesText.includes('incoming().lastSeq >= existing().lastSeq'),
  'Report counter collection prevents counter rollback and validates counter schema'
);

assert(
  rulesText.includes('function isApprovedLockedResource()') &&
    rulesText.includes('function isFormalRevisionUpdate()') &&
    rulesText.includes('isApprovedLockedResource()'),
  'Approved (VALIDATED) reports enforce formal revision lock rules'
);

console.log('\nALL FIRESTORE RULES SPEC CHECKS PASSED!\n');

