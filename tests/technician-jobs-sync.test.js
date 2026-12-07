const fs=require('fs');const assert=require('assert');
const src=fs.readFileSync('backend/api/breakdown_workflow.php','utf8').replace(/\s+/g,' ');
const a=src.indexOf("$action === 'technician-jobs'");const body=src.slice(a,a+9000);
assert(body.includes('technician_id IS NULL AND LOWER(TRIM(COALESCE(technician_name'),'name-only Job Cards must be healed for the matching Technician');
assert(body.includes("$shapedRow[$snakeKey]=$shapedRow[$camelKey]"),'technician-jobs must send snake_case aliases next to camelCase');
console.log('PASS: technician Job Card name-match healing and snake_case aliases');
