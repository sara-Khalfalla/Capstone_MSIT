// Wellbeing and counseling: links to independent, confidential services outside RPO.
// Nothing is shared with RPO, mentors or the program when a student uses them.
const SERVICES = [
  {
    name: 'Physician Support Line',
    what: 'Free, confidential and anonymous peer support from volunteer psychiatrists for US physicians and medical students. No appointment needed.',
    href: 'https://www.physiciansupportline.com/',
    phone: '1-888-409-0141',
  },
  {
    name: 'Find A Helpline',
    what: 'Free directory of confidential support lines by country, for students living outside the US.',
    href: 'https://findahelpline.com/',
  },
];

export default function SupportCard() {
  return (
    <section className="overflow-hidden rounded-xl border border-violet-200 bg-gradient-to-br from-violet-50 to-white shadow-sm transition-shadow hover:shadow-md">
      <div className="p-5">
        <div className="mb-2 flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-full bg-violet-100 text-violet-700" aria-hidden="true">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 21s-7-4.5-9.5-9A5.5 5.5 0 0 1 12 6a5.5 5.5 0 0 1 9.5 6c-2.5 4.5-9.5 9-9.5 9z" /></svg>
          </span>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-violet-900">Wellbeing and counseling</h2>
        </div>
        <p className="text-sm text-slate-600">The Match is demanding. Talking to someone helps, and these services are independent of RPO: nothing you share there reaches your mentor or program.</p>
        <ul className="mt-4 space-y-3">
          {SERVICES.map(s => (
            <li key={s.name} className="rounded-lg bg-white p-3 ring-1 ring-violet-100">
              <p className="font-medium text-slate-900">{s.name}</p>
              <p className="text-xs text-slate-600">{s.what}</p>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
                <a href={s.href} target="_blank" rel="noreferrer" className="rounded-lg bg-violet-700 px-3 py-1 text-xs font-medium text-white transition hover:bg-violet-800">Open website ↗</a>
                {s.phone && <a href={`tel:${s.phone.replace(/-/g, '')}`} className="text-xs font-medium text-violet-800 underline">Call {s.phone}</a>}
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-slate-500">In an emergency in the US, call or text 988, or call your local emergency number.</p>
      </div>
    </section>
  );
}
