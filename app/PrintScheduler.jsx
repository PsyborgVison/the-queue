"use client";

import { useState, useEffect, useRef } from "react";

/* ============================================================
   NIGHT SHIFT — 3D print scheduler
   Fills the hours you're away. Prints can only start while
   you're on site; a finished print blocks the plate until
   you're back. The app matches queued jobs to the windows
   between your arrivals so plates never sit dead.
   ============================================================ */

const HOUR = 3600000;
const KEY = "nightshift-print-queue-v1";

/* ---------- time math ---------- */
const atT = (d, h) => {
  const x = new Date(d);
  x.setHours(Math.floor(h), Math.round((h % 1) * 60), 0, 0);
  return x;
};
const addD = (d, n) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
const isWD = (d, s) => s.workDays.includes(new Date(d).getDay());
const isPresent = (t, s) => {
  const d = new Date(t);
  return isWD(d, s) && d >= atT(d, s.startHour) && d <= atT(d, s.endHour);
};
// next moment you're on site, at or after t
function nextPresence(t, s) {
  const d = new Date(t);
  if (isPresent(d, s)) return d;
  if (isWD(d, s) && d < atT(d, s.startHour)) return atT(d, s.startHour);
  let x = d;
  for (let i = 0; i < 21; i++) {
    x = atT(addD(x, 1), s.startHour);
    if (isWD(x, s)) return x;
  }
  return x;
}
// next start-of-day arrival strictly after t
function nextArrival(t, s) {
  let x = atT(t, s.startHour);
  if (x <= new Date(t) || !isWD(x, s)) {
    for (let i = 0; i < 21; i++) {
      x = atT(addD(x, 1), s.startHour);
      if (isWD(x, s) && x > new Date(t)) break;
    }
  }
  return x;
}
// plan a job of `hours` starting at `start`
function plan(hours, start, s) {
  const finish = new Date(+start + hours * HOUR);
  const pull = nextPresence(finish, s);
  const dead = Math.max(0, (pull - finish) / HOUR);
  const windowH = Math.max(hours, (pull - start) / HOUR);
  // smarter start: delay so it lands right at an arrival
  let hint = null;
  if (dead > 0.75) {
    let A = nextArrival(start, s);
    for (let i = 0; i < 2 && !hint; i++) {
      const ideal = new Date(+A - hours * HOUR);
      if (ideal > +start + 10 * 60000 && isPresent(ideal, s)) {
        hint = { start: ideal, land: A };
      }
      A = nextArrival(A, s);
    }
    if (!hint) {
      const A1 = nextArrival(start, s);
      const f2 = new Date(+A1 + hours * HOUR);
      if (isPresent(f2, s)) hint = { start: A1, land: f2 };
    }
  }
  return { finish, pull, dead, windowH, hint };
}

/* ---------- formatting ---------- */
const fmtT = (d, now = Date.now()) => {
  const x = new Date(d);
  const far = Math.abs(x - now) > 6 * 24 * HOUR;
  const opts = far
    ? { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }
    : { weekday: "short", hour: "numeric", minute: "2-digit" };
  return new Intl.DateTimeFormat("en-US", opts).format(x);
};
const fmtClock = (d) =>
  new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(new Date(d));
const fmtH = (h) => {
  const v = Math.round(h * 10) / 10;
  return (Number.isInteger(v) ? v.toFixed(0) : v.toFixed(1)) + "h";
};

/* ---------- filament colors ---------- */
const SWATCHES = {
  black: "#23262c",
  white: "#f1f2f4",
  gray: "#9aa3ad",
  grey: "#9aa3ad",
  silver: "#c3cad2",
  red: "#d64541",
  orange: "#e8833a",
  yellow: "#e6c54a",
  green: "#4daf6e",
  blue: "#4a7fd4",
  purple: "#8e6fd1",
  pink: "#e07ab0",
  brown: "#8a5a3b",
  natural: "#d9cdb8",
  clear: "rgba(233,237,242,0.28)",
};
const SWATCH_LIST = [
  "black", "white", "gray", "red", "orange", "yellow",
  "green", "blue", "purple", "pink", "brown", "multi",
];
function Dot({ color, size = 12 }) {
  const c = (color || "").trim().toLowerCase();
  const style = { width: size, height: size };
  if (c === "multi" || c === "multicolor" || c === "rainbow") {
    style.background = "conic-gradient(#d64541,#e8833a,#e6c54a,#4daf6e,#4a7fd4,#8e6fd1,#d64541)";
  } else if (SWATCHES[c]) {
    style.background = SWATCHES[c];
  } else {
    style.background = "transparent";
    style.border = "1.5px dashed #6c7785";
  }
  return <span className="dot" style={style} title={color || "no color"} />;
}

/* ---------- slot badges ---------- */
function slotFor(hours, s) {
  const dayLen = s.endHour - s.startHour;
  if (hours <= dayLen - 0.5) return { k: "day", label: "DAY" };
  if (hours <= 24 - dayLen) return { k: "night", label: "OVERNIGHT" };
  if (hours <= 24) return { k: "h24", label: "24-HOUR" };
  if (hours <= 72 - dayLen) return { k: "wknd", label: "WEEKEND" };
  return { k: "multi", label: "MULTI-DAY" };
}
const PRI = [
  { label: "LOW", k: "low" },
  { label: "NORMAL", k: "norm" },
  { label: "HIGH", k: "high" },
];

/* ---------- seed data ---------- */
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
function seed() {
  return {
    settings: { startHour: 9, endHour: 17, workDays: [1, 2, 3, 4, 5] },
    printers: [
      { id: "p1", name: "Snapmaker U1", multicolor: true, loadedColor: "", loadedMaterial: "PLA", jobId: null },
      { id: "p2", name: "Flashforge AD5M Pro", multicolor: false, loadedColor: "", loadedMaterial: "PLA", jobId: null },
    ],
    jobs: [
      { id: uid() + "a", name: "Cable clips ×6", requester: "Lift Ops", priority: 2, color: "black", material: "PLA", hours: 2.5, printer: "any", notes: "Example job — edit or delete", status: "queued" },
      { id: uid() + "b", name: "Flex phone mount", requester: "Rentals", priority: 1, color: "black", material: "TPU", hours: 9, printer: "p2", notes: "Example job — edit or delete", status: "queued" },
      { id: uid() + "c", name: "Topo trail plaque", requester: "Sunnyside", priority: 0, color: "multi", material: "PLA", hours: 38, printer: "p1", notes: "Example job — edit or delete", status: "queued" },
    ],
  };
}

/* ---------- shared bits ---------- */
function FitBar({ fillH, windowH, done = false }) {
  const pct = Math.max(2, Math.min(100, (fillH / Math.max(windowH, 0.1)) * 100));
  return (
    <div className="fitbar">
      <div className={"fitfill" + (done ? " fitdone" : "")} style={{ width: pct + "%" }} />
    </div>
  );
}
function Pill({ k, children }) {
  return <span className={"pill pill-" + k}>{children}</span>;
}

/* ============================================================ */

export default function App() {
  const [data, setData] = useState(null);
  const [storageOk, setStorageOk] = useState(true);
  const [saveState, setSaveState] = useState("idle"); // idle | saved | error
  const [tab, setTab] = useState("now");
  const [now, setNow] = useState(Date.now());
  const [editing, setEditing] = useState(null); // null | job object | "new"
  const [showSettings, setShowSettings] = useState(false);
  const [confirm, setConfirm] = useState(null); // {msg, onYes}
  const loaded = useRef(false);
  const saveTimer = useRef(null);

  /* clock tick */
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  /* load */
  useEffect(() => {
    (() => {
      try {
        const saved = window.localStorage.getItem(KEY);
        setData(saved ? JSON.parse(saved) : seed());
      } catch {
        setStorageOk(false);
        setData(seed());
      }
      loaded.current = true;
    })();
  }, []);

  /* save (debounced) */
  useEffect(() => {
    if (!loaded.current || !data) return;
    if (!storageOk) return;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      try {
        window.localStorage.setItem(KEY, JSON.stringify(data));
        setSaveState("saved");
      } catch {
        setSaveState("error");
      }
    }, 400);
    return () => clearTimeout(saveTimer.current);
  }, [data, storageOk]);

  if (!data) {
    return (
      <div className="app">
        <style>{CSS}</style>
        <div className="loading">loading queue…</div>
      </div>
    );
  }

  const { settings: s, printers, jobs } = data;
  const present = isPresent(now, s);
  const planFrom = nextPresence(now, s);
  const queued = jobs.filter((j) => j.status === "queued");
  const printing = jobs.filter((j) => j.status === "printing");
  const doneJobs = jobs.filter((j) => j.status === "done").sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));

  /* tonight / weekend window */
  const leave = atT(planFrom, s.endHour);
  const nextA = nextArrival(leave, s);
  const winH = (nextA - leave) / HOUR;
  const winLabel = winH > 40 ? "Weekend window" : "Overnight window";

  /* mutations */
  const up = (fn) => setData((d) => fn(structuredClone(d)));
  const saveJob = (job) =>
    up((d) => {
      const i = d.jobs.findIndex((j) => j.id === job.id);
      if (i >= 0) d.jobs[i] = job;
      else d.jobs.unshift(job);
      return d;
    });
  const deleteJob = (id) =>
    up((d) => {
      d.jobs = d.jobs.filter((j) => j.id !== id);
      d.printers.forEach((p) => { if (p.jobId === id) p.jobId = null; });
      return d;
    });
  const startJob = (jobId, printerId) =>
    up((d) => {
      const j = d.jobs.find((x) => x.id === jobId);
      const p = d.printers.find((x) => x.id === printerId);
      if (!j || !p || p.jobId) return d;
      j.status = "printing";
      j.startedAt = Date.now();
      j.printedOn = printerId;
      p.jobId = j.id;
      if (j.color) p.loadedColor = j.color;
      if (j.material) p.loadedMaterial = j.material;
      return d;
    });
  const pullJob = (jobId) =>
    up((d) => {
      const j = d.jobs.find((x) => x.id === jobId);
      if (!j) return d;
      j.status = "done";
      j.completedAt = Date.now();
      d.printers.forEach((p) => { if (p.jobId === jobId) p.jobId = null; });
      return d;
    });
  const requeue = (jobId) =>
    up((d) => {
      const j = d.jobs.find((x) => x.id === jobId);
      if (!j) return d;
      j.status = "queued";
      j.startedAt = null;
      j.completedAt = null;
      d.printers.forEach((p) => { if (p.jobId === jobId) p.jobId = null; });
      return d;
    });

  /* recommendations for an idle printer */
  function recsFor(p) {
    const start = planFrom;
    return queued
      .filter((j) =>
        j.printer === "any" || j.printer === p.id || !printers.some((x) => x.id === j.printer)
      )
      .map((j) => {
        const pl = plan(j.hours, start, s);
        const colorSwap = !p.multicolor && p.loadedColor && j.color &&
          p.loadedColor.toLowerCase() !== j.color.toLowerCase();
        const matSwap = p.loadedMaterial && j.material &&
          p.loadedMaterial.toLowerCase() !== j.material.toLowerCase();
        return { j, pl, swap: colorSwap || matSwap ? 1 : 0 };
      })
      .sort((a, b) =>
        b.j.priority - a.j.priority || a.swap - b.swap || a.pl.dead - b.pl.dead || b.j.hours - a.j.hours
      )
      .slice(0, 3);
  }

  /* ---------- render ---------- */
  return (
    <div className="app">
      <style>{CSS}</style>

      <header className="hd">
        <div>
          <div className="hd-title">NIGHT&nbsp;SHIFT</div>
          <div className="hd-sub">3D print scheduler</div>
        </div>
        <div className="hd-right">
          <span className={"savdot sav-" + saveState} title={saveState === "error" ? "Couldn't save" : "Saved"} />
          <button className="iconbtn" onClick={() => setShowSettings(true)} aria-label="Settings">⚙</button>
        </div>
      </header>

      {!storageOk && (
        <div className="warn">Storage isn't available here — changes won't survive a reload.</div>
      )}
      {saveState === "error" && (
        <div className="warn">Couldn't save the last change. It may not persist.</div>
      )}

      {/* ---------------- NOW ---------------- */}
      {tab === "now" && (
        <main className="body">
          <section className="ctx">
            <div className="ctx-row">
              <span className="mono ctx-now">{fmtT(now)}</span>
              {present ? (
                <Pill k="on">ON SITE · until {fmtClock(atT(now, s.endHour))}</Pill>
              ) : (
                <Pill k="off">OFF SITE · back {fmtT(planFrom, now)}</Pill>
              )}
            </div>
            <div className="ctx-win">
              <span className="ctx-winlab">{winLabel}</span>
              <span className="mono">{fmtH(winH)}</span>
              <span className="ctx-dim">start by {fmtClock(leave)} · pull {fmtT(nextA, now)}</span>
            </div>
          </section>

          <div className="eyebrow">ON THE PLATES</div>
          {printers.map((p) => {
            const job = jobs.find((j) => j.id === p.jobId);
            if (!job) return null;
            const finish = new Date((job.startedAt || now) + job.hours * HOUR);
            const pull = nextPresence(finish, s);
            const doneWaiting = now >= +finish;
            const elapsed = (now - job.startedAt) / HOUR;
            return (
              <div className={"card pcard" + (doneWaiting ? " glow" : "")} key={p.id}>
                <div className="pcard-top">
                  <div className="pname">{p.name}</div>
                  {doneWaiting ? <Pill k="done">DONE — PULL IT</Pill> : <Pill k="hot">PRINTING</Pill>}
                </div>
                <div className="jline">
                  <Dot color={job.color} />
                  <span className="jname">{job.name}</span>
                  <span className="meta">{job.material} · {fmtH(job.hours)}</span>
                </div>
                <FitBar fillH={Math.min(elapsed, job.hours)} windowH={job.hours} done={doneWaiting} />
                <div className="mono small">
                  {doneWaiting
                    ? `finished ${fmtT(finish, now)} — waiting on you`
                    : `finishes ${fmtT(finish, now)} · pull ${fmtT(pull, now)}`}
                </div>
                <div className="btnrow">
                  <button className="btn gold" onClick={() => pullJob(job.id)}>Pulled</button>
                  <button className="btn ghost" onClick={() => requeue(job.id)}>Back to queue</button>
                </div>
              </div>
            );
          })}
          {printers.every((p) => !p.jobId) && (
            <div className="empty">Nothing running. Every plate is open.</div>
          )}

          <div className="eyebrow">START NEXT</div>
          {printers.filter((p) => !p.jobId).map((p) => {
            const recs = recsFor(p);
            return (
              <div className="card" key={p.id}>
                <div className="pcard-top">
                  <div className="pname">{p.name}</div>
                  <span className="meta">
                    {p.multicolor ? "multi-material" : (
                      <>loaded: <Dot color={p.loadedColor} size={9} /> {p.loadedColor || "—"} {p.loadedMaterial}</>
                    )}
                  </span>
                </div>
                {recs.length === 0 && <div className="empty pad0">No queued jobs fit this printer.</div>}
                {recs.map(({ j, pl, swap }, i) => (
                  <div className={"rec" + (i === 0 ? " rec-top" : "")} key={j.id}>
                    <div className="jline">
                      <Dot color={j.color} />
                      <span className="jname">{j.name}</span>
                      <Pill k={PRI[j.priority].k}>{PRI[j.priority].label}</Pill>
                    </div>
                    <div className="meta">
                      {j.material} · {fmtH(j.hours)}{j.requester ? ` · for ${j.requester}` : ""}{swap ? " · filament change" : ""}
                    </div>
                    <FitBar fillH={j.hours} windowH={pl.windowH} />
                    <div className="mono small">
                      done {fmtT(pl.finish, now)} · pull {fmtT(pl.pull, now)}
                      {pl.dead >= 0.5 ? ` · ${fmtH(pl.dead)} idle` : " · lands clean"}
                    </div>
                    {pl.hint && (
                      <div className="hint">
                        better: start {fmtT(pl.hint.start, now)} → lands at {fmtT(pl.hint.land, now)}
                      </div>
                    )}
                    <div className="btnrow">
                      <button className="btn gold" onClick={() => startJob(j.id, p.id)}>Start now</button>
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
          {queued.length === 0 && printing.length === 0 && (
            <div className="empty">Queue is empty. Add jobs and this screen tells you what to start.</div>
          )}
        </main>
      )}

      {/* ---------------- QUEUE ---------------- */}
      {tab === "queue" && (
        <main className="body">
          <div className="qhead">
            <div className="eyebrow pad0">
              QUEUE · {queued.length} job{queued.length === 1 ? "" : "s"} · {fmtH(queued.reduce((a, j) => a + j.hours, 0))} total
            </div>
            <button className="btn gold" onClick={() => setEditing("new")}>+ Add job</button>
          </div>
          {queued.length === 0 && <div className="empty">Nothing queued. Add the first job.</div>}
          {[...queued]
            .sort((a, b) =>
              b.priority - a.priority ||
              (a.color || "").localeCompare(b.color || "") ||
              a.hours - b.hours
            )
            .map((j) => {
              const slot = slotFor(j.hours, s);
              const pr = printers.find((p) => p.id === j.printer);
              return (
                <button className="card jobcard" key={j.id} onClick={() => setEditing(j)}>
                  <div className="jline">
                    <Dot color={j.color} />
                    <span className="jname">{j.name}</span>
                    <Pill k={PRI[j.priority].k}>{PRI[j.priority].label}</Pill>
                  </div>
                  <div className="meta">
                    {j.color || "no color"} {j.material} · {fmtH(j.hours)}
                    {j.requester ? ` · for ${j.requester}` : ""} · {pr ? pr.name : "any printer"}
                  </div>
                  <div className="jobfoot">
                    <Pill k={"slot-" + slot.k}>{slot.label}</Pill>
                    {j.notes ? <span className="meta note">{j.notes}</span> : null}
                  </div>
                </button>
              );
            })}
        </main>
      )}

      {/* ---------------- DONE ---------------- */}
      {tab === "done" && (
        <main className="body">
          <div className="eyebrow">PULLED · {doneJobs.length}</div>
          {doneJobs.length === 0 && <div className="empty">Nothing finished yet.</div>}
          {doneJobs.map((j) => (
            <div className="card jobcard" key={j.id}>
              <div className="jline">
                <Dot color={j.color} />
                <span className="jname">{j.name}</span>
              </div>
              <div className="meta">
                {j.material} · {fmtH(j.hours)}{j.requester ? ` · for ${j.requester}` : ""}
                {j.completedAt ? ` · pulled ${fmtT(j.completedAt, now)}` : ""}
              </div>
              <div className="btnrow">
                <button className="btn ghost sm" onClick={() => requeue(j.id)}>Print again</button>
                <button className="btn ghost sm danger" onClick={() => setConfirm({ msg: `Delete "${j.name}" from history?`, onYes: () => deleteJob(j.id) })}>Delete</button>
              </div>
            </div>
          ))}
          {doneJobs.length > 0 && (
            <button
              className="btn ghost danger wide"
              onClick={() => setConfirm({
                msg: "Clear the whole history?",
                onYes: () => up((d) => { d.jobs = d.jobs.filter((j) => j.status !== "done"); return d; }),
              })}
            >
              Clear history
            </button>
          )}
        </main>
      )}

      {/* ---------------- bottom nav ---------------- */}
      <nav className="nav">
        {[
          ["now", "Now", printing.length],
          ["queue", "Queue", queued.length],
          ["done", "Done", null],
        ].map(([k, label, count]) => (
          <button key={k} className={"navbtn" + (tab === k ? " navon" : "")} onClick={() => setTab(k)}>
            {label}
            {count ? <span className="count">{count}</span> : null}
          </button>
        ))}
      </nav>

      {/* ---------------- modals ---------------- */}
      {editing && (
        <JobForm
          job={editing === "new" ? null : editing}
          printers={printers}
          settings={s}
          onSave={(j) => { saveJob(j); setEditing(null); }}
          onDelete={(id) => { setEditing(null); setConfirm({ msg: "Delete this job?", onYes: () => deleteJob(id) }); }}
          onClose={() => setEditing(null)}
        />
      )}
      {showSettings && (
        <SettingsSheet
          data={data}
          onChange={(d2) => setData(d2)}
          onClose={() => setShowSettings(false)}
          onReset={() => setConfirm({
            msg: "Wipe everything and start fresh?",
            onYes: () => { setShowSettings(false); setData(seed()); },
          })}
        />
      )}
      {confirm && (
        <div className="scrim" onClick={() => setConfirm(null)}>
          <div className="sheet confirm" onClick={(e) => e.stopPropagation()}>
            <div className="cmsg">{confirm.msg}</div>
            <div className="btnrow">
              <button className="btn ghost" onClick={() => setConfirm(null)}>Cancel</button>
              <button className="btn gold" onClick={() => { confirm.onYes(); setConfirm(null); }}>Yes</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================
   Job form
   ============================================================ */
function JobForm({ job, printers, settings, onSave, onDelete, onClose }) {
  const [f, setF] = useState(
    job || {
      id: uid(), name: "", requester: "", priority: 1, color: "",
      material: "PLA", hours: "", printer: "any", notes: "", status: "queued",
    }
  );
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const hoursNum = parseFloat(f.hours);
  const valid = f.name.trim() && hoursNum > 0;
  const slot = hoursNum > 0 ? slotFor(hoursNum, settings) : null;

  return (
    <div className="scrim" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-hd">
          <div className="sheet-title">{job ? "EDIT JOB" : "NEW JOB"}</div>
          <button className="iconbtn" onClick={onClose} aria-label="Close">✕</button>
        </div>

        <label className="lab">What is it</label>
        <input className="in" value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="Part name" />

        <label className="lab">For who</label>
        <input className="in" value={f.requester} onChange={(e) => set("requester", e.target.value)} placeholder="Person or department" />

        <label className="lab">Priority</label>
        <div className="seg">
          {PRI.map((p, i) => (
            <button key={p.k} className={"segbtn" + (f.priority === i ? " segon seg-" + p.k : "")} onClick={() => set("priority", i)}>
              {p.label}
            </button>
          ))}
        </div>

        <label className="lab">Print time (hours) {slot && <Pill k={"slot-" + slot.k}>{slot.label} SLOT</Pill>}</label>
        <input className="in" type="number" inputMode="decimal" min="0.1" step="0.5" value={f.hours}
          onChange={(e) => set("hours", e.target.value)} placeholder="From your slicer, e.g. 6.5" />

        <label className="lab">Material</label>
        <div className="chips">
          {["PLA", "PETG", "TPU", "ABS", "ASA"].map((m) => (
            <button key={m} className={"chip" + (f.material === m ? " chipon" : "")} onClick={() => set("material", m)}>{m}</button>
          ))}
          <input className="in chip-in" value={["PLA", "PETG", "TPU", "ABS", "ASA"].includes(f.material) ? "" : f.material}
            onChange={(e) => set("material", e.target.value)} placeholder="other…" />
        </div>

        <label className="lab">Color</label>
        <div className="chips">
          {SWATCH_LIST.map((c) => (
            <button key={c} className={"swatch" + (f.color.toLowerCase() === c ? " swon" : "")} onClick={() => set("color", c)} title={c}>
              <Dot color={c} size={18} />
            </button>
          ))}
        </div>
        <input className="in" value={f.color} onChange={(e) => set("color", e.target.value)} placeholder="Color name (or tap a swatch)" />

        <label className="lab">Printer</label>
        <div className="seg">
          <button className={"segbtn" + (f.printer === "any" ? " segon" : "")} onClick={() => set("printer", "any")}>Any</button>
          {printers.map((p) => (
            <button key={p.id} className={"segbtn" + (f.printer === p.id ? " segon" : "")} onClick={() => set("printer", p.id)}>
              {p.name.split(" ")[0]}
            </button>
          ))}
        </div>

        <label className="lab">Notes</label>
        <input className="in" value={f.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Supports, infill, file name…" />

        <div className="btnrow sheet-foot">
          {job && <button className="btn ghost danger" onClick={() => onDelete(job.id)}>Delete</button>}
          <button className="btn gold grow" disabled={!valid}
            onClick={() => valid && onSave({ ...f, hours: hoursNum })}>
            {job ? "Save changes" : "Add to queue"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ============================================================
   Settings
   ============================================================ */
function SettingsSheet({ data, onChange, onClose, onReset }) {
  const d = data;
  const set = (fn) => onChange(fn(structuredClone(d)));
  const DAYS = ["S", "M", "T", "W", "T", "F", "S"];

  return (
    <div className="scrim" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-hd">
          <div className="sheet-title">SETTINGS</div>
          <button className="iconbtn" onClick={onClose} aria-label="Close">✕</button>
        </div>

        <label className="lab">On-site hours</label>
        <div className="hrow">
          <input className="in hr" type="number" min="0" max="23" step="0.5" value={d.settings.startHour}
            onChange={(e) => set((x) => { x.settings.startHour = Math.min(23, Math.max(0, parseFloat(e.target.value) || 0)); return x; })} />
          <span className="meta">to</span>
          <input className="in hr" type="number" min="1" max="24" step="0.5" value={d.settings.endHour}
            onChange={(e) => set((x) => { x.settings.endHour = Math.min(24, Math.max(1, parseFloat(e.target.value) || 0)); return x; })} />
        </div>

        <label className="lab">Days on site</label>
        <div className="chips">
          {DAYS.map((lab, i) => (
            <button key={i} className={"chip daychip" + (d.settings.workDays.includes(i) ? " chipon" : "")}
              onClick={() => set((x) => {
                const w = new Set(x.settings.workDays);
                w.has(i) ? w.delete(i) : w.add(i);
                x.settings.workDays = [...w].sort();
                return x;
              })}>
              {lab}
            </button>
          ))}
        </div>

        <label className="lab">Printers</label>
        {d.printers.map((p, i) => (
          <div className="pset" key={p.id}>
            <input className="in" value={p.name}
              onChange={(e) => set((x) => { x.printers[i].name = e.target.value; return x; })} />
            <div className="hrow">
              <button className={"chip" + (p.multicolor ? " chipon" : "")}
                onClick={() => set((x) => { x.printers[i].multicolor = !x.printers[i].multicolor; return x; })}>
                multi-material
              </button>
              <input className="in grow" value={p.loadedColor} placeholder="loaded color"
                onChange={(e) => set((x) => { x.printers[i].loadedColor = e.target.value; return x; })} />
              <input className="in grow" value={p.loadedMaterial} placeholder="material"
                onChange={(e) => set((x) => { x.printers[i].loadedMaterial = e.target.value; return x; })} />
            </div>
            {!p.jobId && d.printers.length > 1 && (
              <button className="btn ghost sm danger"
                onClick={() => set((x) => { x.printers = x.printers.filter((q) => q.id !== p.id); return x; })}>
                Remove printer
              </button>
            )}
          </div>
        ))}
        <button className="btn ghost wide"
          onClick={() => set((x) => {
            x.printers.push({ id: uid(), name: "New printer", multicolor: false, loadedColor: "", loadedMaterial: "PLA", jobId: null });
            return x;
          })}>
          + Add printer
        </button>

        <div className="btnrow sheet-foot">
          <button className="btn ghost danger" onClick={onReset}>Reset everything</button>
          <button className="btn gold grow" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}

/* ============================================================
   Styles
   ============================================================ */
const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@500;600;700&family=Hanken+Grotesk:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap');

:root{
  --plate:#14181E; --panel:#1C222B; --panel2:#222A35; --line:#2D3742;
  --ink:#E9EDF2; --dim:#8C97A6; --gold:#E2A958; --golddeep:#5b4523;
  --red:#DD5C50; --blue:#5E8FD8; --green:#58B47C;
}
*{box-sizing:border-box;margin:0;padding:0}
.app{
  min-height:100vh;background:var(--plate);color:var(--ink);
  font-family:'Hanken Grotesk',system-ui,sans-serif;font-size:15px;line-height:1.45;
  max-width:560px;margin:0 auto;padding-bottom:84px;
}
.mono{font-family:'IBM Plex Mono',monospace;font-size:13px}
.small{font-size:12px;color:var(--dim);margin-top:6px}
.loading{padding:48px 20px;color:var(--dim);font-family:'IBM Plex Mono',monospace}

/* header */
.hd{display:flex;justify-content:space-between;align-items:center;padding:18px 16px 10px}
.hd-title{font-family:'Chakra Petch',sans-serif;font-weight:700;font-size:20px;letter-spacing:.14em;color:var(--ink)}
.hd-sub{font-family:'IBM Plex Mono',monospace;font-size:11px;color:var(--dim);letter-spacing:.08em;margin-top:1px}
.hd-right{display:flex;align-items:center;gap:10px}
.savdot{width:8px;height:8px;border-radius:50%;background:var(--line);transition:background .3s}
.sav-saved{background:var(--green)} .sav-error{background:var(--red)}
.iconbtn{background:var(--panel);border:1px solid var(--line);color:var(--dim);width:34px;height:34px;border-radius:9px;font-size:15px;cursor:pointer}
.iconbtn:active{background:var(--panel2)}
.warn{margin:6px 16px;padding:10px 12px;border:1px solid var(--red);border-radius:10px;color:#f0b1aa;font-size:13px;background:rgba(221,92,80,.08)}

/* layout */
.body{padding:6px 16px 16px;display:flex;flex-direction:column;gap:10px}
.eyebrow{font-family:'Chakra Petch',sans-serif;font-size:11px;font-weight:600;letter-spacing:.18em;color:var(--dim);margin:12px 2px 0}
.eyebrow.pad0{margin:0}
.card{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:14px;text-align:left}
.empty{color:var(--dim);font-size:13.5px;padding:14px 4px;text-align:left}
.empty.pad0{padding:4px 0}

/* context strip */
.ctx{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:12px 14px}
.ctx-row{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
.ctx-now{color:var(--ink);font-weight:500}
.ctx-win{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;margin-top:10px;padding-top:10px;border-top:1px solid var(--line)}
.ctx-winlab{font-family:'Chakra Petch',sans-serif;font-size:11px;font-weight:600;letter-spacing:.14em;color:var(--gold)}
.ctx-win .mono{color:var(--gold);font-weight:600;font-size:15px}
.ctx-dim{font-size:12px;color:var(--dim)}

/* pills + dots */
.pill{font-family:'IBM Plex Mono',monospace;font-size:10px;font-weight:600;letter-spacing:.08em;padding:3px 7px;border-radius:6px;border:1px solid var(--line);color:var(--dim);white-space:nowrap}
.pill-on{color:var(--gold);border-color:var(--golddeep);background:rgba(226,169,88,.08)}
.pill-off{color:var(--blue);border-color:#2c3d57;background:rgba(94,143,216,.08)}
.pill-hot{color:var(--gold);border-color:var(--golddeep);background:rgba(226,169,88,.1);animation:pulse 2.4s ease-in-out infinite}
.pill-done{color:var(--green);border-color:#2d4a3a;background:rgba(88,180,124,.1)}
.pill-high{color:#f0857a;border-color:#54302d;background:rgba(221,92,80,.1)}
.pill-norm{color:var(--dim)}
.pill-low{color:var(--blue);border-color:#2c3d57}
.pill-slot-day{color:#e6c54a;border-color:#4d4423}
.pill-slot-night{color:var(--gold);border-color:var(--golddeep)}
.pill-slot-h24{color:#d98e5f;border-color:#4f3a28}
.pill-slot-wknd{color:#b98ee0;border-color:#41335a}
.pill-slot-multi{color:#f0857a;border-color:#54302d}
@keyframes pulse{0%,100%{opacity:1}50%{opacity:.45}}
@media (prefers-reduced-motion: reduce){.pill-hot{animation:none}}
.dot{display:inline-block;border-radius:50%;flex:none;box-shadow:inset 0 0 0 1px rgba(255,255,255,.12)}

/* job lines */
.jline{display:flex;align-items:center;gap:8px;min-width:0}
.jname{font-weight:600;font-size:15px;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.meta{font-size:12.5px;color:var(--dim);display:inline-flex;align-items:center;gap:5px;flex-wrap:wrap}
.note{font-style:italic}
.jobcard{display:block;width:100%;cursor:pointer;font:inherit;color:inherit}
.jobcard .meta{margin-top:5px;display:flex}
.jobfoot{display:flex;align-items:center;gap:8px;margin-top:9px}
.jobcard:active{background:var(--panel2)}

/* printer + rec cards */
.pcard-top{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:9px;flex-wrap:wrap}
.pname{font-family:'Chakra Petch',sans-serif;font-weight:600;font-size:14px;letter-spacing:.04em}
.rec{padding:11px 0 12px;border-top:1px solid var(--line)}
.rec .meta{margin:4px 0 8px}
.rec-top{border-top:1px solid var(--line)}
.hint{font-family:'IBM Plex Mono',monospace;font-size:11.5px;color:var(--gold);margin-top:6px}
.glow{border-color:var(--golddeep);box-shadow:0 0 0 1px var(--golddeep), 0 0 22px rgba(226,169,88,.12)}
.pcard .jline{margin-bottom:8px}

/* fit bar — gold = print time, hatch = dead plate time */
.fitbar{height:10px;border-radius:5px;background:repeating-linear-gradient(135deg,var(--panel2) 0 5px,var(--panel) 5px 10px);border:1px solid var(--line);overflow:hidden;margin:2px 0 6px}
.fitfill{height:100%;background:linear-gradient(90deg,#c98f3f,var(--gold));border-radius:4px 0 0 4px;min-width:3px;transition:width .4s}
.fitdone{background:linear-gradient(90deg,#3f9a68,var(--green))}

/* buttons */
.btnrow{display:flex;gap:9px;margin-top:11px;align-items:center}
.btn{font-family:'Chakra Petch',sans-serif;font-weight:600;font-size:13px;letter-spacing:.05em;padding:10px 16px;border-radius:10px;border:1px solid var(--line);background:var(--panel2);color:var(--ink);cursor:pointer}
.btn:active{transform:translateY(1px)}
.btn.gold{background:var(--gold);border-color:var(--gold);color:#1d1812}
.btn.gold:disabled{opacity:.35;cursor:default}
.btn.ghost{background:transparent;color:var(--dim)}
.btn.danger{color:#f0857a;border-color:#54302d}
.btn.sm{padding:7px 12px;font-size:12px}
.btn.wide{width:100%;margin-top:4px}
.btn.grow{flex:1}
.qhead{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:6px}

/* bottom nav */
.nav{position:fixed;bottom:0;left:0;right:0;max-width:560px;margin:0 auto;display:flex;background:rgba(20,24,30,.92);backdrop-filter:blur(10px);border-top:1px solid var(--line);padding:8px 10px calc(10px + env(safe-area-inset-bottom))}
.navbtn{flex:1;background:none;border:none;color:var(--dim);font-family:'Chakra Petch',sans-serif;font-weight:600;font-size:13px;letter-spacing:.1em;padding:10px 0;border-radius:10px;cursor:pointer;display:flex;justify-content:center;align-items:center;gap:6px;text-transform:uppercase}
.navon{color:var(--gold);background:rgba(226,169,88,.08)}
.count{font-family:'IBM Plex Mono',monospace;font-size:10px;background:var(--panel2);border:1px solid var(--line);border-radius:9px;padding:1px 6px}
.navon .count{border-color:var(--golddeep);color:var(--gold)}

/* sheets / modals */
.scrim{position:fixed;inset:0;background:rgba(8,10,13,.66);display:flex;align-items:flex-end;justify-content:center;z-index:20}
.sheet{background:var(--plate);border:1px solid var(--line);border-bottom:none;border-radius:18px 18px 0 0;width:100%;max-width:560px;max-height:88vh;overflow-y:auto;padding:16px 16px calc(20px + env(safe-area-inset-bottom))}
.sheet.confirm{border-radius:18px;border-bottom:1px solid var(--line);margin:0 16px 30vh;max-width:380px;padding:18px}
.cmsg{font-size:15px;margin-bottom:4px}
.sheet-hd{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px}
.sheet-title{font-family:'Chakra Petch',sans-serif;font-weight:700;font-size:15px;letter-spacing:.16em}
.sheet-foot{margin-top:18px}
.lab{display:flex;align-items:center;gap:8px;font-family:'Chakra Petch',sans-serif;font-size:11px;font-weight:600;letter-spacing:.14em;color:var(--dim);margin:14px 2px 6px;text-transform:uppercase}
.in{width:100%;background:var(--panel);border:1px solid var(--line);border-radius:10px;color:var(--ink);font:inherit;font-size:15px;padding:11px 12px;outline:none}
.in:focus{border-color:var(--gold)}
.in.hr{width:84px;text-align:center}
.in.grow{flex:1;min-width:0}
.hrow{display:flex;align-items:center;gap:9px}
.seg{display:flex;gap:7px}
.segbtn{flex:1;background:var(--panel);border:1px solid var(--line);color:var(--dim);border-radius:10px;padding:10px 4px;font-family:'IBM Plex Mono',monospace;font-size:11px;font-weight:600;letter-spacing:.06em;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.segon{border-color:var(--gold);color:var(--gold);background:rgba(226,169,88,.08)}
.segon.seg-high{border-color:var(--red);color:#f0857a;background:rgba(221,92,80,.08)}
.segon.seg-low{border-color:var(--blue);color:var(--blue);background:rgba(94,143,216,.08)}
.chips{display:flex;gap:7px;flex-wrap:wrap;align-items:center}
.chip{background:var(--panel);border:1px solid var(--line);color:var(--dim);border-radius:9px;padding:8px 12px;font-family:'IBM Plex Mono',monospace;font-size:12px;cursor:pointer}
.chipon{border-color:var(--gold);color:var(--gold);background:rgba(226,169,88,.08)}
.chip-in{width:90px;padding:8px 10px;font-size:13px}
.daychip{width:38px;text-align:center;padding:8px 0}
.swatch{background:var(--panel);border:1px solid var(--line);border-radius:9px;padding:6px;cursor:pointer;display:flex}
.swon{border-color:var(--gold);box-shadow:0 0 0 1px var(--gold)}
.pset{border:1px solid var(--line);border-radius:12px;padding:10px;display:flex;flex-direction:column;gap:9px;margin-bottom:9px;background:var(--panel)}
.pset .in{background:var(--panel2)}

::placeholder{color:#5d6877}
input[type=number]::-webkit-inner-spin-button{opacity:.4}
`;
