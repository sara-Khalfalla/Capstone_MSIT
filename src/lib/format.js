// Shared formatting for dates and activity-log entries.
export const todayISO = () => new Date().toISOString().slice(0, 10);

export const fmtDate = (d) => d
  ? new Date(String(d).length === 10 ? d + 'T00:00:00' : d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  : '—';

export const fmtDateTime = (d) => d
  ? new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
  : '—';

export function timeAgo(d) {
  if (!d) return 'never';
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const days = Math.floor(s / 86400);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

export const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000);

// Turns an audit_log row into a short sentence for the admin activity feed.
export function describeAction(action, detail) {
  const q = detail ? `“${detail}”` : '';
  const map = {
    'auth.sign_in': 'signed in',
    'progress.completed': `completed ${q}`,
    'progress.pending': `reopened ${q}`,
    'progress.missed': `marked ${q} as missed`,
    'progress.note': `added a note to ${q}`,
    'consent.granted': 'turned progress sharing on',
    'consent.withdrawn': 'turned progress sharing off',
    'consents.update': 'changed progress sharing',
    'consents.insert': 'set progress sharing',
    'match.matched': `reported a match${detail ? ` (${detail})` : ''}`,
    'match.partially_matched': `reported a partial match${detail ? ` (${detail})` : ''}`,
    'match.unmatched': `reported not matching${detail ? ` (${detail})` : ''}`,
    'message.message': 'sent a message',
    'message.urgent': 'sent an urgent request',
    'message.meeting_request': `requested a meeting${detail ? ` for ${detail}` : ''}`,
    'meeting.confirmed': 'confirmed a meeting',
    'meeting.held': 'marked a meeting as held',
    'meeting.missed': 'marked a meeting as missed',
    'overrides.insert': 'recorded an override',
    'note.note': 'added a note',
    'note.concern': 'flagged a concern',
    'note.follow_up': 'added a follow-up',
  };
  return map[action] ?? action;
}

export const MATCH_LABEL = {
  matched: 'Matched',
  partially_matched: 'Partially matched',
  unmatched: 'Did not match',
};
