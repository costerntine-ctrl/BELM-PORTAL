const fs=require('fs'),assert=require('assert');
const s=fs.readFileSync('frontend/technical-report-centre/app.js','utf8');
assert(/actor\.type==='operator'/.test(s)&&/closest\('label'\)\.style\.display='none'/.test(s),'operator does not pick customer');
for(const k of ['view','pdf','csv','print'])assert(s.includes('data-rr="'+k+'"'),'button '+k);
console.log('operator report history tests passed');
