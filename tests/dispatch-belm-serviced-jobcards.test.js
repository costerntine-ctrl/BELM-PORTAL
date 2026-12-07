const fs=require('fs');const assert=require('assert');
const src=fs.readFileSync('backend/api/engineering.php','utf8').replace(/\s+/g,' ');
assert(!src.includes("bc.source_type='SERVICE_REQUEST'\";"),'dispatch lookup must not be SERVICE_REQUEST-only');
assert(src.includes("if(!empty($job['is_machinery_admin']) && strtoupper((string)$job['source_type'])!=='SERVICE_REQUEST') throw"),'only customer-owned internal Job Cards are blocked from BELM dispatch');
console.log('PASS: BELM dispatch accepts Job Cards of BELM-serviced customers');
const schema=fs.readFileSync('backend/schema.sql','utf8');
assert(schema.includes("migration_v952_all_customers_belm_service")&&schema.includes("UPDATE customers SET is_machinery_admin = 0"),'one-time BELM-service alignment must exist and be guarded by a marker');
console.log('PASS: one-time all-customers BELM Service alignment is marker-guarded');
