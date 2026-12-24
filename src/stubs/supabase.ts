// Demo-only build: no database client is bundled.
export const createClient = () => { throw new Error('Supabase is not included in the demo build'); };
export type SupabaseClient = never;
export type Session = never;
