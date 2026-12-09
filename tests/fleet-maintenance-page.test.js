const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('frontend/customers-manager/manager.js', 'utf8');
const start = source.indexOf('  const pageParams = ');
const end = source.indexOf('  let currentMachineListCustomerName', start);

function mount(search, customers, isTechnicianRole = false, query = '') {
  const elements = {
    customerGrid: { innerHTML: '', addEventListener() {} },
    machineMaintenancePage: { innerHTML: '' },
    searchInput: { value: query },
    statusFilter: { value: '' },
  };
  const context = {
    location: { search }, URLSearchParams, customers, isTechnicianRole,
    embeddedInBelmWorkshop: false,
    currentMachineListCustomerName: '',
    document: { getElementById: id => elements[id] },
    setInterval() {},
    escapeHtml: value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'),
    formatDateTime: value => value,
    statusLabel: value => value,
  };
  vm.runInNewContext(source.slice(start, end) + '\nrenderCustomers();', context);
  return elements;
}

const company = {
  id: 'customer-a', name: 'Company A', isActive: 1, belmServiceProviderActive: true,
  machines: [
    { id: 'm1', model: 'Forklift', fleetNumber: 'FL-1', machineType: 'Forklift', recentOperatorReports: [
      { message: 'Oil checked' }, { message: 'Tyres inspected' },
    ] },
    { id: 'm2', model: 'Stacker', fleetNumber: 'RS-2', machineType: 'Reach Stacker' },
  ],
};

test('fleet lists one card per customer with upper-case name/location, logo upload and View Customer Machine', () => {
  const withAddress = { ...company, address: 'Mombasa Road, Dar es Salaam' };
  const html = mount('', [withAddress]).customerGrid.innerHTML;
  assert.equal((html.match(/class="fleet-customer-card"/g) || []).length, 1);
  assert.match(html, /Company:<\/span> COMPANY A</);
  assert.match(html, /Location:<\/span> MOMBASA ROAD, DAR ES SALAAM</);
  assert.match(html, /Upload Photo/);
  assert.match(html, /data-view-machines="customer-a"/);
  assert.match(html, /View Customer Machine/);
  assert.match(html, /2 MACHINES/);
  assert.doesNotMatch(html, /Manage Customer/);
  assert.match(mount('', [withAddress], false, 'RS-2').customerGrid.innerHTML, /customer-a/);
  assert.doesNotMatch(mount('', [withAddress], false, 'nothing-here').customerGrid.innerHTML, /fleet-customer-card/);
  assert.doesNotMatch(mount('', [withAddress], true).customerGrid.innerHTML, /Upload Photo/);
});

test('maintenance route scopes actions to its machine and respects account access', () => {
  const html = mount('?view=maintenance&machine=m1', [company]).machineMaintenancePage.innerHTML;
  for (const label of ['Machine Check-up', 'Job Card', 'Report History', 'Machine Parts', 'Edit Machine', 'Delete Machine', 'Normal', 'On Maintenance', 'Out of Operation (Grounded)']) {
    assert.ok(html.includes(label), label);
  }
  assert.match(html, /data-operational-status="m1"/);
  assert.doesNotMatch(html, /Stacker|m2/);
  const technician = mount('?view=maintenance&machine=m1', [company], true).machineMaintenancePage.innerHTML;
  assert.doesNotMatch(technician, /Edit Machine|Delete Machine/);
  assert.match(mount('?view=maintenance&machine=other', [company]).machineMaintenancePage.innerHTML, /Machine unavailable/);
});

test('customer card never carries machine report text', () => {
  const html = mount('', [company]).customerGrid.innerHTML;
  assert.doesNotMatch(html, /Oil checked|Tyres inspected/);
});
