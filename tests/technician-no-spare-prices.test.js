const assert=require('node:assert/strict');const read=f=>require('node:fs').readFileSync(f,'utf8');
const usage=read('backend/api/spare_usage_report.php'),mr=read('backend/api/machine_requisitions.php');
assert.match(usage,/\$hidePrices = \$role === 'technician'/);assert.match(usage,/unset\(\$r\['cost'\], \$r\['costSource'\]\)/);
assert.match(mr,/if \(\$hidePrices\) \$rows = mr_without_prices\(\$rows\)/);assert.match(mr,/\$reqs = mr_without_prices\(\$reqs\)/);
assert.match(read('backend/api/spare_parts.php'),/'Technician'\) \$part\['selling_price'\] = null/);
assert.match(read('backend/api/customers.php'),/'Technician'\) unset\(\$part\['selling_price'\]\)/);
assert.match(read('frontend/technical-report-centre/app.js'),/money=d\.pricesVisible!==false/);
assert.match(read('frontend/machine-requests/index.html'),/money=d\.pricesVisible!==false/);
console.log('PASS: spare prices are hidden from Technicians');
