<?php
require_once __DIR__.'/../config/helpers.php';
require_once __DIR__.'/checklist_reports_helpers.php';
if ($_SERVER['REQUEST_METHOD'] !== 'GET') json_error('Method not allowed',405);
$p=current_token_payload(); if (!$p) json_error('Not authenticated',401);
$cid='';$uid='';$tech=false;$belm=false;$where=['m.deleted_at IS NULL','c.deleted_at IS NULL','c.is_active=1'];$params=[];
if ($p['type']==='staff') {
 $u=require_auth();$role=strtolower(trim($u['roleName']));$uid=(string)$u['id'];
 if(!in_array($role,['super admin','general manager','workshop manager','engineer','technician'],true)) json_error('Not allowed',403);
 $tech=$role==='technician';$belm=empty($u['isCustomerManaged']);
 if($tech||!$belm){$cid=(string)($u['assignedCustomerId']??'');if(!$cid)json_out(['alerts'=>[]]);}
} elseif($p['type']==='customer') {
 $u=require_customer_auth();$cid=(string)$u['id'];$uid=(string)($u['actorId']??$u['id']);$role=strtolower((string)($u['customerRole']??'owner'));
 if(!in_array($role,['owner','admin','customer_admin','general_manager','workshop_manager','technician'],true))json_error('Not allowed',403);
 if(($u['actorType']??'')!=='owner'&&is_array($u['permissions']??null)&&!array_intersect($u['permissions'],['*','operator-reports','workflow','checklists']))json_error('Not allowed',403);
 $tech=$role==='technician';
} else json_error('Not allowed',403);
if($cid!==''){$where[]='m.customer_id=?';$params[]=$cid;}
if($tech){$where[]="(EXISTS (SELECT 1 FROM machine_technician_assignments a WHERE a.machine_id=m.id AND a.technician_id=? AND a.ended_at IS NULL) OR EXISTS (SELECT 1 FROM digital_job_cards j WHERE j.machine_id=m.id AND j.technician_id=? AND j.status NOT IN ('COMPLETED','CANCELLED')))";$params[]=$uid;$params[]=$uid;}
$s=db()->prepare('SELECT m.id,m.customer_id,m.brand,m.model,m.fleet_number,c.name AS customer FROM machines m JOIN customers c ON c.id=m.customer_id WHERE '.implode(' AND ',$where));$s->execute($params);$machines=$s->fetchAll();$out=[];
foreach($machines as $m){
 $id=(string)$m['id'];if($belm&&!belm_customer_privacy_allows($m['customer_id'],'maintenanceRecords',$id))continue;
 $label=trim(($m['brand']??'').' '.($m['model']??'').' '.($m['fleet_number']??''));
 $add=function($key,$title,$detail,$priority,$state,$url=null)use(&$out,$m,$label){$out[]=['id'=>$key,'title'=>$title,'detail'=>$detail,'priority'=>$priority,'state'=>$state,'machine'=>$label,'customer'=>$m['customer'],'url'=>$url];};
 $s=db()->prepare("SELECT id,message,status FROM operator_reports WHERE machine_id=? AND customer_id=? AND report_type='PROBLEM' AND status='OPEN'".($belm?' AND notify_belm=1':'').' ORDER BY created_at DESC LIMIT 100');$s->execute([$id,$m['customer_id']]);
 foreach($s->fetchAll() as $r){$critical=preg_match('/DO NOT OPERATE|Brakes: CRITICAL/i',$r['message']);$add('operator:'.$r['id'],$critical?'DO NOT OPERATE':'Operator fault / checklist warning',$r['message'],$critical?'critical':'warning','Pending','/technical-report-centre/?type=operator-fault');}
 $s=db()->prepare("SELECT id,description,status,job_card_id FROM machine_malfunction_reports WHERE machine_id=? AND customer_id=? AND status IN ('OPEN','JOB_CARD_CREATED') ORDER BY created_at DESC LIMIT 100");$s->execute([$id,$m['customer_id']]);
 foreach($s->fetchAll() as $r){$critical=stripos($r['description'],'DO NOT OPERATE')!==false;$add('fault:'.$r['id'],$critical?'DO NOT OPERATE':'Machine breakdown',$r['description'],$critical?'critical':'warning',$r['status']==='JOB_CARD_CREATED'?'Action taken':'Pending', '/malfunction-reports/?view=job&actor='.($belm?'admin':'customer').'&report='.rawurlencode($r['id']));}
 $s=db()->prepare('SELECT id,overall_status,filled_by FROM checklist_reports WHERE machine_id=? ORDER BY created_at DESC LIMIT 1');$s->execute([$id]);$r=$s->fetch();if($r&&in_array($r['overall_status'],['RED','YELLOW'],true)){$red=$r['overall_status']==='RED';$add('checklist:'.$r['id'],$red?'DO NOT OPERATE — checklist':'Checklist warning','Latest checklist by '.$r['filled_by'].'. Confirm safety through the existing workflow.',$red?'critical':'warning','Review required');}
 $service=compute_service_status_helper($id);if(in_array($service['level'],['YELLOW','RED'],true)){$add('service:'.$id.':'.$service['dueHour'].':'.$service['serviceState'],$service['serviceState']==='OVERDUE'?'Service overdue':($service['serviceState']==='DUE_NOW'?'Service due':'Service approaching'),$service['statusText'],$service['level']==='RED'?'critical':'warning','Pending');}
 $s=db()->prepare("SELECT id,job_card_no,title,status FROM digital_job_cards WHERE machine_id=? AND customer_id=? AND status NOT IN ('COMPLETED','CANCELLED')".($tech?' AND technician_id=?':'').' ORDER BY created_at DESC LIMIT 100');$s->execute($tech?[$id,$m['customer_id'],$uid]:[$id,$m['customer_id']]);foreach($s->fetchAll() as $r){$add('job:'.$r['id'].':'.$r['status'],'Job Card '.$r['job_card_no'],$r['title'],'normal',$r['status'],$tech?'/technician-job-cards/':null);}
}
json_out(['alerts'=>$out]);
