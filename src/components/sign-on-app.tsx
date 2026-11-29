import { useEffect, useState, type FormEvent } from "react";
import {
  Check,
  ClipboardList,
  Copy,
  FileSpreadsheet,
  PenLine,
  Trash2,
} from "lucide-react";
import { SignaturePad } from "@/components/signature-pad";
import {
  APPS_SCRIPT,
  buildCsv,
  emptyStore,
  formatSessionDate,
  formatSignedAt,
  instructorName,
  instructorProblem,
  loadStore,
  personProblem,
  WAIVER_PARAGRAPHS,
  phoneProblem,
  saveStore,
  scriptUrlProblem,
  todayISO,
  usiProblem,
  type SessionInfo,
  type SheetResult,
  type SignOnEntry,
  type Store,
} from "@/lib/attendance";
import { pushToSheet } from "@/lib/sheets.functions";

type View = "sign" | "register" | "sheet";

type Draft = {
  id: string;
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
  signature: string | null;
};

const fieldClass =
  "h-12 w-full rounded-md border border-line bg-card px-3 text-base text-ink outline-none placeholder:text-muted";

function blankDraft(id: string): Draft {
  return {
    id,
    fullName: "",
    mobile: "",
    email: "",
    vehicle: "",
    usi: "",
    dob: "",
    emergencyName: "",
    emergencyPhone: "",
    medical: "",
    confirmed: false,
    waiverAccepted: false,
    signature: null,
  };
}

export function SignOnApp() {
  const [store, setStore] = useState<Store>(emptyStore);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<View>("sign");
  const [people, setPeople] = useState<Draft[]>([blankDraft("draft-1")]);
  const [formKey, setFormKey] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<{
    title: string;
    names: string[];
    signature: string | null;
    detail: string;
  } | null>(null);
  const [onlyThisSession, setOnlyThisSession] = useState(true);
  const [pendingRemove, setPendingRemove] = useState<string | null>(null);
  const [sheetNote, setSheetNote] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);

  useEffect(() => {
    const loaded = loadStore();
    if (!loaded.session.sessionDate) loaded.session.sessionDate = todayISO();
    setStore(loaded);
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    saveStore(store);
  }, [store, ready]);

  const session = store.session;
  const sessionEntries = store.entries.filter(
    (entry) =>
      session.course.trim() !== "" &&
      entry.course === session.course &&
      entry.sessionDate === session.sessionDate,
  );
  const listed =
    onlyThisSession && session.course.trim() ? sessionEntries : store.entries;
  const unsynced = store.entries.filter((entry) => entry.sheetStatus !== "saved");

  function patchSession(partial: Partial<SessionInfo>) {
    setStore((current) => ({
      ...current,
      session: { ...current.session, ...partial },
    }));
  }

  function applySheetResult(id: string, result: SheetResult) {
    setStore((current) => ({
      ...current,
      entries: current.entries.map((entry) =>
        entry.id === id
          ? result.ok
            ? {
                ...entry,
                sheetStatus: "saved",
                sheetError: undefined,
                sheetRow: result.row,
                sheetName: result.sheet,
              }
            : { ...entry, sheetStatus: "error", sheetError: result.error }
          : entry,
      ),
    }));
  }

  async function sendEntry(entry: SignOnEntry): Promise<SheetResult> {
    const problem = scriptUrlProblem(store.scriptUrl);
    if (problem) return { ok: false, error: problem };
    const result = await pushToSheet({
      data: {
        mode: "append",
        scriptUrl: store.scriptUrl.trim(),
        entry: {
          signedAt: entry.signedAt,
          course: entry.course,
          courseCodes: entry.courseCodes,
          sessionDate: entry.sessionDate,
          location: entry.location,
          instructor: entry.instructor,
          fullName: entry.fullName,
          mobile: entry.mobile,
          email: entry.email,
          vehicle: entry.vehicle,
          usi: entry.usi,
          dob: entry.dob,
          emergencyName: entry.emergencyName,
          emergencyPhone: entry.emergencyPhone,
          medical: entry.medical,
          confirmed: true,
          waiverAccepted: true,
          signature: entry.signature,
        },
      },
    });
    applySheetResult(entry.id, result);
    return result;
  }

  async function sendUnsynced() {
    if (!store.scriptUrl.trim()) {
      setView("sheet");
      return;
    }
    const pending = store.entries.filter(
      (entry) => entry.sheetStatus !== "saved" && entry.signature,
    );
    setSendingId("batch");
    for (const entry of pending) {
      await sendEntry(entry);
    }
    setSendingId(null);
  }

  function addParticipant() {
    const instructorIssue = instructorProblem(session);
    if (instructorIssue) {
      setFormError(instructorIssue);
      document.getElementById("instructor-other")?.focus();
      return;
    }
    for (let index = 0; index < people.length; index += 1) {
      const person = people[index];
      if (!person) continue;
      const problem =
        phoneProblem(person.mobile) ??
        usiProblem(person.usi) ??
        (person.emergencyName.trim().length < 2 ? "Enter an emergency contact." : null) ??
        phoneProblem(person.emergencyPhone)?.replace("a mobile number", "an emergency mobile") ??
        (person.waiverAccepted ? null : "Accept the waiver before adding another participant.");
      if (problem) {
        setFormError(people.length > 1 ? `Participant ${index + 1}: ${problem}` : problem);
        const field = phoneProblem(person.mobile)
          ? "mobile"
          : usiProblem(person.usi)
            ? "usi"
            : person.emergencyName.trim().length < 2
              ? "emergency-name"
              : phoneProblem(person.emergencyPhone)
                ? "emergency-phone"
                : "waiver";
        document.getElementById(`${field}-${person.id}`)?.focus();
        return;
      }
    }
    setFormError(null);
    setPeople((current) => [...current, blankDraft(crypto.randomUUID())]);
  }

  function patchPerson(id: string, partial: Partial<Draft>) {
    setPeople((current) =>
      current.map((person) => (person.id === id ? { ...person, ...partial } : person)),
    );
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const instructorIssue = instructorProblem(session);
    if (instructorIssue) {
      setFormError(instructorIssue);
      document.getElementById("instructor-other")?.focus();
      return;
    }
    for (let index = 0; index < people.length; index += 1) {
      const person = people[index];
      const problem = personProblem({
        course: session.course,
        sessionDate: session.sessionDate,
        fullName: person.fullName,
        mobile: person.mobile,
        email: person.email,
        usi: person.usi,
        dob: person.dob,
        emergencyName: person.emergencyName,
        emergencyPhone: person.emergencyPhone,
        confirmed: person.confirmed,
        waiverAccepted: person.waiverAccepted,
        signature: person.signature,
      });
      if (problem) {
        setFormError(people.length > 1 ? `Participant ${index + 1}: ${problem}` : problem);
        return;
      }
    }
    setFormError(null);
    setSubmitting(true);
    const signedAt = new Date().toISOString();
    const created: SignOnEntry[] = people.map((person) => ({
      id: crypto.randomUUID(),
      signedAt,
      course: session.course.trim(),
      courseCodes: session.courseCodes.trim(),
      sessionDate: session.sessionDate,
      location: session.location.trim(),
      instructor: instructorName(session),
      fullName: person.fullName.trim(),
      mobile: person.mobile.trim(),
      email: person.email.trim(),
      vehicle: person.vehicle.trim(),
      usi: person.usi.replace(/\s/g, "").toUpperCase(),
      dob: person.dob,
      emergencyName: person.emergencyName.trim(),
      emergencyPhone: person.emergencyPhone.trim(),
      medical: person.medical.trim(),
      confirmed: true,
      waiverAccepted: true,
      signature: person.signature ?? "",
      sheetStatus: "local",
    }));
    setStore((current) => ({ ...current, entries: [...created, ...current.entries] }));
    let sent = 0;
    let failed = "";
    if (store.scriptUrl.trim()) {
      for (const entry of created) {
        const result = await sendEntry(entry);
        if (result.ok) sent += 1;
        else failed = result.error;
      }
    }
    const names = created.map((entry) => entry.fullName);
    const title =
      names.length === 1
        ? `Signed, ${names[0]?.split(/\s+/)[0] ?? names[0]}.`
        : `Signed, ${names.length} participants.`;
    let detail = "Saved on this device. Connect a Google Sheet to send it.";
    if (store.scriptUrl.trim()) {
      detail = failed
        ? `${sent} of ${created.length} added to the sheet. ${failed}`
        : `Added ${created.length === 1 ? "to Attendance and Waivers" : `${created.length} rows to Attendance and Waivers`}.`;
    }
    setDone({
      title,
      names,
      signature: created.length === 1 ? created[0].signature : null,
      detail,
    });
    setSubmitting(false);
  }

  function addAnother() {
    setDone(null);
    setPeople([blankDraft("draft-1")]);
    setFormError(null);
    setFormKey((key) => key + 1);
  }

  function downloadCsv() {
    const csv = buildCsv(listed);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `aoa-sign-on-${session.sessionDate || "register"}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function copySheetLink() {
    const url = "https://docs.google.com/spreadsheets/create";
    try {
      await navigator.clipboard.writeText(url);
      setSheetNote("Copied. Paste it into Safari. Google ends the session if Sheets opens in this preview.");
    } catch {
      setSheetNote(url);
    }
  }

  async function copyScript() {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setSheetNote("Couldn’t copy automatically. Select the script and copy it.");
    }
  }

  async function testSheet() {
    const problem = scriptUrlProblem(store.scriptUrl);
    if (problem) {
      setSheetNote(problem);
      return;
    }
    setTesting(true);
    setSheetNote(null);
    try {
      const result = await pushToSheet({
        data: { mode: "ping", scriptUrl: store.scriptUrl.trim() },
      });
      setSheetNote(
        result.ok
          ? `Connected to ${result.sheet ? `“${result.sheet}”` : "your sheet"}.`
          : result.error,
      );
    } catch {
      setSheetNote("Couldn’t reach the Google Sheet.");
    } finally {
      setTesting(false);
    }
  }

  async function retry(entry: SignOnEntry) {
    if (!store.scriptUrl.trim()) {
      setView("sheet");
      return;
    }
    if (!entry.signature) {
      applySheetResult(entry.id, {
        ok: false,
        error: "The signature is no longer on this device.",
      });
      return;
    }
    setSendingId(entry.id);
    await sendEntry(entry);
    setSendingId(null);
  }

  return (
    <div className="flex min-h-dvh flex-col bg-paper pb-24 text-ink">
      <header className="border-b border-line bg-card text-ink">
        <div className="mx-auto flex w-full max-w-lg items-center justify-between gap-4 px-5 py-4">
          <div className="min-w-0">
            <img
              src="/aora-logo.png"
              alt="Australian Offroad Academy"
              className="h-16 w-auto"
            />
            <h1 className="mt-2 font-display text-4xl leading-none">Sign-on</h1>
          </div>
          {ready && session.course.trim() ? (
            <p className="pb-1 text-right text-sm text-muted">
              <span className="block font-semibold text-ink">{sessionEntries.length}</span>
              on this session
            </p>
          ) : null}
        </div>
      </header>

      <main className="mx-auto w-full max-w-lg flex-1 px-4 py-5">
        <div className={view === "sign" ? "flex flex-col gap-4" : "hidden"}>
          {done ? (
            <section className="rounded-lg border border-line bg-card px-5 py-8 text-center">
              <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-slate text-card">
                <Check aria-hidden="true" />
              </span>
              <h2 className="mt-4 font-display text-3xl leading-tight">{done.title}</h2>
              <p className="mt-2 text-sm text-muted">{done.detail}</p>
              {done.names.length > 1 ? (
                <ul className="mt-4 text-sm">
                  {done.names.map((name, index) => (
                    <li key={`${name}-${index}`}>{name}</li>
                  ))}
                </ul>
              ) : null}
              {done.signature ? (
                <img
                  src={done.signature}
                  alt={`Signature for ${done.names[0] ?? "participant"}`}
                  className="mx-auto mt-5 h-24 w-full max-w-xs rounded-md border border-line object-contain"
                />
              ) : null}
              <button
                type="button"
                onClick={addAnother}
                className="mt-6 h-12 w-full rounded-md bg-ember-deep text-base font-semibold text-card"
              >
                Add another participant
              </button>
            </section>
          ) : (
            <form onSubmit={onSubmit} autoComplete="off" className="flex flex-col gap-4">
              <section className="rounded-lg border border-line bg-card p-4">
                <h2 className="font-display text-2xl leading-tight">This session</h2>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="flex flex-col gap-1.5 sm:col-span-2">
                    <span className="text-sm font-medium">Course</span>
                    <input
                      className={fieldClass}
                      value={session.course}
                      onChange={(event) => patchSession({ course: event.target.value })}
                      placeholder="e.g. Sand driving"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5 sm:col-span-2">
                    <span className="text-sm font-medium">Course code(s)</span>
                    <input
                      className={fieldClass}
                      value={session.courseCodes}
                      onChange={(event) => patchSession({ courseCodes: event.target.value })}
                      placeholder="e.g. RIIVEH305F"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-sm font-medium">Date</span>
                    <input
                      type="date"
                      className={fieldClass}
                      value={session.sessionDate}
                      onChange={(event) => patchSession({ sessionDate: event.target.value })}
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-sm font-medium">Instructor</span>
                    <select
                      className={fieldClass}
                      value={session.instructorChoice}
                      onChange={(event) =>
                        patchSession({
                          instructorChoice: event.target.value === "dave" || event.target.value === "other"
                            ? event.target.value
                            : "",
                        })
                      }
                    >
                      <option value="">Select</option>
                      <option value="dave">Dave Darmody</option>
                      <option value="other">Other</option>
                    </select>
                  </label>
                  {session.instructorChoice === "other" ? (
                    <label className="flex flex-col gap-1.5 sm:col-span-2">
                      <span className="text-sm font-medium">Instructor name</span>
                      <input
                        id="instructor-other"
                        className={fieldClass}
                        value={session.instructorOther}
                        onChange={(event) => patchSession({ instructorOther: event.target.value })}
                        placeholder="Name"
                      />
                    </label>
                  ) : null}
                  <label className="flex flex-col gap-1.5 sm:col-span-2">
                    <span className="text-sm font-medium">Location</span>
                    <input
                      className={fieldClass}
                      value={session.location}
                      onChange={(event) => patchSession({ location: event.target.value })}
                      placeholder="e.g. Stockton Beach"
                    />
                  </label>
                </div>
              </section>

              {people.map((person, index) => (
                <section key={person.id} className="rounded-lg border border-line bg-card p-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <h2 className="font-display text-2xl leading-tight">
                      {people.length > 1 ? `Participant ${index + 1}` : "Participant"}
                    </h2>
                    {people.length > 1 ? (
                      <button
                        type="button"
                        onClick={() =>
                          setPeople((current) => current.filter((item) => item.id !== person.id))
                        }
                        className="h-11 px-2 text-sm font-medium text-muted"
                      >
                        Remove
                      </button>
                    ) : null}
                  </div>
                  <div className="mt-3 flex flex-col gap-3">
                    <label className="flex flex-col gap-1.5">
                      <span className="text-sm font-medium">Full name</span>
                      <input
                        className={fieldClass}
                        value={person.fullName}
                        onChange={(event) => patchPerson(person.id, { fullName: event.target.value })}
                        autoComplete="off"
                      />
                    </label>
                    <label className="flex flex-col gap-1.5">
                      <span className="text-sm font-medium">Mobile</span>
                      <input
                        id={`mobile-${person.id}`}
                        className={fieldClass}
                        inputMode="tel"
                        autoComplete="off"
                        value={person.mobile}
                        onChange={(event) => patchPerson(person.id, { mobile: event.target.value })}
                      />
                    </label>
                    <label className="flex flex-col gap-1.5">
                      <span className="text-sm font-medium">Email</span>
                      <input
                        className={fieldClass}
                        inputMode="email"
                        autoComplete="off"
                        value={person.email}
                        onChange={(event) => patchPerson(person.id, { email: event.target.value })}
                        placeholder="Optional"
                      />
                    </label>
                    <label className="flex flex-col gap-1.5">
                      <span className="text-sm font-medium">Vehicle / rego</span>
                      <input
                        className={fieldClass}
                        autoComplete="off"
                        value={person.vehicle}
                        onChange={(event) => patchPerson(person.id, { vehicle: event.target.value })}
                        placeholder="Optional"
                      />
                    </label>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="flex flex-col gap-1.5">
                        <span className="text-sm font-medium">USI</span>
                        <input
                          id={`usi-${person.id}`}
                          className={fieldClass}
                          autoComplete="off"
                          autoCapitalize="characters"
                          spellCheck={false}
                          maxLength={10}
                          value={person.usi}
                          onChange={(event) =>
                            patchPerson(person.id, {
                              usi: event.target.value.replace(/\s/g, "").toUpperCase(),
                            })
                          }
                          placeholder="10 characters"
                        />
                      </label>
                      <label className="flex flex-col gap-1.5">
                        <span className="text-sm font-medium">Date of birth</span>
                        <input
                          type="date"
                          className={fieldClass}
                          value={person.dob}
                          max={ready ? todayISO() : undefined}
                          onChange={(event) => patchPerson(person.id, { dob: event.target.value })}
                        />
                      </label>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="flex flex-col gap-1.5">
                        <span className="text-sm font-medium">Emergency contact</span>
                        <input
                          id={`emergency-name-${person.id}`}
                          className={fieldClass}
                          autoComplete="off"
                          value={person.emergencyName}
                          onChange={(event) =>
                            patchPerson(person.id, { emergencyName: event.target.value })
                          }
                        />
                      </label>
                      <label className="flex flex-col gap-1.5">
                        <span className="text-sm font-medium">Emergency mobile</span>
                        <input
                          id={`emergency-phone-${person.id}`}
                          className={fieldClass}
                          inputMode="tel"
                          autoComplete="off"
                          value={person.emergencyPhone}
                          onChange={(event) =>
                            patchPerson(person.id, { emergencyPhone: event.target.value })
                          }
                        />
                      </label>
                    </div>
                    <label className="flex flex-col gap-1.5">
                      <span className="text-sm font-medium">Medical conditions</span>
                      <textarea
                        className="min-h-20 w-full rounded-md border border-line bg-card px-3 py-2 text-base text-ink outline-none placeholder:text-muted"
                        value={person.medical}
                        onChange={(event) => patchPerson(person.id, { medical: event.target.value })}
                        placeholder="None"
                      />
                    </label>
                    <div className="rounded-md border border-line bg-paper px-3 py-3 text-sm leading-snug">
                      <p className="font-medium">Waiver and release</p>
                      {WAIVER_PARAGRAPHS.map((paragraph) => (
                        <p key={paragraph} className="mt-2 text-muted">
                          {paragraph}
                        </p>
                      ))}
                    </div>
                    <SignaturePad
                      key={`${person.id}-${formKey}`}
                      onChange={(signature) => patchPerson(person.id, { signature })}
                    />
                    <label className="flex items-start gap-3 rounded-md border border-line px-3 py-3">
                      <input
                        type="checkbox"
                        checked={person.confirmed}
                        onChange={(event) =>
                          patchPerson(person.id, { confirmed: event.target.checked })
                        }
                        className="mt-0.5 size-5 accent-ember-deep"
                      />
                      <span className="text-sm leading-snug">
                        I am attending this session, and this signature is mine.
                      </span>
                    </label>
                    <label className="flex items-start gap-3 rounded-md border border-line px-3 py-3">
                      <input
                        id={`waiver-${person.id}`}
                        type="checkbox"
                        checked={person.waiverAccepted}
                        onChange={(event) =>
                          patchPerson(person.id, { waiverAccepted: event.target.checked })
                        }
                        className="mt-0.5 size-5 accent-ember-deep"
                      />
                      <span className="text-sm leading-snug">
                        I have read the waiver and I accept it. This signature is mine.
                      </span>
                    </label>
                  </div>
                </section>
              ))}
              {formError ? (
                <p role="alert" className="text-sm font-medium">
                  {formError}
                </p>
              ) : null}
              <button
                type="button"
                onClick={addParticipant}
                className="h-12 w-full rounded-md border border-line bg-card text-base font-semibold"
              >
                Add another participant
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="h-12 w-full rounded-md bg-ember-deep text-base font-semibold text-card disabled:opacity-60"
              >
                {submitting
                  ? "Saving…"
                  : people.length > 1
                    ? `Sign on ${people.length}`
                    : "Sign on"}
              </button>
            </form>
          )}
        </div>

        <section className={view === "register" ? "flex flex-col gap-4" : "hidden"}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-3xl leading-none">Register</h2>
            <button
              type="button"
              onClick={() => setOnlyThisSession((value) => !value)}
              className="h-11 rounded-md border border-line bg-card px-3 text-sm font-medium"
            >
              {onlyThisSession ? "This session" : "All on device"}
            </button>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={downloadCsv}
              disabled={listed.length === 0}
              className="h-12 flex-1 rounded-md bg-slate text-sm font-semibold text-card disabled:opacity-50"
            >
              Download CSV
            </button>
            <button
              type="button"
              disabled={unsynced.length === 0 || sendingId !== null}
              onClick={() => void sendUnsynced()}
              className="h-12 flex-1 rounded-md border border-line bg-card text-sm font-semibold disabled:opacity-50"
            >
              {sendingId ? "Sending…" : "Send unsynced"}
            </button>
          </div>
          <p className="text-sm text-muted">
            Open the CSV in Google Sheets if you need a sheet without the script. Removing a
            name here does not delete a row already in Google Sheets.
          </p>
          {listed.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line bg-card px-4 py-8 text-center text-muted">
              No sign-ons yet.
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {listed.map((entry) => (
                <li key={entry.id} className="rounded-lg border border-line bg-card p-3">
                  <div className="flex gap-3">
                    {entry.signature ? (
                      <img
                        src={entry.signature}
                        alt=""
                        className="h-16 w-24 shrink-0 rounded-sm border border-line object-contain"
                      />
                    ) : (
                      <span className="flex h-16 w-24 shrink-0 items-center justify-center rounded-sm border border-line text-xs text-muted">
                        Signed
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{entry.fullName}</p>
                      <p className="text-sm text-muted">
                        {formatSignedAt(entry.signedAt)}
                        {entry.vehicle ? ` · ${entry.vehicle}` : ""}
                      </p>
                      {entry.usi || entry.dob ? (
                        <p className="text-sm text-muted">
                          {[entry.usi, entry.dob ? formatSessionDate(entry.dob) : ""]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      ) : null}
                      <p className="mt-1 text-sm">
                        {entry.sheetStatus === "saved"
                          ? `In sheet${entry.sheetRow ? ` · row ${entry.sheetRow}` : ""}`
                          : entry.sheetStatus === "error"
                            ? "Not sent"
                            : "On this device"}
                      </p>
                    </div>
                  </div>
                  {entry.sheetError ? (
                    <p className="mt-2 text-sm text-muted">{entry.sheetError}</p>
                  ) : null}
                  <div className="mt-2 flex justify-end gap-2">
                    {entry.sheetStatus !== "saved" ? (
                      <button
                        type="button"
                        onClick={() => void retry(entry)}
                        disabled={sendingId !== null}
                        className="h-11 rounded-md px-3 text-sm font-semibold"
                      >
                        {sendingId === entry.id ? "Sending…" : store.scriptUrl.trim() ? "Send to sheet" : "Connect sheet"}
                      </button>
                    ) : null}
                    {pendingRemove === entry.id ? (
                      <button
                        type="button"
                        onClick={() => {
                          setStore((current) => ({
                            ...current,
                            entries: current.entries.filter((item) => item.id !== entry.id),
                          }));
                          setPendingRemove(null);
                        }}
                        className="h-11 rounded-md px-3 text-sm font-semibold text-ember-deep"
                      >
                        Remove
                      </button>
                    ) : (
                      <button
                        type="button"
                        aria-label={`Remove ${entry.fullName} from this device`}
                        onClick={() => setPendingRemove(entry.id)}
                        className="flex size-11 items-center justify-center rounded-md text-muted"
                      >
                        <Trash2 aria-hidden="true" className="size-4" />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={view === "sheet" ? "flex flex-col gap-4" : "hidden"}>
          <h2 className="font-display text-3xl leading-none">Google Sheet</h2>
          <p className="text-sm text-muted">
            Connect once. Each sign-on adds a row on Attendance and a row on Waivers.
            The course, date, location, instructor and signature are written on both.
          </p>
          <ol className="flex list-decimal flex-col gap-3 rounded-lg border border-line bg-card p-4 pl-9 text-sm">
            <li>
              Create a Google Sheet, then choose Extensions → Apps Script. The script has to
              live on that sheet, not as a standalone project. If you already deployed an
              earlier script, paste this copy again and redeploy so the new columns are
              included.
            </li>
            <li>Replace the sample code with the script below and save.</li>
            <li>
              Deploy → Manage deployments. If a deployment is already there, click the pencil,
              choose the latest version, and Deploy. A brand-new deployment link is currently
              broken by Google unless you update an older one. Execute as you. Who has access:
              Anyone.
            </li>
            <li>Copy the web app URL ending in /exec. If it contains /u/0/ or /u/1/, that’s fine.</li>
          </ol>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void copySheetLink()}
              className="flex h-12 flex-1 items-center justify-center rounded-md bg-slate text-sm font-semibold text-card"
            >
              Copy sheet link
            </button>
            <button
              type="button"
              onClick={() => void copyScript()}
              className="flex h-12 flex-1 items-center justify-center gap-2 rounded-md border border-line bg-card text-sm font-semibold"
            >
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              {copied ? "Copied" : "Copy script"}
            </button>
          </div>
          <textarea
            readOnly
            value={APPS_SCRIPT}
            className="h-40 w-full resize-none rounded-md border border-line bg-card p-3 font-mono text-xs leading-relaxed text-ink"
            aria-label="Apps Script"
          />
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Web app URL</span>
            <input
              className={fieldClass}
              inputMode="url"
              spellCheck={false}
              placeholder="https://script.google.com/macros/s/…/exec"
              value={store.scriptUrl}
              onChange={(event) =>
                setStore((current) => ({ ...current, scriptUrl: event.target.value }))
              }
            />
          </label>
          <button
            type="button"
            onClick={() => void testSheet()}
            disabled={testing}
            className="h-12 rounded-md bg-ember-deep text-base font-semibold text-card disabled:opacity-60"
          >
            {testing ? "Checking…" : "Test connection"}
          </button>
          {sheetNote ? (
            <p role="status" className="text-sm">
              {sheetNote}
            </p>
          ) : (
            <p className="text-sm text-muted">
              {store.scriptUrl.trim()
                ? "URL saved on this device."
                : "Until this is connected, sign-ons stay on this device. You can still download a CSV."}
            </p>
          )}
          <p className="text-sm text-muted">
            Anyone with the web app URL can add a row. Treat it like a key.
          </p>
        </section>
      </main>

      <nav className="sheet-nav fixed inset-x-0 bottom-0 z-10 border-t border-line bg-card px-3 pt-2">
        <div className="mx-auto grid w-full max-w-lg grid-cols-3 gap-2">
          {(
            [
              ["sign", "Sign on", PenLine],
              ["register", "Register", ClipboardList],
              ["sheet", "Sheet", FileSpreadsheet],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setView(id)}
              className={`flex h-12 items-center justify-center gap-1.5 rounded-md text-sm font-semibold ${
                view === id ? "bg-slate text-card" : "text-muted"
              }`}
            >
              <Icon aria-hidden="true" className="size-4" />
              {label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
