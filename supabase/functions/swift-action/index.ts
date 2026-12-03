import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

type Role = "guest" | "employee" | "admin";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const CHAT_WEBHOOK_PATH =
  "/webhook/721cd4d6-5bf3-4ede-91c7-8e479e293644";
const CHAT_TIMEOUT_MS = 60_000;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function isRole(value: unknown): value is Role {
  return value === "guest" || value === "employee" || value === "admin";
}

function getN8nEndpoint(baseUrl: string): string | null {
  try {
    const url = new URL(baseUrl);
    if (
      url.protocol !== "https:" ||
      !url.hostname ||
      url.username ||
      url.password ||
      (url.pathname !== "/" && url.pathname !== "") ||
      url.search ||
      url.hash
    ) {
      return null;
    }

    return `${url.origin}${CHAT_WEBHOOK_PATH}`;
  } catch {
    return null;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return json({ error: "method_not_allowed" }, 405);
  }

  const authorization = req.headers.get("Authorization") ?? "";
  if (!authorization.startsWith("Bearer ")) {
    return json({ error: "unauthorized" }, 401);
  }
  const accessToken = authorization.slice("Bearer ".length).trim();
  if (!accessToken) {
    return json({ error: "unauthorized" }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !supabaseAnonKey) {
    return json({ error: "supabase_not_configured" }, 500);
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let authenticatedUser: { id: string };
  try {
    const { data: authData, error: authError } =
      await supabase.auth.getUser(accessToken);
    if (authError || !authData.user) {
      return json({ error: "unauthorized" }, 401);
    }
    authenticatedUser = authData.user;
  } catch {
    return json({ error: "auth_validation_failed" }, 502);
  }

  let profile: { role: unknown } | null;
  try {
    const { data, error: profileError } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", authenticatedUser.id)
      .maybeSingle();

    if (profileError) {
      return json({ error: "profile_lookup_failed" }, 500);
    }
    profile = data;
  } catch {
    return json({ error: "profile_lookup_failed" }, 500);
  }

  if (!profile || !isRole(profile.role)) {
    return json({ error: "profile_not_found_or_invalid_role" }, 403);
  }
  if (profile.role !== "admin") {
    return json({ error: "forbidden" }, 403);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ error: "invalid_request" }, 400);
  }

  const requestBody = body as Record<string, unknown>;
  const message = typeof requestBody.message === "string"
    ? requestBody.message.trim()
    : "";
  const language = requestBody.language;

  if (!message) {
    return json({ error: "invalid_message" }, 400);
  }
  if (message.length > 500) {
    return json({ error: "message_too_long" }, 400);
  }
  if (language !== "en" && language !== "ar") {
    return json({ error: "invalid_language" }, 400);
  }

  let sessionId: string | undefined;
  if (requestBody.session_id !== undefined && requestBody.session_id !== null) {
    if (typeof requestBody.session_id !== "string") {
      return json({ error: "invalid_session_id" }, 400);
    }
    sessionId = requestBody.session_id.trim();
    if (sessionId.length > 200) {
      return json({ error: "invalid_session_id" }, 400);
    }
    if (!sessionId) sessionId = undefined;
  }

  const n8nBaseUrl = Deno.env.get("N8N_BASE_URL");
  const n8nSecret = Deno.env.get("N8N_GATEWAY_SECRET");
  if (!n8nBaseUrl || !n8nSecret) {
    return json({ error: "gateway_not_configured" }, 500);
  }

  const endpoint = getN8nEndpoint(n8nBaseUrl);
  if (!endpoint) {
    return json({ error: "invalid_gateway_configuration" }, 500);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CHAT_TIMEOUT_MS);

  try {
    const n8nResponse = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-webhook-secret": n8nSecret,
        "ngrok-skip-browser-warning": "true",
      },
      body: JSON.stringify({
        action: "chat",
        payload: {
          message,
          language,
          ...(sessionId !== undefined ? { session_id: sessionId } : {}),
        },
        user: {
          id: authenticatedUser.id,
          role: profile.role,
        },
      }),
      signal: controller.signal,
    });

    if (!n8nResponse.ok) {
      return json(
        { error: "n8n_workflow_error", upstream_status: n8nResponse.status },
        502,
      );
    }

    const responseText = await n8nResponse.text();
    let responseData: unknown;
    try {
      responseData = JSON.parse(responseText);
    } catch {
      return json({ error: "invalid_n8n_response" }, 502);
    }

    return json(responseData);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return json({ error: "n8n_timeout" }, 504);
    }
    return json({ error: "n8n_unreachable" }, 502);
  } finally {
    clearTimeout(timeout);
  }
});
