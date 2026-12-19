<?php
require_once __DIR__.'/../config/helpers.php';
require_once __DIR__.'/checklist_reports_helpers.php';
if ($_SERVER['REQUEST_METHOD'] !== 'GET') json_error('Method not allowed',405);
$p=current_token_payload(); if (!$p) json_error('Not authenticated',401);
$cid='';$uid='';$tech=false;$belm=false;$canAssign=false;$canJob=false;$operator=false;$where=['m.deleted_at IS NULL','c.deleted_at IS NULL','c.is_active=1'];$params=[];
if ($p['type']==='staff') {
 $u=require_auth();$role=strtolower(trim($u['roleName']));$uid=(string)$u['id'];
 if(!in_array($role,['super admin','general manager','workshop manager','engineer','technician','machine operator','operator'],true)) json_error('Not allowed',403);
 $tech=$role==='technician';$operator=in_array($role,['machine operator','operator'],true);$belm=empty($u['isCustomerManaged']);$canAssign=in_array($role,['super admin','general manager','workshop manager','engineer'],true)&&$belm;$canJob=in_array($role,['super admin','workshop manager','engineer'],true)&&$belm;
 if($tech||$operator||!$belm){$cid=(string)($u['assignedCustomerId']??'');if(!$cid)json_out(['alerts'=>[]]);}
} elseif($p['type']==='customer') {
 $u=require_customer_auth();$cid=(string)$u['id'];$uid=(string)($u['actorId']??$u['id']);$role=strtolower((string)($u['customerRole']??'owner'));
 if(!in_array($role,['owner','admin','customer_admin','general_manager','workshop_manager','technician','operator'],true))json_error('Not allowed',403);
 if(($u['actorType']??'')!=='owner'&&is_array($u['permissions']??null)&&!array_intersect($u['permissions'],['*','operator-reports','workflow','checklists']))json_error('Not allowed',403);
 $tech=$role==='technician';$operator=$role==='operator';$canAssign=in_array($role,['owner','admin','customer_admin','general_manager','workshop_manager'],true);$canJob=in_array($role,['owner','admin','workshop_manager'],true);
} elseif($p['type']==='operator') {
 // V980: a Machine Operator may SEE the alerts of his own machine (information only) - never act on them.
 $q=db()->prepare('SELECT o.customer_id,o.machine_id FROM machine_operators o JOIN machines m ON m.id=o.machine_id JOIN customers c ON c.id=o.customer_id WHERE o.id=? AND m.id=? AND m.deleted_at IS NULL AND c.deleted_at IS NULL AND c.is_active=1');
 $q->execute([(string)($p['id']??''),(string)($p['machineId']??'')]);$op=$q->fetch();
 if(!$op) json_error('This Operator session is no longer active.',401);
 $operator=true;$cid=(string)$op['customer_id'];$where[]='m.id=?';$params[]=(string)$op['machine_id'];
} else json_error('Not allowed',403);
if($cid!==''){$where[]='m.customer_id=?';$params[]=$cid;}
if($tech){$where[]="(EXISTS (SELECT 1 FROM machine_technician_assignments a WHERE a.machine_id=m.id AND a.technician_id=? AND a.ended_at IS NULL) OR EXISTS (SELECT 1 FROM digital_job_cards j WHERE j.machine_id=m.id AND j.technician_id=? AND j.status NOT IN ('COMPLETED','CANCELLED')))";$params[]=$uid;$params[]=$uid;}
$s=db()->prepare('SELECT m.id,m.customer_id,m.brand,m.model,m.fleet_number,c.name AS customer FROM machines m JOIN customers c ON c.id=m.customer_id WHERE '.implode(' AND ',$where));$s->execute($params);$machines=$s->fetchAll();$out=[];
foreach($machines as $m){
 $id=(string)$m['id'];if($belm&&!belm_customer_privacy_allows($m['customer_id'],'maintenanceRecords',$id))continue;
 $label=trim(($m['brand']??'').' '.($m['model']??'').' '.($m['fleet_number']??''));
 // V978: who is handling this machine right now (latest open Job Card), used to show the work stage on every alert.
 $sj=db()->prepare("SELECT id,job_card_no,status,technician_id,technician_name FROM digital_job_cards WHERE machine_id=? AND customer_id=? AND status NOT IN ('COMPLETED','CANCELLED') ORDER BY created_at DESC LIMIT 1");$sj->execute([$id,$m['customer_id']]);$aj=$sj->fetch()?:null;
 $ajReport=null;if($aj){$sr=db()->prepare('SELECT id FROM machine_malfunction_reports WHERE job_card_id=? LIMIT 1');$sr->execute([$aj['id']]);$ajReport=$sr->fetchColumn()?:null;}
 $workStage=function(?array $j){ if(!$j) return ['NEW','Unassigned',null,null]; $name=trim((string)($j['technician_name']??'')); $busy=in_array(strtoupper((string)$j['status']),['IN_PROGRESS','TESTING','WAITING_FOR_SPARE','WAITING_FOR_PARTS','WAITING_SPARE','WAITING'],true);
   if(!$name&&empty($j['technician_id'])) return ['JOB_CARD','Job Card opened - no technician',null,$j['job_card_no']]; return [$busy?'IN_PROGRESS':'ASSIGNED',($busy?'In progress: ':'Assigned: ').($name?:'technician'),$name,$j['job_card_no']]; };
 $add=function($key,$title,$detail,$priority,$state,$url=null,$created=null,$fault=null)use(&$out,$m,$label,$aj,$ajReport,$workStage,$canAssign,$canJob,$belm,$id,$operator){
  // A malfunction alert follows its own linked job, even when a newer job exists on the machine.
  $linkedJob = $fault === null ? $aj : ($fault['linked_id'] ? [
   'id'=>$fault['linked_id'], 'job_card_no'=>$fault['linked_no'], 'status'=>$fault['linked_status'],
   'technician_id'=>$fault['linked_technician_id'], 'technician_name'=>$fault['linked_technician_name'],
  ] : null);
  $linkedReport = $fault === null ? $ajReport : $fault['id'];
  [$stage,$stageText,$assignee,$jobNo]=$workStage($linkedJob);
  $ageMin=null;if($created){$t=strtotime((string)$created);if($t)$ageMin=max(0,(int)floor((time()-$t)/60));}
  $unassigned=in_array($stage,['NEW','JOB_CARD'],true);
  $limit=$priority==='critical'?120:($priority==='warning'?1440:null); // critical > 2 h, warning > 24 h without a technician = overdue
  $overdue=$unassigned&&$limit!==null&&$ageMin!==null&&$ageMin>$limit&&$priority!=='normal';
  $q=http_build_query(['machine'=>$id,'customer'=>$m['customer_id'],'custName'=>$m['customer'],'label'=>$label,'fleet'=>(string)($m['fleet_number']??''),'title'=>$title]);
  $act=[];$mf=$belm?'admin':'customer';
  // Create a Job Card straight from the alert (same page BELM and customer Workshop Managers / Admins already use),
  // or open the Job Card that is already handling this machine.
  if($canJob&&$priority!=='normal'){
   if($linkedJob){
    if($linkedReport){
     $jobUrl='/malfunction-reports/?'.http_build_query(['view'=>'job','actor'=>$mf,'report'=>$linkedReport]);
    }else{
     $workspace=$belm?'/concept-dashboards/11-workshop-manager/job-cards.html':'/customer-workshop-manager/job-cards.html';
     $jobUrl=$workspace.'?'.http_build_query(['jcSection'=>'detail','jobId'=>$linkedJob['id']]);
    }
    $act[]=['label'=>'Open Job Card','url'=>$jobUrl,'kind'=>'job'];
   }elseif($fault===null||$fault['status']==='OPEN'){
    $create=['view'=>'create','actor'=>$mf,'machine'=>$id,'desc'=>mb_substr($title.': '.$detail,0,300)];
    if($fault!==null)$create['report']=$fault['id'];
    $act[]=['label'=>'Create Job Card','url'=>'/malfunction-reports/?'.http_build_query($create),'kind'=>'job'];
   }
  }
  if($canAssign&&$unassigned&&$priority!=='normal')$act[]=['label'=>'Plan in schedule','url'=>$belm?('/workshop-schedule/?'.$q):'/customer-workshop-manager/#workshop-schedule','kind'=>'assign'];
  $act[]=['label'=>'Open machine','url'=>$belm?('/machine-profile/?machine='.rawurlencode($id)):'/portal/dashboard?view=machines','kind'=>'machine'];
  if($operator){$act=[];$url=null;} // information only
  $out[]=['id'=>$key,'title'=>$title,'detail'=>$detail,'priority'=>$priority,'state'=>$state,'machine'=>$label,'customer'=>$m['customer'],'url'=>$url,
   'machineId'=>$id,'createdAt'=>$created?date('c',strtotime((string)$created)):null,'ageMinutes'=>$ageMin,'stage'=>$priority==='normal'?'IN_PROGRESS':$stage,'stageText'=>$priority==='normal'?null:$stageText,'assignee'=>$assignee,'jobCardNo'=>$jobNo,'unassigned'=>$unassigned&&$priority!=='normal','overdue'=>$overdue,'actions'=>$act];};
 $s=db()->prepare("SELECT id,message,status,created_at FROM operator_reports WHERE machine_id=? AND customer_id=? AND report_type='PROBLEM' AND status='OPEN'".($belm?' AND notify_belm=1':'').' ORDER BY created_at DESC LIMIT 100');$s->execute([$id,$m['customer_id']]);
 foreach($s->fetchAll() as $r){$critical=preg_match('/DO NOT OPERATE|Brakes: CRITICAL/i',$r['message']);$add('operator:'.$r['id'],$critical?'DO NOT OPERATE':'Operator fault / checklist warning',$r['message'],$critical?'critical':'warning','Pending','/technical-report-centre/?type=operator-fault',$r['created_at']);}
 $s=db()->prepare("SELECT r.id,r.description,r.status,r.created_at,
   j.id AS linked_id,j.job_card_no AS linked_no,j.status AS linked_status,
   j.technician_id AS linked_technician_id,j.technician_name AS linked_technician_name
  FROM machine_malfunction_reports r
  LEFT JOIN digital_job_cards j ON j.id=r.job_card_id AND j.machine_id=r.machine_id AND j.customer_id=r.customer_id
  WHERE r.machine_id=? AND r.customer_id=? AND r.status IN ('OPEN','JOB_CARD_CREATED')
    AND (j.id IS NULL OR j.status NOT IN ('COMPLETED','CANCELLED'))
  ORDER BY r.created_at DESC LIMIT 100");
 $s->execute([$id,$m['customer_id']]);
 foreach($s->fetchAll() as $r){
  $critical=stripos($r['description'],'DO NOT OPERATE')!==false;
  $add('fault:'.$r['id'],$critical?'DO NOT OPERATE':'Machine breakdown',$r['description'],$critical?'critical':'warning',
    $r['status']==='JOB_CARD_CREATED'?'Action taken':'Pending',
    '/malfunction-reports/?view=job&actor='.($belm?'admin':'customer').'&report='.rawurlencode($r['id']),$r['created_at'],$r);
 }
 $s=db()->prepare('SELECT id,overall_status,filled_by,created_at FROM checklist_reports WHERE machine_id=? ORDER BY created_at DESC LIMIT 1');$s->execute([$id]);$r=$s->fetch();if($r&&in_array($r['overall_status'],['RED','YELLOW'],true)){$red=$r['overall_status']==='RED';$add('checklist:'.$r['id'],$red?'DO NOT OPERATE — checklist':'Checklist warning','Latest checklist by '.$r['filled_by'].'. Confirm safety through the existing workflow.',$red?'critical':'warning','Review required',null,$r['created_at']);}
 $service=compute_service_status_helper($id);if(in_array($service['level'],['YELLOW','RED'],true)){$add('service:'.$id.':'.$service['dueHour'].':'.$service['serviceState'],$service['serviceState']==='OVERDUE'?'Service overdue':($service['serviceState']==='DUE_NOW'?'Service due':'Service approaching'),$service['statusText'],$service['level']==='RED'?'critical':'warning','Pending');}
 $s=db()->prepare("SELECT id,job_card_no,title,status FROM digital_job_cards WHERE machine_id=? AND customer_id=? AND status NOT IN ('COMPLETED','CANCELLED')".($tech?' AND technician_id=?':'').' ORDER BY created_at DESC LIMIT 100');$s->execute($tech?[$id,$m['customer_id'],$uid]:[$id,$m['customer_id']]);foreach($s->fetchAll() as $r){$add('job:'.$r['id'].':'.$r['status'],'Job Card '.$r['job_card_no'],$r['title'],'normal',$r['status'],$tech?'/technician-job-cards/':null);}
}
json_out(['viewer'=>['readOnly'=>!$canAssign&&!$canJob,'canCreateJob'=>$canJob,'role'=>$role?:'operator'],'alerts'=>$out,'summary'=>['unassigned'=>count(array_filter($out,fn($x)=>!empty($x['unassigned']))),'overdue'=>count(array_filter($out,fn($x)=>!empty($x['overdue']))),'total'=>count($out)]]);
