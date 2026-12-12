// Veřejné nastavení portálu vlastníků pro prohlížeč.
// GET /.netlify/functions/portal-config → { url, anonKey } nebo {} (pak portál běží jako ukázka s fiktivními daty).
// anon klíč je veřejný z principu – data chrání pravidla RLS v databázi (supabase/migrations).
import { SUPA_URL, SUPA_ANON, supabaseZapnuto, json } from '../lib/supabase.mjs';

export default async () => json(supabaseZapnuto() ? { url: SUPA_URL(), anonKey: SUPA_ANON() } : {});
