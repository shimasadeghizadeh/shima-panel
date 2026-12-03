import { createClient } from "npm:@supabase/supabase-js@2.90.1";
import { executiveReview, professionalReport } from "./reports.ts";

const origin = "https://shimasadeghizadeh.github.io";
const reviewerEmail = "sadeghizadehshima327@gmail.com";
const projectUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const publicKey = "sb_publishable_KpklYvrvXyorJVy4gQOWAw_SA8zaQy6";
const client = createClient(projectUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const table = "imico_candidate_submissions";
const setupTable = "imico_candidate_inbox_setup";
const bucket = client.storage.from("imico-candidate-documents");
const maxBytes = 10 * 1024 * 1024;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const groups = ["cvFiles", "degreeFiles", "certFiles", "workFiles"];
const formats: Record<string, [string, number[]]> = {
  pdf: ["application/pdf", [0x25, 0x50, 0x44, 0x46, 0x2d]],
  doc: ["application/msword", [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", [0x50, 0x4b, 0x03, 0x04]],
  jpg: ["image/jpeg", [0xff, 0xd8, 0xff]],
  jpeg: ["image/jpeg", [0xff, 0xd8, 0xff]],
  png: ["image/png", [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
};
const headers = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-imico-client",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Vary": "Origin",
};

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers });
}

async function hash(text: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// Bound the request even if the gateway did not supply Content-Length.
async function boundedRequest(req: Request, limit: number) {
  if (!req.body || Number(req.headers.get("content-length")) > limit) return null;
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new Response(body, {
    headers: { "content-type": req.headers.get("content-type") ?? "" },
  });
}

async function rateLimit(req: Request, action: string) {
  const address = req.headers.get("cf-connecting-ip") ??
    req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ?? "unknown";
  const { data, error } = await client.rpc("imico_candidate_take_slot", {
    client: await hash(serviceKey + ":" + action + ":" + address),
  });
  if (error) throw error;
  return data === true;
}

type StoredFile = { group: string; name: string; size: number; path: string };

async function submit(req: Request) {
  if (!(await rateLimit(req, "submit"))) return json({ error: "rate" }, 429);
  const body = await boundedRequest(req, maxBytes + 256 * 1024);
  if (!body) return json({ error: "size" }, 413);
  const form = await body.formData();
  const id = form.get("submissionId");
  const candidateName = form.get("candidateName");
  const profile = form.get("profile");
  const legacyReport = form.get("report");
  if (typeof id !== "string" || !uuid.test(id) || typeof candidateName !== "string" ||
      !candidateName.trim() || candidateName.trim().length > 120 || /[\u0000-\u001f]/.test(candidateName) ||
      (profile !== null && (typeof profile !== "string" || new TextEncoder().encode(profile).length > 120000))) {
    return json({ error: "invalid" }, 400);
  }

  const { data: existing, error: existingError } = await client.from(table)
    .select("id").eq("id", id).maybeSingle();
  if (existingError) throw existingError;
  if (existing) return json({ id });

  const attachments: { group: string; file: File; mime: string; extension: string }[] = [];
  let total = 0;
  for (const group of groups) {
    for (const file of form.getAll(group)) {
      if (!(file instanceof File) || !file.size || file.name.length > 255) {
        return json({ error: "type" }, 400);
      }
      total += file.size;
      if (total > maxBytes || attachments.length >= 12) return json({ error: "size" }, 413);
      const extension = file.name.split(".").at(-1)?.toLowerCase() ?? "";
      const [mime, signature] = formats[extension] ?? [];
      if (!signature) return json({ error: "type" }, 400);
      const firstBytes = new Uint8Array(await file.slice(0, signature.length).arrayBuffer());
      if (signature.some((byte, index) => byte !== firstBytes[index])) {
        return json({ error: "type" }, 400);
      }
      attachments.push({ group, file, mime, extension });
    }
  }

  // Accept the prior form payload during the Pages rollout and for already-open tabs.
  const parsedProfile: unknown = typeof profile === "string" ? JSON.parse(profile) : null;
  if (typeof profile === "string" &&
      (!parsedProfile || typeof parsedProfile !== "object" || Array.isArray(parsedProfile))) {
    return json({ error: "invalid" }, 400);
  }
  const report = parsedProfile ? professionalReport(parsedProfile, candidateName.trim(), attachments) : legacyReport;
  if (typeof report !== "string" || !report.trim() || new TextEncoder().encode(report).length > 120000) {
    return json({ error: "invalid" }, 400);
  }

  const saved: StoredFile[] = [];
  const attempt = crypto.randomUUID();
  let committed = false;
  try {
    for (const { group, file, mime, extension } of attachments) {
      const path = id + "/" + attempt + "/" + saved.length + "." + extension;
      const { error } = await bucket.upload(path, file, { contentType: mime, upsert: false });
      if (error) throw error;
      saved.push({ path, group, name: file.name, size: file.size });
    }
    const { error } = await client.from(table).insert({
      id, candidate_name: candidateName.trim(), report, files: saved,
    });
    if (error?.code === "23505") return json({ id });
    if (error) throw error;
    committed = true;
    return json({ id }, 201);
  } finally {
    if (!committed && saved.length) {
      // When the insert response is lost, check whether this attempt won before removing its files.
      const { data, error } = await client.from(table).select("files").eq("id", id).maybeSingle();
      if (!error && !data?.files?.some((file: StoredFile) => file.path.startsWith(id + "/" + attempt + "/"))) {
        const removal = await bucket.remove(saved.map((file) => file.path));
        if (removal.error) console.error("Candidate upload cleanup failed");
      }
    }
  }
}

async function setup(req: Request) {
  if (!(await rateLimit(req, "setup"))) return json({ error: "rate" }, 429);
  const body = await boundedRequest(req, 2048);
  if (!body) return json({ error: "invalid" }, 400);
  const { code, password } = await body.json();
  if (typeof code !== "string" || !/^[0-9a-f]{32}$/i.test(code.trim()) ||
      typeof password !== "string" || password.length < 12 ||
      new TextEncoder().encode(password).length > 72) return json({ error: "invalid" }, 400);
  const { data: claimed, error } = await client.from(setupTable)
    .update({ claimed: true }).eq("id", true).eq("claimed", false)
    .eq("code_hash", await hash(code.trim().toLowerCase())).gt("expires_at", new Date().toISOString())
    .select("id").maybeSingle();
  if (error) throw error;
  if (!claimed) return json({ error: "invalid_code" }, 403);
  const account = await client.auth.admin.createUser({
    email: reviewerEmail, password, email_confirm: true,
    app_metadata: { imico_candidate_inbox_reviewer: true },
  });
  if (account.error) {
    const release = await client.from(setupTable).update({ claimed: false }).eq("id", true);
    if (release.error) throw release.error;
    throw account.error;
  }
  return json({ ok: true }, 201);
}

async function authorized(req: Request) {
  const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return false;
  const { data, error } = await client.auth.getUser(token);
  return !error && data.user?.email === reviewerEmail && Boolean(data.user.email_confirmed_at) &&
    data.user.app_metadata.imico_candidate_inbox_reviewer === true;
}

async function read(req: Request, url: URL, action: string) {
  if (!(await authorized(req))) return json({ error: "unauthorized" }, 401);
  if (action === "list") {
    const start = Number(url.searchParams.get("offset") ?? 0);
    if (!Number.isSafeInteger(start) || start < 0 || start > 10000) return json({ error: "invalid" }, 400);
    const { data, error } = await client.from(table).select("id,candidate_name,created_at")
      .order("created_at", { ascending: false }).order("id", { ascending: false }).range(start, start + 24);
    if (error) throw error;
    return json({ items: data });
  }
  const id = url.searchParams.get("id") ?? "";
  if (!uuid.test(id)) return json({ error: "invalid" }, 400);
  const { data, error } = await client.from(table).select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) return json({ error: "missing" }, 404);
  const files: StoredFile[] = data.files;
  if (action === "detail") {
    const executive = executiveReview(data.candidate_name, data.report);
    return json({ id, candidate_name: data.candidate_name, report: data.report,
      executive_brief: executive.brief, executive_dashboard: executive.dashboard,
      created_at: data.created_at, files: files.map(({ group, name, size }) => ({ group, name, size })) });
  }
  const index = url.searchParams.get("index") ?? "";
  const file = /^\d{1,2}$/.test(index) ? files[Number(index)] : undefined;
  if (!file) return json({ error: "missing" }, 404);
  const downloaded = await bucket.download(file.path);
  if (downloaded.error) throw downloaded.error;
  return new Response(downloaded.data, {
    headers: { ...headers, "Content-Type": "application/octet-stream", "Content-Disposition": "attachment" },
  });
}

Deno.serve(async (req) => {
  const requestOrigin = req.headers.get("origin");
  if (requestOrigin && requestOrigin !== origin) return json({ error: "origin" }, 403);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.headers.get("x-imico-client") !== publicKey) return json({ error: "unauthorized" }, 401);
  const url = new URL(req.url);
  const action = url.searchParams.get("action") ?? "submit";
  try {
    if (req.method === "POST" && action === "submit") {
      if (!req.headers.get("content-type")?.startsWith("multipart/form-data;")) {
        return json({ error: "invalid" }, 400);
      }
      return await submit(req);
    }
    if (req.method === "POST" && action === "setup") return await setup(req);
    if (req.method === "GET" && ["list", "detail", "download"].includes(action)) {
      return await read(req, url, action);
    }
    return json({ error: "unsupported" }, 405);
  } catch (error) {
    console.error("IMICO Inbox request failed", action, error instanceof SyntaxError ? "bad request" : "operation failed");
    return json({ error: error instanceof SyntaxError ? "invalid" : "failed" }, error instanceof SyntaxError ? 400 : 500);
  }
});
