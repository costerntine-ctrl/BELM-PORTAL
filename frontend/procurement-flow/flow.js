/* V1102 Purchase Process: one page for Procurement, Finance, Store Keeper, HOD and Admin.
   List: /procurement-flow/?view=…   One purchase: /procurement-flow/?source=…&id=…  The server decides who may do each step. */
(function () {
  'use strict';
  var token = localStorage.getItem('belm_admin_token') || '';
  if (!token) { location.replace('/login'); return; }
  var root = document.getElementById('flow'), params = new URLSearchParams(location.search), busy = false, dirty = false;
  var STEPS = [['SOURCING', 'Quotations', 'Procurement'], ['APPROVAL', 'Finance approval', 'Finance'], ['APPROVED', 'Purchase Order', 'Procurement'], ['ORDERED', 'Ordered', 'Supplier'], ['IN_TRANSIT', 'In transit', 'Supplier'], ['RECEIVED', 'Received', 'Store Keeper']];
  var LABEL = { SOURCING: 'Getting quotations', APPROVAL: 'Waiting Finance', APPROVED: 'Ready to order', ORDERED: 'Ordered', IN_TRANSIT: 'In transit', RECEIVED: 'Received' };
  var EVENTS = { QUOTATION: 'Quotation added', QUOTATION_REMOVED: 'Quotation removed', SUBMITTED: 'Submitted to Finance', APPROVED: 'Approved by Finance', RETURNED: 'Returned by Finance', ORDERED: 'Purchase Order issued', IN_TRANSIT: 'Goods on the way', PART_RECEIVED: 'Part delivery received', RECEIVED: 'Received by Store', PROGRESS: 'Shipment', COSTS: 'Import costs corrected', PAYMENT: 'Supplier paid', PAYMENT_REMOVED: 'Payment removed', CHAT_IN: 'Supplier message saved', CHAT_OUT: 'Message sent to supplier', CHAT_REMOVED: 'Supplier message removed' };
  var SHIP = [['SHIPPED', 'Shipped by supplier'], ['AT_PORT', 'Arrived in Dar'], ['CUSTOMS', 'In customs clearing'], ['TO_STORE', 'Cleared, on the way to Store']];
  var CHANNEL = [['WECHAT', 'WeChat'], ['WHATSAPP', 'WhatsApp'], ['EMAIL', 'Email'], ['PHONE', 'Phone call'], ['OTHER', 'Other']];
  var KIND = [['CHAT', 'Chat'], ['PROFORMA', 'Proforma'], ['PART_PHOTO', 'Photo of the part'], ['PAY_SLIP', 'Payment slip'], ['TRANSPORT_DOC', 'Bill of Lading / Airway Bill'], ['INVOICE', 'Commercial invoice'], ['PACKING_LIST', 'Packing list'], ['CUSTOMS_DOC', 'Customs document']];
  var TERMS = [['EXW', 'EXW - we collect at the factory'], ['FOB', 'FOB - supplier delivers to his port'], ['CFR', 'CFR - freight to Dar in the price'], ['CIF', 'CIF - freight and insurance in the price'], ['DAP', 'DAP - delivered, we pay duty'], ['DDP', 'DDP - delivered, duty paid']];
  var PAID = [['DEPOSIT', 'Deposit'], ['BALANCE', 'Balance'], ['PART', 'Part payment'], ['FULL', 'Full payment']];
  var TRAVEL = [['SEA', 'Sea'], ['AIR', 'Air'], ['COURIER', 'Courier (DHL, FedEx)'], ['ROAD', 'Road']];
  function name(list, k) { var x = list.find(function (y) { return y[0] === k; }); return x ? x[1] : ''; }
  function opts(list, on) { return list.map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === on ? ' selected' : '') + '>' + x[1] + '</option>'; }).join(''); }
  function owed(r) { return r.quote && r.poNumber ? Math.max(0, Math.round((r.quote.amount - r.paid) * 100) / 100) : 0; }
  function at() { var a = Array.prototype.slice.call(arguments); return function (r) { return a.includes(r.stage); }; }
  var VIEWS = [['', 'To source', function (r) { return r.stage === 'SOURCING' && !r.quotes.length; }], ['proforma', 'Pending proforma', function (r) { return r.stage === 'SOURCING' && r.quotes.length > 0; }], ['approval', 'Finance approval', at('APPROVAL')], ['orders', 'Purchase orders', at('APPROVED', 'ORDERED', 'IN_TRANSIT')], ['delivery', 'Deliveries', at('ORDERED', 'IN_TRANSIT')], ['payments', 'Supplier payments', function (r) { return owed(r) > 0; }], ['received', 'Received', at('RECEIVED')], ['all', 'All', function () { return true; }]];
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(v, d) { return Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: d || 0, maximumFractionDigits: d == null ? 2 : d }); }
  function day(v) { if (!v) return ''; var d = new Date(String(v).length === 10 ? v + 'T00:00:00' : v); return isNaN(d) ? String(v) : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }); }
  function when(v) { var d = new Date(v); return isNaN(d) ? '' : d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  function today() { var d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
  function machine(r) { return r.machine ? r.machine + (r.fleetNumber ? ' #' + r.fleetNumber : '') : ''; }
  function link(set) { var p = new URLSearchParams(location.search); ['view', 'source', 'id'].forEach(function (k) { p.delete(k); }); Object.keys(set).forEach(function (k) { if (set[k]) p.set(k, set[k]); }); var q = p.toString(); return '/procurement-flow/' + (q ? '?' + q : ''); }
  function pill(r) { return r.overdue ? '<span class="pf-pill bad">Delivery overdue</span>' : '<span class="pf-pill ' + ({ SOURCING: 'wait', APPROVAL: 'wait', RECEIVED: 'good' }[r.stage] || '') + '">' + (r.stage === 'IN_TRANSIT' && name(SHIP, r.shipStep) || LABEL[r.stage]) + '</span>'; }
  async function call(query, body) {
    var r = await fetch('/api/procurement-flow?' + query, { method: body ? 'POST' : 'GET', cache: 'no-store', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    var d = null; try { d = await r.json(); } catch (e) {}
    if (!r.ok) throw new Error(d && d.error || 'The server did not answer (' + r.status + '). Try again.');
    return d;
  }
  async function file(query, name) {
    var r = await fetch('/api/procurement-flow?' + query, { headers: { Authorization: 'Bearer ' + token } });
    if (!r.ok) { var d = await r.json().catch(function () { return {}; }); throw new Error(d.error || 'The file could not be downloaded.'); }
    var a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }
  function say(text, ok) { var m = document.getElementById('pfMsg'); if (m) { m.textContent = text || ''; m.className = 'pf-msg ' + (ok ? 'ok' : 'bad'); } }

  /* ---------- list ---------- */
  function act(r, can, view) {
    if (view === 'payments' && can.approve) return 'Record payment';
    if (r.stage === 'SOURCING' && can.procure) return r.quotes.length ? 'Compare quotations' : 'Add quotation';
    if (r.stage === 'APPROVAL' && can.approve) return 'Check and approve';
    if (r.stage === 'APPROVED' && can.procure) return 'Create PO';
    if ((r.stage === 'ORDERED' || r.stage === 'IN_TRANSIT') && can.receive) return 'Receive goods';
    return 'Open';
  }
  async function list() {
    var d = await call('action=list'), key = params.get('view') || '', v = VIEWS.find(function (x) { return x[0] === key; }) || VIEWS[0];
    var rows = d.items.filter(v[2]);
    root.innerHTML = '<h1>Purchase Process</h1><p class="pf-sub">Quotation, Finance approval, Purchase Order, delivery and Store receipt.</p><nav class="pf-tabs" aria-label="Purchase steps">' + VIEWS.map(function (x) {
      var n = d.items.filter(x[2]).length;
      return '<a href="' + esc(link({ view: x[0] })) + '"' + (x === v ? ' class="on" aria-current="page"' : '') + '>' + x[1] + ' <b>' + n + '</b></a>';
    }).join('') + '</nav><section class="pf-card"><div class="pf-table-wrap">' + (rows.length ? '<table class="pf-table pf-list"><thead><tr><th>Item</th><th>For</th><th>Quantity</th><th>Supplier</th><th>Expected</th><th>Status</th><th></th></tr></thead><tbody>' + rows.map(function (r) {
      return '<tr><td><b>' + esc(r.item) + '</b>' + (r.urgent ? ' <span class="pf-pill bad">Urgent</span>' : '') + '<small>' + esc([r.partNumber, r.reference].filter(Boolean).join(' · ')) + '</small></td><td>' + esc(r.customer || 'BELM stock') + '<small>' + esc(machine(r)) + '</small></td><td class="pf-num" data-l="Quantity">' + num(r.quantity) + ' ' + esc(r.unit) + '</td><td data-l="Supplier">' + esc(r.supplier || (r.quotes.length ? r.quotes.length + ' quotation' + (r.quotes.length > 1 ? 's' : '') : 'Not chosen')) + (r.poNumber ? '<small> ' + esc(r.poNumber) + '</small>' : '') + (key === 'payments' ? '<small>Owed ' + esc(r.quote.currency) + ' ' + num(owed(r), 2) + '</small>' : '') + '</td><td class="pf-num" data-l="Expected">' + esc(day(r.expectedAt) || 'Not set') + '</td><td>' + pill(r) + '</td><td><a class="pf-btn' + (act(r, d.can, key) === 'Open' ? ' alt' : '') + '" href="' + esc(link({ source: r.source, id: r.id })) + '">' + act(r, d.can, key) + '</a></td></tr>';
    }).join('') + '</tbody></table>' : '<p class="pf-empty">Nothing at this step now.</p>') + '</div></section>';
  }

  /* ---------- one purchase ---------- */
  function steps(r) {
    var at = STEPS.findIndex(function (s) { return s[0] === r.stage; }), dates = [r.quotes[0] && r.quotes[0].createdAt, r.submittedAt, r.approvedAt, r.orderedAt, r.shippedAt, r.receivedAt];
    return '<ol class="pf-steps">' + STEPS.map(function (s, i) {
      var done = i < at || r.stage === 'RECEIVED', skip = i === 4 && done && !r.shippedAt;
      return '<li class="' + (done ? 'done' : i === at ? 'now' : '') + '"' + (i === at ? ' aria-current="step"' : '') + '><i>' + (done ? '✓' : i + 1) + '</i><b>' + s[1] + '</b><small>' + (done || i === at ? esc(skip ? '' : day(dates[i])) || s[2] : s[2]) + '</small></li>';
    }).join('') + '</ol>';
  }
  function money(q) { return q.currency + ' ' + num(q.amount, 2) + (q.currency !== 'TZS' ? '<small>TZS ' + num(q.amountTzs, 0) + '</small>' : ''); }
  function quoteTable(r, pick, edit) {
    if (!r.quotes.length) return '<p class="pf-empty">No quotation yet.</p>';
    var fast = Math.min.apply(null, r.quotes.map(function (q) { return q.leadDays == null ? 1e9 : q.leadDays; })), many = r.quotes.length > 1;
    return '<div class="pf-table-wrap"><table class="pf-table pf-list"><thead><tr>' + (pick ? '<th>Choose</th>' : '') + '<th>Supplier</th><th>Supplier price</th><th>Cost to Store</th><th>Lead time</th><th>Proforma</th>' + (edit ? '<th></th>' : '') + '</tr></thead><tbody>' + r.quotes.map(function (q, i) {
      return '<tr>' + (pick ? '<td data-l="Choose"><input type="radio" name="quote" value="' + esc(q.id) + '" aria-label="Choose ' + esc(q.supplier) + '"' + (i === 0 ? ' checked' : '') + '></td>' : '') + '<td><b>' + esc(q.supplier) + '</b> <span class="pf-pill">' + (q.isImport ? 'Import ' + esc(q.incoterm) : 'Local') + '</span>' + (r.quoteId === q.id ? ' <span class="pf-pill good">Chosen</span>' : '') + '<small>' + esc([q.location, q.payTerms, q.note].filter(Boolean).join(' · ')) + '</small></td><td class="pf-num" data-l="Supplier price">' + money(q) + '</td><td class="pf-num" data-l="Cost to Store">TZS ' + num(q.landedTzs, 0) + (i === 0 && many ? ' <span class="pf-pill good">Lowest</span>' : '') + (q.isImport ? '<small>freight and insurance ' + num((q.freight + q.insurance) * q.rate, 0) + '</small><small>duty ' + num(q.dutyTzs, 0) + ', VAT ' + num(q.vatTzs, 0) + ', clearing ' + num(q.clearingTzs, 0) + '</small>' : '') + '</td><td class="pf-num" data-l="Lead time">' + (q.leadDays == null ? 'Not given' : num(q.leadDays) + ' days') + (many && q.leadDays === fast ? ' <span class="pf-pill good">Fastest</span>' : '') + '</td><td data-l="Proforma">' + esc(q.reference || '') + (q.fileName ? ' <button type="button" class="pf-btn alt" data-file="' + esc(q.id) + '" data-name="' + esc(q.fileName) + '">Download</button>' : ' <span class="pf-muted">No file</span>') + '</td>' + (edit ? '<td><button type="button" class="pf-btn alt" data-remove="' + esc(q.id) + '">Remove</button></td>' : '') + '</tr>';
    }).join('') + '</tbody></table></div>';
  }
  function costFields(q, cur) {
    return [['freight', 'Freight', 1], ['insurance', 'Insurance', 1], ['dutyTzs', 'Import duty'], ['vatTzs', 'Import VAT'], ['clearingTzs', 'Clearing, port and transport to Store']].map(function (f) { return '<label>' + f[1] + ' (' + (f[2] ? '<span class="pf-cur">' + esc(cur) + '</span>' : 'TZS') + ')<input name="' + f[0] + '" type="number" min="0" step="0.01" inputmode="decimal" value="' + (q && q[f[0]] ? q[f[0]] : '') + '"></label>'; }).join('');
  }

  /* ---------- messages to and from the supplier ---------- */
  function fileBtn(kind, x) { return '<button type="button" class="pf-btn alt" data-open="' + kind + '" data-fid="' + esc(x.id) + '" data-mime="' + esc(x.fileMime) + '" data-name="' + esc(x.fileName) + '">' + (/^image/.test(x.fileMime) ? 'Show picture' : /^audio/.test(x.fileMime) ? 'Play voice note' : 'Download ' + esc(x.fileName)) + '</button>'; }
  function supplierList(d) {
    var on = d.item.quote ? d.item.quote.supplierId : d.item.quotes.length === 1 ? d.item.quotes[0].supplierId : '';
    return '<option value="">Choose supplier</option>' + d.suppliers.map(function (s) { return '<option value="' + esc(s.id) + '"' + (s.id === on ? ' selected' : '') + '>' + esc(s.name) + '</option>'; }).join('');
  }
  function template(r, about, lang) {
    var part = [r.item, r.partNumber].filter(Boolean), qty = num(r.quantity) + ' ' + r.unit, po = r.poNumber || '';
    if (lang === 'ZH') {
      var zh = '您好，我们是坦桑尼亚 BELM General Tech Service Limited。\n';
      if (about === 'PO') return zh + '我们确认订购，采购订单号：' + po + '。\n配件名称：' + r.item + (r.partNumber ? '\n零件号：' + r.partNumber : '') + '\n数量：' + qty + '\n请查收采购订单（PDF），并确认交货日期。谢谢。';
      if (about === 'PROGRESS') return zh + '请告知订单 ' + po + '（' + part.join('，') + '）的最新进度：是否已备货，预计或实际发货日期，以及运单号或提单号。谢谢。';
      if (about === 'DOCS') return zh + '订单 ' + po + '：请发送提单或空运单、商业发票、装箱单和原产地证书，以便我们办理清关。谢谢。';
      return zh + '请为以下配件报价：\n配件名称：' + r.item + (r.partNumber ? '\n零件号：' + r.partNumber : '') + '\n数量：' + qty + (r.machine ? '\n适用设备：' + r.machine : '') + '\n请告知：单价和总价、交货时间、重量和尺寸、付款方式、贸易条款（FOB 或 CIF 达累斯萨拉姆）。\n请附上配件照片和形式发票。谢谢。';
    }
    var en = 'Hello, this is BELM General Tech Service Limited, Tanzania.\n';
    if (about === 'PO') return en + 'We confirm our order ' + po + ':\n' + part.join(', part number ') + '\nQuantity: ' + qty + '\nPlease see the Purchase Order (PDF) and confirm the delivery date. Thank you.';
    if (about === 'PROGRESS') return en + 'Please update us on order ' + po + ' (' + part.join(', ') + '): is it ready, when will it ship or when did it ship, and what is the tracking or Bill of Lading number? Thank you.';
    if (about === 'DOCS') return en + 'Order ' + po + ': please send the Bill of Lading or Airway Bill, commercial invoice, packing list and certificate of origin, so that we can clear the goods. Thank you.';
    return en + 'Please quote for:\nPart: ' + r.item + (r.partNumber ? '\nPart number: ' + r.partNumber : '') + '\nQuantity: ' + qty + (r.machine ? '\nMachine: ' + r.machine : '') + '\nPlease tell us: unit and total price, delivery time, weight and size, payment terms, and delivery terms (FOB or CIF Dar es Salaam).\nPlease attach a photo of the part and a proforma invoice. Thank you.';
  }
  function chatCard(d) {
    var r = d.item, w = d.can.procure, abouts = [['PRICE', 'Ask for a price']].concat(r.poNumber ? [['PO', 'Send the Purchase Order'], ['PROGRESS', 'Ask for progress'], ['DOCS', 'Ask for shipping documents']] : []);
    if (!w && !d.chat.length) return '';
    var h = '<section class="pf-card" id="chatCard"><h2>Supplier chat</h2>' + (d.chat.length ? '<ul class="pf-chat">' + d.chat.map(function (m) {
      return '<li class="' + (m.direction === 'OUT' ? 'out' : '') + '"><small><b>' + (m.direction === 'OUT' ? 'BELM to ' : '') + esc(m.supplier) + '</b> · ' + esc(name(CHANNEL, m.channel)) + (m.kind !== 'CHAT' ? ' · ' + esc(name(KIND, m.kind)) : '') + ' · ' + esc(day(m.saidOn)) + '</small>' + (m.message ? '<p>' + esc(m.message) + '</p>' : '') + (m.fileName ? '<div>' + fileBtn('chat-file', m) + '</div>' : '') + '<small>Saved by ' + esc(m.createdByName) + (w && r.stage === 'SOURCING' ? ' · <button type="button" class="pf-link" data-chatremove="' + esc(m.id) + '">Remove</button>' : '') + '</small></li>';
    }).join('') + '</ul>' : '<p class="pf-muted">No message saved yet.</p>');
    if (w) h += '<details class="pf-more"><summary>Write to the supplier</summary><form class="pf-form" id="writeForm"><label>Supplier<select name="supplierId" required>' + supplierList(d) + '</select></label><label>About<select name="about">' + opts(abouts, r.poNumber ? 'PO' : 'PRICE') + '</select></label><label>Language<select name="lang"><option value="EN">English</option><option value="ZH">中文 (Chinese)</option></select></label><label class="wide">Message<textarea name="message" rows="9" maxlength="4000" required>' + esc(template(r, r.poNumber ? 'PO' : 'PRICE', 'EN')) + '</textarea></label><p class="wide pf-muted" id="writeHint"></p><div class="wide pf-row"><button type="button" class="pf-btn" data-send="WHATSAPP">Open WhatsApp</button><button type="button" class="pf-btn alt" data-send="WECHAT">Copy for WeChat</button><button type="submit" class="pf-btn alt" id="sentBtn" hidden>I sent it, save it here</button></div></form></details>'
      + '<details class="pf-more"><summary>Save a message or file from the chat</summary><form class="pf-form" id="chatForm"><label>Supplier<select name="supplierId" required>' + supplierList(d) + '</select></label><label>From<select name="channel">' + opts(CHANNEL) + '</select></label><label>Who sent it<select name="direction"><option value="IN">The supplier</option><option value="OUT">BELM</option></select></label><label>What it is<select name="kind">' + opts(KIND) + '</select></label><label>Date<input name="saidOn" type="date" max="' + today() + '" value="' + today() + '" required></label><label class="wide">Paste the message<textarea name="message" rows="5" maxlength="20000"></textarea></label><label class="wide">Screenshots, photos, PDF, voice notes or exported chat (up to 4 files, 4 MB each)<input name="files" type="file" multiple accept="image/*,application/pdf,audio/*,text/plain,.ogg,.opus,.m4a,.mp3"></label><div class="wide"><button class="pf-btn" type="submit">Save to this purchase</button></div></form></details>';
    return h + '</section>';
  }

  /* ---------- import shipment and supplier payments ---------- */
  function shipmentCard(d) {
    var r = d.item, q = r.quote, w = d.can.procure;
    if (!q || !q.isImport || !r.poNumber) return '';
    var at = SHIP.findIndex(function (s) { return s[0] === r.shipStep; }), end = r.stage === 'RECEIVED', next = SHIP.slice(at + 1);
    var h = '<section class="pf-card"><h2>Import shipment</h2><ul class="pf-ship">' + SHIP.map(function (s, i) { return '<li class="' + (end || i < at ? 'done' : i === at ? 'now' : '') + '">' + (end || i <= at ? '✓ ' : '') + s[1] + (i === at && !end ? ' <small>since ' + esc(day(r.shipStepAt)) + '</small>' : '') + '</li>'; }).join('') + '</ul><p><b>Documents:</b> ' + ['INVOICE', 'PACKING_LIST', 'TRANSPORT_DOC', 'CUSTOMS_DOC'].map(function (k) { var ok = d.chat.some(function (m) { return m.kind === k && m.fileName; }); return '<span class="pf-pill ' + (ok ? 'good' : 'wait') + '">' + name(KIND, k) + (ok ? ': saved' : ': missing') + '</span>'; }).join(' ') + '</p>';
    if (w && r.stage === 'IN_TRANSIT' && next.length) h += '<form class="pf-form" id="progressForm"><label>Goods are now<select name="step">' + opts(next) + '</select></label><label>Expected in Store<input name="expectedAt" type="date" value="' + esc(String(r.expectedAt || '').slice(0, 10)) + '"></label><div class="wide"><button class="pf-btn alt" type="submit">Save shipment step</button></div></form>';
    if (w && !end) h += '<details class="pf-more"><summary>Correct the import costs</summary><form class="pf-form" id="costForm">' + costFields(q, q.currency) + '<p class="wide pf-muted">Enter the real figures from the clearing agent before the Store receives. The buying price of the spare uses the total.</p><div class="wide"><button class="pf-btn alt" type="submit">Save costs</button></div></form></details>';
    return h + '</section>';
  }
  function paymentCard(d) {
    var r = d.item, q = r.quote, left = owed(r); if (!q || !r.poNumber) return '';
    var h = '<section class="pf-card"><h2>Supplier payments</h2><div class="pf-facts"><div><small>Order total</small><b>' + esc(q.currency) + ' ' + num(q.amount, 2) + '</b></div><div><small>Paid</small><b>' + esc(q.currency) + ' ' + num(r.paid, 2) + '</b></div><div><small>Still owed</small><b>' + esc(q.currency) + ' ' + num(left, 2) + '</b></div><div><small>Payment terms</small><b>' + esc(q.payTerms || 'Not written') + '</b></div></div>';
    if (d.payments.length) h += '<ul class="pf-log">' + d.payments.map(function (p) { return '<li><b>' + name(PAID, p.kind) + ' ' + esc(p.currency) + ' ' + num(p.amount, 2) + '</b>' + (p.reference ? ' — ' + esc(p.reference) : '') + '<br><small>' + esc(day(p.paidOn) + ', ' + p.createdByName) + '</small><div class="pf-row">' + (p.fileName ? fileBtn('payment-file', p) : '') + (d.can.approve ? '<button type="button" class="pf-link" data-payremove="' + esc(p.id) + '">Remove</button>' : '') + '</div></li>'; }).join('') + '</ul>';
    if (d.can.approve && left > 0) h += '<form class="pf-form" id="payForm"><label>Payment<select name="kind">' + opts(PAID, r.paid ? 'BALANCE' : 'DEPOSIT') + '</select></label><label>Amount (' + esc(q.currency) + ')<input name="amount" type="number" min="0.01" max="' + left + '" step="0.01" inputmode="decimal" required></label><label>Date paid<input name="paidOn" type="date" max="' + today() + '" value="' + today() + '" required></label><label>Bank reference<input name="reference" maxlength="120"></label><label>Payment slip (PDF or photo)<input name="file" type="file" accept="application/pdf,image/*"></label><p class="wide pf-muted">This only records the payment. The bank withdrawal is still made in Bank Controller.</p><div class="wide"><button class="pf-btn" type="submit">Record payment</button></div></form>';
    else if (left > 0) h += '<p class="pf-muted">Finance records each payment here.</p>';
    return h + '</section>';
  }
  function panel(d) {
    var r = d.item, c = d.can, h = '';
    if (r.stage === 'SOURCING') {
      if (r.returnedNote) h += '<p class="pf-note bad"><b>Finance returned it:</b> ' + esc(r.returnedNote) + '</p>';
      h += '<section class="pf-card"><h2>Compare quotations</h2>' + quoteTable(r, c.procure, c.procure);
      if (c.procure && r.quotes.length) h += '<label class="pf-field" id="reasonBox" hidden>Why not the lowest cost?<input id="reason" maxlength="500"></label>' + (r.quotes.length === 1 ? '<p class="pf-muted">Only one quotation. Two or three let Finance compare.</p>' : '') + '<div class="pf-row" style="margin-top:14px"><button type="button" class="pf-btn" data-do="submit">Submit to Finance</button></div>';
      h += '</section>';
      if (c.procure) h += '<section class="pf-card"><h2>Add a quotation</h2>' + (d.suppliers.length ? '' : '<p class="pf-note">No supplier is saved yet. Add one in Suppliers first.</p>') + '<form class="pf-form" id="quoteForm"><label>Where from<select name="origin"><option value="LOCAL">Local (Tanzania)</option><option value="IMPORT">Import (China, other countries)</option></select></label><label>Supplier<select name="supplierId" required><option value="">Choose supplier</option>' + d.suppliers.map(function (s) { return '<option value="' + esc(s.id) + '">' + esc(s.name) + (Number(s.verified) ? ' (verified)' : '') + '</option>'; }).join('') + '</select></label><label>Total price for ' + num(r.quantity) + ' ' + esc(r.unit) + '<input name="amount" type="number" min="0.01" step="0.01" inputmode="decimal" required></label><label>Currency<select name="currency">' + [['TZS', 'TZS'], ['USD', 'USD (dollar)'], ['CNY', 'CNY (yuan, RMB)'], ['EUR', 'EUR'], ['GBP', 'GBP'], ['ZAR', 'ZAR'], ['AED', 'AED'], ['KES', 'KES']].map(function (x) { return '<option value="' + x[0] + '">' + x[1] + '</option>'; }).join('') + '</select></label><label id="rateBox" hidden><span>TZS for 1 USD</span><input name="rate" type="number" min="0.0001" step="0.0001" inputmode="decimal"></label><label>Lead time (days)<input name="leadDays" type="number" min="0" max="730" step="1" inputmode="numeric"></label><label>Payment terms<input name="payTerms" maxlength="200" placeholder="e.g. 30% deposit, 70% before shipping"></label><div class="wide pf-import" id="importBox" hidden><h3>Import costs (estimate)</h3><div class="pf-form"><label>Delivery terms<select name="incoterm">' + opts(TERMS, 'FOB') + '</select></label>' + costFields(null, 'TZS') + '</div><p class="pf-muted">Ask the clearing agent for duty, VAT and port charges of this part.</p></div><p class="wide" id="landed" aria-live="polite"></p><label>Proforma number<input name="reference" maxlength="120"></label><label>Proforma file (PDF or photo)<input name="file" type="file" accept="application/pdf,image/*"></label><label class="wide">Note<input name="note" maxlength="500"></label><div class="wide pf-row"><button class="pf-btn alt" type="submit">Add quotation</button><a class="pf-btn alt" href="/suppliers-manager/?module=procurement">Suppliers</a></div></form></section>';
      return h;
    }
    h += '<section class="pf-card"><h2>' + (r.stage === 'APPROVAL' ? 'Quotations submitted to Finance' : 'Quotations') + '</h2>' + quoteTable(r) + (r.choiceReason ? '<p><b>Reason for the choice:</b> ' + esc(r.choiceReason) + '</p>' : '');
    if (r.stage === 'APPROVAL') h += c.approve && (d.isAdmin || r.submittedById !== d.me) ? '<label class="pf-field" style="margin-top:14px">Note (needed when you return it)<input id="note" maxlength="500"></label><div class="pf-row" style="margin-top:14px"><button type="button" class="pf-btn" data-do="approve">Approve purchase</button><button type="button" class="pf-btn alt" data-do="return">Return to Procurement</button></div>' : '<p class="pf-muted">Waiting for Finance / Accounts to approve.</p>';
    h += '</section>';
    if (r.stage === 'APPROVED') h += '<section class="pf-card"><h2>Issue the Purchase Order</h2>' + (c.procure ? '<form class="pf-form" id="orderForm"><label>Expected delivery<input name="expectedAt" type="date" min="' + today() + '" required value="' + (r.quote && r.quote.leadDays != null ? new Date(Date.now() + r.quote.leadDays * 864e5).toISOString().slice(0, 10) : '') + '"></label><div class="wide"><button class="pf-btn" type="submit">Create PO</button></div></form>' : '<p class="pf-muted">Finance approved it. Procurement issues the order next.</p>') + '</section>';
    if (r.stage === 'ORDERED' && c.procure) h += '<section class="pf-card"><h2>Goods on the way</h2><form class="pf-form" id="shipForm"><label>New expected date<input name="expectedAt" type="date" value="' + esc(String(r.expectedAt || '').slice(0, 10)) + '"></label><label>Travels by<select name="transport">' + opts(TRAVEL, r.quote && r.quote.isImport ? 'SEA' : 'ROAD') + '</select></label><label>Tracking, Bill of Lading or Airway Bill number<input name="trackingRef" maxlength="120"></label><div class="wide"><button class="pf-btn' + (c.receive ? ' alt' : '') + '" type="submit">Mark in transit</button></div></form></section>';
    if (r.stage === 'ORDERED' || r.stage === 'IN_TRANSIT') {
      var left = Math.round((r.quantity - r.receivedQty) * 100) / 100;
      h += '<section class="pf-card"><h2>Receive in Store</h2>' + (r.receivedQty ? '<p>Received so far: ' + num(r.receivedQty) + ' of ' + num(r.quantity) + ' ' + esc(r.unit) + '</p>' : '') + (c.receive ? '<form class="pf-form" id="receiveForm"><label>Quantity received<input name="quantity" type="number" min="0.01" max="' + left + '" step="' + (r.source === 'inventory' ? 1 : 0.01) + '" value="' + left + '" required></label><label>Condition or note<input name="note" maxlength="500"></label><div class="wide"><button class="pf-btn" type="submit">Confirm receipt</button></div></form>' : '<p class="pf-muted">The Store Keeper confirms receipt when the goods arrive.</p>') + '</section>';
    }
    return h;
  }
  var data = null;
  async function detail(message) {
    var q = 'action=item&source=' + encodeURIComponent(params.get('source')) + '&id=' + encodeURIComponent(params.get('id')), r;
    data = await call(q); r = data.item; dirty = false;
    root.innerHTML = '<a class="pf-btn alt" href="' + esc(link({ view: 'all' })) + '">← All purchases</a><div class="pf-head"><div><h1>' + esc(r.item) + '</h1><p class="pf-sub">' + esc([r.partNumber, r.reference, r.customer || 'BELM stock', machine(r)].filter(Boolean).join(' · ')) + '</p></div><div class="pf-row">' + (r.urgent ? '<span class="pf-pill bad">Urgent</span>' : '') + pill(r) + (r.poNumber ? '<button type="button" class="pf-btn alt" data-po>Download ' + esc(r.poNumber) + '</button>' : '') + '</div></div><p id="pfMsg" class="pf-msg" role="status" aria-live="polite"></p><section class="pf-card">' + steps(r) + '</section><section class="pf-card"><div class="pf-facts">' + [['Quantity', num(r.quantity) + ' ' + r.unit], ['Requested by', r.requestedBy], ['Requested', day(r.requestedAt)], ['Needed by', day(r.requiredAt)], ['Reason', r.reason], ['Supplier', r.supplier], ['Expected delivery', day(r.expectedAt)], ['Tracking number', r.trackingRef], ['Travels by', name(TRAVEL, r.transport)], ['Approved by', r.approvedByName], ['Received by', r.receivedByName]].filter(function (x) { return x[1]; }).map(function (x) { return '<div><small>' + x[0] + '</small><b>' + esc(x[1]) + '</b></div>'; }).join('') + '</div></section>' + panel(data) + shipmentCard(data) + paymentCard(data) + chatCard(data) + '<section class="pf-card"><h2>History</h2>' + (data.events.length ? '<ul class="pf-log">' + data.events.slice().reverse().map(function (e) { return '<li><b>' + esc(EVENTS[e.action] || e.action) + '</b>' + (e.note ? ' — ' + esc(e.note) : '') + '<br><small>' + esc(e.actorName + (e.actorRole ? ' (' + String(e.actorRole).replace('Workshop Manager', 'HOD - WORKSHOP') + ')' : '') + ', ' + when(e.createdAt)) + '</small></li>'; }).join('') + '</ul>' : '<p class="pf-muted">No purchase step was recorded here yet.</p>') + '</section>';
    if (message) say(message, true);
  }
  async function step(action, body, done) {
    if (busy) return; busy = true; say('Saving…', true);
    var buttons = root.querySelectorAll('button'); buttons.forEach(function (b) { b.disabled = true; });
    try { await call('action=' + action, Object.assign({ source: data.item.source, id: data.item.id }, body)); await detail(done); window.scrollTo({ top: 0 }); }
    catch (e) { say(e.message); var m = document.getElementById('pfMsg'); if (m) m.scrollIntoView({ block: 'center' }); root.querySelectorAll('button').forEach(function (b) { b.disabled = false; }); }
    busy = false;
  }
  function chosen() { var x = root.querySelector('[name=quote]:checked'); return x ? x.value : ''; }
  // Photos from a phone are made smaller before they are sent; other files go as they are.
  function read(f) { return new Promise(function (ok, no) { var x = new FileReader(); x.onload = function () { ok(x.result); }; x.onerror = function () { no(new Error('The file could not be read.')); }; x.readAsDataURL(f); }); }
  async function pack(f) {
    if (/^image\//.test(f.type) && (f.size > 1.5e6 || !/jpeg|png|webp/.test(f.type))) {
      var img = await new Promise(function (ok, no) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = function () { no(new Error('This picture type cannot be opened here. Take a screenshot of it and attach that.')); }; i.src = URL.createObjectURL(f); });
      var k = Math.min(1, 2000 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src);
      return { file: c.toDataURL('image/jpeg', .82), fileName: f.name.replace(/\.[^.]*$/, '') + '.jpg' };
    }
    if (f.size > 4 * 1024 * 1024) throw new Error('Each file must be 4 MB or smaller: ' + f.name);
    var d = await read(f); return { file: /\.(ogg|opus|m4a|mp3)$/i.test(f.name) ? d.replace(/^data:[^;,]*/, 'data:audio/any') : d, fileName: f.name };
  }
  async function show(b) {
    var r = await fetch('/api/procurement-flow?action=' + b.dataset.open + '&fileId=' + encodeURIComponent(b.dataset.fid), { headers: { Authorization: 'Bearer ' + token } });
    if (!r.ok) throw new Error('The file could not be opened.');
    var u = URL.createObjectURL(await r.blob()), pic = /^image/.test(b.dataset.mime), el = document.createElement(pic ? 'img' : 'audio');
    el.src = u; el.className = 'pf-media'; if (pic) el.alt = b.dataset.name; else { el.controls = true; } b.replaceWith(el); dirty = true;
  }
  function landed() {
    var f = document.getElementById('quoteForm'), o = document.getElementById('landed'); if (!f) return;
    var v = function (k) { return Number(f.elements[k].value) || 0; }, rate = f.elements.currency.value === 'TZS' ? 1 : v('rate'), imp = f.elements.origin.value === 'IMPORT';
    f.querySelectorAll('.pf-cur').forEach(function (x) { x.textContent = f.elements.currency.value; });
    o.innerHTML = imp && v('amount') && rate ? '<b>Cost to Store: TZS ' + num((v('amount') + v('freight') + v('insurance')) * rate + v('dutyTzs') + v('vatTzs') + v('clearingTzs'), 0) + '</b>' : '';
  }
  function hint(f) { var s = data.suppliers.find(function (x) { return x.id === f.elements.supplierId.value; }) || {}; document.getElementById('writeHint').textContent = [s.whatsapp || s.phone ? 'WhatsApp: ' + (s.whatsapp || s.phone) : s.id ? 'No WhatsApp number is saved for this supplier.' : '', s.wechat ? 'WeChat ID: ' + s.wechat : '', f.elements.about.value === 'PO' ? 'Attach the Purchase Order PDF in the chat (Download button at the top).' : ''].filter(Boolean).join(' '); }
  function send(b) {
    var f = b.closest('form'), s = data.suppliers.find(function (x) { return x.id === f.elements.supplierId.value; }), msg = f.elements.message.value.trim(), h = document.getElementById('writeHint');
    if (!s) { h.textContent = 'Choose the supplier first.'; return; }
    if (b.dataset.send === 'WHATSAPP') {
      var n = String(s.whatsapp || s.phone || '').replace(/\D/g, '').replace(/^00/, '').replace(/^0/, '255'); if (!n) { h.textContent = 'No WhatsApp number is saved for this supplier. Add it in Suppliers.'; return; }
      window.open('https://wa.me/' + n + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
    } else {
      f.elements.message.select(); if (navigator.clipboard) navigator.clipboard.writeText(msg).catch(function () { document.execCommand('copy'); }); else document.execCommand('copy');
      h.textContent = 'Copied. Open WeChat' + (s.wechat ? ' (ID ' + s.wechat + ')' : '') + ', paste and send.';
    }
    f.dataset.channel = b.dataset.send; document.getElementById('sentBtn').hidden = false;
  }
  root.addEventListener('input', function (e) { if (e.target.name !== 'quote') dirty = true; if (e.target.closest('#quoteForm')) landed(); });
  root.addEventListener('toggle', function (e) { if (e.target.open) { dirty = true; var f = e.target.querySelector('#writeForm'); if (f) hint(f); } }, true);
  root.addEventListener('change', function (e) {
    if (e.target.name === 'quote') document.getElementById('reasonBox').hidden = !(data.item.quotes.find(function (q) { return q.id === e.target.value; }).landedTzs > data.item.quotes[0].landedTzs);
    if (e.target.name === 'currency') { var b = document.getElementById('rateBox'); b.hidden = e.target.value === 'TZS'; b.querySelector('span').textContent = 'TZS for 1 ' + e.target.value; b.querySelector('input').required = !b.hidden; }
    if (e.target.name === 'origin') { document.getElementById('importBox').hidden = e.target.value !== 'IMPORT'; var c = document.querySelector('#quoteForm [name=currency]'); if (e.target.value === 'IMPORT' && c.value === 'TZS') { c.value = 'USD'; c.dispatchEvent(new Event('change', { bubbles: true })); } }
    if (e.target.closest('#quoteForm')) landed();
    var w = e.target.closest('#writeForm'); if (w && /supplierId|about|lang/.test(e.target.name)) { if (e.target.name !== 'supplierId') w.elements.message.value = template(data.item, w.elements.about.value, w.elements.lang.value); hint(w); }
  });
  root.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.send) return send(b);
    if (b.dataset.open) { if (/^(image|audio)/.test(b.dataset.mime)) show(b).catch(function (x) { say(x.message); }); else file('action=' + b.dataset.open + '&fileId=' + encodeURIComponent(b.dataset.fid), b.dataset.name).catch(function (x) { say(x.message); }); return; }
    if (b.dataset.chatremove) return step('chat-remove', { chatId: b.dataset.chatremove }, 'Message removed.');
    if (b.dataset.payremove) { var why = prompt('Why is this payment removed?'); if (why) step('payment-remove', { paymentId: b.dataset.payremove, note: why }, 'Payment removed.'); return; }
    if (b.dataset.file) file('action=quote-file&quoteId=' + encodeURIComponent(b.dataset.file), b.dataset.name).catch(function (x) { say(x.message); });
    else if ('po' in b.dataset) file('action=po-pdf&source=' + data.item.source + '&id=' + encodeURIComponent(data.item.id), data.item.poNumber + '.pdf').catch(function (x) { say(x.message); });
    else if (b.dataset.remove) step('quote-remove', { quoteId: b.dataset.remove }, 'Quotation removed.');
    else if (b.dataset.do === 'submit') step('submit', { quoteId: chosen(), reason: document.getElementById('reason').value }, 'Submitted. Finance has been told.');
    else if (b.dataset.do === 'approve') step('approve', { note: document.getElementById('note').value }, 'Approved. Procurement can issue the order.');
    else if (b.dataset.do === 'return') step('return', { note: document.getElementById('note').value }, 'Returned to Procurement.');
  });
  root.addEventListener('submit', async function (e) {
    e.preventDefault(); var f = e.target, o = Object.fromEntries(new FormData(f)), up = o.file, many = f.elements.files ? Array.prototype.slice.call(f.elements.files.files) : []; delete o.file; delete o.files;
    if (f.id === 'orderForm') return step('order', o, 'Purchase Order issued. Store, HOD and Finance have been told.');
    if (f.id === 'shipForm') return step('ship', o, 'Marked in transit.');
    if (f.id === 'progressForm') return step('progress', o, 'Shipment step saved. Store and HOD have been told.');
    if (f.id === 'costForm') return step('costs', o, 'Import costs saved.');
    if (f.id === 'receiveForm') return step('receive', o, 'Receipt saved.');
    if (f.id === 'writeForm') return step('chat', { supplierId: o.supplierId, channel: f.dataset.channel, direction: 'OUT', message: o.message, saidOn: today() }, 'Message saved in Supplier chat.');
    try {
      if (many.length > 4) throw new Error('Attach up to 4 files at a time.');
      if (many.length) { say('Preparing files…', true); o.files = []; for (var i = 0; i < many.length; i++) o.files.push(await pack(many[i])); }
      if (up && up.size) Object.assign(o, await pack(up));
    } catch (x) { return say(x.message); }
    if (f.id === 'chatForm') return step('chat', o, 'Saved in Supplier chat.');
    if (f.id === 'payForm') return step('payment', o, 'Payment recorded. Procurement has been told.');
    o.import = o.origin === 'IMPORT'; step('quote', o, 'Quotation added.');
  });
  function load() { return (params.get('id') ? detail() : list()).catch(function (e) { root.innerHTML = '<p class="pf-note bad">' + esc(e.message) + '</p><button type="button" class="pf-btn" onclick="location.reload()">Try again</button>'; }); }
  load();
  // Other roles work on the same purchase: refresh, but never while something is being typed.
  function refresh() { if (!document.hidden && !busy && !dirty && !(document.activeElement && root.contains(document.activeElement) && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName))) load(); }
  setInterval(refresh, 45000); document.addEventListener('visibilitychange', refresh);
})();
