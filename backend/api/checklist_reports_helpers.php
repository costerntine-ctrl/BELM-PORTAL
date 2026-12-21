<?php
// Shared by api/checklist_reports.php (admin) and api/customer_portal.php
// (customer view) so the Service Tracking math lives in exactly one place.

function checklist_report_pdf_escape(string $value): string {
    $converted = function_exists('iconv')
        ? iconv('UTF-8', 'Windows-1252//TRANSLIT', $value)
        : $value;
    if ($converted === false) $converted = preg_replace('/[^\x20-\x7E]/', '?', $value);
    return str_replace(['\\', '(', ')'], ['\\\\', '\\(', '\\)'], (string)$converted);
}

// Extracts raw JPEG bytes + dimensions from a data: URL, or returns null if
// it isn't a valid embeddable JPEG photo.
function checklist_report_decode_photo(?string $dataUrl): ?array {
    if (!$dataUrl || !str_starts_with($dataUrl, 'data:image/')) return null;
    if (!preg_match('#^data:image/(jpeg|jpg);base64,([A-Za-z0-9+/=]+)$#', $dataUrl, $matches)) return null;
    $binary = base64_decode($matches[2], true);
    if ($binary === false) return null;
    $size = @getimagesizefromstring($binary);
    if ($size === false) return null;
    return ['data' => $binary, 'width' => $size[0], 'height' => $size[1]];
}

// Produces a multi-page PDF: a text summary (header + one line per answered
// item), followed by one full page per evidence photo (item label + the
// actual embedded photo — not just a "view online" placeholder).
//
// $photos: array of ['label' => string, 'photo' => ['data','width','height']]
// as returned by checklist_report_decode_photo().
function output_checklist_report_pdf(string $filename, array $lines, array $photos = [], ?array $watermarkOverride = null): void {
    // V1019: the machine Display Photo is a small readable thumbnail at the top-right of page 1
    // (instead of its own full page), so a normal checklist report fits on ONE page.
    $thumb = null;
    foreach ($photos as $i => $ph) {
        if (($ph['label'] ?? '') === 'Display Photo') { $thumb = $ph; unset($photos[$i]); break; }
    }
    $photos = array_values($photos);
    if ($thumb) $lines = array_values(array_filter($lines, static fn($l) => strpos((string)$l, 'Display photo: (see photo page below)') !== 0));
    // V1020: biggest readable font that still keeps the report on ONE page (12pt, then 11pt, else 10pt).
    $fontSize = 10; $leading = 13; $perPage = 54;
    foreach ([[13, 19], [12, 17], [11, 15.5]] as [$fs, $ld]) {
        $cap = (int)floor(740 / $ld);
        if (count($lines) <= $cap) { $fontSize = $fs; $leading = $ld; $perPage = $cap; break; }
    }
    $pages = array_chunk($lines, $perPage);
    if (!$pages) $pages = [['No data recorded.']];

    if (!$watermarkOverride && function_exists('pdf_session_customer_watermark')) $watermarkOverride = pdf_session_customer_watermark();
    if ($watermarkOverride && !empty($watermarkOverride['data']) && !empty($watermarkOverride['size'])) {
        $watermarkData = $watermarkOverride['data'];
        $watermarkSize = $watermarkOverride['size'];
    } else {
        $watermarkPath = __DIR__ . '/../assets/watermark.jpg';
        $watermarkData = is_file($watermarkPath) ? file_get_contents($watermarkPath) : false;
        $watermarkSize = $watermarkData !== false ? @getimagesizefromstring($watermarkData) : false;
    }

    $objects = [];
    // Object numbering plan:
    //   1 = Catalog, 2 = Pages
    //   3..(3+2*N-1) = text pages (page + content, alternating)
    //   then font object
    //   then watermark object (if present)
    //   then one image object per photo
    $textPageCount = count($pages);
    $photoPageCount = count($photos);
    $fontObject = 3 + $textPageCount * 2;
    $watermarkObject = ($watermarkData !== false && $watermarkSize !== false) ? $fontObject + 1 : null;
    $nextFree = $watermarkObject !== null ? $watermarkObject + 1 : $fontObject + 1;

    // Reserve one image object + one page object + one content object per photo.
    $photoImageObjects = [];
    $photoPageObjects = [];
    $photoContentObjects = [];
    foreach ($photos as $index => $photo) {
        $photoImageObjects[$index] = $nextFree++;
        $photoPageObjects[$index] = $nextFree++;
        $photoContentObjects[$index] = $nextFree++;
    }

    $thumbImageObject = $thumb ? $nextFree++ : null;
    $pageReferences = [];

    // A4 = 595 x 842pt. Watermark centered, faint behind the text.
    $wmDrawWidth = 360;
    $wmDrawHeight = $watermarkSize ? $wmDrawWidth * ($watermarkSize[1] / $watermarkSize[0]) : 0;
    $wmX = (595 - $wmDrawWidth) / 2;
    $wmY = (842 - $wmDrawHeight) / 2;

    foreach ($pages as $index => $pageLines) {
        $pageObject = 3 + $index * 2;
        $contentObject = $pageObject + 1;
        $pageReferences[] = $pageObject . ' 0 R';

        $content = '';
        if ($watermarkObject !== null) {
            $content .= sprintf(
                "q\n%.2F 0 0 %.2F %.2F %.2F cm\n/Wm Do\nQ\n",
                $wmDrawWidth, $wmDrawHeight, $wmX, $wmY
            );
        }
        $content .= "BT\n/F1 {$fontSize} Tf\n50 790 Td\n{$leading} TL\n";
        foreach ($pageLines as $line) {
            $content .= '(' . checklist_report_pdf_escape((string)$line) . ") Tj\nT*\n";
        }
        $content .= "ET\n";

        $xo = $watermarkObject !== null ? "/Wm {$watermarkObject} 0 R" : '';
        if ($thumb && $index === 0) {
            $tw = max(1, (int)$thumb['photo']['width']); $th = max(1, (int)$thumb['photo']['height']);
            $sc = min(170 / $tw, 125 / $th, 1);
            $dw = $tw * $sc; $dh = $th * $sc;
            $dx = 545 - $dw; $dy = 796 - $dh;
            $content .= sprintf("q\n%.2F 0 0 %.2F %.2F %.2F cm\n/Th Do\nQ\n", $dw, $dh, $dx, $dy);
            $content .= sprintf("0.6 G\n%.2F %.2F %.2F %.2F re S\n0 G\n", $dx, $dy, $dw, $dh);
            $xo .= " /Th {$thumbImageObject} 0 R";
        }
        $resources = "/Font << /F1 {$fontObject} 0 R >>";
        if ($xo !== '') {
            $resources .= " /XObject << {$xo} >>";
        }
        $objects[$pageObject] =
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
            . "/Resources << {$resources} >> /Contents {$contentObject} 0 R >>";
        $objects[$contentObject] =
            "<< /Length " . strlen($content) . " >>\nstream\n{$content}endstream";
    }

    // One full page per evidence photo: item label at top, photo scaled to
    // fit within the page while preserving its aspect ratio.
    foreach ($photos as $index => $photo) {
        $imageObject = $photoImageObjects[$index];
        $pageObject = $photoPageObjects[$index];
        $contentObject = $photoContentObjects[$index];
        $pageReferences[] = $pageObject . ' 0 R';

        $maxWidth = 495; // 595 - 2*50pt margin
        $maxHeight = 650;
        $imgW = max(1, (int)$photo['photo']['width']);
        $imgH = max(1, (int)$photo['photo']['height']);
        $scale = min($maxWidth / $imgW, $maxHeight / $imgH, 1);
        $drawW = $imgW * $scale;
        $drawH = $imgH * $scale;
        $drawX = (595 - $drawW) / 2;
        $drawY = 792 - $drawH; // leave room for the label line at the top

        $content = '';
        if ($watermarkObject !== null) {
            $content .= sprintf(
                "q\n%.2F 0 0 %.2F %.2F %.2F cm\n/Wm Do\nQ\n",
                $wmDrawWidth, $wmDrawHeight, $wmX, $wmY
            );
        }
        $content .= "BT\n/F1 12 Tf\n50 810 Td\n";
        $content .= '(' . checklist_report_pdf_escape('Evidence photo — ' . $photo['label']) . ") Tj\nET\n";
        $content .= sprintf(
            "q\n%.2F 0 0 %.2F %.2F %.2F cm\n/Ph{$index} Do\nQ\n",
            $drawW, $drawH, $drawX, $drawY
        );

        $photoXObjects = "/Ph{$index} {$imageObject} 0 R";
        if ($watermarkObject !== null) $photoXObjects .= " /Wm {$watermarkObject} 0 R";
        $objects[$pageObject] =
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
            . "/Resources << /Font << /F1 {$fontObject} 0 R >> /XObject << {$photoXObjects} >> >> "
            . "/Contents {$contentObject} 0 R >>";
        $objects[$contentObject] =
            "<< /Length " . strlen($content) . " >>\nstream\n{$content}endstream";
        $objects[$imageObject] =
            "<< /Type /XObject /Subtype /Image /Width {$imgW} /Height {$imgH} "
            . "/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode "
            . "/Length " . strlen($photo['photo']['data']) . " >>\nstream\n{$photo['photo']['data']}\nendstream";
    }

    if ($thumb) {
        $objects[$thumbImageObject] =
            "<< /Type /XObject /Subtype /Image /Width " . (int)$thumb['photo']['width'] . " /Height " . (int)$thumb['photo']['height'] . " "
            . "/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode "
            . "/Length " . strlen($thumb['photo']['data']) . " >>\nstream\n{$thumb['photo']['data']}\nendstream";
    }
    $objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    $objects[2] =
        '<< /Type /Pages /Kids [' . implode(' ', $pageReferences)
        . '] /Count ' . count($pageReferences) . ' >>';
    $objects[$fontObject] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
    if ($watermarkObject !== null) {
        $objects[$watermarkObject] =
            "<< /Type /XObject /Subtype /Image /Width {$watermarkSize[0]} /Height {$watermarkSize[1]} "
            . "/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode "
            . "/Length " . strlen($watermarkData) . " >>\nstream\n{$watermarkData}\nendstream";
    }
    ksort($objects);

    $pdf = "%PDF-1.4\n";
    $offsets = [0];
    $objectCount = max(array_keys($objects));
    for ($number = 1; $number <= $objectCount; $number++) {
        $offsets[$number] = strlen($pdf);
        $pdf .= "{$number} 0 obj\n{$objects[$number]}\nendobj\n";
    }
    $xrefOffset = strlen($pdf);
    $pdf .= "xref\n0 " . ($objectCount + 1) . "\n";
    $pdf .= "0000000000 65535 f \n";
    for ($number = 1; $number <= $objectCount; $number++) {
        $pdf .= sprintf("%010d 00000 n \n", $offsets[$number]);
    }
    $pdf .= "trailer\n<< /Size " . ($objectCount + 1) . " /Root 1 0 R >>\n";
    $pdf .= "startxref\n{$xrefOffset}\n%%EOF";

    header('Content-Type: application/pdf');
    header('Content-Disposition: attachment; filename="' . $filename . '"');
    header('Content-Length: ' . strlen($pdf));
    echo $pdf;
    exit;
}

function compute_service_status_helper(string $machineId): array {
    $stmt = db()->prepare('SELECT last_service_hours, service_schedule_baseline_hours, next_service_due_hours, next_service_type_hours FROM machines WHERE id = ?');
    $stmt->execute([$machineId]);
    $machine = $stmt->fetch();
    if (!$machine) json_error('Machine not found', 404);

    $stmt = db()->prepare('SELECT hour_meter_reading FROM checklist_reports WHERE machine_id = ? ORDER BY created_at DESC LIMIT 1');
    $stmt->execute([$machineId]);
    $latest = $stmt->fetch();

    $totalHours = $latest ? (float)$latest['hour_meter_reading'] : 0;
    $lastServiceHours = (float)($machine['last_service_hours'] ?? 0);
    // Preventive maintenance always advances in 250-hour milestones. The
    // service TYPE at each milestone is hierarchical: 500 replaces 250,
    // 1000 replaces 500, and 2000 replaces 1000 at those exact hours.
    $scheduleBaselineHours = $machine['service_schedule_baseline_hours'] !== null
        ? (float)$machine['service_schedule_baseline_hours'] : null;
    $planned = belm_planned_service($machine);
    if ($planned) {
        $dueHour = $planned[0];
    } elseif ($lastServiceHours > 0) {
        $baseMilestone = max(0, (int)floor($lastServiceHours / 250) * 250);
        $dueHour = max(250, $baseMilestone + 250);
    } elseif ($scheduleBaselineHours !== null) {
        $dueHour = max(250, (int)floor(max(0, $scheduleBaselineHours) / 250) * 250 + 250);
    } elseif ($totalHours > 0) {
        $dueHour = max(250, (int)(ceil($totalHours / 250) * 250));
    } else {
        $dueHour = 250;
    }
    if ($planned) $intervalHours = $planned[1];
    elseif ($dueHour % 2000 === 0) $intervalHours = 2000;
    elseif ($dueHour % 1000 === 0) $intervalHours = 1000;
    elseif ($dueHour % 500 === 0) $intervalHours = 500;
    else $intervalHours = 250;

    $hoursSinceService = max(0, $totalHours - $lastServiceHours);
    $hoursRemaining = $dueHour - $totalHours;
    $serviceSpan = max(1.0, $dueHour - $lastServiceHours);
    $pct = min(100, max(0, round(($hoursSinceService / $serviceSpan) * 100)));

    // One consistent warning window across 250/500/1000/2000 milestones.
    $reminderWindowHours = 60;
    $level = 'GREEN';
    if ($hoursRemaining <= 0) $level = 'RED';
    elseif ($hoursRemaining <= $reminderWindowHours) $level = 'YELLOW';

    $serviceType = $intervalHours . '-Hour Service';
    $serviceState = $hoursRemaining < 0 ? 'OVERDUE' : ($hoursRemaining == 0 ? 'DUE_NOW' : 'NEXT');
    $overdueHours = $hoursRemaining < 0 ? abs($hoursRemaining) : 0;
    $statusText = $serviceState === 'OVERDUE'
        ? 'OVERDUE BY ' . rtrim(rtrim(number_format($overdueHours, 2, '.', ''), '0'), '.') . ' HRS'
        : ($serviceState === 'DUE_NOW' ? 'DUE NOW' : 'NEXT AT ' . $dueHour . ' HRS');

    return compact(
        'intervalHours', 'serviceType', 'serviceState', 'statusText',
        'totalHours', 'lastServiceHours', 'hoursSinceService',
        'hoursRemaining', 'overdueHours', 'pct', 'level', 'dueHour'
    );
}
