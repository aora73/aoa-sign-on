export type InstructorChoice = "" | "dave" | "other";

export type SessionInfo = {
  course: string;
  courseCodes: string;
  sessionDate: string;
  location: string;
  instructorChoice: InstructorChoice;
  instructorOther: string;
};

export type SignOnEntry = {
  id: string;
  signedAt: string;
  course: string;
  courseCodes: string;
  sessionDate: string;
  location: string;
  instructor: string;
  fullName: string;
  mobile: string;
  email: string;
  vehicle: string;
  usi: string;
  dob: string;
  emergencyName: string;
  emergencyPhone: string;
  medical: string;
  confirmed: true;
  waiverAccepted: boolean;
  signature: string;
  sheetStatus: "local" | "saved" | "error";
  sheetError?: string;
  sheetRow?: number;
  sheetName?: string;
};

export type Store = {
  session: SessionInfo;
  scriptUrl: string;
  entries: SignOnEntry[];
};

export type SheetEntry = {
  signedAt: string;
  course: string;
  courseCodes: string;
  sessionDate: string;
  location: string;
  instructor: string;
  fullName: string;
  mobile: string;
  email: string;
  vehicle: string;
  usi: string;
  dob: string;
  emergencyName: string;
  emergencyPhone: string;
  medical: string;
  confirmed: boolean;
  waiverAccepted: boolean;
  signature: string;
};

export type SheetRequest =
  | { mode: "ping"; scriptUrl: string }
  | { mode: "append"; scriptUrl: string; entry: SheetEntry };

export type SheetResult =
  | { ok: true; sheet?: string; row?: number }
  | { ok: false; error: string };

const KEY = "aoa-signon-v1";

export function emptyStore(): Store {
  return {
    session: {
      course: "",
      courseCodes: "",
      sessionDate: "",
      location: "",
      instructorChoice: "",
      instructorOther: "",
    },
    scriptUrl: "",
    entries: [],
  };
}

export function todayISO(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

export function loadStore(): Store {
  if (typeof localStorage === "undefined") return emptyStore();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptyStore();
    const parsed = JSON.parse(raw) as Partial<Store>;
    const base = emptyStore();
    const rawSession = {
      ...base.session,
      ...(parsed.session ?? {}),
    } as SessionInfo & { instructor?: string };
    const legacyInstructor = typeof rawSession.instructor === "string" ? rawSession.instructor : "";
    const instructorChoice: InstructorChoice =
      rawSession.instructorChoice === "dave" || rawSession.instructorChoice === "other"
        ? rawSession.instructorChoice
        : legacyInstructor === "Dave Darmody"
          ? "dave"
          : legacyInstructor
            ? "other"
            : "";
    return {
      session: {
        course: rawSession.course || "",
        courseCodes: rawSession.courseCodes || "",
        sessionDate: rawSession.sessionDate || "",
        location: rawSession.location || "",
        instructorChoice,
        instructorOther:
          rawSession.instructorOther ||
          (instructorChoice === "other" &&
          legacyInstructor &&
          legacyInstructor !== "Other" &&
          legacyInstructor !== "Dave Darmody"
            ? legacyInstructor
            : ""),
      },
      scriptUrl: typeof parsed.scriptUrl === "string" ? parsed.scriptUrl : "",
      entries: Array.isArray(parsed.entries)
        ? parsed.entries.map((entry) => ({
            ...entry,
            usi: typeof entry.usi === "string" ? entry.usi : "",
            dob: typeof entry.dob === "string" ? entry.dob : "",
            courseCodes: typeof entry.courseCodes === "string" ? entry.courseCodes : "",
            emergencyName: typeof entry.emergencyName === "string" ? entry.emergencyName : "",
            emergencyPhone: typeof entry.emergencyPhone === "string" ? entry.emergencyPhone : "",
            medical: typeof entry.medical === "string" ? entry.medical : "",
            waiverAccepted: entry.waiverAccepted === true,
          }))
        : [],
    };
  } catch {
    return emptyStore();
  }
}

export function saveStore(store: Store): void {
  const slim = (entries: SignOnEntry[]) => ({ ...store, entries });
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    const trimmed = store.entries.map((entry, index) =>
      index > 12 && entry.sheetStatus === "saved" ? { ...entry, signature: "" } : entry,
    );
    localStorage.setItem(KEY, JSON.stringify(slim(trimmed.slice(0, 40))));
  }
}

export function canonicalScriptUrl(raw: string): string | null {
  const trimmed = raw.trim().replace(/^["']+|["']+$/g, "");
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  parsed.hash = "";
  parsed.search = "";
  parsed.username = "";
  parsed.password = "";
  parsed.pathname = parsed.pathname.replace(/\/u\/\d+\//, "/").replace(/\/+$/, "");
  return parsed.toString();
}

export function scriptUrlProblem(raw: string): string | null {
  const url = canonicalScriptUrl(raw);
  if (!url) return raw.trim() ? "That doesn’t look like a URL." : "Paste the web app URL from Apps Script.";
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || parsed.hostname !== "script.google.com") {
    return "Use the https://script.google.com web app URL.";
  }
  if (parsed.port && parsed.port !== "443") return "That URL uses an unexpected port.";
  if (parsed.pathname.endsWith("/dev")) {
    return "That’s the test link. Deploy as a web app and copy the URL ending in /exec.";
  }
  if (!/\/s\/[A-Za-z0-9_-]+\/exec$/.test(parsed.pathname)) {
    return "The URL should end in /exec.";
  }
  return null;
}

const USI_CHARS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export function phoneProblem(raw: string): string | null {
  const compact = raw.trim().replace(/[\s().-]/g, "");
  if (!compact) return "Enter a mobile number.";
  let digits = compact;
  if (digits.startsWith("+")) digits = digits.slice(1);
  if (digits.startsWith("61") && digits.length === 11) digits = `0${digits.slice(2)}`;
  if (!/^\d+$/.test(digits) || !/^04\d{8}$/.test(digits)) {
    return "Enter a valid Australian mobile, like 0412 345 678.";
  }
  return null;
}

export function usiProblem(raw: string): string | null {
  const usi = raw.replace(/\s/g, "").toUpperCase();
  if (!usi) return "Enter a USI.";
  if (usi.length !== 10 || [...usi].some((char) => !USI_CHARS.includes(char))) {
    return "Enter a 10-character USI, with no 0, 1, I or O.";
  }
  const base = USI_CHARS.length;
  let factor = 2;
  let sum = 0;
  for (let index = 8; index >= 0; index -= 1) {
    const code = USI_CHARS.indexOf(usi[index] ?? "");
    const addend = code * factor;
    sum += Math.floor(addend / base) + (addend % base);
    factor = factor === 2 ? 1 : 2;
  }
  const check = (base - (sum % base)) % base;
  if (USI_CHARS[check] !== usi[9]) return "That USI doesn’t check out. Check it and try again.";
  return null;
}

export function instructorName(session: Pick<SessionInfo, "instructorChoice" | "instructorOther">): string {
  if (session.instructorChoice === "dave") return "Dave Darmody";
  if (session.instructorChoice === "other") return session.instructorOther.trim();
  return "";
}

export function instructorProblem(
  session: Pick<SessionInfo, "instructorChoice" | "instructorOther">,
): string | null {
  if (session.instructorChoice === "other" && !session.instructorOther.trim()) {
    return "Enter the instructor’s name.";
  }
  return null;
}

export const WAIVER_PARAGRAPHS = [
  "Off-road driving and 4WD training involve inherent risks, including rollover, collision, becoming stuck, mechanical failure, and injury from terrain.",
  "I voluntarily assume those risks. I release and hold harmless Australian Offroad Academy, its instructors, staff and agents from claims arising from my participation, except for gross negligence.",
  "I am fit to take part, I will follow instructor directions, and I will drive safely. Alcohol and drugs are prohibited. If I am under 18, a parent or legal guardian must sign.",
];

export function personProblem(input: {
  course: string;
  sessionDate: string;
  fullName: string;
  mobile: string;
  email: string;
  usi: string;
  dob: string;
  emergencyName: string;
  emergencyPhone: string;
  confirmed: boolean;
  waiverAccepted: boolean;
  signature: string | null;
}): string | null {
  if (!input.course.trim()) return "Add the course name for this session.";
  if (!input.sessionDate) return "Add the session date.";
  if (input.fullName.trim().length < 2) return "Enter the full name.";
  const mobile = phoneProblem(input.mobile);
  if (mobile) return mobile;
  if (input.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    return "That email doesn’t look right.";
  }
  const usi = usiProblem(input.usi);
  if (usi) return usi;
  if (!input.dob) return "Enter the date of birth.";
  const [year, month, day] = input.dob.split("-").map(Number);
  const born = new Date(year, (month || 1) - 1, day || 1);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (!year || !month || !day || Number.isNaN(born.getTime()) || born > today || year < 1900) {
    return "Enter a valid date of birth.";
  }
  if (input.emergencyName.trim().length < 2) return "Enter an emergency contact.";
  const emergencyPhone = phoneProblem(input.emergencyPhone);
  if (emergencyPhone) return emergencyPhone.replace("a mobile number", "an emergency mobile");
  if (!input.confirmed) return "Tick the attendance confirmation.";
  if (!input.waiverAccepted) return "Accept the waiver.";
  if (!input.signature) return "Sign in the box with a finger or stylus.";
  return null;
}

export function formatSignedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function formatSessionDate(iso: string): string {
  if (!iso) return "";
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  return new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
}

function csvCell(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replaceAll('"', '""')}"`;
  return value;
}

export function buildCsv(entries: SignOnEntry[]): string {
  const header = [
    "Signed at",
    "Course",
    "Course code(s)",
    "Session date",
    "Location",
    "Instructor",
    "Full name",
    "Mobile",
    "Email",
    "Vehicle",
    "USI",
    "Date of birth",
    "Emergency contact",
    "Emergency phone",
    "Medical",
    "Confirmed",
    "Waiver",
    "In Google Sheet",
  ];
  const rows = entries.map((entry) =>
    [
      entry.signedAt,
      entry.course,
      entry.courseCodes,
      entry.sessionDate,
      entry.location,
      entry.instructor,
      entry.fullName,
      entry.mobile,
      entry.email,
      entry.vehicle,
      entry.usi,
      entry.dob,
      entry.emergencyName,
      entry.emergencyPhone,
      entry.medical,
      "Yes",
      entry.waiverAccepted ? "Yes" : "No",
      entry.sheetStatus === "saved" ? "Yes" : "No",
    ]
      .map(csvCell)
      .join(","),
  );
  return `\uFEFF${[header.join(","), ...rows].join("\n")}`;
}

export const APPS_SCRIPT = `function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

function doGet() {
  return json({ ok: true, service: "AOA Sign-on" });
}

function doPost(e) {
  try {
    var body = {};
    var raw = (e.postData && e.postData.contents) || "";
    try {
      body = JSON.parse(raw || "{}");
    } catch (parseErr) {
      if (e.parameter && e.parameter.payload) {
        body = JSON.parse(e.parameter.payload);
      } else {
        throw parseErr;
      }
    }
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) {
      return json({
        ok: false,
        error:
          "Open Apps Script from the Google Sheet (Extensions > Apps Script), then deploy again.",
      });
    }
    if (body.ping === true) {
      return json({ ok: true, ping: true, sheet: ss.getName() });
    }
    var signatureCell = "";
    var blob = null;
    if (body.signature && String(body.signature).indexOf("base64,") !== -1) {
      var b64 = String(body.signature).split("base64,")[1];
      var bytes = Utilities.base64Decode(b64);
      var safeName = String(body.fullName || "signature")
        .replace(/[^\\w\\- ]+/g, "")
        .slice(0, 40);
      blob = Utilities.newBlob(bytes, "image/jpeg", safeName + ".jpg");
      var folders = DriveApp.getFoldersByName("AOA Signatures");
      var folder = folders.hasNext()
        ? folders.next()
        : DriveApp.createFolder("AOA Signatures");
      var file = folder.createFile(blob);
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      signatureCell = "https://drive.google.com/file/d/" + file.getId() + "/view";
    }
    function ensureSheet(name, headers) {
      var sheet = ss.getSheetByName(name);
      if (!sheet) sheet = ss.insertSheet(name);
      if (sheet.getLastRow() === 0) {
        sheet.appendRow(headers);
        sheet.setFrozenRows(1);
        sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold");
        sheet.setColumnWidth(headers.length, 220);
      } else {
        var existing = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
        headers.forEach(function (headerName) {
          if (existing.indexOf(headerName) !== -1) return;
          var sig = existing.indexOf("Signature file");
          if (sig !== -1 && headerName !== "Signature file") {
            sheet.insertColumnBefore(sig + 1);
            sheet.getRange(1, sig + 1).setValue(headerName).setFontWeight("bold");
            existing.splice(sig, 0, headerName);
          } else {
            existing.push(headerName);
            sheet.getRange(1, existing.length).setValue(headerName).setFontWeight("bold");
          }
        });
      }
      return sheet;
    }
    function writeRow(sheet, values, image) {
      var head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
      var row = sheet.getLastRow() + 1;
      Object.keys(values).forEach(function (name) {
        var column = head.indexOf(name) + 1;
        if (column > 0) sheet.getRange(row, column).setValue(values[name]);
      });
      if (image) {
        var sigCol = head.indexOf("Signature file") + 1;
        sheet.setRowHeight(row, 84);
        if (sigCol > 0) {
          sheet.setColumnWidth(sigCol, 220);
          var drawn = sheet.insertImage(image, sigCol, row);
          drawn.setWidth(180);
          drawn.setHeight(64);
        }
      }
      return row;
    }
    var shared = {
      "Signed at": body.signedAt || new Date().toISOString(),
      Course: body.course || "",
      "Course code(s)": body.courseCodes || "",
      "Session date": body.sessionDate || "",
      Location: body.location || "",
      Instructor: body.instructor || "",
      "Full name": body.fullName || "",
      "Signature file": signatureCell,
    };
    var attendance = ensureSheet("Attendance", [
      "Signed at",
      "Course",
      "Course code(s)",
      "Session date",
      "Location",
      "Instructor",
      "Full name",
      "Mobile",
      "Email",
      "Vehicle",
      "USI",
      "Date of birth",
      "Confirmed",
      "Signature file",
    ]);
    var waivers = ensureSheet("Waivers", [
      "Signed at",
      "Course",
      "Course code(s)",
      "Session date",
      "Location",
      "Instructor",
      "Full name",
      "Mobile",
      "Email",
      "Vehicle",
      "Date of birth",
      "Emergency contact",
      "Emergency phone",
      "Medical conditions",
      "Waiver accepted",
      "Signature file",
    ]);
    var attendanceRow = writeRow(
      attendance,
      Object.assign({}, shared, {
        Mobile: body.mobile || "",
        Email: body.email || "",
        Vehicle: body.vehicle || "",
        USI: body.usi || "",
        "Date of birth": body.dob || "",
        Confirmed: body.confirmed ? "Yes" : "No",
      }),
      blob,
    );
    writeRow(
      waivers,
      Object.assign({}, shared, {
        Mobile: body.mobile || "",
        Email: body.email || "",
        Vehicle: body.vehicle || "",
        "Date of birth": body.dob || "",
        "Emergency contact": body.emergencyName || "",
        "Emergency phone": body.emergencyPhone || "",
        "Medical conditions": body.medical || "",
        "Waiver accepted": body.waiverAccepted ? "Yes" : "No",
      }),
      blob ? Utilities.newBlob(blob.getBytes(), "image/jpeg", blob.getName()) : null,
    );
    return json({ ok: true, row: attendanceRow, sheet: "Attendance and Waivers" });
  } catch (err) {
    return json({
      ok: false,
      error: String(err && err.message ? err.message : err),
    });
  }
}
`;
