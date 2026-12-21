// Build-time settings (configuration management, Unit 6). Everything prefixed
// VITE_ is read when the app is built and shipped to the browser, so only
// public values belong here. Set them in .env.local for local work and as
// repository variables in GitHub for the deployed build.

// Feature toggle: guidance views (readiness scores, run comparison). On unless
// set to "false", so the release can be switched off without a code change.
export const GUIDANCE_ENABLED = import.meta.env.VITE_ENABLE_GUIDANCE !== 'false';
