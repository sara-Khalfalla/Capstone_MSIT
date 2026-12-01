"""Entity-relationship diagram for the Residency Path Organizer database."""
W, H = 1500, 1050
o = []
a = o.append
esc = lambda s: s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')

ENT = {
    # name: (x, y, [fields]) ; PK marked with *, FK with >
    'profiles': (60, 90, ['*id', 'role (student | mentor | admin)', 'display_name', 'mfa_enabled']),
    'students': (60, 380, ['*student_id', '>profile_id', 'applicant_type', 'needs_visa_sponsorship', 'first_choice_specialty', 'second_choice_specialty']),
    'consents': (60, 720, ['*>student_id', 'share_with_mentor', 'updated_at']),
    'roadmap_steps': (560, 90, ['*step_id', 'phase', 'title', 'due_date']),
    'progress': (560, 330, ['*>student_id', '*>step_id', 'status', 'completed_on', 'note']),
    'readiness_scores': (560, 600, ['*run_id', '*>student_id', 'score', 'tier', 'factors']),
    'mentors': (1060, 90, ['*mentor_id', '>profile_id', 'specialty', 'caseload_cap']),
    'assignments': (1060, 330, ['*run_id', '*>student_id', '>mentor_id', 'specialty_fit']),
    'overrides': (1060, 580, ['*id', '>student_id', '>mentor_id', 'field', 'reason', 'created_at']),
    'audit_log': (1060, 820, ['*id', '>actor_id', 'action', 'target', 'created_at']),
}
BW = 380
ROW = 24

ENT = {k: (x, y + 40, f) for k, (x, y, f) in ENT.items()}

def ent_h(fields):
    return 38 + ROW * len(fields) + 10

def anchor(name, side):
    x, y, f = ENT[name]
    h = ent_h(f)
    return {'l': (x, y + h / 2), 'r': (x + BW, y + h / 2), 't': (x + BW / 2, y), 'b': (x + BW / 2, y + h)}[side]

a(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" font-family="Arial, Helvetica, sans-serif">')
a(f'<rect width="{W}" height="{H}" fill="#fff"/>')
a(f'<text x="{W/2}" y="40" font-size="24" font-weight="bold" text-anchor="middle" fill="#1a202c">Residency Path Organizer: Entity-Relationship Diagram</text>')
a(f'<text x="{W/2}" y="64" font-size="14" text-anchor="middle" fill="#4a5568">PK = primary key, FK = foreign key; every table has Row Level Security enabled</text>')

RELS = [
    ('profiles', 'b', 'students', 't', '1', '0..1'),
    ('students', 'b', 'consents', 't', '1', '1'),
    ('students', 'r', 'progress', 'l', '1', 'N'),
    ('roadmap_steps', 'b', 'progress', 't', '1', 'N'),
    ('students', 'r', 'readiness_scores', 'l', '1', 'N'),
    ('mentors', 'b', 'assignments', 't', '1', 'N'),
    ('progress', 'r', 'assignments', 'l', None, None),
    ('assignments', 'b', 'overrides', 't', '1', 'N'),
    ('overrides', 'b', 'audit_log', 't', '1', '1'),
]

def line(n1, s1, n2, s2, c1, c2):
    x1, y1 = anchor(n1, s1)
    x2, y2 = anchor(n2, s2)
    if n1 == 'progress' and n2 == 'assignments':
        return
    if s1 in 'tb':
        my = (y1 + y2) / 2
        pts = f'{x1},{y1} {x1},{my} {x2},{my} {x2},{y2}'
    else:
        mx = (x1 + x2) / 2
        pts = f'{x1},{y1} {mx},{y1} {mx},{y2} {x2},{y2}'
    a(f'<polyline points="{pts}" fill="none" stroke="#4a5568" stroke-width="2"/>')
    def lab(x, y, t, dx, dy):
        if t:
            a(f'<text x="{x+dx}" y="{y+dy}" font-size="14" font-weight="bold" fill="#2b6cb0">{t}</text>')
    if s1 in 'tb':
        lab(x1, y1, c1, 8, 18 if s1 == 'b' else -6)
        lab(x2, y2, c2, -22 if abs(y2 - y1) < 60 else 8, -8 if s2 == 't' else 18)
    else:
        lab(x1, y1, c1, 6, -6)
        lab(x2, y2, c2, -40, -6)

px, py = anchor('profiles', 't')
mx, my = anchor('mentors', 't')
a(f'<polyline points="{px+120},{py} {px+120},{py-26} {mx+120},{py-26} {mx+120},{my}" fill="none" stroke="#4a5568" stroke-width="2"/>')
a(f'<text x="{px+128}" y="{py-8}" font-size="14" font-weight="bold" fill="#2b6cb0">1</text>')
a(f'<text x="{mx+128}" y="{my-8}" font-size="14" font-weight="bold" fill="#2b6cb0">0..1</text>')
# students -> readiness_scores and students -> assignments need routing around
for r in RELS:
    line(*r)
# students to assignments (long route along bottom of middle column)
sx, sy = anchor('students', 'r')
ax, ay = anchor('assignments', 'l')
a(f'<polyline points="{sx},{sy+40} 520,{sy+40} 520,560 1020,560 1020,{ay} {ax},{ay}" fill="none" stroke="#4a5568" stroke-width="2"/>')
a(f'<text x="{sx+6}" y="{sy+34}" font-size="14" font-weight="bold" fill="#2b6cb0">1</text>')
a(f'<text x="{ax-30}" y="{ay-6}" font-size="14" font-weight="bold" fill="#2b6cb0">N</text>')

for name, (x, y, fields) in ENT.items():
    h = ent_h(fields)
    a(f'<rect x="{x}" y="{y}" width="{BW}" height="{h}" rx="8" fill="#F7FAFC" stroke="#2F855A" stroke-width="2"/>')
    a(f'<rect x="{x}" y="{y}" width="{BW}" height="34" rx="8" fill="#2F855A"/>')
    a(f'<rect x="{x}" y="{y+20}" width="{BW}" height="14" fill="#2F855A"/>')
    a(f'<text x="{x+12}" y="{y+23}" font-size="16" font-weight="bold" fill="#fff">{name}</text>')
    yy = y + 58
    for f in fields:
        pk = f.startswith('*')
        f2 = f.lstrip('*')
        fk = f2.startswith('>')
        f2 = f2.lstrip('>')
        tag = ('PK ' if pk else '') + ('FK' if fk else '')
        a(f'<text x="{x+12}" y="{yy}" font-size="14" font-weight="{"bold" if pk else "normal"}" fill="#1a202c">{esc(f2)}</text>')
        if tag.strip():
            a(f'<text x="{x+BW-12}" y="{yy}" font-size="12" font-weight="bold" text-anchor="end" fill="#C05621">{tag.strip()}</text>')
        yy += ROW
a('</svg>')
open('/home/claude/u3/er.svg', 'w').write('\n'.join(o))
print('ok')
