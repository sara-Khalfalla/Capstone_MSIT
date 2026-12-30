// Unit tests for the front-end guidance helpers (src/lib/guidance.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { latestScores, byNeed, explain, tierCounts, groupSummary } from '../../src/lib/guidance.js';

const rows = [
  { run_id: 1, student_id: 'S1', score: '10.00', tier: 'priority', factors: null },
  { run_id: 2, student_id: 'S1', score: '72.50', tier: 'on_track', factors: '{"due_steps": 4}' },
  { run_id: 2, student_id: 'S2', score: '41.20', tier: 'priority', factors: { due_steps: 4 } },
];

test('keeps only the newest run and parses scores and factors', () => {
  const { runId, byStudent } = latestScores(rows);
  assert.equal(runId, 2);
  assert.deepEqual(Object.keys(byStudent).sort(), ['S1', 'S2']);
  assert.equal(byStudent.S1.score, 72.5);
  assert.deepEqual(byStudent.S1.factors, { due_steps: 4 });
});

test('no scores means no run', () => {
  assert.deepEqual(latestScores([]), { runId: null, byStudent: {} });
});

test('sorts students most in need first', () => {
  const list = [
    { tier: 'on_track', score: 90 }, { tier: 'priority', score: 45 },
    { tier: 'check_in', score: 55 }, { tier: 'priority', score: 20 },
  ].sort(byNeed);
  assert.deepEqual(list.map(x => x.score), [20, 45, 55, 90]);
});

test('explains a score in plain language', () => {
  const lines = explain({ due_steps: 10, completed_due: 6, missed: 4, missed_last_30_days: 2, timeliness: 0.5, days_to_next_deadline: 1 });
  assert.deepEqual(lines, [
    'Completed 6 of 10 steps due',
    'Missed 4, 2 of them in the last 30 days',
    '50% of completed steps were on time',
    'Next deadline in 1 day',
  ]);
  assert.deepEqual(explain({ due_steps: 0 }), ['Nothing was due yet']);
  assert.equal(explain({ due_steps: 2, completed_due: 2, missed: 0, timeliness: 1, days_to_next_deadline: null }).at(-1), 'No upcoming deadlines');
});

test('counts tiers and summarizes groups for the fairness check', () => {
  const { byStudent } = latestScores(rows);
  assert.deepEqual(tierCounts(byStudent), { priority: 1, check_in: 0, on_track: 1 });
  const summary = groupSummary(byStudent, [
    { student_id: 'S1', applicant_type: 'US citizen IMG' },
    { student_id: 'S2', applicant_type: 'Non-US citizen IMG' },
    { student_id: 'S9', applicant_type: 'US citizen IMG' }, // no score: skipped
  ]);
  assert.deepEqual(summary.map(g => [g.group, g.students, g.meanScore, g.priorityShare]), [
    ['Non-US citizen IMG', 1, 41.2, 1],
    ['US citizen IMG', 1, 72.5, 0],
  ]);
});

test('says when steps are past the deadline and not yet done (Unit 7, G3)', () => {
  const lines = explain({ due_steps: 3, completed_due: 1, timeliness: 1, missed: 0, missed_last_30_days: 0, overdue: 2, days_to_next_deadline: 4 });
  assert.ok(lines.includes('2 steps past the deadline and not yet done'));
  assert.ok(!explain({ due_steps: 1, completed_due: 1, timeliness: 1, missed: 0, missed_last_30_days: 0, days_to_next_deadline: 4 }).some(l => l.includes('past the deadline')));
});
