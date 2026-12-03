const educationLabels = ["مقطع تحصیلی / نوع مدرک", "رشته و گرایش تحصیلی", "نام دانشگاه / مؤسسه آموزش عالی",
  "سال اخذ مدرک تحصیلی", "وضعیت تحصیل"];
const experienceLabels = ["عنوان شغلی / عنوان پروژه", "نام سازمان یا کارفرما",
  "بازه زمانی همکاری (از ـ تا)", "مسئولیت‌های کلیدی و دستاوردهای حرفه‌ای"];
const fileLabels: Record<string, string> = {
  cvFiles: "رزومه", degreeFiles: "مدارک تحصیلی", certFiles: "گواهی‌نامه‌ها", workFiles: "مستندات حرفه‌ای",
};

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}

function clean(value: unknown, limit = 2000) {
  return typeof value === "string" ? value.replace(/[\u0000-\u001f|]/g, " ").replace(/\s+/g, " ")
    .trim().slice(0, limit) : "";
}

function formattedRows(value: unknown, labels: string[]) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 60).filter(Array.isArray).map(row =>
    labels.map((label, index) => {
      const field = clean(row[index], 1200);
      return field ? label + ": " + field : "";
    }).filter(Boolean).join(" | ")
  ).filter(Boolean);
}

export function professionalReport(profile: unknown, name: string, attachments: { group: string }[]) {
  const data = record(profile);
  const fields = record(data.fields);
  const line = (label: string, key: string) => {
    const value = clean(fields[key]);
    return value ? label + ": " + value : "";
  };
  const skills = Array.isArray(data.skills)
    ? data.skills.slice(0, 20).map(value => clean(value, 80)).filter(Boolean) : [];
  const files = Object.entries(fileLabels).map(([group, label]) => {
    const count = attachments.filter(file => file.group === group).length;
    return count ? label + ": " + count.toLocaleString("fa-IR") + " فایل" : "";
  }).filter(Boolean);

  return [
    "گزارش شناخت حرفه‌ای | ایمیکو (میدکوساخت)",
    "نام: " + name,
    "تاریخ: " + new Intl.DateTimeFormat("fa-IR", { timeZone: "Asia/Tehran" }).format(new Date()),
    "",
    "۰۱ | اطلاعات فردی و پروفایل حرفه‌ای",
    line("عنوان و موقعیت شغلی فعلی", "role"), line("شهر محل سکونت یا فعالیت", "city"),
    line("اطلاعات تماس", "contact"), line("اهداف حرفه‌ای", "goal"),
    "",
    "۰۲ | سوابق تحصیلی و آموزش‌های تخصصی",
    ...formattedRows(data.education, educationLabels),
    line("دوره‌های تخصصی و گواهی‌نامه‌های حرفه‌ای", "cert"),
    "",
    "۰۳ | سوابق اشتغال و تجارب حرفه‌ای",
    ...formattedRows(data.experience, experienceLabels),
    line("مستندات حرفه‌ای و نمونه‌کارها", "portfolio"),
    "",
    "۰۴ | توانمندی‌ها و شواهد",
    skills.length ? "شایستگی‌های خوداظهاری: " + skills.join("، ") : "",
    line("مهارت‌های تخصصی", "technical"), line("توانمندی‌های برجسته", "strength"),
    line("شواهد عملکرد", "evidence"), line("زمینه توسعه", "growth"),
    "",
    "پیوست‌های حرفه‌ای", ...files,
    "",
    "۰۵ | شغل موردنظر و شواهد رفتاری",
    line("عنوان شغل موردنظر", "targetJob"), line("وظایف اعلام‌شده", "jobTasks"),
    line("اولویت‌بندی و پیگیری", "behavior1"), line("حل مسئله و مواجهه با تغییر", "behavior2"),
    line("هماهنگی و مسئولیت حرفه‌ای", "behavior3"),
    "",
    "سوابق و شواهد در این پرونده بر پایهٔ اطلاعات خوداظهاری داوطلب‌اند.",
  ].filter((line, index, list) => line || (index > 0 && list[index - 1])).join("\n");
}

function readField(lines: string[], label: string) {
  const start = label + ":";
  return lines.find(line => line.startsWith(start))?.slice(start.length).trim() ?? "";
}

function briefText(value: string, limit: number) {
  const words = value.replace(/\s+/g, " ").trim();
  if (words.length <= limit) return words;
  const cut = words.slice(0, limit - 1);
  const boundary = cut.lastIndexOf(" ");
  return (boundary >= limit * 0.6 ? cut.slice(0, boundary) : cut) + "…";
}

const quantitativeEvidence = /[0-9۰-۹٠-٩]+(?:[.,٫٬][0-9۰-۹٠-٩]+)*\s*(?:[%٪]|درصد|درصدی|ساعت|دقیقه|روز|نفر|ریال|تومان|واحد|مورد|برابر)/u;

export function executiveReview(name: string, report: string) {
  const lines = report.split(/\r?\n/).map(line => line.trim());
  const field = (label: string) => readField(lines, label);
  const firstExperience = lines.find(line => line.startsWith(experienceLabels[0] + ":") ||
    line.startsWith(experienceLabels[1] + ":"))?.split(/\s+\|\s+/) ?? [];
  const role = field("عنوان و موقعیت شغلی فعلی") || readField(firstExperience, experienceLabels[0]);
  const target = field("عنوان شغل موردنظر");
  const firstEducation = lines.find(line => educationLabels.slice(0, 2).some(label => line.startsWith(label + ":")))
    ?.split(/\s+\|\s+/) ?? [];
  const education = [readField(firstEducation, educationLabels[0]), readField(firstEducation, educationLabels[1])]
    .filter(Boolean).join("، ");
  const organization = readField(firstExperience, experienceLabels[1]);
  const profile = [
    target && "هدف: " + briefText(target, 45),
    role && "نقش: " + briefText(role, 50),
  ].filter(Boolean).join(" | ");
  const background = [
    organization && briefText(organization, 42),
    education && briefText(education, 58),
  ].filter(Boolean).join(" | ");
  const strength = field("توانمندی‌های برجسته") || field("مهارت‌های تخصصی") || field("شایستگی‌های خوداظهاری");
  const examples = [field("شواهد عملکرد"),
    field("اولویت‌بندی و پیگیری"), field("حل مسئله و مواجهه با تغییر"), field("هماهنگی و مسئولیت حرفه‌ای")]
    .filter(text => text && text !== "پاسخی ثبت نشده است.");
  const pastResult = readField(firstExperience, experienceLabels[3]);
  const quantified = [...examples, pastResult].find(text => quantitativeEvidence.test(text));
  const evidence = quantified || examples[0] || "";
  const proof = evidence ? briefText(evidence, 125) : "شاهد عملکرد ثبت نشده است.";
  const followUp = quantified
    ? "عدد اعلام‌شده، مبنای مقایسه و سهم مستقیم داوطلب را بررسی کنید."
    : evidence ? "نتیجهٔ قابل‌اندازه‌گیری و سهم مستقیم داوطلب در این نمونه را بپرسید."
    : "یک نمونهٔ واقعی از اقدام داوطلب و نتیجهٔ آن را بخواهید.";
  const evidenceStatus = quantified ? "شاهد عددی خوداظهاری" :
    evidence ? "شاهد توصیفی خوداظهاری" : "شاهد ثبت نشده";
  const strengthText = strength ? briefText(strength, 78) : "";

  const brief = [
    "خلاصهٔ مدیریتی | " + briefText(name, 70),
    profile && "• " + profile,
    background && "• پیشینه: " + background,
    (strengthText || evidence) && "• " + [
      strengthText && "توانمندی: " + strengthText,
      evidence && "شاهد خوداظهاری: " + proof,
    ].filter(Boolean).join(" | "),
    "• پیگیری مصاحبه: " + followUp,
  ].filter(Boolean).join("\n");

  return {
    brief,
    dashboard: {
      profile: profile || "نقش یا شغل هدف ثبت نشده است.",
      background: background || "سازمان یا سابقهٔ تحصیلی ثبت نشده است.",
      evidence: proof, strength: strengthText, evidence_status: evidenceStatus, follow_up: followUp,
    },
  };
}
