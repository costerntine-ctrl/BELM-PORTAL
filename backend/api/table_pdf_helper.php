<?php
// Shared helper for exporting a simple tabular report (Invoices, Payments,
// Expenses, Proforma) to a hand-rolled PDF — no external library, matching
// the same raw-PDF technique used for checklist reports and machine
// expenses elsewhere in this codebase.

function table_pdf_escape(string $value): string {
    return str_replace(['\\', '(', ')'], ['\\\\', '\\(', '\\)'], $value);
}

function pdf_customer_watermark(string $customerId): ?array {
    if ($customerId === '') return null;
    try {
        // V1036: the logo set on the customer card is the watermark of every PDF made for that customer.
        try {
            $w = db()->prepare('SELECT logo_watermark FROM customers WHERE id = ? AND deleted_at IS NULL');
            $w->execute([$customerId]);
            $enc = trim((string)($w->fetchColumn() ?: ''));
            if ($enc !== '') {
                $bin = base64_decode($enc, true);
                $sz = $bin === false ? false : @getimagesizefromstring($bin);
                if ($sz !== false && ($sz['mime'] ?? '') === 'image/jpeg') return ['data' => $bin, 'size' => $sz];
            }
        } catch (Throwable $e) { /* column not migrated yet: use branding below */ }
        $stmt = db()->prepare('SELECT cb.watermark_data, cb.logo_data FROM customer_branding cb JOIN customers c ON c.id=cb.customer_id WHERE cb.customer_id = ? AND c.deleted_at IS NULL LIMIT 1');
        $stmt->execute([$customerId]);
        $row = $stmt->fetch() ?: [];
        $encoded = trim((string)($row['watermark_data'] ?? $row['logo_data'] ?? ''));
        if ($encoded === '') return null;
        $binary = base64_decode($encoded, true);
        if ($binary === false) return null;
        $size = @getimagesizefromstring($binary);
        if ($size === false || ($size['mime'] ?? '') !== 'image/jpeg') return null;
        return ['data' => $binary, 'size' => $size];
    } catch (Throwable $e) {
        error_log('Customer PDF watermark load failed: ' . $e->getMessage());
        return null;
    }
}

/**
 * V1082: a customer-side session (company Admin/staff, Operator, customer-managed Technician) always gets
 * its own company logo as the PDF background, even for generators that do not pass a watermark.
 * BELM staff sessions return null (BELM watermark stays).
 */
function pdf_session_customer_watermark(): ?array {
    try {
        $p = function_exists('current_token_payload') ? current_token_payload() : null;
        if (!$p) return null;
        $type = (string)($p['type'] ?? '');
        $cid = '';
        if ($type === 'customer') $cid = (string)($p['id'] ?? '');
        elseif ($type === 'operator') $cid = (string)($p['customerId'] ?? '');
        elseif ($type === 'staff' && !empty($p['isCustomerManaged'])) $cid = (string)($p['assignedCustomerId'] ?? '');
        return $cid !== '' ? pdf_customer_watermark($cid) : null;
    } catch (Throwable $e) { return null; }
}

function display_date_billing(?string $value): string {
    if (!$value) return '—';
    $timestamp = strtotime($value);
    return $timestamp !== false ? date('d/m/Y', $timestamp) : $value;
}

/**
 * @param string $filename   download filename
 * @param string $title      big report title, e.g. "INVOICES REPORT"
 * @param array  $summaryLines extra lines under the title (e.g. "Generated: ...")
 * @param array  $rows       each row is an array of strings, already formatted for display
 */
function output_table_pdf(string $filename, string $title, array $summaryLines, array $rows, ?array $watermarkOverride = null): void {
    // V1003: readable sizes (title 16pt, text 10.5pt) instead of 8pt; header/TOTAL lines in bold.
    $lines = [[strtoupper($title), 'title']];
    foreach ($summaryLines as $line) {
        $lines[] = [(string)$line, strpos((string)$line, '|') !== false ? 'bold' : 'text'];
    }
    $lines[] = [str_repeat('-', 112), 'text'];
    if (count($rows) === 0) {
        $lines[] = ['No records found.', 'text'];
    } else {
        foreach ($rows as $row) {
            $text = implode('  |  ', $row);
            $lines[] = [$text, preg_match('/^\s*(TOTAL|GRAND TOTAL)\b/i', $text) ? 'bold' : 'text'];
        }
    }
    $lines[] = [str_repeat('-', 112), 'text'];

    $wrapped = [];
    foreach ($lines as [$line, $style]) {
        $chunks = $line === '' ? [' '] : str_split($line, 118);
        foreach ($chunks as $i => $chunk) $wrapped[] = [$chunk, $style];
    }

    $pages = array_chunk($wrapped, 33);
    if (!$pages) $pages = [[['No data recorded.', 'text']]];

    if (!$watermarkOverride) $watermarkOverride = pdf_session_customer_watermark();
    if ($watermarkOverride && !empty($watermarkOverride['data']) && !empty($watermarkOverride['size'])) {
        $watermarkData = $watermarkOverride['data'];
        $watermarkSize = $watermarkOverride['size'];
    } else {
        $watermarkPath = __DIR__ . '/../assets/watermark.jpg';
        $watermarkData = is_file($watermarkPath) ? file_get_contents($watermarkPath) : false;
        $watermarkSize = $watermarkData !== false ? @getimagesizefromstring($watermarkData) : false;
    }

    $objects = [];
    $watermarkObject = null;
    $fontObject = 3 + count($pages) * 2;
    $fontBoldObject = $fontObject + 1;
    if ($watermarkData !== false && $watermarkSize !== false) {
        $watermarkObject = $fontBoldObject + 1;
    }
    $pageReferences = [];

    $wmDrawWidth = 360;
    $wmDrawHeight = $watermarkSize ? $wmDrawWidth * ($watermarkSize[1] / $watermarkSize[0]) : 0;
    $wmX = (842 - $wmDrawWidth) / 2;
    $wmY = (595 - $wmDrawHeight) / 2;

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
        $content .= "BT\n/FB 16 Tf\n30 560 Td\n16 TL\n";
        foreach ($pageLines as $lineIndex => [$line, $style]) {
            $font = $style === 'title' ? '/FB 16 Tf' : ($style === 'bold' ? '/FB 10.5 Tf' : '/F1 10.5 Tf');
            $leading = $style === 'title' ? 24 : 16;
            $content .= "{$font}\n{$leading} TL\n(" . table_pdf_escape($line) . ") Tj\nT*\n";
        }
        $content .= "ET\n";

        $objects[$pageObject] =
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] "
            . "/Resources << /Font << /F1 {$fontObject} 0 R /FB {$fontBoldObject} 0 R >>"
            . ($watermarkObject !== null ? " /XObject << /Wm {$watermarkObject} 0 R >>" : '')
            . " >> /Contents {$contentObject} 0 R >>";
        $objects[$contentObject] =
            "<< /Length " . strlen($content) . " >>\nstream\n{$content}endstream";
    }
    $objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    $objects[2] =
        '<< /Type /Pages /Kids [' . implode(' ', $pageReferences)
        . '] /Count ' . count($pages) . ' >>';
    $objects[$fontObject] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
    $objects[$fontBoldObject] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>';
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
