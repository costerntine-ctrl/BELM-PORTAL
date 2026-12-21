const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),cp=require('node:child_process');
const api=fs.readFileSync('backend/api/checklist_reports.php','utf8');
const ui=fs.readFileSync('frontend/concept-dashboards/08-daily-checklist/assets/js/belm-daily-checklist-technician-v821.js','utf8');
test('V1086 next service is written once and rolls forward when a service is recorded',()=>{
  assert.match(ui,/id="nextServiceHours"/);assert.match(ui,/id="nextServiceType"/);assert.match(ui,/nextServiceDueHours:service\.due/);
  assert.match(api,/next_service_due_hours = \?, next_service_type_hours = \?/);assert.match(api,/belm_advance_planned_service/);
  const h=fs.readFileSync('backend/config/helpers.php','utf8'),code=h.slice(h.indexOf('function belm_next_service_type_after'));
  const php=`<?php class S{public $q;function __construct($q){$this->q=$q;}function execute($a){if(str_starts_with($this->q,'UPDATE')){$GLOBALS['m']=['next_service_due_hours'=>$a[0],'next_service_type_hours'=>$a[1]];}}function fetch(){return $GLOBALS['m'];}}
  class D{function prepare($q){return new S($q);}} function db(){return new D;}
  ${code}
  $o=[];foreach([[5500,500,5480],[5500,500,5510],[5500,500,5300],[5750,250,5755],[5500,500,5800],[5312,500,5312]] as $c){$m=['next_service_due_hours'=>$c[0],'next_service_type_hours'=>$c[1]];belm_advance_planned_service('m',$c[2]);belm_advance_planned_service('m',$c[2]);$o[]=array_values($m);}echo json_encode($o);`;
  const p=cp.spawnSync(process.env.BELM_TEST_PHP||'php',['-n'],{input:php,encoding:'utf8'});
  assert.deepEqual(JSON.parse(p.stdout),[[5750,250],[5750,250],[5500,500],[6000,2000],[6000,2000],[5562,250]]);
});
