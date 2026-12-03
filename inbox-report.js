const reportEducation = [
  "مقطع تحصیلی / نوع مدرک", "رشته و گرایش تحصیلی", "نام دانشگاه / مؤسسه آموزش عالی",
  "سال اخذ مدرک تحصیلی", "وضعیت تحصیل",
];
const reportExperience = [
  "عنوان شغلی / عنوان پروژه", "نام سازمان یا کارفرما", "بازه زمانی همکاری (از ـ تا)",
  "مسئولیت‌های کلیدی و دستاوردهای حرفه‌ای",
];
const reportFields = [
  "عنوان و موقعیت شغلی فعلی", "شهر محل سکونت یا فعالیت", "اطلاعات تماس", "اهداف حرفه‌ای",
  "دوره‌های تخصصی و گواهی‌نامه‌های حرفه‌ای", "مستندات حرفه‌ای و نمونه‌کارها",
  "شایستگی‌های خوداظهاری", "مهارت‌های تخصصی", "توانمندی‌های برجسته", "شواهد عملکرد", "زمینه توسعه",
  "عنوان شغل موردنظر", "وظایف اعلام‌شده", "اولویت‌بندی و پیگیری", "حل مسئله و مواجهه با تغییر",
  "هماهنگی و مسئولیت حرفه‌ای", "پرسش تکمیلی مصاحبه",
];

function reportSections(report) {
  const sections = new Map();
  let section = "";
  for (const raw of String(report ?? "").split(/\r?\n/)) {
    const line = raw.trim().replace(/ي/g, "ی").replace(/ك/g, "ک");
    const heading = line.match(/^([۰-۹0-9]{2})\s*\|/);
    if (heading) {
      section = heading[1].replace(/[۰-۹]/g, digit => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)));
    } else if (line === "پیوست‌های حرفه‌ای" || line === "یادداشت روش‌شناختی") {
      section = "";
    } else if (section) {
      if (!sections.has(section)) sections.set(section, []);
      sections.get(section).push(line);
    }
  }
  return sections;
}

function reportFieldMap(lines = []) {
  const fields = {};
  let active = "";
  for (const line of lines) {
    const key = reportFields.find(label => line.startsWith(label + ":"));
    if (key) {
      active = key;
      fields[key] = line.slice(key.length + 1).trim();
    } else if (!line || /^(?:(?:سوابق و شواهد|شرح شغل رسمی|عنوان شغل هنوز|موردی|شایستگی انتخاب نشده))/u.test(line)) {
      active = "";
    } else if (active) {
      fields[active] = [fields[active], line].filter(Boolean).join(" ");
    }
  }
  for (const key of Object.keys(fields)) {
    if (fields[key] === "پاسخی ثبت نشده است.") delete fields[key];
  }
  return fields;
}

function reportRows(lines = [], labels) {
  const values = [];
  let row;
  for (const line of lines) {
    if (labels.some(label => line.startsWith(label + ":"))) {
      row = line;
      values.push(row);
    } else if (!line || reportFields.some(label => line.startsWith(label + ":"))) {
      row = undefined;
    } else if (row !== undefined) {
      row += " " + line;
      values[values.length - 1] = row;
    }
  }
  return values.map(value => {
    const result = Array(labels.length).fill("");
    for (const field of value.split(/\s+\|\s+/)) {
      const index = labels.findIndex(label => field.startsWith(label + ":"));
      if (index >= 0) result[index] = field.slice(labels[index].length + 1).trim();
    }
    return result;
  });
}

function reportNode(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function renderCandidateReport(container, item) {
  const sections = reportSections(item.report);
  const profile = reportFieldMap(sections.get("01"));
  const education = reportFieldMap(sections.get("02"));
  const experience = reportFieldMap(sections.get("03"));
  const skills = reportFieldMap(sections.get("04"));
  const behaviors = reportFieldMap(sections.get("05"));
  const header = reportNode("div", "", "imico-report-header");
  header.append(reportNode("div", "ایمیکو / پروندهٔ استخدام", "imico-report-brand"),
    reportNode("h2", "گزارش حرفه‌ای داوطلب"),
    reportNode("div", item.candidate_name, "imico-report-name"));

  function labeled(label, text) {
    if (!text) return null;
    const row = reportNode("div", "", "imico-report-detail");
    const value = reportNode("span", text);
    value.dir = "auto";
    row.append(reportNode("strong", label), value);
    return row;
  }

  function section(title, children) {
    const contents = children.filter(Boolean);
    if (!contents.length) return null;
    const block = reportNode("div", "", "imico-report-section");
    block.append(reportNode("h3", title), ...contents);
    return block;
  }

  function row(title, meta, text) {
    const node = reportNode("div", "", "imico-report-row");
    const heading = reportNode("div", "", "imico-report-row-head");
    if (title) heading.append(reportNode("strong", title));
    if (meta) heading.append(reportNode("span", meta));
    node.append(heading);
    if (text) node.append(reportNode("p", text));
    return node;
  }

  const facts = reportNode("div", "", "imico-report-facts");
  const factRows = [
    labeled("شغل هدف", behaviors["عنوان شغل موردنظر"]),
    !behaviors["عنوان شغل موردنظر"] && labeled("هدف حرفه‌ای", profile["اهداف حرفه‌ای"]),
    labeled("نقش فعلی", profile["عنوان و موقعیت شغلی فعلی"]),
    labeled("شهر", profile["شهر محل سکونت یا فعالیت"]),
    labeled("تماس", profile["اطلاعات تماس"]),
    labeled("تاریخ ثبت", formatDate(item.created_at)),
  ].filter(Boolean);
  facts.append(...factRows);
  header.append(facts);

  const workRows = reportRows(sections.get("03"), reportExperience).map(([role, company, period, achievement]) =>
    row(role || company, [role && company, period].filter(Boolean).join(" · "), achievement));
  const studyRows = reportRows(sections.get("02"), reportEducation).map(([degree, field, institute, year, status]) =>
    row([degree, field].filter(Boolean).join("، "), [institute, year, status].filter(Boolean).join(" · ")));
  const evidenceLabels = ["اولویت‌بندی و پیگیری", "حل مسئله و مواجهه با تغییر", "هماهنگی و مسئولیت حرفه‌ای"];
  const selectedSkills = skills["شایستگی‌های خوداظهاری"];
  const attachedFiles = Object.entries(inboxLabels).map(([group, label]) => {
    const count = item.files.filter(file => file.group === group).length;
    return count ? label + " (" + count.toLocaleString("fa-IR") + ")" : "";
  }).filter(Boolean).join("، ");
  const content = [
    header,
    section("سوابق حرفه‌ای", [
      ...workRows, labeled("نمونه‌کارها", experience["مستندات حرفه‌ای و نمونه‌کارها"]),
    ]),
    section("تحصیلات و دوره‌ها", [
      ...studyRows, labeled("گواهی‌نامه‌ها", education["دوره‌های تخصصی و گواهی‌نامه‌های حرفه‌ای"]),
    ]),
    section("توانمندی‌ها", [
      labeled("توانمندی‌های برجسته", skills["توانمندی‌های برجسته"] || selectedSkills),
      labeled("مهارت‌های تخصصی", skills["مهارت‌های تخصصی"]),
      labeled("زمینهٔ توسعه", skills["زمینه توسعه"]),
    ]),
    section("شواهد عملکرد و نمونه‌های رفتاری", [
      skills["شواهد عملکرد"] && row("شاهد عملکرد", "", skills["شواهد عملکرد"]),
      ...evidenceLabels.map(label => behaviors[label] && row(label, "", behaviors[label])),
    ]),
    section("مدارک پیوست", [attachedFiles && reportNode("p", attachedFiles)]),
  ].filter(Boolean);
  container.replaceChildren(...content);
}
