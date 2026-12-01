"""Generates the Residency Path Organizer architecture diagram as SVG."""
W, H = 1600, 1160
out = []
add = out.append

def esc(s):
    return s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')

def rect(x, y, w, h, fill, stroke, rx=10, dash=None, sw=2):
    d = f' stroke-dasharray="{dash}"' if dash else ''
    add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{d}/>')

def text(x, y, s, size=15, weight='normal', fill='#1a202c', anchor='start', style='normal'):
    add(f'<text x="{x}" y="{y}" font-size="{size}" font-weight="{weight}" fill="{fill}" text-anchor="{anchor}" font-style="{style}">{esc(s)}</text>')

def box(x, y, w, h, title, lines, fill, stroke, title_fill=None, tag=None):
    rect(x, y, w, h, fill, stroke)
    rect(x, y, w, 34, title_fill or stroke, title_fill or stroke, rx=10)
    rect(x, y + 20, w, 14, title_fill or stroke, title_fill or stroke, rx=0, sw=0)
    text(x + 12, y + 23, title, 15, 'bold', '#ffffff')
    if tag:
        text(x + w - 10, y + 23, tag, 13, 'bold', '#ffffff', 'end')
    yy = y + 58
    for ln in lines:
        if ln.startswith('!'):
            text(x + 14, yy, ln[1:], 13, 'normal', '#4a5568', style='italic')
        elif ln.startswith('  ') or ln[:1].isdigit():
            text(x + 24 if ln.startswith('  ') else x + 14, yy, ln.strip(), 14)
        else:
            text(x + 14, yy, '• ' + ln, 14)
        yy += 22

def arrow(x1, y1, x2, y2, color='#2d3748', label=None, lx=None, ly=None, dash=None, both=False, anchor='start'):
    d = f' stroke-dasharray="{dash}"' if dash else ''
    ms = ' marker-start="url(#ahs)"' if both else ''
    add(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{color}" stroke-width="2.2"{d} marker-end="url(#ah)"{ms}/>')
    if label:
        text(lx if lx is not None else (x1 + x2) / 2 + 8, ly if ly is not None else (y1 + y2) / 2, label, 13, 'normal', '#2d3748', anchor)

add(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" font-family="Arial, Helvetica, sans-serif">')
add('<defs><marker id="ah" markerWidth="10" markerHeight="10" refX="9" refY="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#2d3748"/></marker>'
    '<marker id="ahs" markerWidth="10" markerHeight="10" refX="1" refY="5" orient="auto"><path d="M10,0 L0,5 L10,10 z" fill="#2d3748"/></marker></defs>')
add(f'<rect width="{W}" height="{H}" fill="#ffffff"/>')

text(W / 2, 38, 'Residency Path Organizer: System Architecture', 26, 'bold', '#1a202c', 'middle')
text(W / 2, 62, 'Layered client–server design with a managed backend; module numbers (M1–M7) match the module specifications', 14, 'normal', '#4a5568', 'middle')

# Actors
actors = [('Student', 290), ('Residency Mentor', 800), ('Administrator', 1310)]
for name, cx in actors:
    rect(cx - 110, 82, 220, 44, '#EDF2F7', '#4A5568', rx=22)
    text(cx, 110, name, 16, 'bold', '#2d3748', 'middle')

# Presentation layer
BLUE, BLUEF = '#2B6CB0', '#EBF4FF'
rect(40, 160, 1520, 300, '#F7FAFF', BLUE, dash='8 5')
text(56, 184, 'PRESENTATION LAYER', 15, 'bold', BLUE)
text(312, 184, 'React single-page app in the browser, hosted on Cloudflare Pages', 13, 'normal', BLUE)
box(80, 198, 420, 160, 'M2 Student Portal', ['Nine-phase roadmap, step cards, deadlines', 'Progress, badges, readiness factors', 'M6 consent settings ("who can see this")'], BLUEF, BLUE, tag='student')
box(590, 198, 420, 160, 'M4 Mentor Dashboard', ['Students ranked by urgency and tier', 'Student detail, milestones, notes', 'Override tier or assignment (logged)'], BLUEF, BLUE, tag='mentor')
box(1100, 198, 420, 160, 'M5 Admin Console', ['Cohorts, mentors, specialties, caseload caps', 'Trigger guidance runs, view disparity report', 'Read audit log'], BLUEF, BLUE, tag='admin')
rect(80, 378, 1440, 62, '#DBEAFE', BLUE)
text(800, 404, 'Data-access client (supabase-js): the single API seam used by every view', 15, 'bold', '#1e3a8a', 'middle')
text(800, 426, 'Sends only the signed-in user\'s token; holds no secret keys; never filters data itself', 13, 'normal', '#1e3a8a', 'middle')

# Trust boundary
add('<line x1="40" y1="498" x2="1560" y2="498" stroke="#C53030" stroke-width="2.5" stroke-dasharray="12 8"/>')
text(56, 520, 'TRUST BOUNDARY', 13, 'bold', '#C53030')
text(56, 536, 'server-side below', 12, 'normal', '#C53030')
add('<g transform="translate(0,40)">')


# Backend layer
GREEN, GREENF = '#2F855A', '#F0FFF4'
ORANGE, ORANGEF = '#C05621', '#FFFAF0'
rect(40, 510, 1520, 330, '#FAFFFB', GREEN, dash='8 5')
text(56, 534, 'APPLICATION & DATA LAYER', 15, 'bold', GREEN)
text(345, 534, 'Supabase managed backend', 13, 'normal', GREEN)
box(80, 556, 330, 260, 'M1 Authentication & Roles', ['Email + password, verified email', 'MFA required for mentors and admins', 'Issues signed token with user ID', 'Role read from database, never', '  from the browser', 'Rate-limited sign-in, password reset'], GREENF, GREEN)
box(450, 556, 620, 260, 'PostgreSQL database with Row Level Security', [], GREENF, GREEN)
cols = [['profiles (role)', 'students', 'mentors', 'roadmap_steps', 'progress'], ['consents', 'assignments', 'readiness_scores', 'overrides', 'audit_log']]
for ci, col in enumerate(cols):
    for ri, t in enumerate(col):
        rect(470 + ci * 180, 604 + ri * 34, 168, 28, '#ffffff', '#9AE6B4', rx=6, sw=1.5)
        text(480 + ci * 180, 623 + ri * 34, t, 13, 'normal', '#22543d')
notes = ['Default deny', 'No row is readable until', 'a policy allows it', 'Student: own rows only', 'Mentor: assigned students', 'who consented to share', 'Admin: all rows', 'Consent + audit (M6)']
for i, t in enumerate(notes):
    text(845, 616 + i * 24, t, 13, 'bold' if i in (0, 7) else 'normal', '#22543d')
box(1110, 556, 410, 260, 'M3 Cohort Guidance Engine', ['Edge Function, runs server-side only', '1. Readiness score per student', '2. Support tier (on track / check-in /', '   priority)', '3. Capacity-limited mentor assignment', '4. Disparity report across groups', '!Uses service key from server secrets'], ORANGEF, ORANGE)
arrow(410, 690, 450, 690, both=True)
text(430, 716, 'user ID', 12, 'normal', '#2d3748', 'middle')
arrow(1070, 650, 1110, 650)
text(1090, 638, 'reads', 12, 'normal', '#2d3748', 'middle')
add('<line x1="1110" y1="740" x2="1070" y2="740" stroke="#2d3748" stroke-width="2.2" marker-end="url(#ah)"/>')
text(1090, 762, 'writes', 12, 'normal', '#2d3748', 'middle')

# DevOps layer
GRAY, GRAYF = '#4A5568', '#F7FAFC'
rect(40, 872, 1520, 228, '#FBFBFC', GRAY, dash='8 5')
text(56, 896, 'DEVELOPMENT AND DELIVERY', 15, 'bold', GRAY)
box(80, 912, 330, 160, 'GitHub repository', ['main: stable, submitted work', 'develop: integration', 'feature/*: one change each', 'Pull requests, clear commits'], GRAYF, GRAY)
box(450, 912, 330, 160, 'GitHub Actions (CI)', ['Install and build on every push', 'Unit tests (algorithm, UI)', 'Role-based access tests', 'Dependency alerts'], GRAYF, GRAY)
box(820, 912, 300, 160, 'Cloudflare Pages (CD)', ['Deploys front end from main', 'HTTPS by default', 'Secrets kept out of the', '  repository'], GRAYF, GRAY)
box(1160, 912, 360, 160, 'M7 Synthetic Data Generator', ['Python with Faker and pandas', 'Generates 500 students, 25 mentors', 'Seeds development and test', '  databases only; no real records'], GRAYF, GRAY)
arrow(410, 992, 450, 992)
arrow(780, 992, 820, 992)
add('<polyline points="1200,912 1200,856 960,856" fill="none" stroke="#2d3748" stroke-width="2.2" stroke-dasharray="6 4"/>')
arrow(960, 856, 960, 818, dash='6 4')
text(1010, 852, 'seeds test data', 12, 'normal', '#2d3748')
add('</g>')
for name, cx in actors:
    arrow(cx, 126, cx, 196)
arrow(330, 440, 330, 594)
text(340, 482, 'sign-in, token refresh', 13, 'normal', '#2d3748')
arrow(800, 440, 800, 594)
text(810, 482, 'HTTPS (TLS) queries with user token', 13, 'normal', '#2d3748')
arrow(1305, 440, 1305, 594)
text(1315, 482, 'admin: run guidance', 13, 'normal', '#2d3748')
add('</svg>')

open('/home/claude/u3/architecture.svg', 'w').write('\n'.join(out))
print('ok')
