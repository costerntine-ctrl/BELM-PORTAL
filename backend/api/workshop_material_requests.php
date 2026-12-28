<?php
require_once __DIR__ . '/../config/helpers.php';
require_once __DIR__ . '/table_pdf_helper.php';

$user = require_auth();
$pdo = db();

function wmr_allowed(array $user): bool {
    return belm_user_has_named_role($user, ['Super Admin','Engineer','Workshop Manager','Technician','Store Keeper','Storekeeper','Procurement','Finance','Accounts']);
}
function wmr_process(array $user): bool {
    return belm_user_has_named_role($user, ['Super Admin','Engineer','Workshop Manager','Store Keeper','Storekeeper','Procurement']);
}
function wmr_role(array $user): string { return trim((string)($user['roleName'] ?? $user['role'] ?? '')); }
function wmr_category(string $value): string {
    $value = strtoupper(trim($value));
    if (!in_array($value, ['OIL','FUEL','SPARE'], true)) json_error('Request type must be Oil, Fuel or Spare Part.', 422);
    return $value;
}
function wmr_no(): string { return 'WR-' . date('Ym') . '-' . strtoupper(substr(str_replace('-', '', uuid()), 0, 6)); }
function wmr_timeline(array $r): array {
    $st = (string)$r['status']; $t = [];
    $t[] = ['step'=>'Requested','at'=>$r['created_at'],'by'=>(string)$r['requested_by_name'],'note'=>(string)($r['purpose']??'')];
    if (!empty($r['submitted_at'])) $t[] = ['step'=>'Submitted to HOD','at'=>$r['submitted_at'],'by'=>(string)$r['requested_by_name'],'note'=>''];
    if (!empty($r['decided_at'])) $t[] = ['step'=>$st === 'REJECTED' && empty($r['acknowledged_at']) ? 'Denied by HOD' : 'Approved by HOD','at'=>$r['decided_at'],'by'=>(string)($r['decided_by_name']??''),'note'=>$st === 'REJECTED' ? (string)($r['status_note']??'') : ''];
    if (!empty($r['acknowledged_at'])) $t[] = ['step'=>'Store Keeper acknowledged','at'=>$r['acknowledged_at'],'by'=>(string)($r['acknowledged_by_name']??''),'note'=>''];
    if (!empty($r['fulfilled_at'])) $t[] = ['step'=>'Fulfilled / issued','at'=>$r['fulfilled_at'],'by'=>(string)($r['fulfilled_by_name']??''),'note'=>(string)($r['status_note']??'')];
    if ($st === 'REJECTED' && empty($r['decided_at'])) $t[] = ['step'=>'Rejected','at'=>$r['updated_at'],'by'=>'','note'=>(string)($r['status_note']??'')];
    if ($st === 'CANCELLED') $t[] = ['step'=>'Cancelled','at'=>$r['updated_at'],'by'=>'','note'=>(string)($r['status_note']??'')];
    return $t;
}
function wmr_view(array $r): array {
    return [
        'id'=>(string)$r['id'],'requestNo'=>(string)$r['request_no'],'category'=>(string)$r['category'],
        'itemName'=>(string)$r['item_name'],'partNumber'=>(string)($r['part_number']??''),'quantity'=>(float)$r['quantity'],
        'unit'=>(string)$r['unit'],'customerSite'=>(string)($r['customer_site']??''),'machineRef'=>(string)($r['machine_ref']??''),
        'purpose'=>(string)($r['purpose']??''),'status'=>(string)$r['status'],'requestedById'=>(string)($r['requested_by_id']??''),
        'requestedByName'=>(string)$r['requested_by_name'],'requestedByRole'=>(string)($r['requested_by_role']??''),
        'submittedAt'=>$r['submitted_at']??null,'acknowledgedAt'=>$r['acknowledged_at']??null,
        'acknowledgedByName'=>(string)($r['acknowledged_by_name']??''),'fulfilledAt'=>$r['fulfilled_at']??null,
        'fulfilledByName'=>(string)($r['fulfilled_by_name']??''),'statusNote'=>(string)($r['status_note']??''),
        'decidedAt'=>$r['decided_at']??null,'decidedByName'=>(string)($r['decided_by_name']??''),
        'timeline'=>wmr_timeline($r),
        'createdAt'=>$r['created_at'],'updatedAt'=>$r['updated_at']
    ];
}
function wmr_log(array $user,string $action,string $id,array $meta=[]): void {
    try {
        $uid=trim((string)($user['id']??'')); if($uid==='') return;
        db()->prepare('INSERT INTO activity_logs(id,user_id,action,entity,entity_id,metadata,created_at) VALUES(?,?,?,?,?,?::jsonb,NOW())')
            ->execute([uuid(),$uid,$action,'WORKSHOP_MATERIAL_REQUEST',$id,json_encode($meta,JSON_UNESCAPED_SLASHES|JSON_UNESCAPED_UNICODE)]);
    } catch(Throwable $e){ error_log('Workshop request audit: '.$e->getMessage()); }
}
function wmr_ensure(PDO $pdo): void {
    $pdo->exec("CREATE TABLE IF NOT EXISTS workshop_material_requests (
      id VARCHAR(36) PRIMARY KEY,
      request_no VARCHAR(50) NOT NULL UNIQUE,
      category VARCHAR(20) NOT NULL CHECK (category IN ('OIL','FUEL','SPARE')),
      item_name VARCHAR(255) NOT NULL,
      part_number VARCHAR(100), quantity NUMERIC(14,2) NOT NULL DEFAULT 1,
      unit VARCHAR(30) NOT NULL DEFAULT 'pcs', customer_site VARCHAR(255), machine_ref VARCHAR(255), purpose TEXT,
      status VARCHAR(20) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','SUBMITTED','ACKNOWLEDGED','FULFILLED','REJECTED','CANCELLED')),
      requested_by_id VARCHAR(36) NULL REFERENCES users(id), requested_by_name VARCHAR(255) NOT NULL, requested_by_role VARCHAR(100),
      submitted_at TIMESTAMPTZ, acknowledged_at TIMESTAMPTZ, acknowledged_by_name VARCHAR(255),
      fulfilled_at TIMESTAMPTZ, fulfilled_by_name VARCHAR(255), status_note TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )");
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_workshop_material_requests_status ON workshop_material_requests(status,updated_at DESC)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_workshop_material_requests_created ON workshop_material_requests(created_at DESC)');
    // V1009: HOD decision (Approved / Denied) before the Store Keeper acts.
    $pdo->exec('ALTER TABLE workshop_material_requests ADD COLUMN IF NOT EXISTS decided_at TIMESTAMPTZ');
    $pdo->exec('ALTER TABLE workshop_material_requests ADD COLUMN IF NOT EXISTS decided_by_name VARCHAR(255)');
    $def = (string)$pdo->query("SELECT COALESCE(string_agg(pg_get_constraintdef(oid),' '),'') FROM pg_constraint WHERE conrelid='workshop_material_requests'::regclass AND contype='c' AND pg_get_constraintdef(oid) ILIKE '%status%'")->fetchColumn();
    if ($def !== '' && stripos($def, 'APPROVED') === false) {
        $pdo->exec('ALTER TABLE workshop_material_requests DROP CONSTRAINT IF EXISTS workshop_material_requests_status_check');
        $pdo->exec("ALTER TABLE workshop_material_requests ADD CONSTRAINT workshop_material_requests_status_check CHECK (status IN ('DRAFT','SUBMITTED','APPROVED','ACKNOWLEDGED','FULFILLED','REJECTED','CANCELLED'))");
    }
}
function wmr_approver(array $user): bool { return belm_user_has_named_role($user, ['Super Admin','Workshop Manager']); }
// V1009: alert the people who follow this request (messages show in their notices).
function wmr_notify(array $user, array $r, array $roles, string $subject, string $message, string $priority = 'NORMAL'): void {
    foreach (array_unique($roles) as $to) {
        if ($to === '') continue;
        belm_role_communication_insert(null, 'BELM', 'wmr:' . (string)($user['id'] ?? 'system'), (string)($user['name'] ?? 'BELM User'),
            strtolower(str_replace(' ', '_', wmr_role($user))), 'BELM', $to, $subject, $message, $priority, 'MATERIAL_REQUEST', (string)$r['id'], null,
            '/workshop-requests/?view=' . rawurlencode((string)$r['id']));
    }
}
function wmr_requester_role(array $r): string {
    $k = strtolower(str_replace(' ', '_', trim((string)($r['requested_by_role'] ?? ''))));
    return in_array($k, ['technician','engineer','workshop_manager','store_keeper','storekeeper','procurement'], true) ? ($k === 'storekeeper' ? 'store_keeper' : $k) : 'technician';
}
function wmr_line(array $r): string {
    return $r['request_no'] . ' - ' . rtrim(rtrim(number_format((float)$r['quantity'], 2, '.', ''), '0'), '.') . ' ' . $r['unit'] . ' ' . $r['item_name']
        . (trim((string)($r['machine_ref'] ?? '')) !== '' ? ' (' . $r['machine_ref'] . ')' : '') . ' - requested by ' . $r['requested_by_name'];
}
if(!wmr_allowed($user)) json_error('Your role does not have access to Workshop Material Requests.',403);
wmr_ensure($pdo);
$method=strtoupper($_SERVER['REQUEST_METHOD']??'GET');
$action=strtolower(trim((string)($_GET['action']??'list')));
$id=trim((string)($_GET['id']??''));
$uid=trim((string)($user['id']??''));
$name=trim((string)($user['name']??''))?:'BELM User';
$role=wmr_role($user);

if($method==='GET' && $action==='customers'){
    $cs=$pdo->query("SELECT id,name FROM customers WHERE deleted_at IS NULL AND COALESCE(TRIM(name),'')<>'' ORDER BY name")->fetchAll()?:[];
    $ms=$pdo->query("SELECT id,customer_id,brand,model,fleet_number,reg_number,serial_number,machine_type FROM machines WHERE deleted_at IS NULL AND customer_id IN (SELECT id FROM customers WHERE deleted_at IS NULL) ORDER BY brand,model")->fetchAll()?:[];
    $byCustomer=[];
    foreach($ms as $m){
        $label=trim(implode(' ',array_filter([trim((string)($m['brand']??'')),trim((string)($m['model']??''))])));
        $ref=trim((string)($m['fleet_number']??''))?:trim((string)($m['reg_number']??''))?:trim((string)($m['serial_number']??''));
        if($label==='')$label=trim((string)($m['machine_type']??''))?:'Machine';
        $byCustomer[(string)$m['customer_id']][]=['id'=>(string)$m['id'],'label'=>$label.($ref!==''?' / '.$ref:'')];
    }
    $out=[];foreach($cs as $c)$out[]=['id'=>(string)$c['id'],'name'=>(string)$c['name'],'machines'=>$byCustomer[(string)$c['id']]??[]];
    json_out(['ok'=>true,'customers'=>$out,'defaultCustomerId'=>trim((string)($user['assignedCustomerId']??''))]);
}
if($method==='GET' && $action==='pending'){
    $new=(int)$pdo->query("SELECT COUNT(*) FROM workshop_material_requests WHERE status='SUBMITTED'")->fetchColumn();
    $pending=(int)$pdo->query("SELECT COUNT(*) FROM workshop_material_requests WHERE status IN ('SUBMITTED','APPROVED','ACKNOWLEDGED')")->fetchColumn();
    json_out(['ok'=>true,'blinkCount'=>$new,'pendingCount'=>$pending,'generatedAt'=>date(DATE_ATOM)]);
}
if($method==='GET' && $action==='pdf' && $id!==''){
    $s=$pdo->prepare('SELECT * FROM workshop_material_requests WHERE id=?');$s->execute([$id]);$r=$s->fetch();if(!$r)json_error('Request not found.',404);
    $summary=['Request No: '.$r['request_no'],'Date: '.display_date_billing((string)$r['created_at']),'Type: '.$r['category'],'Status: '.$r['status'],'Requested by: '.$r['requested_by_name']];
    $rows=[['Item',(string)$r['item_name']],['Part No.',(string)($r['part_number']?:'—')],['Quantity',rtrim(rtrim(number_format((float)$r['quantity'],2,'.',''),'0'),'.').' '.$r['unit']],['Customer / Site',(string)($r['customer_site']?:'—')],['Machine / Fleet',(string)($r['machine_ref']?:'—')],['Purpose',(string)($r['purpose']?:'—')],['Status Note',(string)($r['status_note']?:'—')]];
    output_table_pdf('BELM-'.$r['request_no'].'.pdf','WORKSHOP MATERIAL REQUEST',$summary,$rows);
}
if($method==='GET' && $action==='monthly-pdf'){
    $month=trim((string)($_GET['month']??date('Y-m')));if(!preg_match('/^\d{4}-\d{2}$/',$month))json_error('Invalid month.',422);
    $s=$pdo->prepare("SELECT * FROM workshop_material_requests WHERE TO_CHAR(created_at,'YYYY-MM')=? ORDER BY created_at");$s->execute([$month]);$items=$s->fetchAll()?:[];
    $rows=[];foreach($items as $r){$rows[]=[(string)$r['request_no'],display_date_billing((string)$r['created_at']),(string)$r['category'],(string)$r['item_name'],rtrim(rtrim(number_format((float)$r['quantity'],2,'.',''),'0'),'.').' '.$r['unit'],(string)($r['machine_ref']?:$r['customer_site']?:'—'),(string)$r['status'],(string)$r['requested_by_name']];}
    $pending=count(array_filter($items,fn($r)=>in_array($r['status'],['SUBMITTED','APPROVED','ACKNOWLEDGED'],true)));
    $done=count(array_filter($items,fn($r)=>$r['status']==='FULFILLED'));
    output_table_pdf('BELM-Workshop-Requests-'.$month.'.pdf','WORKSHOP MATERIAL REQUESTS - MONTHLY REPORT',['Month: '.$month,'Total: '.count($items),'Pending: '.$pending,'Fulfilled: '.$done],$rows);
}
if($method==='GET'){
    $where=['1=1'];$params=[];$month=trim((string)($_GET['month']??''));$status=strtoupper(trim((string)($_GET['status']??'')));$cat=strtoupper(trim((string)($_GET['category']??'')));
    if($month!==''){if(!preg_match('/^\d{4}-\d{2}$/',$month))json_error('Invalid month.',422);$where[]="TO_CHAR(created_at,'YYYY-MM')=?";$params[]=$month;}
    if($status!==''){$where[]='status=?';$params[]=$status;} if($cat!==''){$cat=wmr_category($cat);$where[]='category=?';$params[]=$cat;}
    $s=$pdo->prepare('SELECT * FROM workshop_material_requests WHERE '.implode(' AND ',$where).' ORDER BY created_at DESC LIMIT 500');$s->execute($params);
    $rows=array_map('wmr_view',$s->fetchAll()?:[]);
    $new=(int)$pdo->query("SELECT COUNT(*) FROM workshop_material_requests WHERE status='SUBMITTED'")->fetchColumn();
    $pending=(int)$pdo->query("SELECT COUNT(*) FROM workshop_material_requests WHERE status IN ('SUBMITTED','APPROVED','ACKNOWLEDGED')")->fetchColumn();
    json_out(['ok'=>true,'requests'=>$rows,'blinkCount'=>$new,'pendingCount'=>$pending,'canProcess'=>wmr_process($user),'canDecide'=>wmr_approver($user),'currentUserId'=>$uid,'currentUserName'=>$name,'currentUserRole'=>$role,'generatedAt'=>date(DATE_ATOM)]);
}
if($method==='POST' && $action==='save'){
    $b=body();$rid=trim((string)($b['id']??''));$cat=wmr_category((string)($b['category']??''));$item=trim((string)($b['itemName']??''));$part=trim((string)($b['partNumber']??''));$qty=(float)($b['quantity']??0);$unit=trim((string)($b['unit']??''));$site=trim((string)($b['customerSite']??''));$machine=trim((string)($b['machineRef']??''));$purpose=trim((string)($b['purpose']??''));
    if($item==='')json_error('Item / material name is required.',422);if($qty<=0)json_error('Quantity must be greater than zero.',422);if($unit==='')$unit=in_array($cat,['OIL','FUEL'],true)?'litres':'pcs';
    if($rid===''){
        $rid=uuid();$no=wmr_no();
        $pdo->prepare("INSERT INTO workshop_material_requests(id,request_no,category,item_name,part_number,quantity,unit,customer_site,machine_ref,purpose,status,requested_by_id,requested_by_name,requested_by_role,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,'DRAFT',?,?,?,NOW(),NOW())")
            ->execute([$rid,$no,$cat,$item,$part?:null,$qty,$unit,$site?:null,$machine?:null,$purpose?:null,$uid?:null,$name,$role]);
    }else{
        $s=$pdo->prepare('SELECT requested_by_id,status FROM workshop_material_requests WHERE id=?');$s->execute([$rid]);$old=$s->fetch();if(!$old)json_error('Request not found.',404);if($old['status']!=='DRAFT')json_error('Only Draft requests can be edited.',409);if(!wmr_process($user)&&$uid!==''&&(string)($old['requested_by_id']??'')!==$uid)json_error('You can edit only your own Draft request.',403);
        $pdo->prepare('UPDATE workshop_material_requests SET category=?,item_name=?,part_number=?,quantity=?,unit=?,customer_site=?,machine_ref=?,purpose=?,updated_at=NOW() WHERE id=?')->execute([$cat,$item,$part?:null,$qty,$unit,$site?:null,$machine?:null,$purpose?:null,$rid]);
    }
    wmr_log($user,'WORKSHOP_REQUEST_SAVED',$rid,['category'=>$cat,'item'=>$item]);$s=$pdo->prepare('SELECT * FROM workshop_material_requests WHERE id=?');$s->execute([$rid]);json_out(['ok'=>true,'request'=>wmr_view($s->fetch())]);
}
if($method==='POST' && $action==='submit'){
    $b=body();$rid=trim((string)($b['id']??''));if($rid==='')json_error('Save the request before submitting it.',422);$s=$pdo->prepare('SELECT * FROM workshop_material_requests WHERE id=?');$s->execute([$rid]);$r=$s->fetch();if(!$r)json_error('Request not found.',404);if($r['status']!=='DRAFT')json_error('This request has already been submitted.',409);if(!wmr_process($user)&&$uid!==''&&(string)($r['requested_by_id']??'')!==$uid)json_error('You can submit only your own Draft request.',403);
    $pdo->prepare("UPDATE workshop_material_requests SET status='SUBMITTED',submitted_at=NOW(),updated_at=NOW() WHERE id=?")->execute([$rid]);wmr_log($user,'WORKSHOP_REQUEST_SUBMITTED',$rid,['requestNo'=>$r['request_no']]);wmr_notify($user,$r,['workshop_manager'],'MATERIAL REQUEST - HOD APPROVAL NEEDED',wmr_line($r).'. Open Spare Requests > View to Approve or Deny.','ATTENTION');json_out(['ok'=>true,'id'=>$rid,'status'=>'SUBMITTED']);
}
if(in_array($method,['POST','PUT','PATCH'],true)&&$action==='decision'&&$id!==''){
    if(!wmr_approver($user))json_error('Only the HOD (Workshop Manager) can approve or deny a request.',403);
    $b=body();$next=strtoupper(trim((string)($b['status']??'')));$note=trim((string)($b['note']??''));if(!in_array($next,['APPROVED','REJECTED'],true))json_error('Choose Approved or Denied.',422);
    if($next==='REJECTED'&&$note==='')json_error('Write the reason for denying this request.',422);
    $s=$pdo->prepare('SELECT * FROM workshop_material_requests WHERE id=?');$s->execute([$id]);$r=$s->fetch();if(!$r)json_error('Request not found.',404);
    if($r['status']!=='SUBMITTED')json_error('Only a submitted request waiting for approval can be decided.',409);
    $pdo->prepare('UPDATE workshop_material_requests SET status=?,decided_at=NOW(),decided_by_name=?,status_note=?,updated_at=NOW() WHERE id=?')->execute([$next,$name,$note?:null,$id]);
    wmr_log($user,'WORKSHOP_REQUEST_'.$next,$id,['requestNo'=>$r['request_no'],'note'=>$note]);
    $ok=$next==='APPROVED';
    wmr_notify($user,$r,[wmr_requester_role($r),'store_keeper'],$ok?'MATERIAL REQUEST APPROVED':'MATERIAL REQUEST DENIED',wmr_line($r).($ok?'. Approved by '.$name.'. Store Keeper: please issue or arrange the item.':'. Denied by '.$name.'. Reason: '.$note),$ok?'ATTENTION':'URGENT');
    json_out(['ok'=>true,'id'=>$id,'status'=>$next]);
}
if(in_array($method,['POST','PUT','PATCH'],true)&&$action==='status'&&$id!==''){
    if(!wmr_process($user))json_error('Store, Procurement or Workshop authorization is required.',403);$b=body();$next=strtoupper(trim((string)($b['status']??'')));$note=trim((string)($b['note']??''));if(!in_array($next,['ACKNOWLEDGED','FULFILLED','REJECTED','CANCELLED'],true))json_error('Invalid request status.',422);
    $s=$pdo->prepare('SELECT * FROM workshop_material_requests WHERE id=?');$s->execute([$id]);$r=$s->fetch();if(!$r)json_error('Request not found.',404);if($r['status']==='DRAFT')json_error('Submit the request before processing it.',409);if($r['status']==='SUBMITTED'&&in_array($next,['ACKNOWLEDGED','FULFILLED'],true)&&!wmr_approver($user))json_error('Waiting for HOD approval. The Store Keeper can act after the HOD approves.',409);if(in_array($r['status'],['FULFILLED','REJECTED','CANCELLED'],true))json_error('This request is already closed.',409);
    if($next==='ACKNOWLEDGED')$pdo->prepare("UPDATE workshop_material_requests SET status='ACKNOWLEDGED',acknowledged_at=NOW(),acknowledged_by_name=?,status_note=?,updated_at=NOW() WHERE id=?")->execute([$name,$note?:null,$id]);
    elseif($next==='FULFILLED')$pdo->prepare("UPDATE workshop_material_requests SET status='FULFILLED',fulfilled_at=NOW(),fulfilled_by_name=?,status_note=?,updated_at=NOW() WHERE id=?")->execute([$name,$note?:null,$id]);
    else $pdo->prepare('UPDATE workshop_material_requests SET status=?,status_note=?,updated_at=NOW() WHERE id=?')->execute([$next,$note?:null,$id]);
    wmr_log($user,'WORKSHOP_REQUEST_'.$next,$id,['requestNo'=>$r['request_no'],'note'=>$note]);wmr_notify($user,$r,[wmr_requester_role($r),'store_keeper'],'MATERIAL REQUEST '.($next==='ACKNOWLEDGED'?'ACKNOWLEDGED':($next==='FULFILLED'?'FULFILLED':$next)),wmr_line($r).'. Status: '.$next.' by '.$name.($note!==''?'. Note: '.$note:''),$next==='REJECTED'?'URGENT':'NORMAL');json_out(['ok'=>true,'id'=>$id,'status'=>$next]);
}
json_error('Unsupported Workshop Material Request action.',404);
