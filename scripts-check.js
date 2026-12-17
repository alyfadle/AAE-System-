const fs = require('fs');
const path = require('path');
const root = __dirname;
for (const f of ['www/index.html','www/styles.css','www/app.js','capacitor.config.json','.github/workflows/build-apk.yml']) {
  if (!fs.existsSync(path.join(root, f))) throw new Error(`Missing ${f}`);
}
const html = fs.readFileSync(path.join(root, 'www/index.html'), 'utf8');
const js = fs.readFileSync(path.join(root, 'www/app.js'), 'utf8');
const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));
const refs = [...js.matchAll(/el\('([^']+)'\)/g)].map(m => m[1]);
const missing = [...new Set(refs.filter(id => !ids.has(id)))];
if (missing.length) throw new Error(`Missing HTML element IDs: ${missing.join(', ')}`);
for (const required of ['expenseForm','cashMoveForm','employeeForm','commissionForm','financeStats','cashLedgerList']) {
  if (!ids.has(required)) throw new Error(`Missing finance UI element: ${required}`);
}
console.log(`Brand Store checks passed: ${ids.size} HTML IDs; all ${new Set(refs).size} JavaScript element references exist.`);

const app = js;
for (const token of ['page-reports','reportStats','profitLossReport','shiftCloseForm','statementForm']) if(!html.includes(token)) throw new Error('Missing reports UI '+token);
for (const token of ['function renderReports()','function closeShift()','function renderPartyStatement()','partyTransactions','shifts']) if(!app.includes(token)) throw new Error('Missing reports logic '+token);
console.log('Reports and shift-close checks passed.');

for (const token of ['reconcileForm','reconcileSummary','reconcileResults','reconcileHistory','auditHistory','reconcileType','reconcileTarget']) if (!ids.has(token)) throw new Error('Missing reconciliation UI '+token);
for (const token of ['function renderReconciliation()','function saveReconciliation(e)','function expectedCash()','stockMovements','reconciliations']) if (!app.includes(token)) throw new Error('Missing reconciliation logic '+token);
if (/db\.cashDrawer=counted/.test(app)) throw new Error('Shift close must not auto-adjust book cash to counted cash.');
console.log('Reconciliation and audit checks passed.');
