-- Link the three demo sign-ins to roles and records.
-- First create these users in Supabase (Authentication > Users > Add user,
-- with "Auto Confirm User" ticked), then run this file:
--   student.demo@example.edu   -> student S0255 (consents; assigned to M003)
--   mentor.demo@example.edu    -> mentor M003 (Internal Medicine; 20 students, 16 consenting)
--   admin.demo@example.edu     -> administrator
-- All three are synthetic test accounts. No real people or institutions.

begin;

-- In case the users were created before the schema existed.
insert into public.profiles (id, display_name)
select id, split_part(email, '@', 1) from auth.users
on conflict (id) do nothing;

update public.profiles p set role = 'student', display_name = 'Samantha Patterson (demo)'
from auth.users u where u.id = p.id and u.email = 'student.demo@example.edu';

update public.profiles p set role = 'mentor', display_name = 'Dr. Lauren Meyer (demo)'
from auth.users u where u.id = p.id and u.email = 'mentor.demo@example.edu';

update public.profiles p set role = 'admin', display_name = 'Program Administrator (demo)'
from auth.users u where u.id = p.id and u.email = 'admin.demo@example.edu';

update public.students set profile_id = (select id from auth.users where email = 'student.demo@example.edu')
where student_id = 'S0255';

update public.mentors set profile_id = (select id from auth.users where email = 'mentor.demo@example.edu')
where mentor_id = 'M003';

commit;

-- Check: should list three rows with the right roles.
select u.email, p.role, p.display_name
from auth.users u join public.profiles p on p.id = u.id
where u.email like '%.demo@example.edu'
order by p.role;
