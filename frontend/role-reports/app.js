(function(){'use strict';
 const active=String(localStorage.getItem('belm_active_account_type')||'').toLowerCase(),activeKey={customer:'belm_customer_token',technician:'belm_tech_token',admin:'belm_admin_token',operator:'belm_operator_token'}[active]||'',token=[activeKey,'belm_admin_token','belm_tech_token','belm_customer_token','belm_operator_token'].filter((v,i,a)=>v&&a.indexOf(v)===i).map(k=>localStorage.getItem(k)||'').find(Boolean)||'';if(!token){location.replace('/login');return}
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));function decode(v){try{let r=(v.split('.')[1]||'').replace(/-/g,'+').replace(/_/g,'/');r+='='.repeat((4-r.length%4)%4);return JSON.parse(decodeURIComponent(Array.from(atob(r)).map(c=>'%'+c.charCodeAt(0).toString(16).padStart(2,'0')).join('')))}catch(_){return{}}}const s=decode(token);
 const staff={'Super Admin':'super_admin','General Manager':'general_manager','Workshop Manager':'workshop_manager','Engineer':'workshop_manager','Technician':'technician','Procurement':'procurement','Store Keeper':'store_keeper','Registration & Sales':'registration_sales','Finance / Accounts':'finance_accounts','Bank Controller':'bank_controller','System Coordinator':'system_coordinator','Operator':'operator','Machine Operator':'operator'};
 const customer={owner:'customer_admin',admin:'customer_admin',customer_admin:'customer_admin',general_manager:'general_manager',workshop_manager:'workshop_manager',technician:'technician',operator:'operator',procurement:'procurement',store_keeper:'store_keeper',accounts:'accounts',finance:'accounts',accountant:'accounts'};
 const managedTech=s.type==='staff'&&!!s.isCustomerManaged&&!!s.assignedCustomerId;
 const isCustomer=s.type==='customer'||s.type==='operator'||managedTech,accountRole=isCustomer?(s.type==='operator'?'operator':managedTech?'technician':(customer[String(s.customerRole||(s.actorType==='owner'?'owner':'')).toLowerCase()]||'unknown')):(Object.entries(staff).find(([name])=>name.toLowerCase()===String(s.roleName||'').trim().toLowerCase())?.[1]||'unknown');
 const previewMap=isCustomer?{workshop:'workshop_manager',technician:'technician',operator:'operator',procurement:'procurement',store:'store_keeper',finance:'accounts'}:{workshop:'workshop_manager',technician:'technician',operator:'operator',procurement:'procurement',store:'store_keeper',finance:'finance_accounts',registration:'registration_sales',bank:'bank_controller'};
 const context=new URLSearchParams(location.search).get('roleContext');
 const preview=['super_admin','customer_admin'].includes(accountRole)&&Object.hasOwn(previewMap,context);
 const role=preview?previewMap[context]:accountRole;
 const labels={super_admin:'BELM Super Admin',workshop_manager:'Workshop Manager',technician:'Technician',operator:'Operator',procurement:'Procurement',store_keeper:'Store Keeper',registration_sales:'Registration & Sales',finance_accounts:'Finance / Accounts',accounts:'Finance / Accounts',bank_controller:'Bank Controller',system_coordinator:'System Coordinator',customer_admin:'Customer Administration'};
 const administrator=role==='super_admin'||role==='customer_admin';
 const onGeneral=location.pathname.replace(/\/+$/,'')==='/reports-manager';
 const selected=new URLSearchParams(location.search).get('section');
 if(administrator&&!onGeneral){location.replace('/reports-manager/?module=reports&section='+(document.body.dataset.centre==='analysis'?'analysis':'reports'));return;}
 const analysisCentre=administrator&&onGeneral?selected==='analysis':document.body.dataset.centre==='analysis';
 const centreHome=administrator?'/reports-manager/?module=reports&section='+(analysisCentre?'analysis':'reports'):(analysisCentre?'/role-analysis/':'/role-reports/');
 const withReturn=(href,back=centreHome)=>{try{const u=new URL(href,location.origin);if(u.origin!==location.origin)return href;if(preview){u.searchParams.set('roleContext',context);const b=new URL(back,location.origin);b.searchParams.set('roleContext',context);back=b.pathname+b.search+b.hash;}if(!u.searchParams.has('returnTo'))u.searchParams.set('returnTo',back);return u.pathname+u.search+u.hash}catch(_){return href}};
 const c=(tag,title,desc,href)=>({tag,title,desc,href:withReturn(href)}),section=(title,note,cards)=>({title,note,cards});
 const customerMaps={
  customer_admin:[section('Company Operations','Customer reports for this company only.',[c('GENERAL','General Report','Consolidated General Report for this customer.','/general-report/'),c('MACHINES','Machine & Workshop Reports','Checklist, fuel, operator, technician, Job Card, service and breakdown records for this customer.','/portal/dashboard?view=machines'),c('ANALYSIS','Company Analysis','Cross-department customer operational analysis.','/general-analysis/'),c('FINANCE','Finance Reports','Invoices, proforma, payments, expenses, VAT, petty cash and audit.','/customer-finance/')]),section('Department Reports','Open the detailed department records.',[c('PROCUREMENT','Procurement Records','Purchase requests, orders, proforma and deliveries.','/customer-procurement-workspace/?view=records'),c('STORE','Store Audit','Stock movements, issues, returns and tools.','/customer-store-audit/'),c('AUDIT','Finance Audit Logs','Transaction and finance change history.','/customer-finance-workspace/?view=audit')])],
  workshop_manager:[section('Technical Reports','Workshop Manager receives the full technical chain.',[c('WORKSHOP','Machine & Job Card Reports','Checklist, operator, technician, Job Card, service and breakdown reports owned by Customer Workshop.','/customer-workshop-manager/'),c('MALFUNCTION','Machine Malfunctioning Report','Problems reported with Report It for each machine, the alert to the Workshop Manager and the Job Card created.','/malfunction-reports/?view=machine-reports&actor=customer'),c('ANALYSIS','Technical Analysis','Customer workshop performance and maintenance analysis.','/general-analysis/?module=workshop'),c('WORKFLOW','Active Job Cards','Open, diagnosis, waiting spare, testing and completed work.','/customer-workshop/?actor=customer')]),section('Supporting Departments','Only records needed to coordinate maintenance.',[c('PROCUREMENT','Procurement Status','Track parts requested for maintenance.','/customer-procurement-workspace/?view=records'),c('STORE','Store / Tools','Stock and tools supporting workshop work.','/customer-store-dashboard/')])],
  technician:[section('My Technical Reports','Checklist and maintenance reports are prepared by the Technician for assigned work.',[c('CHECKLIST','Daily Check List Report','Daily machine check-ups, inspection and safety findings.','/general-report/report/?type=checklist'),c('MALFUNCTION','Machine Malfunctioning Report','Problems reported with Report It for each machine, the alert to the Workshop Manager and the Job Card created.','/malfunction-reports/?view=machine-reports&actor=customer'),c('MAINTENANCE','Maintenance Work Report','Diagnosis, maintenance, testing and completion prepared by the Technician.','/general-report/report/?type=technician'),c('MACHINES','Machine Reports','Checklist, technician/maintenance, Job Card, service and breakdown history for assigned work.','/portal/dashboard?view=machines'),c('JOBS','My Job Cards','Diagnosis, repair, testing and completion records.','/technician-job-cards/'),c('DASHBOARD','Technician Dashboard','Assigned machines and report actions.','/customer-technician-dashboard/')])],
  operator:[section('Machine Operation Reports','Operator sees only day-to-day machine operation records.',[c('OPERATOR','Operator & Checkup Reports','Daily updates, operator reports, fuel and service-related machine records.','/customer-operator-dashboard/'),c('MACHINES','My Machines','Open daily check, fuel usage and problem reporting.','/customer-operator-dashboard/'),c('ANALYSIS','Machine Analysis','Operational condition and usage analysis.','/general-analysis/?module=operator')])],
  procurement:[section('Procurement Reports','Purchasing reports do not expose BELM Spare Sales inventory.',[c('PURCHASE','Purchase Records','Requests, purchase records and current procurement status.','/customer-procurement-workspace/?view=records'),c('PROFORMA','Pending Proforma','Supplier proforma records awaiting action.','/customer-procurement-workspace/?view=proforma'),c('ORDERS','Purchase Orders','Orders placed and their status.','/customer-procurement-workspace/?view=orders'),c('DELIVERY','Delivery Tracking','Expected and completed deliveries.','/customer-procurement-workspace/?view=delivery'),c('ANALYSIS','Procurement Analysis','Department purchasing analysis.','/general-analysis/?module=procurement#procurement-analysis')])],
  store_keeper:[section('Store Reports','Customer Store remains separate from BELM Spare Sales.',[c('INVENTORY','Inventory Reports','Stock balance, issues, shortages and store-linked records.','/customer-store/'),c('AUDIT','Stock Audit','Customer stock movement audit.','/customer-store-audit/'),c('TOOLS','Tools Register','Tool issue, return, condition and overdue records.','/customer-tools-register/'),c('ANALYSIS','Store Analysis','Inventory movement and shortage analysis.','/general-analysis/?module=store#store-analysis')])],
  accounts:[section('Finance Reports','Finance sees company financial records; Bank Controller remains BELM-only.',[c('SALES','Invoices & Proforma','Customer sales documents.','/customer-sales-documents/'),c('PAYMENTS','Payments & Receipts','Payment and receipt history.','/customer-finance-workspace/?view=payments'),c('EXPENSES','Expenses','Company expense records.','/customer-finance-workspace/?view=expenses'),c('PETTY CASH','Petty Cash','Petty cash movement and supporting entries.','/customer-petty-cash/'),c('VAT','VAT / Tax','VAT summary and tax records.','/customer-finance-workspace/?view=vat'),c('AUDIT','Audit Logs','Finance transaction change history.','/customer-finance-workspace/?view=audit'),c('ANALYSIS','Financial Analysis','Customer financial performance.','/general-analysis/?module=finance#finance-analysis')])]
 };
 const belmMaps={
  super_admin:[section('Management Reports','BELM Admin consolidated reporting.',[c('GENERAL','General Report','Consolidated General Report across BELM departments.','/reports-manager/?module=reports'),c('ALL DEPARTMENTS','Management Overview','Finance, workforce, service and department performance.','/reports-manager/?module=reports'),c('ANALYSIS','Workshop Analysis','Job Cards, technicians, repair and maintenance performance.','/workshop-analysis/?actor=admin&module=reports'),c('CUSTOMERS','Customer & Machine Reports','Customer companies, machines and operational records.','/customers-manager/?module=reports')]),section('Commercial & Control','Department-level reports.',[c('PROCUREMENT','Procurement Reports','Purchases, orders, suppliers and deliveries.','/belm-procurement/?view=reports&module=procurement'),c('STORE','Inventory Audit','BELM stock, issues and inventory audit.','/spare-parts-manager/?view=audit&module=inventory'),c('FINANCE','Finance Reports','Invoices, payments, expenses, proforma and receipts.','/billing-manager/?module=finance'),c('BANK','Bank Audit','Bank balances, withdrawals and approval trail.','/bank-controller/?module=bank'),c('SYSTEM','Activity / Audit','Role activity and system accountability.','/reports-manager/?view=activity&module=reports')])],
  workshop_manager:[section('Technical Department Reports','Workshop Manager receives the complete technical reporting chain.',[
    c('ANALYSIS','Workshop Analysis','Workshop performance, Job Cards, diagnosis, testing, completion and technician workload.','/workshop-analysis/?actor=admin&module=workshop'),
    c('JOB CARD RECORDS','Job Card Records','Open, assigned, in-progress, waiting-for-parts and completed Job Card records.','/breakdown-workflow/?actor=admin&view=job-cards&module=workshop'),
    c('MACHINE HISTORY','Machine History','Machine service, breakdown, Job Card and maintenance history.','/reports-manager/?module=workshop&view=machine-history'),
    c('CHECKLIST','Daily Check List Report','Daily machine check-ups submitted by Technicians and Operators: inspection and safety findings.','/reports-manager/?module=workshop&view=checklist'),
    c('MALFUNCTION','Machine Malfunctioning Report','Problems reported with Report It for each machine, the alert to the Workshop Manager and the Job Card created.','/malfunction-reports/?view=machine-reports&actor=admin'),
    c('DIAGNOSIS','Diagnosis Report','Diagnosis, findings, root cause, repair recommendation and resolution records.','/reports-manager/?module=workshop&view=diagnosis'),
    c('OPERATOR','Operator Report','Operator reports, machine condition, checkups and reported operational issues.','/reports-manager/?module=workshop&view=operator'),
    c('FUEL','Fuel Report','Fuel quantity, cost and machine consumption records.','/reports-manager/?module=workshop&view=fuel'),
    c('JOB CARD REPORTS','Job Card Reports','Detailed Job Card reports including diagnosis, work done, testing and completion.','/reports-manager/?module=workshop&view=job-card-reports'),
    c('MAINTENANCE','Maintenance Work Report','Technician-recorded service and preventive/corrective maintenance work.','/reports-manager/?module=workshop&view=maintenance')
  ])],
  technician:[section('My Reports','Only reports for machines and Job Cards assigned to this BELM Technician.',[
    c('CHECKLIST','Daily Check List Report','Daily machine check-ups and checklists for your assigned machines.','/tech?view=machines&reportCategory=checklists'),
    c('MALFUNCTION','Machine Malfunctioning Report','Problems reported with Report It for each machine, the alert to the Workshop Manager and the Job Card created.','/malfunction-reports/?view=machine-reports&actor=technician'),
    c('DIAGNOSIS','Diagnosis Report','Diagnosis / inspection, new or repeated issue, findings, root cause and solution from assigned Job Cards.','/breakdown-workflow/?actor=technician&view=diagnosis'),
    c('OPERATOR','Operator Report','Operator messages, daily condition and reported machine issues.','/tech?view=machines&reportCategory=operator'),
    c('FUEL','Fuel Report','Fuel quantity, cost and consumption records.','/tech?view=machines&reportCategory=fuel'),
    c('JOB CARD','Job Card Reports','Assigned, active and completed Job Card records.','/tech?view=machines&reportCategory=job-cards'),
    c('MAINTENANCE','Maintenance Work Report','Prepared by the Technician: maintenance work, testing and completion.','/tech?view=machines&reportCategory=maintenance')
  ])],
  procurement:[section('Procurement Reports','Purchasing and supplier performance.',[c('PURCHASE','Purchase Reports','Procurement request and purchase records.','/belm-procurement/?view=reports&module=procurement'),c('ANALYSIS','Department Analysis','Procurement activity analysis.','/belm-procurement/?view=analysis&module=procurement'),c('ORDERS','Purchase Orders','Order status and supplier references.','/belm-procurement/?view=orders&module=procurement'),c('DELIVERY','Delivery Tracking','Expected and received deliveries.','/belm-procurement/?view=delivery&module=procurement')])],
  store_keeper:[section('Store Reports','BELM inventory reporting.',[c('INVENTORY','Inventory Reports','Stock balance, stock in/out and spare usage.','/reports-manager/?view=inventory&module=inventory'),c('AUDIT','Stock Audit','Inventory change and movement audit.','/spare-parts-manager/?view=audit&module=inventory'),c('SHORTAGE','Low Stock','Shortage and reorder attention list.','/spare-parts-manager/?view=low-stock&module=inventory'),c('TOOLS','Tools Register','Tool issue and return records.','/spare-parts-manager/?view=tools&module=inventory')])],
  registration_sales:[section('Registration & Sales Reports','Customer onboarding and commercial activity.',[c('CUSTOMERS','Customer Reports','Registered customers, machines and service activity.','/reports-manager/?module=registration'),c('REGISTRATION','Registration Records','Applications and approvals.','/admin-applications/?module=registration'),c('CONTRACTS','Contracts & Service','Customer contracts and service coverage.','/contracts-workshops/?module=registration')])],
  finance_accounts:[section('Finance Reports','Billing and financial accountability.',[c('OVERVIEW','Finance Overview','Invoice, payment, expense, proforma and receipt totals.','/billing-manager/?module=finance'),c('INVOICES','Invoices','Invoice records.','/billing-manager/?tab=invoices&module=finance'),c('PAYMENTS','Payments','Payment records.','/billing-manager/?tab=payments&module=finance'),c('EXPENSES','Expenses','BELM company expenses.','/billing-manager/?tab=expenses&module=finance'),c('PROFORMA','Proforma','Proforma records.','/billing-manager/?tab=proformas&module=finance'),c('RECEIPTS','Receipts','Official receipt records.','/billing-manager/?tab=receipts&module=finance')])],
  bank_controller:[section('Bank Control Reports','Bank-only financial control; customer finance workspaces are not exposed.',[c('BANK','Bank Accounts','Current bank balances and account records.','/bank-controller/?module=bank'),c('WITHDRAWALS','Withdrawals','Withdrawal records and approvals.','/bank-controller/?module=bank#withdrawalRows'),c('AUDIT','Bank Edit Audit','Protected account edit trail.','/bank-controller/?module=bank#bankEditAuditPanel')])],
  system_coordinator:[]
 };
 const isAnalysis=card=>card.tag==='ANALYSIS'||/analysis|management overview|finance overview/i.test(card.title)||/\/workshop-analysis|view=analysis/.test(card.href);
 let source=(isCustomer?customerMaps:belmMaps)[role]||[];
 if(!isCustomer&&role==='super_admin')source=[
   section('Customer & Machine Reports','Live customer and machine records.',[c('CUSTOMERS','Customer & Machine Reports','Checklist, operator, fuel, Job Card and maintenance records.','/customers-manager/?module=reports')]),
   ...belmMaps.workshop_manager,
   ...['procurement','store_keeper','registration_sales'].flatMap(key=>belmMaps[key]),
   section('Bank Account Management','Bank audit and withdrawal records.',[
     c('BANK AUDIT','Bank Audit','Protected bank account edit and approval trail.','/bank-controller/?module=bank#bankEditAuditPanel'),
     c('WITHDRAWALS','Withdrawals','Withdrawal records and approvals.','/bank-controller/?module=bank#withdrawalRows')
   ]),
   section('Finance','Financial documents and expense records.',[
     c('PROFORMA','Proforma','Proforma records.','/billing-manager/?tab=proformas&module=finance'),
     c('INVOICE','Invoice','Invoice records.','/billing-manager/?tab=invoices&module=finance'),
     c('PAYMENT','Payment','Payment records.','/billing-manager/?tab=payments&module=finance'),
     c('RECEIPT','Receipt','Official receipt records.','/billing-manager/?tab=receipts&module=finance'),
     c('EXPENSES','Expenses','BELM company expense records.','/billing-manager/?tab=expenses&module=finance')
   ])
 ];
 source=source.flatMap(group=>group.title==='Technical Department Reports'?[section('Technician Reports','Checklist, diagnosis, Job Card and maintenance reports prepared by technicians.',group.cards.filter(card=>!['OPERATOR','FUEL'].includes(card.tag))),section('Operator Reports','Operator observations, operating and fuel records.',group.cards.filter(card=>['OPERATOR','FUEL'].includes(card.tag)))]:[group]);
 if(isCustomer&&role==='customer_admin'){
   const own=customerMaps.customer_admin.flatMap(group=>group.cards);
   source=[section('Technician Reports','Prepared by technicians; review the original machine reports.',[c('CHECKLIST','Daily Check List Report','Daily machine check-ups, inspection and safety findings.','/general-report/report/?type=checklist'),c('MALFUNCTION','Machine Malfunctioning Report','Problems reported with Report It for each machine, the alert to the Workshop Manager and the Job Card created.','/malfunction-reports/?view=machine-reports&actor=customer'),c('JOB CARDS','Job Cards & Maintenance Report','Diagnosis, maintenance work, testing and completion records.','/general-report/report/?type=job-card')]),section('Finance Reports','Company financial documents and audit records.',own.filter(card=>['FINANCE','AUDIT'].includes(card.tag))),...customerMaps.procurement,...customerMaps.store_keeper];
 }
 let groups=source.map(group=>({...group,cards:group.cards.filter(card=>analysisCentre?isAnalysis(card):!isAnalysis(card))})).filter(group=>group.cards.length);
 if(analysisCentre){
   if(isCustomer){groups=[section('Company Analysis','Summary indicators and department performance for this company only.',[c('ANALYSIS','Company Analysis','Department metrics, machine condition and operating performance.','/general-analysis/?analysisOnly=1&module='+({workshop_manager:'workshop',operator:'operator',procurement:'procurement',store_keeper:'store',accounts:'finance'}[role]||'overview'))])];}
   else if(role==='super_admin'){groups=[section('BELM Analysis','Comparisons, trends and performance indicators.',[c('ANALYSIS','General Analysis','Period comparisons, finance trends and workforce indicators.','/belm-analysis/'),c('ANALYSIS','Workshop Analysis','Workload, turnaround time and completion performance.','/workshop-analysis/?actor=admin'),c('ANALYSIS','Technician Performance','Timeliness and quality of each technician.','/technician-analysis/'),c('ANALYSIS','Financial Analysis','Income, expenses, billing and balances.','/financial-analysis/'),c('ANALYSIS','Inventory Analysis','Stock levels, value and replenishment indicators.','/department-analysis/?module=inventory'),c('ANALYSIS','Procurement Analysis','Sourcing, orders and supplier indicators.','/department-analysis/?module=procurement')])];}
   else if(['procurement','store_keeper'].includes(role)){groups=[section('Department Analysis','Current department indicators.',[c('ANALYSIS',role==='procurement'?'Procurement Analysis':'Inventory Analysis','Current queue and stock indicators.','/department-analysis/?module='+(role==='procurement'?'procurement':'inventory'))])];}
   else if(['finance_accounts','bank_controller'].includes(role)){groups=[section('Financial Analysis','Financial indicators.',[c('ANALYSIS','Financial Analysis','Income, expenses, balances and document totals.','/financial-analysis/')])];}
   else if(role==='workshop_manager'){groups=[section('Workshop Analysis','Technical performance indicators.',[c('ANALYSIS','Workshop Analysis','Workload, turnaround time and completion performance.','/workshop-analysis/?actor=admin'),c('ANALYSIS','Technician Performance','Timeliness and quality of each technician.','/technician-analysis/')])];}
   else if(role==='technician'){groups=[section('My Performance','How you carry out your duties — on time and with quality.',[c('ANALYSIS','My Performance Analysis','Timeliness against due dates, response and repair time, documentation, testing and repeat issues.','/technician-analysis/')])];}
   groups=groups.map(group=>({...group,title:group.title.replace(/Reports/g,'Analysis'),note:'Indicators, comparisons and trends; individual records are in Reports.'}));
 }else{
   if(isCustomer&&role==='customer_admin')groups.push(section('People Records','Attendance records for this company.',[c('ATTENDANCE','Attendance Report','Recorded employee login attendance.','/customer-attendance-report/')]));
   if(!isCustomer&&role==='super_admin')groups.push(section('Employee Records','Recorded daily attendance.',[c('ATTENDANCE','Attendance Report','Daily employee presence, times and notes.','/attendance-report/')]));
   // Route existing technical report links to real record screens, not the former analytics page.
   const routes={checklist:'/coordinator/general-report/checklist-report/',maintenance:'/concept-dashboards/11-workshop-manager/service-maintenance-report.html?report=maintenance',diagnosis:'/breakdown-workflow/?actor=admin&view=job-cards','job-card-reports':'/breakdown-workflow/?actor=admin&view=job-cards','machine-history':'/customers-manager/',operator:'/customers-manager/?reportCategory=operator',fuel:'/customers-manager/?reportCategory=fuel',inventory:'/store-audit-report/?module=inventory',activity:'/attendance-report/'};
   groups.forEach(group=>{group.cards=group.cards.filter(card=>!(location.pathname.startsWith('/reports-manager')&&new URL(card.href,location.origin).pathname==='/reports-manager/'&&!new URL(card.href,location.origin).searchParams.has('view'))).map(card=>{const u=new URL(card.href,location.origin);const view=u.searchParams.get('view');if(!isCustomer&&u.pathname==='/reports-manager/'&&routes[view])return {...card,href:withReturn(routes[view])};return card;});});
 }
 // All departments read the original records through their existing authorised APIs.
 // No report copy or manual sync job is needed; a saved record is visible on the next load.
 if(!analysisCentre&&['super_admin','customer_admin','workshop_manager','technician'].includes(role)){
   const technical=groups.find(group=>/Technician|Technical/.test(group.title))||groups.find(group=>group.cards.some(card=>['CHECKLIST','MAINTENANCE','JOB CARDS','JOB CARD RECORDS','MACHINES'].includes(card.tag)))||groups[0];
   if(technical)technical.cards.push(c('COMPLETED','Maintenance Report','Solved Job Cards with findings, solution and final result, searchable in pages of 20.','/completed-maintenance-reports/?actor='+(isCustomer?'customer':'admin')));
 }
 // One catalogue for technical reporting; original record routes remain available.
 if(!analysisCentre&&['super_admin','customer_admin','workshop_manager','technician'].includes(role)){
   const technicalCards=[
     c('JOB CARDS','Job Card & Maintenance Reports','Assigned work, diagnosis, testing and completed maintenance.','/technical-report-centre/?type=jobs'),
     c('CHECKLIST','Machine Checklist Reports','Original machine inspection records.',isCustomer?'/general-report/report/?type=checklist':role==='technician'&&!preview?'/tech?view=machines&reportCategory=checklists':'/coordinator/general-report/checklist-report/'),
     c('SPARES','Spare Parts Request Reports','Spare requests linked to Job Cards and their status.','/technical-report-centre/?type=spares'),
     c('WEEKLY','Weekly Maintenance Accomplishment Reports','Completed work during the selected period and current outstanding jobs.','/technical-report-centre/?type=weekly')
   ];
   const other=groups.filter(g=>!/technician|technical|supporting departments/i.test(g.title));
   groups=role==='technician'?[section('My Reports','Original records for your assigned work.',technicalCards)]:[section('Technician Reports','Original records; no duplicate report entry.',technicalCards),...other];
   if(administrator){groups=groups.filter(g=>!/customer & machine|company operations/i.test(g.title));groups.unshift(section('Customer Report','Machine summary grouped by customer.',[c('MACHINES','Customer Machine Summary','Machine counts and recorded operational status by customer.','/technical-report-centre/?type=customers')]));}
 }
 if(!analysisCentre&&['super_admin','customer_admin','general_manager','workshop_manager','technician','operator'].includes(role)){
   const opCards=[['daily','Daily Machine Operation Report'],['checklist','Daily Operator Checklist Report'],['fuel','Fuel Consumption Report'],['fault','Machine Fault / Breakdown Report']].map(([key,title])=>c('OPERATOR',title,'Original operator records within your authorised scope.','/technical-report-centre/?type=operator-'+key));
   groups=groups.filter(g=>!/operator|machine operation reports/i.test(g.title));
   groups.forEach(g=>g.cards=g.cards.filter(card=>!['OPERATOR','FUEL'].includes(card.tag)));
   groups.push(section('Operator Reports','Review operational records and follow up reported machine issues.',opCards));
 }
 if(!analysisCentre&&['super_admin','customer_admin','store_keeper','workshop_manager'].includes(role)){
   const storeCards=[['inventory','Spare Parts Inventory Report'],['in','Stock In Report'],['out','Stock Out / Spare Parts Issue Report'],['tools','Tools Issue & Return Report'],['audit','Stock Audit Report'],['low','Low Stock & Purchase Recommendations'],...(isCustomer?[['purchases','Spare Parts Purchase Requests Report']]:[['sales','Spare Parts Sales Report'],['recommendations','Technician Spare Recommendations']])].map(([key,title])=>c('STORE',title,'Read original store records within your authorised scope.','/store-report-centre/?type='+key));
   groups=groups.filter(g=>!/^Store (Reports|& Tools Reports)$/i.test(g.title));
   groups.push(section('Store Reports',isCustomer?'Maintenance inventory: purchase, receive and issue for company machines. No BELM sales or stock access.':'Commercial inventory: sales billing, stock movements, tools and replenishment.',storeCards));
 }
 if(!analysisCentre&&['super_admin','customer_admin','procurement'].includes(role)){
   const procurementCards=[['requests','Purchase Request Report'],['suppliers','Supplier & Quotation Report'],['orders','Purchase Order Report'],['records','Purchase Records Report'],['delivery','Delivery Tracking Report'],['pending','Pending Procurement Report']].map(([key,title])=>c('PROCUREMENT',title,'Original purchasing records within your authorised scope.','/procurement-report-centre/?type='+key));
   groups=groups.filter(g=>!/^Procurement Reports$/i.test(g.title));
   groups.push(section('Procurement Reports',isCustomer?'Company purchases from BELM or other suppliers.':'BELM purchasing for commercial stock and company operations.',procurementCards));
 }
 const seenReports=new Set();
 groups=groups.map(group=>({...group,cards:group.cards.map(card=>{
   if(card.href.includes('/spare-parts-manager/?view=audit'))card={...card,href:withReturn('/store-audit-report/?module=inventory')};
   const url=new URL(card.href,location.origin);
   // These customer aliases all read the same machine Job Card dataset.
   if(url.pathname==='/general-report/report/'&&['job-card','technician','service','breakdown'].includes(url.searchParams.get('type'))){url.searchParams.set('type','job-card');card={...card,title:'Job Cards & Maintenance Report',href:url.pathname+url.search+url.hash};}
   return card;
 }).filter(card=>{const url=new URL(card.href,location.origin);
   // Configuration belongs in the main menu, never in report catalogues.
   if(['/settings-manager','/roles-manager','/coordinator/notifications','/customer-settings-center'].includes(url.pathname.replace(/\/+$/,'')))return false;
   ['returnTo','module'].forEach(key=>url.searchParams.delete(key));url.searchParams.sort();const key=url.pathname.replace(/\/+$/,'')+'?'+url.searchParams+url.hash;if(seenReports.has(key))return false;seenReports.add(key);return true;})})).filter(group=>group.cards.length);
 if(administrator&&onGeneral){
   const header=document.querySelector('header.top');
   if(header){header.querySelector('strong').textContent='BELM · GENERAL REPORT';header.querySelectorAll('a').forEach(a=>a.remove());const tabs=document.createElement('nav');tabs.className='general-centre-tabs';tabs.setAttribute('aria-label','General Report sections');tabs.innerHTML=['reports','analysis'].map(section=>'<a href="/reports-manager/?module=reports&section='+section+'"'+(section===(analysisCentre?'analysis':'reports')?' aria-current="page"':'')+'>'+ (section==='reports'?'Reports':'Analysis')+'</a>').join('');header.insertBefore(tabs,document.getElementById('refresh'));}
 }
 groups=groups.map(group=>({...group,title:group.title==='Store & Tools Reports'?'Store Reports':group.title==='Bank Control Reports'?'Bank Reports':group.title==='Registration & Sales Reports'?'Registration & Sales Reports':group.title}));
 // General Report opens a department page rather than expanding every department inline.
 const categoryParam=new URLSearchParams(location.search).get('category');
 let departmentPage=false,departmentMenu=false,departmentTitle='';
 if(administrator&&onGeneral&&!analysisCentre){
   const catalog=[
     ['customer','Customer Report',[]],['technician','Technician Report',[]],
     ['operator','Operator Report',[]],['procurement','Procurement Report',[]],
     ['store','Store Report',[]],['finance','Finance Report',[]],
     ['registration','Registration & Sales',[]],['bank','Bank Account Management',[]],
     ['employee','Employee Records',[]],['saved','Saved Reports',[]]
   ];
   const byKey=Object.fromEntries(catalog.map(entry=>[entry[0],entry]));
   groups.forEach(group=>{
     const title=group.title.toLowerCase();
     const key=/technician|technical/.test(title)?'technician':/operator/.test(title)?'operator':/procurement/.test(title)?'procurement':/store/.test(title)?'store':/finance/.test(title)?'finance':/registration/.test(title)?'registration':/bank/.test(title)?'bank':/people|employee/.test(title)?'employee':'customer';
     byKey[key][2].push(group);
   });
   byKey.saved[2]=[section('Saved Reports','Original saved department files.',[])];
   const categoryHref=key=>'/reports-manager/?module=reports&section=reports&category='+key;
   if(categoryParam&&byKey[categoryParam]&&byKey[categoryParam][2].length){
     departmentPage=true;departmentTitle=byKey[categoryParam][1];groups=byKey[categoryParam][2];
     groups.forEach(group=>group.cards=group.cards.map(card=>{const url=new URL(card.href,location.origin);url.searchParams.set('returnTo',categoryHref(categoryParam));return {...card,href:url.pathname+url.search+url.hash};}));
     const back=document.createElement('a');back.href='/reports-manager/?module=reports&section=reports';back.className='department-back';back.textContent='← General Report';document.querySelector('header.top').prepend(back);
   }else{
     departmentMenu=true;
     groups=[section('Report Departments','Select a department to open its report page.',catalog.filter(entry=>entry[2].length).map(([key,title,sections])=>({tag:'REPORTS',title,desc:key==='saved'?'Report files you saved':(n=>n+(n===1?' report':' reports'))(sections.reduce((count,group)=>count+group.cards.length,0)),href:categoryHref(key)})))];
     document.getElementById('content').classList.add('department-menu');
   }
 }
 const kind=analysisCentre?'Analysis':'Reports';
 document.getElementById('title').textContent=departmentPage?departmentTitle:administrator?'General Report — '+kind:'My '+kind;
 document.getElementById('scope').textContent=(isCustomer?'CUSTOMER · ':'BELM · ')+(labels[role]||role.replaceAll('_',' '));
 document.getElementById('subtitle').textContent=administrator?(analysisCentre?'Department indicators, comparisons and trends.':'Reports from all departments, read directly from the original saved records.') : analysisCentre?'Summary indicators, comparisons and trends. Open Reports for individual records.':'Individual records and document histories. Open Analysis for indicators and trends.';
 document.getElementById('content').innerHTML=groups.length?groups.map(g=>`<section class="section"><h2>${esc(g.title)}</h2><p>${esc(g.note||'')}</p><div class="grid">${g.cards.map(x=>`<a class="card" href="${esc(x.href)}"><span class="tag">${esc(x.tag)}</span><h3>${esc(x.title)}</h3><p>${esc(x.desc)}</p><strong>Open ${analysisCentre?'analysis':'reports'} →</strong></a>`).join('')}</div></section>`).join(''):`<div class="notice">No ${kind.toLowerCase()} is assigned to this role.</div>`;
 if(!preview&&!analysisCentre&&((!departmentPage&&!departmentMenu)||(departmentPage&&categoryParam==='saved'))){
   const section=document.createElement('section');section.className='section';section.innerHTML='<h2>Saved Reports — '+(administrator?'All Roles':'My Role')+'</h2><p>'+(administrator?'Original reports saved by departments appear here automatically.':'Original reports saved by your role appear here automatically.')+' Refresh to load the latest records.</p><div id="savedRoleReports" class="notice" aria-live="polite">Loading saved reports…</div><button id="savedReportsMore" type="button" hidden>Load more</button>';document.getElementById('content').appendChild(section);
   let offset=0;const box=document.getElementById('savedRoleReports'),more=document.getElementById('savedReportsMore');
   async function loadSaved(){more.disabled=true;try{const response=await fetch('/api/saved-reports.php?action=list&limit=100&offset='+offset,{cache:'no-store',headers:{Authorization:'Bearer '+token}});const result=await response.json();if(!response.ok)throw Error(result.error||'Could not load saved reports.');const reports=result.reports||[];if(offset===0)box.textContent='';if(!reports.length&&offset===0)box.textContent='No saved reports yet. Department record reports remain available above.';reports.forEach(report=>{const row=document.createElement('article');row.className='saved-role-report';row.innerHTML='<div><b>'+esc(report.title)+'</b><p>'+esc(report.role)+' · '+esc(report.format)+' · '+esc(report.createdAt)+'</p></div><button type="button">Download '+esc(String(report.format||'').toUpperCase())+'</button>';row.querySelector('button').onclick=async event=>{const button=event.currentTarget;button.disabled=true;try{const response=await fetch('/api/saved-reports.php?action=download&id='+encodeURIComponent(report.id),{headers:{Authorization:'Bearer '+token}});if(!response.ok)throw Error('Report download failed.');const blob=await response.blob(),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=String(report.title||'BELM-Report').replace(/[^a-z0-9_-]/gi,'-')+'.'+(report.format==='pdf'?'pdf':'csv');a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(error){button.textContent=error.message;}finally{button.disabled=false;}};box.appendChild(row);});offset+=reports.length;more.hidden=reports.length<100;}catch(error){if(offset===0)box.textContent=error.message;else more.textContent='Retry loading more';}finally{more.disabled=false;}}
   more.onclick=loadSaved;loadSaved();
 }
 document.getElementById('refresh').onclick=()=>location.reload();
})();
