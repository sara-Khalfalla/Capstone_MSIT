// Mentor downloads: caseload as CSV, one student's report as PDF.
// Built in the browser from data the mentor is already allowed to see (RLS),
// so exports never include students who have not consented to share progress.
import { fmtDate, fmtDateTime, MATCH_LABEL } from './format.js';

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const csvCell = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function exportCaseloadCsv(mentor, rows) {
  const header = ['student_id', 'name', 'email', 'applicant_type', 'needs_visa_sponsorship', 'first_choice_specialty',
    'second_choice_specialty', 'steps_completed', 'steps_missed', 'steps_pending', 'completion_pct',
    'next_deadline', 'next_step', 'match_status', 'soap', 'last_contact'];
  const lines = rows.map(r => [
    r.student_id, r.name, r.email, r.applicant_type, r.needs_visa_sponsorship ? 'yes' : 'no',
    r.first_choice_specialty, r.second_choice_specialty, r.completed, r.missed, r.total - r.completed - r.missed,
    r.total ? Math.round((r.completed / r.total) * 100) : 0, r.next?.due_date ?? '', r.next?.title ?? '',
    r.match ? MATCH_LABEL[r.match.status] : 'Not reported', r.match?.soap_participating ? 'yes' : 'no',
    r.lastContact ?? '',
  ].map(csvCell).join(','));
  const csv = '﻿' + [header.join(','), ...lines].join('\r\n');
  const stamp = new Date().toISOString().slice(0, 10);
  download(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${mentor.mentor_id}_assigned_students_${stamp}.csv`);
}

export async function exportStudentPdf(mentor, student, steps, progress, match) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  const W = doc.internal.pageSize.getWidth();
  const teal = [15, 118, 110];

  doc.setFillColor(...teal); doc.rect(0, 0, W, 70, 'F');
  doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(18);
  doc.text('Student progress report', 40, 38);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
  doc.text(`Residency Path Organizer · prepared for ${mentor.name} · ${fmtDateTime(new Date())}`, 40, 56);

  const done = progress.filter(p => p.status === 'completed').length;
  const missed = progress.filter(p => p.status === 'missed').length;
  doc.setTextColor(30); doc.setFontSize(14); doc.setFont('helvetica', 'bold');
  doc.text(student.name, 40, 100);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(80);
  const info = [
    `${student.student_id} · ${student.email}`,
    `${student.applicant_type} · visa sponsorship ${student.needs_visa_sponsorship ? 'needed' : 'not needed'}`,
    `First choice ${student.first_choice_specialty} · second choice ${student.second_choice_specialty}`,
    `Progress: ${done} of ${steps.length} steps completed (${Math.round((done / steps.length) * 100)}%), ${missed} missed`,
    `Match outcome: ${match ? MATCH_LABEL[match.status] + (match.specialty ? ` · ${match.specialty}` : '') + (match.program ? ` · ${match.program}` : '') + (match.soap_participating ? ' · taking part in SOAP' : '') : 'not reported yet'}`,
  ];
  info.forEach((line, i) => doc.text(line, 40, 118 + i * 15));

  const byStep = Object.fromEntries(progress.map(p => [p.step_id, p]));
  autoTable(doc, {
    startY: 200,
    head: [['Step', 'Phase', 'Title', 'Due', 'Status', 'Completed', 'Note']],
    body: steps.map(s => {
      const p = byStep[s.step_id] ?? {};
      return [s.step_id, s.phase, s.title, fmtDate(s.due_date), p.status ?? 'pending', p.completed_on ? fmtDate(p.completed_on) : '', p.note ?? ''];
    }),
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: teal },
    columnStyles: { 2: { cellWidth: 150 }, 6: { cellWidth: 110 } },
    didParseCell: (d) => {
      if (d.section === 'body' && d.column.index === 4) {
        d.cell.styles.textColor = d.cell.raw === 'missed' ? [190, 18, 60] : d.cell.raw === 'completed' ? teal : [80, 80, 80];
        d.cell.styles.fontStyle = 'bold';
      }
    },
  });

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); doc.setFontSize(8); doc.setTextColor(140);
    doc.text('Synthetic data · shared with the student\'s consent · do not forward', 40, doc.internal.pageSize.getHeight() - 20);
    doc.text(`Page ${i} of ${pages}`, W - 80, doc.internal.pageSize.getHeight() - 20);
  }
  doc.save(`${student.student_id}_${student.name.replace(/\s+/g, '_')}_report.pdf`);
}
