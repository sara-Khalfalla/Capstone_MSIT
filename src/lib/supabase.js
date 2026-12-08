// Single data-access client for the whole app (architecture: presentation layer).
// It carries only the anon key and the signed-in user's session token; every
// query is filtered by Row Level Security in the database.
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isConfigured = Boolean(url && anonKey);
export const supabase = isConfigured ? createClient(url, anonKey) : null;
