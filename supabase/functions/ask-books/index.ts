// Supabase Edge Function: passes one turn of an "Ask about your books" chat to Claude.
//
// Deploy:   supabase functions deploy ask-books   (uses the same ANTHROPIC_API_KEY as scan-receipt)
// supabase/config.toml turns off the gateway's legacy JWT check, as for scan-receipt; the handler
// checks the signed-in user itself. It never touches the database: Claude asks for lookups and the
// app runs them on the books it already has open (see src/lib/askBooks.ts).
import Anthropic from "npm:@anthropic-ai/sdk@1.8.0";
import { createClient } from "npm:@supabase/supabase-js@2.119.0";
import { createHandler, type CreateMessage } from "./handler.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVER_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");

Deno.serve(
  createHandler({
    authenticate: async (req) => {
      const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
      const key = SERVER_KEY ?? req.headers.get("apikey");
      if (!token || !key || !SUPABASE_URL) return false;
      const auth = createClient(SUPABASE_URL, key, {
        auth: { persistSession: false, autoRefreshToken: false },
      }).auth;
      const { data, error } = await auth.getUser(token);
      return !error && Boolean(data.user);
    },
    apiKey: () => Deno.env.get("ANTHROPIC_API_KEY"),
    createMessage: (apiKey) => {
      const client = new Anthropic({ apiKey });
      return ((params) => client.beta.messages.create(params as never)) as CreateMessage;
    },
  }),
);
