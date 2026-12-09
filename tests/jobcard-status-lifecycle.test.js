const fs=require('fs'),assert=require('assert');
const h=fs.readFileSync('frontend/belm-workshop/job-card-status/index.html','utf8');
assert(/Awaiting Assignment/.test(h)&&/Not assigned yet/.test(h),'unassigned job cards are not shown as Received');
assert(/<th>Progress<\/th>/.test(h)&&/progressBar\(c\)/.test(h),'progress column');
console.log('job card lifecycle tests passed');
