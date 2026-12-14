import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const configured = Boolean(url && key && !url.includes("YOUR-PROJECT") && !key.includes("YOUR_KEY"));
export const supabase = configured ? createClient(url, key) : null;

export function tokenKey(slug) {
  return `secret-santa-token:${slug}`;
}