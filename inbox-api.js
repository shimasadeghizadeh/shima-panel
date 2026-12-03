const inboxProject = "https://hxcjkewlaniahvuqwwbb.supabase.co";
const inboxPublicKey = "sb_publishable_KpklYvrvXyorJVy4gQOWAw_SA8zaQy6";
const inboxLimit = 10 * 1024 * 1024;
const inboxLabels = {
  cvFiles: "رزومه", degreeFiles: "مدارک تحصیلی", certFiles: "گواهی‌نامه‌ها",
  workFiles: "مستندات حرفه‌ای",
};

async function inboxRequest(action, { body, token, params, download } = {}) {
  const query = new URLSearchParams({ action, ...params });
  const headers = { apikey: inboxPublicKey, "x-imico-client": inboxPublicKey };
  if (token) headers.Authorization = "Bearer " + token;
  if (body && !(body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(body);
  }
  const response = await fetch(inboxProject + "/functions/v1/imico-candidate-inbox?" + query, {
    method: body ? "POST" : "GET", headers, body,
  });
  if (download && response.ok) return response.blob();
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.error || "failed");
    error.status = response.status;
    throw error;
  }
  return result;
}
