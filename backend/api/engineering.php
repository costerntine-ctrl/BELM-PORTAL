<?php
require_once __DIR__ . '/../config/helpers.php';
require_once __DIR__ . '/checklist_reports_helpers.php';
require_once __DIR__ . '/service_due_helper.php';
require_once __DIR__ . '/table_pdf_helper.php';
require_once __DIR__ . '/../config/mailer.php';

// GET /api/engineering?action=dashboard
// One combined response for the Engineering page: recent machine
// activity, open operator messages, machine status/condition summary,
// service reminders (due soon / overdue), and pending spare-part
// requests — everything an Engineer needs to scan at a glance, as cards.
$user = require_auth();
$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? '';

// V319: Engineering landing administration still requires Roles access, but
// Technician Dispatch lives inside Maintenance Process and must also work for
// an Engineer who has service-requests access. This mirrors sidebar anyKeys.
$isDispatchAction = in_array((string)$action, ['dispatch-options','dispatch','job-process','workshop-tool-options','workshop-tool-issues','workshop-tool-return','workshop-tool-report-pdf'], true);
// V965: Workshop Tool Issue & Return documents belong to the Store Keeper only (Super Admin is excluded too).
if (in_array((string)$action, ['workshop-tool-options','workshop-tool-issues','workshop-tool-return','workshop-tool-report-pdf'], true)
    && !in_array((string)($user['roleName'] ?? ''), ['Store Keeper'], true)) {
    json_error('Tool Issue & Return Documents are handled by the Store Keeper only.', 403);
}
if ($isDispatchAction) {
    require_any_page_access($user, ['roles','job-cards','service-requests','spare-parts']);
} else {
    require_page_access($user, 'roles');
}


// V493 - downloadable report for the Store Keeper / equipment issuer.
// Uses the same belm_workshop_tool_issues records shown on the Tool Issue page.
if ($method === 'GET' && $action === 'workshop-tool-report-pdf') {
    $rows = db()->query(
        "SELECT document_no,job_card_no,technician_name,tool_name,tool_asset_id,quantity,
                condition_out,expected_return_at,issue_note,issued_by_name,issued_at,
                returned_at,condition_in,received_by,return_note
         FROM belm_workshop_tool_issues
         ORDER BY issued_at DESC
         LIMIT 1000"
    )->fetchAll();
    $pdfRows=[];
    foreach ($rows as $row) {
        $status = !empty($row['returned_at']) ? 'RETURNED'
            : (!empty($row['expected_return_at']) && strtotime((string)$row['expected_return_at']) < time() ? 'RETURN OVERDUE' : 'OUT WITH TECHNICIAN');
        $pdfRows[]=[
            (string)$row['document_no'],
            'Job Card: ' . ((string)($row['job_card_no'] ?? '') ?: '—'),
            'Technician: ' . ((string)($row['technician_name'] ?? '') ?: '—'),
            'Tool: ' . ((string)($row['tool_name'] ?? '') ?: '—') . (!empty($row['tool_asset_id']) ? ' / ' . $row['tool_asset_id'] : ''),
            'Qty: ' . rtrim(rtrim(number_format((float)$row['quantity'],2,'.',''), '0'), '.'),
            'Issued by: ' . ((string)($row['issued_by_name'] ?? '') ?: '—'),
            'Issued: ' . (!empty($row['issued_at']) ? date('d/m/Y H:i', strtotime((string)$row['issued_at'])) : '—'),
            'Status: ' . $status,
        ];
    }
    output_table_pdf(
        'BELM-Tool-Issue-Report-' . date('Ymd-His') . '.pdf',
        'BELM General Tech Service Limited — Tool / Equipment Issue Report',
        [
            'Generated: ' . date('d/m/Y H:i'),
            'Downloaded by: ' . (($user['name'] ?? '') ?: 'BELM User') . ' | Role: ' . (($user['roleName'] ?? $user['role'] ?? '') ?: '—'),
            'Total issue documents: ' . count($pdfRows),
        ],
        $pdfRows
    );
}

// V463 - BELM WORKSHOP standalone Tool Issue / Return register. These records
// belong to BELM's own workshop (not a customer's private Workshop Store) and
// may be linked to the same Digital Job Card used across Technical Operations.
if ($method === 'GET' && $action === 'workshop-tool-options') {
    $technicians = db()->query(
        "SELECT DISTINCT u.id,u.name,u.email,u.assigned_customer_id,c.name AS assigned_customer_name
         FROM users u
         JOIN roles r ON r.id=u.role_id
         LEFT JOIN customers c ON c.id=u.assigned_customer_id
         WHERE u.is_active=1 AND u.deleted_at IS NULL AND u.is_customer_managed=0
           AND (r.name='Technician' OR EXISTS (
             SELECT 1 FROM user_roles ur JOIN roles rr ON rr.id=ur.role_id
             WHERE ur.user_id=u.id AND rr.name='Technician' AND rr.deleted_at IS NULL
           ))
         ORDER BY u.name"
    )->fetchAll();
    $jobCards = db()->query(
        "SELECT j.id,j.job_card_no,j.title,j.status,j.technician_id,
                COALESCE(NULLIF(TRIM(j.technician_name),''),u.name,'') AS technician_name,
                c.name AS customer_name,m.fleet_number,m.brand,m.model,m.machine_type
         FROM digital_job_cards j
         JOIN customers c ON c.id=j.customer_id
         JOIN machines m ON m.id=j.machine_id
         LEFT JOIN breakdown_cases bc ON bc.id=j.case_id
         LEFT JOIN users u ON u.id=j.technician_id
         WHERE UPPER(COALESCE(j.status,'')) NOT IN ('COMPLETED','CANCELLED')
           AND (COALESCE(c.is_machinery_admin,0)=0 OR UPPER(COALESCE(bc.source_type,''))='SERVICE_REQUEST')
         ORDER BY COALESCE(j.updated_at,j.created_at) DESC
         LIMIT 200"
    )->fetchAll();
    json_out(['technicians'=>$technicians,'jobCards'=>$jobCards]);
}

if ($method === 'GET' && $action === 'workshop-tool-issues') {
    $rows = db()->query(
        "SELECT t.*,u.name AS technician_account_name
         FROM belm_workshop_tool_issues t
         LEFT JOIN users u ON u.id=t.technician_id
         ORDER BY CASE WHEN t.returned_at IS NULL THEN 0 ELSE 1 END,t.issued_at DESC
         LIMIT 500"
    )->fetchAll();
    json_out(['items'=>array_map(static function(array $row): array {
        return [
            'id'=>$row['id'],'documentNo'=>$row['document_no'],'jobCardNo'=>$row['job_card_no'],
            'technicianId'=>$row['technician_id'],'technicianName'=>$row['technician_name'] ?: ($row['technician_account_name'] ?? ''),
            'toolName'=>$row['tool_name'],'toolAssetId'=>$row['tool_asset_id'],'quantity'=>(float)$row['quantity'],
            'conditionOut'=>$row['condition_out'],'expectedReturnAt'=>$row['expected_return_at'],
            'issuedByName'=>$row['issued_by_name'],'issuedAt'=>$row['issued_at'],'returnedAt'=>$row['returned_at'],
            'conditionIn'=>$row['condition_in'],'receivedBy'=>$row['received_by'],'returnNote'=>$row['return_note'],
            'updatedAt'=>$row['updated_at'],
        ];
    },$rows)]);
}

if ($method === 'POST' && $action === 'workshop-tool-issues') {
    $b=body();
    $technicianId=trim((string)($b['technicianId']??''));
    $toolName=trim((string)($b['toolName']??''));
    $toolAssetId=trim((string)($b['toolAssetId']??''));
    $jobCardNo=strtoupper(trim((string)($b['jobCardNo']??'')));
    $quantity=(float)($b['quantity']??1);
    $conditionOut=trim((string)($b['conditionOut']??''));
    $note=trim((string)($b['note']??''));
    $expectedReturnAt=trim((string)($b['expectedReturnAt']??''));
    if($technicianId===''||$toolName==='') json_error('Technician and tool name are required.');
    if($quantity<=0) json_error('Tool quantity must be above zero.');
    $tech=db()->prepare(
        "SELECT u.id,u.name FROM users u JOIN roles r ON r.id=u.role_id
         WHERE u.id=? AND u.is_active=1 AND u.deleted_at IS NULL AND u.is_customer_managed=0
           AND (r.name='Technician' OR EXISTS (
             SELECT 1 FROM user_roles ur JOIN roles rr ON rr.id=ur.role_id
             WHERE ur.user_id=u.id AND rr.name='Technician' AND rr.deleted_at IS NULL
           )) LIMIT 1"
    );
    $tech->execute([$technicianId]);$technician=$tech->fetch();
    if(!$technician) json_error('Selected BELM Technician is not available.',404);
    if($jobCardNo!=='') {
        $jc=db()->prepare(
            "SELECT j.id
             FROM digital_job_cards j
             JOIN customers c ON c.id=j.customer_id
             LEFT JOIN breakdown_cases bc ON bc.id=j.case_id
             WHERE UPPER(j.job_card_no)=?
               AND (COALESCE(c.is_machinery_admin,0)=0 OR UPPER(COALESCE(bc.source_type,''))='SERVICE_REQUEST')
             LIMIT 1"
        );
        $jc->execute([$jobCardNo]);
        if(!$jc->fetchColumn()) json_error('Job Card is not available to BELM Workshop. For a self-managed customer, an official BELM Support Request is required.',404);
    }
    $dayPrefix='BTI-'.date('dmy').'-';
    $countStmt=db()->prepare("SELECT COUNT(*) FROM belm_workshop_tool_issues WHERE issued_at >= date_trunc('day',NOW())");
    $countStmt->execute();
    $documentNo=$dayPrefix.str_pad((string)(((int)$countStmt->fetchColumn())+1),3,'0',STR_PAD_LEFT);
    for($i=0;$i<10;$i++) {
        $exists=db()->prepare('SELECT 1 FROM belm_workshop_tool_issues WHERE document_no=? LIMIT 1');
        $exists->execute([$documentNo]);
        if(!$exists->fetchColumn()) break;
        $documentNo=$dayPrefix.str_pad((string)(((int)substr($documentNo,-3))+1),3,'0',STR_PAD_LEFT);
    }
    $id=uuid();
    db()->prepare(
        'INSERT INTO belm_workshop_tool_issues
         (id,document_no,job_card_no,technician_id,technician_name,tool_name,tool_asset_id,quantity,condition_out,expected_return_at,issue_note,issued_by_id,issued_by_name,issued_at,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,NULLIF(?,\'\')::timestamptz,?,?,?,NOW(),NOW())'
    )->execute([$id,$documentNo,$jobCardNo?:null,$technicianId,$technician['name'],$toolName,$toolAssetId?:null,$quantity,$conditionOut?:null,$expectedReturnAt,$note?:null,$user['id']??null,$user['name']??'BELM']);
    log_activity($user,'workshop-tool-issue','workshop-tool',$id,['documentNo'=>$documentNo,'jobCardNo'=>$jobCardNo?:null,'technician'=>$technician['name'],'tool'=>$toolName,'quantity'=>$quantity]);
    json_out(['ok'=>true,'id'=>$id,'documentNo'=>$documentNo],201);
}

if ($method === 'POST' && $action === 'workshop-tool-return') {
    $b=body();$id=trim((string)($b['id']??''));
    $conditionIn=trim((string)($b['conditionIn']??''));
    $receivedBy=trim((string)($b['receivedBy']??''));
    $note=trim((string)($b['note']??''));
    if($id==='') json_error('Tool Issue Document is required.');
    $stmt=db()->prepare('SELECT * FROM belm_workshop_tool_issues WHERE id=? LIMIT 1');$stmt->execute([$id]);$issue=$stmt->fetch();
    if(!$issue) json_error('Tool Issue Document was not found.',404);
    if(!empty($issue['returned_at'])) json_error('This tool has already been returned.',409);
    db()->prepare('UPDATE belm_workshop_tool_issues SET returned_at=NOW(),condition_in=?,received_by=?,return_note=?,updated_at=NOW() WHERE id=?')
        ->execute([$conditionIn?:null,$receivedBy?:($user['name']??'BELM'),$note?:null,$id]);
    log_activity($user,'workshop-tool-return','workshop-tool',$id,['documentNo'=>$issue['document_no'],'tool'=>$issue['tool_name'],'technician'=>$issue['technician_name']]);
    json_out(['ok'=>true,'status'=>'RETURNED']);
}

if ($method === 'GET' && $action === 'dispatch-options') {
    if (!belm_can_override_technician_customer($user)) {
        json_error('Only BELM Super Admin or Workshop Manager can use Technician Dispatch.', 403);
    }

    // V319: use the same authoritative reconciliation routine as the main
    // Sync / Refresh action. This removes the old 250-request recovery cap and
    // keeps Service Requests, breakdown cases and received Job Cards aligned
    // before Technician Dispatch builds its dropdown.
    $dispatchSync = ['created'=>0,'serviceRequests'=>0,'operatorReports'=>0,'failedSources'=>0,'inconsistencies'=>0,'skipped'=>false];
    $skipSourceSync = (string)($_GET['skipSync'] ?? '') === '1';
    if ($skipSourceSync) {
        $dispatchSync['skipped'] = true;
    } else {
        try {
            $dispatchSync = array_merge($dispatchSync, belm_sync_breakdown_sources(null));
        } catch (Throwable $error) {
            // Existing valid cards can still be dispatched, but the response exposes
            // the partial sync state so the UI never claims a successful refresh.
            error_log('Technician Dispatch source sync failed: ' . $error->getMessage());
            $dispatchSync['error'] = 'Source synchronization did not complete.';
        }
    }

    $technicians = db()->query(
        "SELECT u.id,u.name,u.email,u.assigned_customer_id,hc.name AS assigned_customer_name
         FROM users u JOIN roles r ON r.id=u.role_id
         LEFT JOIN customers hc ON hc.id=u.assigned_customer_id
         WHERE u.is_active=1 AND u.deleted_at IS NULL
           AND (r.name='Technician' OR EXISTS (SELECT 1 FROM user_roles ur JOIN roles rr ON rr.id=ur.role_id WHERE ur.user_id=u.id AND rr.name='Technician' AND rr.deleted_at IS NULL))
           AND u.is_customer_managed=0
         ORDER BY u.name"
    )->fetchAll();
    foreach ($technicians as &$tech) {
        $tech['assignedCustomerId'] = $tech['assigned_customer_id'];
        $tech['assignedCustomerName'] = $tech['assigned_customer_name'];
        unset($tech['assigned_customer_id'],$tech['assigned_customer_name']);
    }
    unset($tech);

    // V819: Machine-card Job Card modal only needs the technician list and the
    // selected machine/customer. Avoid returning every customer, every machine
    // and the full active Job Card queue for this lightweight request.
    $compactDispatch = (string)($_GET['compact'] ?? '') === '1';
    if ($compactDispatch) {
        $machineId = trim((string)($_GET['machineId'] ?? ''));
        if ($machineId === '') {
            json_error('Machine is required for compact Technician Dispatch options.', 422);
        }
        $machineStmt = db()->prepare(
            "SELECT m.id,m.customer_id,m.brand,m.model,m.machine_type,m.serial_number,m.fleet_number,
                    c.name AS customer_name,c.address AS customer_address,c.is_machinery_admin
             FROM machines m
             JOIN customers c ON c.id=m.customer_id
             WHERE m.id=? AND m.deleted_at IS NULL AND c.is_active=1 AND c.deleted_at IS NULL
             LIMIT 1"
        );
        $machineStmt->execute([$machineId]);
        $machine = $machineStmt->fetch();
        if (!$machine) {
            json_error('Registered machine was not found or is no longer active.', 404);
        }
        $customer = [
            'id'=>$machine['customer_id'],
            'name'=>$machine['customer_name'],
            'address'=>$machine['customer_address'],
            'is_machinery_admin'=>$machine['is_machinery_admin'],
        ];
        unset($machine['customer_address'],$machine['is_machinery_admin']);
        json_out([
            'technicians'=>$technicians,
            'customers'=>[$customer],
            'machines'=>[$machine],
            'jobCards'=>[],
            'receivedJobCards'=>[],
            'dispatchSync'=>[
                'serviceRequests'=>(int)($dispatchSync['serviceRequests'] ?? 0),
                'operatorReports'=>(int)($dispatchSync['operatorReports'] ?? 0),
                'created'=>(int)($dispatchSync['created'] ?? 0),
                'failedSources'=>(int)($dispatchSync['failedSources'] ?? 0),
                'inconsistencies'=>(int)($dispatchSync['inconsistencies'] ?? 0),
                'receivedJobCards'=>0,
                'assignedJobCards'=>0,
                'totalJobCards'=>0,
                'machines'=>1,
                'error'=>$dispatchSync['error'] ?? null,
                'skipped'=>!empty($dispatchSync['skipped']),
                'compact'=>true,
            ],
        ]);
    }

    $customers = db()->query(
        "SELECT id,name,address,is_machinery_admin FROM customers
         WHERE is_active=1 AND deleted_at IS NULL ORDER BY name"
    )->fetchAll();
    $machines = db()->query(
        "SELECT m.id,m.customer_id,m.brand,m.model,m.machine_type,m.serial_number,m.fleet_number,c.name AS customer_name
         FROM machines m JOIN customers c ON c.id=m.customer_id
         WHERE m.deleted_at IS NULL AND c.is_active=1 AND c.deleted_at IS NULL
         ORDER BY c.name,m.brand,m.model"
    )->fetchAll();
    $receivedJobCards = db()->query(
        "SELECT j.id,j.job_card_no,j.title,j.customer_id,j.machine_id,j.status,j.priority,j.due_date,j.job_location,
                j.technician_id,j.technician_name,j.issued_by_name,j.issued_at,
                bc.source_type,bc.source_id,c.name AS customer_name,c.address AS customer_address,m.brand,m.model,m.machine_type,m.serial_number,m.fleet_number,
                pi.invoice_no AS proforma_invoice_no
         FROM digital_job_cards j
         JOIN breakdown_cases bc ON bc.id=j.case_id
         JOIN customers c ON c.id=j.customer_id
         LEFT JOIN machines m ON m.id=j.machine_id
         LEFT JOIN LATERAL (
             SELECT p.invoice_no FROM proforma_invoices p
             WHERE p.source_job_card_id=j.id AND p.deleted_at IS NULL
             ORDER BY p.created_at DESC LIMIT 1
         ) pi ON TRUE
         WHERE UPPER(COALESCE(j.status,'RECEIVED')) IN ('RECEIVED','OPEN','ASSIGNED')
           AND bc.status <> 'COMPLETED'
           AND (COALESCE(c.is_machinery_admin,0)=0 OR UPPER(COALESCE(bc.source_type,''))='SERVICE_REQUEST')
         ORDER BY c.name,
                  CASE WHEN j.technician_id IS NULL AND NULLIF(TRIM(COALESCE(j.technician_name,'')),'') IS NULL THEN 0 ELSE 1 END,
                  j.created_at DESC"
    )->fetchAll();
    foreach ($receivedJobCards as &$job) {
        $job['jobCardNo']=$job['job_card_no'];
        $job['customerId']=$job['customer_id'];
        $job['machineId']=$job['machine_id'];
        $job['technicianId']=$job['technician_id'];
        $job['technicianName']=$job['technician_name'];
        $job['customerName']=$job['customer_name'];
        $job['machineLabel']=trim(($job['brand']??'').' '.($job['model']??'')) ?: ($job['machine_type']??'Machine unavailable');
        $job['machineSerial']=$job['serial_number']??null;
        $job['fleetNumber']=$job['fleet_number']??null;
        $job['jobLocation']=trim((string)($job['job_location']??'')) ?: trim((string)($job['customer_address']??''));
        $job['sourceType']=$job['source_type'];
        $job['issuedByName']=$job['issued_by_name'];
        $job['issuedAt']=$job['issued_at'];
        $hasAssignedTechnician = trim((string)($job['technician_id'] ?? '')) !== '' || trim((string)($job['technician_name'] ?? '')) !== '';
        $job['dispatchStatus']=$hasAssignedTechnician ? 'ASSIGNED' : strtoupper(trim((string)($job['status'] ?? 'RECEIVED')));
        $job['canReassign']=$hasAssignedTechnician;
        // V326: one business identifier. Before an actual Proforma exists, the
        // V346: Job Card and Proforma numbers are separate. Existing Proforma PI is returned when present; otherwise null.
        $job['proformaCode']=$job['proforma_invoice_no'] ?: null;
    }
    unset($job);
    $assignedJobCards = count(array_filter($receivedJobCards, fn($job) => ($job['dispatchStatus'] ?? '') === 'ASSIGNED'));
    $unassignedJobCards = count($receivedJobCards) - $assignedJobCards;
    json_out([
        'technicians'=>$technicians,
        'customers'=>$customers,
        'machines'=>$machines,
        // V328: keep receivedJobCards as a backward-compatible alias while
        // returning every active Customer-Admin Job Card, including
        // cards that already have a BELM Technician and can be selected/reassigned.
        'jobCards'=>$receivedJobCards,
        'receivedJobCards'=>$receivedJobCards,
        'dispatchSync'=>[
            'serviceRequests'=>(int)($dispatchSync['serviceRequests'] ?? 0),
            'operatorReports'=>(int)($dispatchSync['operatorReports'] ?? 0),
            'created'=>(int)($dispatchSync['created'] ?? 0),
            'failedSources'=>(int)($dispatchSync['failedSources'] ?? 0),
            'inconsistencies'=>(int)($dispatchSync['inconsistencies'] ?? 0),
            'receivedJobCards'=>$unassignedJobCards,
            'assignedJobCards'=>$assignedJobCards,
            'totalJobCards'=>count($receivedJobCards),
            'machines'=>count($machines),
            'error'=>$dispatchSync['error'] ?? null,
            'skipped'=>!empty($dispatchSync['skipped']),
        ],
    ]);
}


// V403 - lightweight Job Card process board shown directly below Technician Dispatch.
// It tracks the same Digital Job Card; no duplicate Job Card or parallel workflow is created.
if ($method === 'GET' && $action === 'job-process') {
    if (!belm_can_override_technician_customer($user)) {
        json_error('Only BELM Super Admin or Workshop Manager can view the Job Card process board.', 403);
    }
    $rows = db()->query(
        "SELECT j.id,j.job_card_no,j.status,j.started_at,j.completed_at,j.diagnosis,j.repeat_issue,j.updated_at,j.created_at,
                j.technician_id,COALESCE(NULLIF(TRIM(j.technician_name),''),u.name,'Unassigned') AS technician_name,
                bc.status AS case_status,bc.current_stage,bc.blocker_reason,
                c.name AS company_name,c.address AS company_address,
                COALESCE(NULLIF(TRIM(j.job_location),''),NULLIF(TRIM(c.address),''),'—') AS job_address,
                m.fleet_number,m.brand,m.model,m.machine_type,m.serial_number,m.reg_number,
                (SELECT COUNT(*) FROM breakdown_spare_requests sr
                 WHERE sr.job_card_id=j.id AND UPPER(COALESCE(sr.status,'')) NOT IN ('REJECTED','PARTS_READY')) AS open_spare_requests,
                (SELECT string_agg(sr.spare_name, ', ' ORDER BY sr.requested_at)
                 FROM breakdown_spare_requests sr
                 WHERE sr.job_card_id=j.id AND UPPER(COALESCE(sr.status,'')) NOT IN ('REJECTED','PARTS_READY')) AS active_spares
         FROM digital_job_cards j
         JOIN breakdown_cases bc ON bc.id=j.case_id
         JOIN customers c ON c.id=j.customer_id
         JOIN machines m ON m.id=j.machine_id
         LEFT JOIN users u ON u.id=j.technician_id
         WHERE UPPER(COALESCE(j.status,'')) <> 'CANCELLED'
           AND (c.is_machinery_admin=0 OR bc.source_type='SERVICE_REQUEST')
           AND (j.technician_id IS NOT NULL OR NULLIF(TRIM(COALESCE(j.technician_name,'')),'') IS NOT NULL)
         ORDER BY CASE WHEN UPPER(COALESCE(bc.status,''))='COMPLETED' THEN 1 ELSE 0 END,
                  COALESCE(j.updated_at,j.created_at) DESC
         LIMIT 100"
    )->fetchAll();
    foreach ($rows as &$row) {
        $stage = strtoupper(trim((string)($row['current_stage'] ?? '')));
        $jobStatus = strtoupper(trim((string)($row['status'] ?? '')));
        $caseStatus = strtoupper(trim((string)($row['case_status'] ?? '')));
        $openSpares = (int)($row['open_spare_requests'] ?? 0);
        $hasDiagnosis = trim((string)($row['diagnosis'] ?? '')) !== '';
        $hasOpened = !empty($row['started_at']);
        $code = 'ASSIGNED';
        $label = 'Assigned - waiting Technician to open';
        $detail = '';
        if ($caseStatus === 'COMPLETED' || $stage === 'COMPLETED') {
            $code = 'COMPLETED';
        } elseif ($jobStatus === 'PENDING_APPROVAL' || $stage === 'PENDING_APPROVAL') {
            $code = 'PENDING_APPROVAL';
            $label = 'Pending Approval';
        } elseif ($stage === 'TESTING') {
            $code = 'TESTING';
            $label = 'Testing';
        } elseif ($jobStatus === 'WAITING_FOR_PARTS' || $openSpares > 0 || in_array($stage, ['BOSS_APPROVAL','STORE_CHECK','PROCUREMENT','ACCOUNTS'], true)) {
            $code = 'WAITING_FOR_SPARE';
            $label = 'Waiting for Parts';
            $detail = trim((string)($row['active_spares'] ?? ''));
        } elseif ($hasDiagnosis) {
            $code = 'DIAGNOSIS_REPORT';
            $label = 'Diagnosis Report';
            $detail = 'Repeated issue: '.(!empty($row['repeat_issue']) ? 'YES' : 'NO');
        } elseif ($hasOpened) {
            $code = 'OPENED';
            $label = 'Opened';
        }
        $row['processCode'] = $code;
        $row['processLabel'] = $label;
        $row['processDetail'] = $detail;
        $row['technicianName'] = $row['technician_name'];
        $row['fleetNumber'] = trim((string)($row['fleet_number'] ?? '')) ?: '—';
        $row['companyName'] = $row['company_name'];
        $row['address'] = $row['job_address'];
        $row['repeatedIssue'] = $hasDiagnosis ? !empty($row['repeat_issue']) : null;
        $row['openSpareRequests'] = $openSpares;
        unset($row['technician_name'],$row['fleet_number'],$row['company_name'],$row['company_address'],$row['job_address'],$row['active_spares'],$row['open_spare_requests']);
    }
    unset($row);
    json_out($rows);
}

if ($method === 'POST' && $action === 'dispatch') {
    if (!belm_can_override_technician_customer($user)) {
        json_error('Only BELM Super Admin or Workshop Manager can use Technician Dispatch.', 403);
    }
    $b=body();
    $mode=strtolower(trim((string)($b['jobCardMode']??'existing')));
    if(!in_array($mode,['existing','create'],true)) json_error('Select Received Job Card or Create Job Card.');
    $technicianId=trim((string)($b['technicianId']??''));
    $customerId=trim((string)($b['customerId']??''));
    $jobCardNoInput=trim((string)($b['jobCardNo']??''));
    $priority=strtoupper(trim((string)($b['priority']??'NORMAL')));
    $dueDate=trim((string)($b['dueDate']??''));
    $jobLocationInput=trim((string)($b['jobLocation']??''));
    if($technicianId==='') json_error('Technician is required.');
    if(!in_array($priority,['LOW','NORMAL','HIGH','URGENT'],true)) json_error('Invalid priority.');
    if($dueDate!==''&&!preg_match('/^\d{4}-\d{2}-\d{2}$/',$dueDate)) json_error('Invalid due date.');
    $t=db()->prepare(
        "SELECT u.id,u.name,u.assigned_customer_id,hc.name AS home_customer_name
         FROM users u JOIN roles r ON r.id=u.role_id
         LEFT JOIN customers hc ON hc.id=u.assigned_customer_id
         WHERE u.id=? AND u.is_active=1 AND u.deleted_at IS NULL AND u.is_customer_managed=0
           AND (r.name='Technician' OR EXISTS (SELECT 1 FROM user_roles ur JOIN roles rr ON rr.id=ur.role_id WHERE ur.user_id=u.id AND rr.name='Technician' AND rr.deleted_at IS NULL))"
    );
    $t->execute([$technicianId]); $tech=$t->fetch(); if(!$tech)json_error('Select an active BELM Technician.',422);

    $pdo=db();
    $pdo->beginTransaction();
    try {
        $jobId=''; $jobNo=''; $title=''; $description=''; $sourceRequestId=null; $caseId=''; $machineLabel='Machine'; $jobLocation='';
        if($mode==='existing') {
            $jobId=trim((string)($b['jobCardId']??''));
            if($jobId==='') {
                if($jobCardNoInput==='') throw new RuntimeException('Select a received Job Card or fill the received JC Number.');
                $lookupSql="SELECT j.id
                            FROM digital_job_cards j
                            JOIN breakdown_cases bc ON bc.id=j.case_id
                            JOIN customers c ON c.id=j.customer_id
                            LEFT JOIN proforma_invoices pi ON pi.source_job_card_id=j.id AND pi.deleted_at IS NULL
                            WHERE (UPPER(TRIM(j.job_card_no))=UPPER(TRIM(?)) OR UPPER(TRIM(COALESCE(pi.invoice_no,'')))=UPPER(TRIM(?)))
                              AND UPPER(COALESCE(j.status,'RECEIVED')) IN ('RECEIVED','OPEN','ASSIGNED')
                              AND bc.status<>'COMPLETED'
                              AND (COALESCE(c.is_machinery_admin,0)=0 OR UPPER(COALESCE(bc.source_type,''))='SERVICE_REQUEST')";
                $lookupArgs=[$jobCardNoInput,$jobCardNoInput];
                if($customerId!==''){ $lookupSql.=' AND j.customer_id=?'; $lookupArgs[]=$customerId; }
                $lookupSql.=' ORDER BY j.created_at DESC LIMIT 2';
                $find=$pdo->prepare($lookupSql);$find->execute($lookupArgs);$matches=$find->fetchAll();
                if(count($matches)===0) throw new RuntimeException('JC Number was not found among active received/assigned Job Cards. Refresh or check the reference.');
                if(count($matches)>1) throw new RuntimeException('More than one received Job Card matches this code. Select the Job Card from the list.');
                $jobId=(string)$matches[0]['id'];
            }
            $j=$pdo->prepare(
                "SELECT j.*,bc.source_type,bc.source_id,bc.status AS case_status,c.name AS customer_name,c.address AS customer_address,c.is_machinery_admin,m.brand,m.model,
                        (SELECT pi.invoice_no FROM proforma_invoices pi WHERE pi.source_job_card_id=j.id AND pi.deleted_at IS NULL ORDER BY pi.created_at DESC LIMIT 1) AS proforma_invoice_no
                 FROM digital_job_cards j JOIN breakdown_cases bc ON bc.id=j.case_id
                 JOIN customers c ON c.id=j.customer_id JOIN machines m ON m.id=j.machine_id
                 WHERE j.id=? FOR UPDATE"
            );
            $j->execute([$jobId]); $job=$j->fetch();
            if(!$job) throw new RuntimeException('Selected Job Card was not found.');
            $jobStatus=strtoupper(trim((string)($job['status']??'RECEIVED')));
            if(!in_array($jobStatus,['RECEIVED','OPEN','ASSIGNED'],true) || strtoupper((string)$job['case_status'])==='COMPLETED') throw new RuntimeException('This Job Card is no longer waiting for Technician Dispatch. Refresh the received Job Cards list.');
            // V951: BELM may dispatch any Job Card of a customer BELM services (is_machinery_admin=0) and any official Customer Admin request; only a customer-owned internal Job Card stays in that workshop.
            if(!empty($job['is_machinery_admin']) && strtoupper((string)$job['source_type'])!=='SERVICE_REQUEST') throw new RuntimeException('BELM Technician Dispatch accepts only an official Customer Admin Job Card. Customer internal Job Cards stay inside the customer workshop.');
            $previousTechnicianId=trim((string)($job['technician_id']??''));
            $previousTechnicianName=trim((string)($job['technician_name']??''));
            $wasAlreadyAssigned=$previousTechnicianId!=='' || $previousTechnicianName!=='';
            $assignmentChanged=$wasAlreadyAssigned && $previousTechnicianId!==$technicianId;
            if($jobCardNoInput!=='' && strcasecmp($jobCardNoInput,(string)$job['job_card_no'])!==0 && strcasecmp($jobCardNoInput,(string)($job['proforma_invoice_no']??''))!==0) {
                throw new RuntimeException('The entered JC Number does not match the selected received Job Card.');
            }
            $customerId=(string)$job['customer_id']; $caseId=(string)$job['case_id'];
            $jobNo=(string)$job['job_card_no']; $title=(string)$job['title']; $description=(string)$job['fault_description'];
            $sourceRequestId=(string)($job['source_type']==='SERVICE_REQUEST' ? ($job['source_id']??'') : '');
            $machineLabel=trim(($job['brand']??'').' '.($job['model']??'')) ?: 'Machine';
            $jobLocation=$jobLocationInput!==''?$jobLocationInput:(trim((string)($job['job_location']??'')) ?: trim((string)($job['customer_address']??'')));
            $pdo->prepare("UPDATE digital_job_cards SET technician_id=?,technician_name=?,status='ASSIGNED',received_at=CASE WHEN technician_id IS DISTINCT FROM ? THEN NULL ELSE received_at END,started_at=CASE WHEN technician_id IS DISTINCT FROM ? THEN NULL ELSE started_at END,priority=?,due_date=?,job_location=COALESCE(NULLIF(?,''),job_location),billing_status=CASE WHEN billing_status IN ('NOT_READY','') THEN 'PROFORMA_PENDING' ELSE billing_status END,updated_at=NOW() WHERE id=?")
                ->execute([$technicianId,$tech['name'],$technicianId,$technicianId,$priority,$dueDate?:null,$jobLocation,$jobId]);
            $pdo->prepare("UPDATE breakdown_cases SET current_stage='JOB_CARD_ASSIGNED',current_department='Technician',blocker_reason=NULL,stage_started_at=NOW(),updated_at=NOW() WHERE id=? AND status<>'COMPLETED'")
                ->execute([$caseId]);
            $assignmentAction = $assignmentChanged
                ? 'Job Card '.$jobNo.' reassigned from '.($previousTechnicianName ?: 'previous Technician').' to '.$tech['name']
                : ($wasAlreadyAssigned ? 'Job Card '.$jobNo.' assignment confirmed for '.$tech['name'] : 'Job Card '.$jobNo.' assigned to '.$tech['name']);
            $assignmentNote = $assignmentChanged
                ? 'Technician reassignment from active assigned Job Card'
                : ($wasAlreadyAssigned ? 'Existing Technician assignment confirmed/updated' : 'Technician dispatch from received Job Card');
            $pdo->prepare("INSERT INTO breakdown_case_events(id,case_id,stage,department,action,note,actor_type,actor_id,actor_name,created_at)
                           SELECT ?,id,current_stage,current_department,?,?, 'belm',?,?,NOW() FROM breakdown_cases WHERE id=?")
                ->execute([uuid(),$assignmentAction,$assignmentNote,$user['id']??null,$user['name'],$caseId]);
            if($sourceRequestId!=='') {
                $sr=$pdo->prepare('SELECT status,assigned_to_id FROM service_requests WHERE id=? FOR UPDATE');
                $sr->execute([$sourceRequestId]); $old=$sr->fetch();
                if($old) {
                    $newStatus=in_array((string)$old['status'],['OPEN','ASSIGNED'],true)?'ASSIGNED':(string)$old['status'];
                    $pdo->prepare('UPDATE service_requests SET assigned_to_id=?,assigned_by_id=?,status=?,updated_at=NOW() WHERE id=?')
                        ->execute([$technicianId,$user['id']??null,$newStatus,$sourceRequestId]);
                    if ((string)($old['assigned_to_id'] ?? '') !== $technicianId) {
                        $pdo->prepare('INSERT INTO service_request_history(id,request_id,event_type,from_value,to_value,actor_id,actor_name,note,created_at) VALUES(?,?,?,?,?,?,?,?,NOW())')
                            ->execute([uuid(),$sourceRequestId,'ASSIGNMENT',(string)($old['assigned_to_id']??''),(string)$tech['name'],$user['id']??null,$user['name'],$assignmentChanged?'Reassigned through active Job Card '.$jobNo:'Assigned through Job Card '.$jobNo]);
                    }
                    if ((string)$old['status'] !== $newStatus) {
                        $pdo->prepare('INSERT INTO service_request_history(id,request_id,event_type,from_value,to_value,actor_id,actor_name,note,created_at) VALUES(?,?,?,?,?,?,?,?,NOW())')
                            ->execute([uuid(),$sourceRequestId,'STATUS',(string)$old['status'],$newStatus,$user['id']??null,$user['name'],'Synchronized from Technician Dispatch for Job Card '.$jobNo]);
                    }
                }
            }
        } else {
            $machineId=trim((string)($b['machineId']??''));
            $title=trim((string)($b['title']??''));
            $description=trim((string)($b['description']??''));
            if($customerId===''||$machineId===''||$title==='') throw new RuntimeException('Customer, machine and Job Card title are required.');
            $c=$pdo->prepare('SELECT id,name,address,is_machinery_admin FROM customers WHERE id=? AND is_active=1 AND deleted_at IS NULL');
            $c->execute([$customerId]); $customer=$c->fetch(); if(!$customer) throw new RuntimeException('Selected customer is not available.');
            if(!empty($customer['is_machinery_admin'])) throw new RuntimeException('This customer uses its own maintenance team. BELM cannot create an internal assignment for that workshop. Customer Admin must send an official Job Card / Support Request to BELM first.');
            $m=$pdo->prepare('SELECT id,brand,model,machine_type FROM machines WHERE id=? AND customer_id=? AND deleted_at IS NULL');
            $m->execute([$machineId,$customerId]); $machine=$m->fetch(); if(!$machine) throw new RuntimeException('Selected machine is not available for this customer.');
            $machineLabel=trim(($machine['brand']??'').' '.($machine['model']??'')) ?: ($machine['machine_type']??'Machine');
            $jobLocation=$jobLocationInput!==''?$jobLocationInput:trim((string)($customer['address']??''));
            $caseId=uuid();
            $pdo->prepare("INSERT INTO breakdown_cases(id,customer_id,machine_id,source_type,title,description,status,current_stage,current_department,opened_at,stage_started_at,updated_at,created_by_name)
                           VALUES(?,?,?,'MANUAL',?,?,'OPEN','JOB_CARD_ASSIGNED','Technician',NOW(),NOW(),NOW(),?)")
                ->execute([$caseId,$customerId,$machineId,$title,$description?:$title,$user['name']]);
            $jobNo=belm_next_job_card_number();
            $jobId=uuid();
            $pdo->prepare("INSERT INTO digital_job_cards(id,case_id,customer_id,machine_id,job_card_no,title,fault_description,technician_id,technician_name,status,priority,due_date,job_location,generated_by_name,issued_by_name,issued_by_type,issued_at,billing_status,created_at,updated_at)
                           VALUES(?,?,?,?,?,?,?,?,?,'ASSIGNED',?,?,?,?,?,? ,NOW(),'PROFORMA_PENDING',NOW(),NOW())")
                ->execute([$jobId,$caseId,$customerId,$machineId,$jobNo,$title,$description?:$title,$technicianId,$tech['name'],$priority,$dueDate?:null,$jobLocation?:null,$user['name'],$user['name'],'BELM']);
            $pdo->prepare("INSERT INTO breakdown_case_events(id,case_id,stage,department,action,note,actor_type,actor_id,actor_name,created_at) VALUES(?,?,?,?,?,?,?,?,?,NOW())")
                ->execute([uuid(),$caseId,'JOB_CARD_ASSIGNED','Technician','Digital Job Card '.$jobNo.' created and assigned',$description?:$title,'belm',$user['id']??null,$user['name']]);
        }

        $temporary=!empty($tech['assigned_customer_id']) && (string)$tech['assigned_customer_id']!==$customerId;
        if($temporary && empty($b['temporaryOverride'])) throw new RuntimeException('Selected Technician belongs to another customer. Confirm Temporary Override for this Job Card.');
        if($temporary) {
            $pdo->prepare("INSERT INTO breakdown_case_events(id,case_id,stage,department,action,note,actor_type,actor_id,actor_name,created_at)
                           SELECT ?,id,current_stage,current_department,?,?, 'belm',?,?,NOW() FROM breakdown_cases WHERE id=?")
                ->execute([uuid(),'Temporary Technician Override - '.$tech['name'],'Home customer: '.($tech['home_customer_name']?:'Unassigned').'. Override applies only to Job Card '.$jobNo,$user['id']??null,$user['name'],$caseId]);
        }
        $pdo->commit();
        log_activity($user,'technician-dispatch','job-card',$jobId,[
            'jobCardNo'=>$jobNo,'mode'=>$mode,'technician'=>$tech['name'],'customerId'=>$customerId,
            'temporaryOverride'=>$temporary,'homeCustomer'=>$tech['home_customer_name']??null,'title'=>$title,
        ]);
        try {
            $mail=db()->prepare('SELECT email FROM users WHERE id=?'); $mail->execute([$technicianId]); $email=trim((string)$mail->fetchColumn());
            if(filter_var($email,FILTER_VALIDATE_EMAIL)) send_email($email,'DIGITAL JOB CARD '.$jobNo,
                "Job Card $jobNo has been assigned to you by {$user['name']}\nMachine: $machineLabel\nJob: $title\nPriority: $priority".
                ($dueDate!==''?"\nDue date: $dueDate":'').
                ($jobLocation!==''?"\nJob location: $jobLocation\nNavigate: https://www.google.com/maps/dir/?api=1&destination=".rawurlencode($jobLocation):'').
                ($temporary?"\nAssignment: TEMPORARY OVERRIDE - your permanent customer has not changed.":'').
                ($description!==''?"\nDetails: $description":'')."\nOpen Technician > My Job Cards.");
        } catch(Throwable $e) {}
        json_out(['id'=>$jobId,'jobCardNo'=>$jobNo,'mode'=>$mode,'temporaryOverride'=>$temporary,'homeCustomerName'=>$tech['home_customer_name']??null,'proformaCode'=>null,'proformaStatus'=>'PENDING','reassigned'=>($assignmentChanged??false),'previousTechnicianName'=>($previousTechnicianName??null)],201);
    } catch(Throwable $e) {
        if($pdo->inTransaction()) $pdo->rollBack();
        json_error($e->getMessage(),422);
    }
}

if ($method === 'GET' && $action === 'dashboard') {
    // Catch-up scan: checklist submission normally creates the alert instantly,
    // but this also prepares any missed alert when Engineering opens the page
    // after a deployment/email outage. UNIQUE(machine_id, due_hour) prevents duplicates.
    belm_scan_service_due_alerts();
    // Recent activity tied to a specific machine (checklist submissions,
    // status/operational changes) — most recent first.
    $activity = db()->query(
        "SELECT cr.id, cr.created_at, cr.filled_by, cr.overall_status,
                m.brand, m.model, c.name AS customer_name
         FROM checklist_reports cr
         JOIN machines m ON m.id = cr.machine_id
         JOIN customers c ON c.id = m.customer_id
         ORDER BY cr.created_at DESC
         LIMIT 10"
    )->fetchAll();
    $activityCards = array_map(function ($row) {
        return [
            'machine' => trim(($row['brand'] ?? '') . ' ' . ($row['model'] ?? '')) ?: 'Machine',
            'customer' => $row['customer_name'],
            'filledBy' => $row['filled_by'],
            'status' => $row['overall_status'],
            'createdAt' => $row['created_at'],
        ];
    }, $activity);

    // Open operator messages (machine operators reporting an issue).
    $operatorMessages = db()->query(
        "SELECT o.id, o.message, o.operator_name, o.created_at,
                m.brand, m.model, c.name AS customer_name
         FROM operator_reports o
         JOIN machines m ON m.id = o.machine_id
         JOIN customers c ON c.id = o.customer_id
         WHERE o.status = 'OPEN' AND o.notify_belm = 1
         ORDER BY o.created_at DESC
         LIMIT 10"
    )->fetchAll();
    $operatorCards = array_map(function ($row) {
        return [
            'id' => $row['id'],
            'machine' => trim(($row['brand'] ?? '') . ' ' . ($row['model'] ?? '')) ?: 'Machine',
            'customer' => $row['customer_name'],
            'operatorName' => $row['operator_name'],
            'message' => $row['message'],
            'createdAt' => $row['created_at'],
        ];
    }, $operatorMessages);

    // Machine status/condition summary — counts by color.
    $statusCounts = db()->query(
        "SELECT COALESCE(status, 'NOT_CHECKED') AS status, COUNT(*) AS total
         FROM machines
         WHERE deleted_at IS NULL AND customer_id IN (SELECT id FROM customers WHERE deleted_at IS NULL)
         GROUP BY status"
    )->fetchAll();
    $statusSummary = ['GREEN' => 0, 'YELLOW' => 0, 'RED' => 0, 'NOT_CHECKED' => 0];
    foreach ($statusCounts as $row) {
        $key = strtoupper((string)$row['status']);
        if (isset($statusSummary[$key])) $statusSummary[$key] = (int)$row['total'];
    }

    // Service reminders — machines whose next service is due soon or
    // overdue, using the same interval-hours logic as the machine cards.
    $machines = db()->query(
        "SELECT m.id, m.brand, m.model, m.machine_type, c.name AS customer_name
         FROM machines m
         JOIN customers c ON c.id = m.customer_id
         WHERE m.deleted_at IS NULL AND c.deleted_at IS NULL"
    )->fetchAll();
    $reminders = [];
    foreach ($machines as $machine) {
        $status = compute_service_status_helper($machine['id']);
        if (!$status || !in_array($status['level'], ['YELLOW', 'RED'], true)) continue;
        $nextDue = (int)($status['dueHour'] ?? belm_next_due_hour_from_last_service((float)$status['lastServiceHours'], (float)$status['totalHours']));
        $prepStmt = db()->prepare(
            'SELECT sda.id, sda.due_hour, sda.service_interval_hours, sda.inventory_status,
                    sda.status, sda.draft_proforma_id, pi.invoice_no AS draft_proforma_no
             FROM service_due_alerts sda
             LEFT JOIN proforma_invoices pi ON pi.id = sda.draft_proforma_id
             WHERE sda.machine_id = ? AND sda.due_hour = ? LIMIT 1'
        );
        $prepStmt->execute([$machine['id'], $nextDue]);
        $prep = $prepStmt->fetch() ?: null;
        $ownerNotify = null;
        try {
            $kind = ($status['hoursRemaining'] ?? 0) <= 0 ? 'OVERDUE' : 'DUE_SOON';
            $ownerNotifyStmt = db()->prepare(
                'SELECT email_status, whatsapp_status FROM machine_service_owner_notifications
                 WHERE machine_id = ? AND due_hour = ? AND notification_kind = ? LIMIT 1'
            );
            $ownerNotifyStmt->execute([$machine['id'], $nextDue, $kind]);
            $ownerNotify = $ownerNotifyStmt->fetch() ?: null;
        } catch (Throwable $ignored) {}
        $reminders[] = [
            'machineId' => $machine['id'],
            'machine' => trim(($machine['brand'] ?? '') . ' ' . ($machine['model'] ?? '')) ?: 'Machine',
            'machineType' => $machine['machine_type'],
            'customer' => $machine['customer_name'],
            'level' => $status['level'],
            'hoursRemaining' => round($status['hoursRemaining']),
            'intervalHours' => $status['intervalHours'],
            'dueHour' => $nextDue,
            'serviceIntervalHours' => $prep ? (int)$prep['service_interval_hours'] : (int)$status['intervalHours'],
            'inventoryStatus' => $prep['inventory_status'] ?? null,
            'draftProformaId' => $prep['draft_proforma_id'] ?? null,
            'draftProformaNo' => $prep['draft_proforma_no'] ?? null,
            'preparationStatus' => $prep['status'] ?? null,
            'ownerEmailStatus' => $ownerNotify['email_status'] ?? 'NOT_SENT',
            'ownerWhatsAppStatus' => $ownerNotify['whatsapp_status'] ?? 'NOT_SENT',
        ];
    }
    usort($reminders, fn($a, $b) => $a['level'] === $b['level'] ? 0 : ($a['level'] === 'RED' ? -1 : 1));
    $reminders = array_slice($reminders, 0, 10);

    // Pending spare-part requests.
    $spareRequests = db()->query(
        "SELECT spr.id, spr.description, spr.quantity, spr.requested_by_name,
                spr.machine_type, spr.created_at, sp.name AS spare_part_name,
                m.brand, m.model, c.name AS customer_name
         FROM spare_part_requests spr
         LEFT JOIN spare_parts sp ON sp.id = spr.spare_part_id
         LEFT JOIN machines m ON m.id = spr.machine_id
         LEFT JOIN customers c ON c.id = m.customer_id
         WHERE spr.status = 'PENDING'
         ORDER BY spr.created_at DESC
         LIMIT 10"
    )->fetchAll();
    $spareCards = array_map(function ($row) {
        return [
            'id' => $row['id'],
            'name' => $row['spare_part_name'] ?: $row['description'] ?: 'Spare part',
            'quantity' => (int)$row['quantity'],
            'requestedBy' => $row['requested_by_name'],
            'machine' => trim(($row['brand'] ?? '') . ' ' . ($row['model'] ?? '')) ?: ($row['machine_type'] ?: null),
            'customer' => $row['customer_name'],
            'createdAt' => $row['created_at'],
        ];
    }, $spareRequests);

    // Service-preparation review queue: one row per generated milestone.
    $prepRows = db()->query(
        "SELECT sda.id, sda.due_hour, sda.service_interval_hours, sda.current_hours,
                sda.status, sda.inventory_status, sda.created_at,
                m.id AS machine_id, m.machine_type, m.brand, m.model,
                c.name AS customer_name,
                pi.id AS proforma_id, pi.invoice_no AS proforma_no
         FROM service_due_alerts sda
         JOIN machines m ON m.id = sda.machine_id
         JOIN customers c ON c.id = sda.customer_id
         LEFT JOIN proforma_invoices pi ON pi.id = sda.draft_proforma_id
         WHERE sda.status = 'REVIEW'
         ORDER BY sda.created_at DESC
         LIMIT 20"
    )->fetchAll();
    $servicePreparations = array_map(static fn(array $row): array => [
        'id' => $row['id'],
        'dueHour' => (int)$row['due_hour'],
        'serviceIntervalHours' => (int)$row['service_interval_hours'],
        'currentHours' => (float)$row['current_hours'],
        'status' => $row['status'],
        'inventoryStatus' => $row['inventory_status'],
        'machineId' => $row['machine_id'],
        'machineType' => $row['machine_type'],
        'machine' => trim(($row['brand'] ?? '') . ' ' . ($row['model'] ?? '')) ?: $row['machine_type'],
        'customer' => $row['customer_name'],
        'draftProformaId' => $row['proforma_id'],
        'draftProformaNo' => $row['proforma_no'],
        'createdAt' => $row['created_at'],
    ], $prepRows);

    json_out([
        'activity' => $activityCards,
        'operatorMessages' => $operatorCards,
        'machineStatus' => $statusSummary,
        'serviceReminders' => $reminders,
        'servicePreparations' => $servicePreparations,
        'spareRequests' => $spareCards,
    ]);
}

json_error('Unknown request', 404);
