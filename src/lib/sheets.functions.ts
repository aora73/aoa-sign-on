import { createServerFn } from "@tanstack/react-start";
import { canonicalScriptUrl, phoneProblem, scriptUrlProblem, usiProblem, type SheetRequest, type SheetResult } from "@/lib/attendance";

const MAX_SIGNATURE = 220_000;

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export const pushToSheet = createServerFn({ method: "POST" })
  .validator((input: SheetRequest) => input)
  .handler(async ({ data }): Promise<SheetResult> => {
    const problem = scriptUrlProblem(data?.scriptUrl ?? "");
    if (problem) return { ok: false, error: problem };
    const scriptUrl = canonicalScriptUrl(data.scriptUrl) ?? data.scriptUrl.trim();

    let payload: Record<string, unknown>;
    if (data.mode === "ping") {
      payload = { ping: true };
    } else if (data.mode === "append") {
      const entry = data.entry;
      if (!entry || typeof entry !== "object") {
        return { ok: false, error: "Missing sign-on details." };
      }
      const signature = clean(entry.signature, MAX_SIGNATURE + 1);
      if (!signature.startsWith("data:image/") || !signature.includes("base64,")) {
        return { ok: false, error: "The signature image was missing." };
      }
      if (signature.length > MAX_SIGNATURE) {
        return { ok: false, error: "That signature is too large. Clear it and sign again." };
      }
      const fullName = clean(entry.fullName, 80);
      if (fullName.length < 2) return { ok: false, error: "Enter the full name." };
      const mobile = clean(entry.mobile, 30);
      const usi = clean(entry.usi, 12).replace(/\s/g, "").toUpperCase();
      const badPhone = phoneProblem(mobile);
      if (badPhone) return { ok: false, error: badPhone };
      const badUsi = usiProblem(usi);
      if (badUsi) return { ok: false, error: badUsi };
      if (entry.waiverAccepted !== true) return { ok: false, error: "Accept the waiver." };
      const emergencyPhone = clean(entry.emergencyPhone, 30);
      const badEmergency = phoneProblem(emergencyPhone);
      if (badEmergency) return { ok: false, error: badEmergency };
      payload = {
        signedAt: clean(entry.signedAt, 40),
        course: clean(entry.course, 120),
        courseCodes: clean(entry.courseCodes, 120),
        sessionDate: clean(entry.sessionDate, 20),
        location: clean(entry.location, 120),
        instructor: clean(entry.instructor, 80),
        fullName,
        mobile,
        email: clean(entry.email, 120),
        vehicle: clean(entry.vehicle, 80),
        usi,
        dob: clean(entry.dob, 20),
        emergencyName: clean(entry.emergencyName, 80),
        emergencyPhone,
        medical: clean(entry.medical, 400),
        confirmed: entry.confirmed === true,
        waiverAccepted: entry.waiverAccepted === true,
        signature,
      };
    } else {
      return { ok: false, error: "Unknown request." };
    }

    try {
      const response = await fetch(scriptUrl, {
        method: "POST",
        redirect: "follow",
        cache: "no-store",
        headers: { "content-type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(25_000),
      });
      const text = (await response.text()).slice(0, 4_000);
      if (text.trim().startsWith("<")) {
        const blocked = /unable to open the file/i.test(text);
        return {
          ok: false,
          error: blocked
            ? "Google is blocking that web app link. In Apps Script open Deploy → Manage deployments, click the pencil, then Deploy. Don’t create a new deployment. Paste the /exec link again."
            : "The sheet refused the sign-on. Redeploy the script as a web app, execute as you, and set access to Anyone.",
        };
      }
      let body: { ok?: boolean; error?: string; sheet?: string; row?: number } = {};
      try {
        body = JSON.parse(text) as typeof body;
      } catch {
        return {
          ok: false,
          error: response.ok
            ? "The sheet replied, but not with a result. Check the script was saved and redeployed."
            : "Couldn’t reach the Google Sheet.",
        };
      }
      if (body.ok === true) {
        return {
          ok: true,
          sheet: typeof body.sheet === "string" ? body.sheet : undefined,
          row: typeof body.row === "number" ? body.row : undefined,
        };
      }
      return {
        ok: false,
        error: body.error || "The Google Sheet didn’t accept this sign-on.",
      };
    } catch {
      return {
        ok: false,
        error: "Couldn’t reach the Google Sheet. The sign-on is still saved on this device.",
      };
    }
  });
