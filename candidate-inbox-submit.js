const submitInbox = $("submitInbox");
const inboxSubmissionStatus = $("inboxSubmissionStatus");
let submissionAttempt;

submitInbox.addEventListener("click", async () => {
  if (!reportText || !$("consent").checked) return;
  const files = attachGroups.flatMap(([group]) => chosenFiles(group).map(file => ({ group, file })));
  if (files.length > 12 || files.reduce((total, { file }) => total + file.size, 0) > inboxLimit) {
    inboxSubmissionStatus.textContent = "حداکثر ۱۲ فایل با حجم مجموع ۱۰ مگابایت قابل ارسال است.";
    return;
  }
  const report = reportText;
  const last = submissionAttempt;
  if (!last || last.report !== report || last.files.length !== files.length ||
      files.some(({ group, file }, index) => group !== last.files[index].group || file !== last.files[index].file)) {
    submissionAttempt = { id: crypto.randomUUID(), report, files };
  }
  const id = submissionAttempt.id;
  const body = new FormData();
  body.set("submissionId", id);
  body.set("candidateName", value("name"));
  body.set("report", report);
  files.forEach(({ group, file }) => body.append(group, file));
  submitInbox.disabled = true;
  $("prev").disabled = true;
  $("reset").disabled = true;
  inboxSubmissionStatus.textContent = "در حال ثبت پرونده…";
  try {
    const result = await inboxRequest("submit", { body });
    if (result.id !== id) throw new Error("failed");
    inboxSubmissionStatus.textContent = "پرونده در صندوق دریافت شیما ثبت شد. کد پیگیری: " + id;
    submitInbox.textContent = "پرونده ثبت شد";
    $("attachmentSummary").textContent = files.length.toLocaleString("fa-IR") + " فایل حرفه‌ای ثبت شد.";
  } catch (error) {
    const messages = {
      size: "حجم یا تعداد فایل‌ها بیش از حد مجاز است.",
      type: "یکی از فایل‌ها معتبر نیست. PDF، Word، JPG یا PNG انتخاب کنید.",
      invalid: "گزارش قابل ثبت نبود. نام و طول اطلاعات واردشده را بررسی کنید.",
      rate: "تعداد تلاش‌ها زیاد است. چند دقیقه دیگر دوباره امتحان کنید.",
    };
    inboxSubmissionStatus.textContent = messages[error.message] ||
      "ثبت پرونده تأیید نشد. اتصال اینترنت را بررسی کنید و دوباره بزنید.";
    submitInbox.disabled = false;
  } finally {
    $("prev").disabled = false;
    $("reset").disabled = false;
  }
});

for (const id of ["prev", "reset"]) {
  $(id).addEventListener("click", () => {
    if (id === "reset" && reportText) return;
    if (id === "reset") submissionAttempt = undefined;
    submitInbox.disabled = false;
    submitInbox.textContent = "ثبت و ارسال";
    inboxSubmissionStatus.textContent = "";
  });
}
