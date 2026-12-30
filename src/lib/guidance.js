// Front-end side of the cohort guidance engine (M3). The engine runs as a batch
// job (rpo_engine/) and writes readiness_scores and assignment runs to the
// database; these helpers turn those rows into what mentors and the program
// office see. Pure functions, so they are unit-tested in tests/ui/.

export const TIERS = {
  priority: { id: 'priority', label: 'Priority', tone: 'rose', rank: 0 },
  check_in: { id: 'check_in', label: 'Check in', tone: 'amber', rank: 1 },
  on_track: { id: 'on_track', label: 'On track', tone: 'teal', rank: 2 },
};

// Keep only the newest run's scores, keyed by student.
export function latestScores(rows) {
  if (!rows?.length) return { runId: null, byStudent: {} };
  const runId = Math.max(...rows.map(r => r.run_id));
  const byStudent = {};
  for (const r of rows) {
    if (r.run_id !== runId) continue;
    const factors = typeof r.factors === 'string' ? JSON.parse(r.factors) : r.factors;
    byStudent[r.student_id] = { ...r, score: Number(r.score), factors: factors ?? {} };
  }
  return { runId, byStudent };
}

// Most in need first: priority before check in before on track, lowest score first.
export function byNeed(a, b) {
  return (TIERS[a.tier]?.rank ?? 3) - (TIERS[b.tier]?.rank ?? 3) || a.score - b.score;
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Plain-language reasons behind a score (FR-05: mentors see why, not just a number).
export function explain(f) {
  if (!f) return [];
  if (!f.due_steps) return ['Nothing was due yet'];
  const lines = [`Completed ${f.completed_due} of ${plural(f.due_steps, 'step')} due`];
  if (f.missed) lines.push(`Missed ${f.missed}, ${f.missed_last_30_days} of them in the last 30 days`);
  if (f.overdue) lines.push(`${plural(f.overdue, 'step')} past the deadline and not yet done`);
  if (f.completed_due) lines.push(`${Math.round(f.timeliness * 100)}% of completed steps were on time`);
  lines.push(f.days_to_next_deadline == null ? 'No upcoming deadlines'
    : f.days_to_next_deadline === 0 ? 'Next deadline is today'
    : `Next deadline in ${plural(f.days_to_next_deadline, 'day')}`);
  return lines;
}

export function tierCounts(byStudent) {
  const counts = { priority: 0, check_in: 0, on_track: 0 };
  for (const s of Object.values(byStudent)) if (s.tier in counts) counts[s.tier] += 1;
  return counts;
}

// Fairness check for the admin console: the score should not differ by group.
export function groupSummary(byStudent, students, key = 'applicant_type') {
  const groups = {};
  for (const st of students) {
    const s = byStudent[st.student_id];
    if (!s) continue;
    const g = (groups[st[key]] ??= { group: st[key], students: 0, total: 0, priority: 0 });
    g.students += 1; g.total += s.score; g.priority += s.tier === 'priority';
  }
  return Object.values(groups)
    .map(g => ({ group: g.group, students: g.students, meanScore: g.total / g.students, priorityShare: g.priority / g.students }))
    .sort((a, b) => a.group.localeCompare(b.group));
}
