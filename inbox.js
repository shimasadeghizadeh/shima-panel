const element = id => document.getElementById(id);
let accessToken = "";
let offset = 0;
let listRequest = 0;
let detailRequest = 0;

const setStatus = message => { element("status").textContent = message; };
const formatDate = value => new Intl.DateTimeFormat("fa-IR", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tehran",
}).format(new Date(value));

function showSignin() {
  accessToken = "";
  listRequest++;
  detailRequest++;
  element("records").hidden = true;
  element("case").hidden = true;
  element("list").replaceChildren();
  element("documents").replaceChildren();
  for (const id of ["candidate", "registeredAt", "report"]) element(id).textContent = "";
  element("executiveBrief").value = "";
  renderDashboard(null);
  element("editBrief").open = false;
  element("fullReport").open = false;
  element("saveReport").onclick = null;
  element("signin").hidden = false;
}

function showError(error, fallback) {
  if (error.status === 401 && accessToken) {
    showSignin();
    setStatus("نشست پایان یافته است. دوباره وارد صندوق شوید.");
  } else {
    setStatus(error.status === 429 ? "تعداد تلاش‌ها زیاد است. چند دقیقه دیگر دوباره امتحان کنید." : fallback);
  }
}

function saveFile(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

async function signIn(password) {
  const response = await fetch(inboxProject + "/auth/v1/token?grant_type=password", {
    method: "POST",
    headers: { apikey: inboxPublicKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email: element("accountEmail").value, password }),
  });
  const result = await response.json();
  if (!response.ok || !result.access_token) {
    const error = new Error("signin");
    error.status = response.status;
    throw error;
  }
  // Keep the session in memory on this page so shared devices do not persist it.
  accessToken = result.access_token;
  element("signin").hidden = true;
  element("records").hidden = false;
  await loadList();
}

element("signinForm").addEventListener("submit", async event => {
  event.preventDefault();
  const button = event.currentTarget.querySelector("button");
  button.disabled = true;
  const password = element("password");
  try {
    setStatus("در حال ورود…");
    await signIn(password.value);
  } catch (error) {
    showError(error, "ورود تأیید نشد. رمز و اتصال اینترنت را بررسی کنید.");
  } finally {
    password.value = "";
    button.disabled = false;
  }
});

element("setupForm").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector("button");
  button.disabled = true;
  try {
    const password = element("newPassword").value;
    setStatus("در حال فعال‌سازی…");
    await inboxRequest("setup", { body: { code: element("setupCode").value, password } });
    form.reset();
    element("setup").open = false;
    try {
      await signIn(password);
    } catch (error) {
      showError(error, "حساب فعال شد. با رمز تازه از بخش ورود استفاده کنید.");
    }
  } catch (error) {
    showError(error, error.message === "invalid_code" ?
      "کد فعال‌سازی معتبر نیست یا قبلاً استفاده شده است." : "فعال‌سازی تأیید نشد. دوباره امتحان کنید.");
  } finally {
    button.disabled = false;
  }
});

async function loadList(append = false) {
  const request = ++listRequest;
  const token = accessToken;
  if (!append) offset = 0;
  const next = element("nextPage");
  next.disabled = true;
  setStatus("در حال بارگیری پرونده‌ها…");
  try {
    const { items } = await inboxRequest("list", { token, params: { offset } });
    if (request !== listRequest) return;
    if (!append) element("list").replaceChildren();
    for (const item of items) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "secondary row";
      for (const text of [item.candidate_name, formatDate(item.created_at)]) {
        const label = document.createElement("span");
        label.textContent = text;
        button.append(label);
      }
      button.onclick = () => openCase(item.id);
      element("list").append(button);
    }
    offset += items.length;
    next.hidden = items.length < 25;
    setStatus(offset ? "" : "هنوز پرونده‌ای ثبت نشده است.");
  } catch (error) {
    if (request === listRequest) showError(error, "بارگیری پرونده‌ها ممکن نشد.");
  } finally {
    if (request === listRequest) next.disabled = false;
  }
}

function renderDashboard(dashboard, attachments = 0) {
  const fields = {
    briefProfile: dashboard?.profile, briefBackground: dashboard?.background,
    briefEvidence: dashboard?.evidence, briefFollowUp: dashboard?.follow_up,
    briefStrength: dashboard?.strength ? "توانمندی: " + dashboard.strength : "",
    briefMeta: dashboard ? dashboard.evidence_status + " · " +
      attachments.toLocaleString("fa-IR") + " فایل پیوست" : "",
  };
  for (const [id, value] of Object.entries(fields)) element(id).textContent = value ?? "";
  element("briefDashboard").hidden = !dashboard;
  element("briefStrength").hidden = !dashboard?.strength;
}

async function openCase(id) {
  const request = ++detailRequest;
  const token = accessToken;
  setStatus("در حال بارگیری گزارش…");
  try {
    const item = await inboxRequest("detail", { token, params: { id } });
    if (request !== detailRequest) return;
    element("candidate").textContent = item.candidate_name;
    element("registeredAt").textContent = formatDate(item.created_at);
    element("executiveBrief").value = item.executive_brief ?? "";
    renderDashboard(item.executive_dashboard, item.files.length);
    element("editBrief").open = false;
    element("fullReport").open = false;
    renderCandidateReport(element("report"), item);
    element("saveReport").onclick = async () => {
      await document.fonts.ready;
      if (token === accessToken && request === detailRequest) window.print();
    };
    const list = element("documents");
    list.replaceChildren();
    if (!item.files.length) list.textContent = "پرونده پیوست ندارد.";
    item.files.forEach((file, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "secondary row";
      button.textContent = (inboxLabels[file.group] || "مدرک حرفه‌ای") + " · " + file.name;
      button.onclick = async () => {
        button.disabled = true;
        try {
          const blob = await inboxRequest("download", { token, params: { id, index }, download: true });
          if (token === accessToken && request === detailRequest) saveFile(blob, file.name);
        } catch (error) {
          if (token === accessToken && request === detailRequest) showError(error, "دانلود فایل ممکن نشد.");
        } finally {
          button.disabled = false;
        }
      };
      list.append(button);
    });
    element("case").hidden = false;
    element("case").scrollIntoView({ block: "start" });
    setStatus("");
  } catch (error) {
    if (request === detailRequest) showError(error, "بارگیری گزارش ممکن نشد.");
  }
}

element("copyBrief").onclick = async () => {
  const field = element("executiveBrief");
  if (!field.value.trim()) return;
  try {
    await navigator.clipboard.writeText(field.value.trim());
    if (accessToken) setStatus("خلاصهٔ مدیریتی کپی شد.");
  } catch {
    if (!accessToken) return;
    element("editBrief").open = true;
    field.focus();
    field.select();
    setStatus("متن انتخاب شد. برای کپی از گزینهٔ کپی دستگاه استفاده کنید.");
  }
};

element("saveBrief").onclick = () => {
  const text = element("executiveBrief").value.trim();
  if (text) saveFile(new Blob(["\ufeff" + text], { type: "text/plain;charset=utf-8" }), "executive-brief.txt");
};

element("refresh").onclick = () => loadList();
element("nextPage").onclick = () => loadList(true);
element("signout").onclick = () => {
  const token = accessToken;
  showSignin();
  setStatus("از صندوق خارج شدید.");
  fetch(inboxProject + "/auth/v1/logout?scope=local", {
    method: "POST", headers: { apikey: inboxPublicKey, Authorization: "Bearer " + token },
  }).catch(() => {});
};
