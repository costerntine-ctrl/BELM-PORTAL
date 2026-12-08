<?php
require_once __DIR__.'/../config/helpers.php';
if ($_SERVER['REQUEST_METHOD'] !== 'GET') json_error('Method not allowed',405);
$p=current_token_payload(); if (!$p) json_error('Not authenticated',401);
$kind=$_GET['type']??'daily'; if (!in_array($kind,['daily','checklist','fuel','fault'],true)) json_error('Invalid report type',422);
$role=''; $cid=''; $uid=''; $machine=''; $belm=false; $own=false; $tech=false;
if ($p['type']==='staff') {
 $u=require_auth(); $role=strtolower(trim($u['roleName'])); $uid=(string)$u['id'];
 if (!in_array($role,['super admin','general manager','workshop manager','engineer','technician','machine operator','operator'],true)) json_error('Not allowed',403);
 $tech=$role==='technician'; $own=in_array($role,['machine operator','operator'],true); $belm=empty($u['isCustomerManaged']);
 if ($tech||$own||!$belm) $cid=(string)($u['assignedCustomerId']??'');
 if (!$belm&&!$cid) json_error('No assigned customer',403);
} elseif ($p['type']==='customer') {
 $u=require_customer_auth(); $cid=(string)$u['id']; $uid=(string)($u['actorId']??$u['id']); $role=strtolower((string)($u['customerRole']??'owner'));
 if (!in_array($role,['owner','admin','customer_admin','general_manager','workshop_manager','technician','operator'],true)) json_error('Not allowed',403);
 $tech=$role==='technician'; $own=$role==='operator';
 if (($u['actorType']??'')!=='owner'&&is_array($u['permissions']??null)&&!array_intersect($u['permissions'],['*','operator-reports','fuel-usage','workflow'])) json_error('Report access not granted',403);
} elseif ($p['type']==='operator') {
 $s=db()->prepare('SELECT id,customer_id,machine_id FROM machine_operators WHERE id=?');$s->execute([$p['id']??'']);$u=$s->fetch();if(!$u)json_error('Operator unavailable',401);
 $cid=$u['customer_id'];$machine=$u['machine_id'];$uid=$u['id'];$role='operator';$own=true;
} else json_error('Not allowed',403);
$where=['m.deleted_at IS NULL','c.deleted_at IS NULL','c.is_active=1'];$args=[];
if($cid!==''){$where[]='m.customer_id=?';$args[]=$cid;}if($machine!==''){$where[]='m.id=?';$args[]=$machine;}
if($tech){$where[]="(EXISTS (SELECT 1 FROM machine_technician_assignments a WHERE a.machine_id=m.id AND a.technician_id=? AND a.ended_at IS NULL) OR EXISTS (SELECT 1 FROM digital_job_cards j WHERE j.machine_id=m.id AND j.technician_id=? AND j.status NOT IN ('COMPLETED','CANCELLED')))";$args[]=$uid;$args[]=$uid;}
$base="m.id AS machine_id,c.id AS customer_id,c.name AS customer,TRIM(COALESCE(m.brand,'')||' '||COALESCE(m.model,'')) AS machine,m.fleet_number";
$queries=[];
if($kind==='daily'||$kind==='checklist'||$kind==='fault'){
 $condition=$kind==='daily'?"r.report_type IN ('DAILY','HANDOVER')":($kind==='checklist'?"r.message LIKE 'OPERATOR CHECK UP%'":"r.report_type='PROBLEM' AND r.message NOT LIKE 'OPERATOR CHECK UP%'");
 $queries[]=["SELECT $base,r.id,r.created_at AS report_date,r.operator_name AS author,r.status,r.message AS detail,'operator_report' AS source FROM operator_reports r JOIN machines m ON m.id=r.machine_id AND m.customer_id=r.customer_id JOIN customers c ON c.id=m.customer_id",$condition.($own?' AND r.operator_id=?':''),$own?[$uid]:[]];
}
if($kind==='daily')$queries[]=["SELECT $base,r.id,r.signed_in_at AS report_date,o.name AS author,r.status,('Hours received: '||COALESCE(CAST(r.start_hours AS TEXT),'Not recorded')||'; Hours after work: '||COALESCE(CAST(r.end_hours AS TEXT),'Not recorded')||CASE WHEN r.start_hours IS NOT NULL AND r.end_hours IS NOT NULL THEN '; Worked: '||CAST(r.end_hours-r.start_hours AS TEXT)||' h' ELSE '' END||'; Containers: '||r.container_count||'; Signed out: '||COALESCE(CAST(r.signed_out_at AS TEXT),'Not recorded')) AS detail,'shift' AS source FROM machine_operator_shifts r JOIN machine_operators o ON o.id=r.operator_id JOIN machines m ON m.id=r.machine_id AND m.customer_id=r.customer_id JOIN customers c ON c.id=m.customer_id",$own?'r.operator_id=?':'1=1',$own?[$uid]:[]];
if($kind==='fault')$queries[]=["SELECT $base,r.id,r.created_at AS report_date,r.reporter_name AS author,r.status,r.description AS detail,'malfunction' AS source FROM machine_malfunction_reports r JOIN machines m ON m.id=r.machine_id AND m.customer_id=r.customer_id JOIN customers c ON c.id=m.customer_id","LOWER(r.reporter_kind)='operator'".($own?' AND r.reporter_id=?':''),$own?[$uid]:[]];
// Legacy fuel records have no verified operator ID: never attribute by name.
if($kind==='fuel'&&!$own)$queries[]=["SELECT $base,r.id,r.date AS report_date,COALESCE(r.logged_by,'Not recorded') AS author,'RECORDED' AS status,(r.description||'; Quantity: '||COALESCE(CAST(r.quantity AS TEXT),'Unknown')||' '||COALESCE(r.unit,'')) AS detail,'fuel' AS source FROM usage_logs r JOIN machines m ON m.id=r.machine_id AND m.customer_id=r.customer_id JOIN customers c ON c.id=m.customer_id","UPPER(r.category)='FUEL'",[]];
$rows=[]; $truncated=false;
foreach($queries as [$sql,$condition,$extra]){ $s=db()->prepare($sql.' WHERE '.implode(' AND ',$where).' AND ('.$condition.') ORDER BY report_date DESC LIMIT 1001');$s->execute(array_merge($args,$extra));$found=$s->fetchAll();if(count($found)>1000){$truncated=true;array_pop($found);}foreach($found as $row){if($belm&&!belm_customer_privacy_allows($row['customer_id'],'maintenanceRecords',$row['machine_id']))continue;$rows[]=$row;}}
usort($rows,static fn($a,$b)=>strcmp((string)$b['report_date'],(string)$a['report_date']));
json_out(['rows'=>$rows,'truncated'=>$truncated,'unverifiedFuel'=>$kind==='fuel'&&$own,'canManage'=>in_array($role,['super admin','workshop manager','engineer','owner','admin','customer_admin','workshop_manager'],true),'customerScope'=>!$belm]);
