const fs=require('fs'),assert=require('assert');
const api=fs.readFileSync('backend/api/operator.php','utf8'),sql=fs.readFileSync('backend/schema.sql','utf8');
assert(/needsHours/.test(api)&&/start_hours/.test(api)&&/end_hours/.test(api),'api records both readings');
assert(/ADD COLUMN IF NOT EXISTS start_hours/.test(sql)&&/ADD COLUMN IF NOT EXISTS end_hours/.test(sql),'schema columns');
assert(/cannot be lower than the reading/.test(api),'end >= start');
const js=fs.readFileSync('frontend/operator/operator.js','utf8');
assert(/askHourMeter/.test(js)&&/hourMeter: Number\(endHours\)/.test(js),'operator UI asks both times');
assert(/id="endHours"/.test(fs.readFileSync('frontend/operator/index.html','utf8')),'sign-out field');
console.log('operator hour meter tests passed');
