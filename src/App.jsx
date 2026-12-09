import { useEffect, useState } from 'react';
import { supabase, isConfigured } from './lib/supabase.js';
import SignIn from './components/SignIn.jsx';
import Layout from './components/Layout.jsx';
import StudentPortal from './components/StudentPortal.jsx';
import MentorDashboard from './components/MentorDashboard.jsx';
import AdminConsole from './components/AdminConsole.jsx';

// Routes each signed-in user to the view for their role. The role is read from
// the profiles table (protected by RLS), never from anything the browser sends.
export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isConfigured) { setLoading(false); return; }
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setLoading(false); });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      // Record each new sign-in once in the activity log (shown to administrators).
      if (event === 'SIGNED_IN' && s) {
        const key = `rpo-signin-${s.user.id}-${s.user.last_sign_in_at}`;
        try {
          if (!sessionStorage.getItem(key)) { sessionStorage.setItem(key, '1'); setTimeout(() => supabase.rpc('log_sign_in').then(() => {}), 0); }
        } catch { /* storage unavailable: skip logging */ }
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) { setProfile(null); return; }
    setError('');
    supabase.from('profiles').select('id, role, display_name, avatar_path').eq('id', session.user.id).single()
      .then(({ data, error: e }) => {
        if (e) setError('Your account has no profile yet. Ask an administrator to set up your access.');
        setProfile(data ?? null);
      });
  }, [session]);

  if (!isConfigured) return <ConfigNotice />;
  if (loading) return <Centered><span className="animate-pulse">Loading…</span></Centered>;
  if (!session) return <SignIn />;
  if (!profile) return <Centered>{error || 'Loading your profile…'}</Centered>;

  const View = { student: StudentPortal, mentor: MentorDashboard, admin: AdminConsole }[profile.role];
  return (
    <Layout profile={profile} email={session.user.email} onSignOut={() => supabase.auth.signOut()}>
      <View profile={profile} onProfileChange={(patch) => setProfile(p => ({ ...p, ...patch }))} />
    </Layout>
  );
}

function Centered({ children }) {
  return <div className="min-h-screen grid place-items-center text-slate-500">{children}</div>;
}

function ConfigNotice() {
  return (
    <Centered>
      <div className="max-w-md rounded-xl border border-amber-300 bg-amber-50 p-6 text-amber-900">
        <h1 className="font-semibold mb-2">Supabase is not configured</h1>
        <p className="text-sm">Copy <code>.env.example</code> to <code>.env.local</code>, add the project URL and
          anon key, then restart <code>npm run dev</code>.</p>
      </div>
    </Centered>
  );
}
