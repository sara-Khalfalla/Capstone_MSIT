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
    'status', 'current_stage', 'next_deadline', 'next_step', 'match_status', 'soap', 'last_activity', 'last_message'];
  const lines = rows.map(r => [
    r.student_id, r.name, r.email, r.applicant_type, r.needs_visa_sponsorship ? 'yes' : 'no',
    r.first_choice_specialty, r.second_choice_specialty, r.completed, r.missed, r.total - r.completed - r.missed,
    r.total ? Math.round((r.completed / r.total) * 100) : 0, r.status?.label ?? '', r.stage ?? '', r.next?.due_date ?? '', r.next?.title ?? '',
    r.match ? MATCH_LABEL[r.match.status] : 'Not reported', r.match?.soap_participating ? 'yes' : 'no',
    r.lastActivity ?? '', r.info?.last ?? '',
  ].map(csvCell).join(','));
  const csv = '﻿' + [header.join(','), ...lines].join('\r\n');
  const stamp = new Date().toISOString().slice(0, 10);
  download(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${mentor.mentor_id}_assigned_students_${stamp}.csv`);
}

export async function exportStudentPdf(mentor, student, steps, progress, match, messages = [], notes = []) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const navy = [30, 27, 75];
  const muted = [90, 90, 130];
  const L = 56;
  const byStep = Object.fromEntries(progress.map(p => [p.step_id, p]));
  const done = progress.filter(p => p.status === 'completed').length;
  const pct = steps.length ? Math.round((done / steps.length) * 100) : 0;
  const firstOpen = steps.find(s => byStep[s.step_id]?.status !== 'completed');
  const lastDone = progress.map(p => p.completed_on).filter(Boolean).sort().pop();
  let y = 70;

  doc.setTextColor(...navy); doc.setFont('helvetica', 'bold'); doc.setFontSize(22);
  doc.text(student.name, L, y); y += 22;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...muted);
  doc.text(`${student.email} · ${student.applicant_type} · Mentor: ${mentor.name}`, L, y); y += 20;
  doc.setTextColor(...navy);
  doc.text(`Overall progress: `, L, y);
  doc.setFont('helvetica', 'bold'); doc.text(`${pct}%`, L + 85, y);
  doc.setFont('helvetica', 'normal');
  doc.text(`·  ${student.status?.label ?? ''}  ·  Last activity: ${lastDone ? fmtDate(lastDone) : '—'}`, L + 112, y); y += 18;
  doc.text('Current stage: ', L, y);
  const stage = student.stage ?? (firstOpen ? `Phase ${firstOpen.phase} · ${firstOpen.phase_name}` : 'Roadmap complete');
  doc.setFont('helvetica', 'bold');
  doc.text(stage, L + 72, y);
  const stageW = doc.getTextWidth(stage);
  doc.setFont('helvetica', 'normal');
  doc.text(`(${done}/${steps.length} steps)`, L + 72 + stageW + 6, y); y += 18;
  doc.text(`Specialty choices: ${student.first_choice_specialty} (first), ${student.second_choice_specialty} (second) · Visa sponsorship ${student.needs_visa_sponsorship ? 'needed' : 'not needed'}`, L, y); y += 18;
  doc.text(`Match outcome: ${match ? MATCH_LABEL[match.status] + (match.specialty ? ` · ${match.specialty}` : '') + (match.program ? ` · ${match.program}` : '') + (match.soap_participating ? ' · taking part in SOAP' : '') : 'not reported yet'}`, L, y); y += 28;

  const heading = (t) => { doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...navy); doc.text(t, L, y); y += 8; doc.setFont('helvetica', 'normal'); doc.setFontSize(10); };

  heading('Phase progress');
  const phases = [...new Set(steps.map(s => s.phase))].map(ph => {
    const ps = steps.filter(s => s.phase === ph);
    return [`Phase ${ph} — ${ps[0].phase_name}`, `${ps.filter(s => byStep[s.step_id]?.status === 'completed').length}/${ps.length}`];
  });
  autoTable(doc, {
    startY: y, margin: { left: L, right: L }, body: phases, theme: 'plain',
    styles: { fontSize: 9.5, textColor: navy, cellPadding: { top: 4, bottom: 4, left: 2, right: 2 }, lineColor: [225, 225, 235], lineWidth: { bottom: 0.5 } },
    columnStyles: { 1: { halign: 'right', cellWidth: 50 } },
  });
  y = doc.lastAutoTable.finalY + 24;

  const open = steps.filter(s => byStep[s.step_id]?.status !== 'completed');
  heading('Open and missed steps');
  autoTable(doc, {
    startY: y, margin: { left: L, right: L }, theme: 'plain',
    head: [['Step', 'Due', 'Status']],
    body: open.map(s => [s.title, fmtDate(s.due_date), byStep[s.step_id]?.status ?? 'pending']),
    styles: { fontSize: 9, textColor: navy, cellPadding: 3, lineColor: [225, 225, 235], lineWidth: { bottom: 0.5 } },
    headStyles: { textColor: muted, fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 300 } },
    didParseCell: (d) => { if (d.section === 'body' && d.column.index === 2 && d.cell.raw === 'missed') d.cell.styles.textColor = [190, 18, 60]; },
  });
  y = doc.lastAutoTable.finalY + 24;

  const pageCheck = (need) => { if (y + need > H - 60) { doc.addPage(); y = 60; } };
  pageCheck(80);
  heading('Mentor notes');
  if (!notes.length) { doc.setTextColor(...muted); doc.text('•  None', L + 6, y + 8); y += 26; }
  else {
    autoTable(doc, {
      startY: y, margin: { left: L, right: L }, theme: 'plain',
      body: notes.map(n => [fmtDate(n.created_at), { note: 'Note', concern: 'Concern', follow_up: n.resolved ? 'Follow-up (done)' : 'Follow-up' }[n.kind], n.body]),
      styles: { fontSize: 8.5, textColor: navy, cellPadding: 3, lineColor: [225, 225, 235], lineWidth: { bottom: 0.5 } },
      columnStyles: { 0: { cellWidth: 80 }, 1: { cellWidth: 80 } },
    });
    y = doc.lastAutoTable.finalY + 24;
  }
  const stepNotes = steps.filter(s => byStep[s.step_id]?.note);
  if (stepNotes.length) {
    pageCheck(60);
    heading('Student notes on roadmap steps');
    autoTable(doc, {
      startY: y, margin: { left: L, right: L }, theme: 'plain',
      body: stepNotes.map(s => [s.title, byStep[s.step_id].note]),
      styles: { fontSize: 8.5, textColor: navy, cellPadding: 3, lineColor: [225, 225, 235], lineWidth: { bottom: 0.5 } },
      columnStyles: { 0: { cellWidth: 180 } },
    });
    y = doc.lastAutoTable.finalY + 24;
  }

  pageCheck(80);
  heading('Message history');
  const recent = messages.slice(-8);
  if (!recent.length) { doc.setTextColor(...muted); doc.text('•  None', L + 6, y + 8); y += 20; }
  else {
    autoTable(doc, {
      startY: y, margin: { left: L, right: L }, theme: 'plain',
      body: recent.map(m => [fmtDateTime(m.created_at), m.sender_role === 'mentor' ? 'Mentor' : 'Student',
        (m.kind === 'urgent' ? '[Urgent] ' : m.kind === 'meeting_request' ? `[Meeting ${fmtDateTime(m.meeting_at)} · ${m.meeting_status}] ` : '') + (m.body ?? '')]),
      styles: { fontSize: 8.5, textColor: navy, cellPadding: 3, lineColor: [225, 225, 235], lineWidth: { bottom: 0.5 } },
      columnStyles: { 0: { cellWidth: 105 }, 1: { cellWidth: 50 } },
    });
  }

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); doc.setFontSize(8); doc.setTextColor(140);
    doc.text(`${fmtDateTime(new Date())}`, L, 30);
    doc.text(`${student.name} — Progress report`, W / 2, 30, { align: 'center' });
    doc.text('Residency Path Organizer · synthetic data · shared with the student\'s consent', L, H - 28);
    doc.text(`${i}/${pages}`, W - L, H - 28, { align: 'right' });
  }
  doc.save(`${student.student_id}_${student.name.replace(/\s+/g, '_')}_progress_report.pdf`);
}
