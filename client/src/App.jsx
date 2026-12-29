import { pdfLimit } from "./utils/pdfLimit.js";
import { newId } from "./utils/newId.js";
import { addPdfs, pendingPdf, uploadPdfs } from "./features/papers/pdfQueue.js";
import PaperQuestions from "./features/papers/PaperQuestions.jsx";
import SourcePassage from "./features/papers/SourcePassage.jsx";
import { PrashnikMark } from "./components/Brand.jsx";
import Workspace from "./features/workspace/Workspace.jsx";
import GoogleButton from "./components/GoogleButton.jsx";
import Landing from "./features/landing/Landing.jsx";
import { useEffect, useState, useRef } from "react";
import {
  BrowserRouter,
  Link,
  useLocation,
  useNavigate,
} from "react-router-dom";
import axios from "axios";
import {
  ArrowRight,
  GraduationCap,
  Presentation,
  Eye,
  EyeOff,
  CloudUpload,
  Mail,
  X,
  LockKeyhole,
} from "lucide-react";

function PdfInput({ queue, setQueue, busy }) {
  const [over, setOver] = useState(false);
  const done = queue.filter(item => item.status === "done").length;
  function add(files) {
    const picked = Array.from(files);
    if (!busy) setQueue(old => addPdfs(old, picked));
  }
  return <>
    <label className={"pdfPicker" + (over ? " dragging" : "")}
      onDragOver={e => {e.preventDefault(); setOver(true);}}
      onDragLeave={() => setOver(false)}
      onDrop={e => {e.preventDefault(); setOver(false); add(e.dataTransfer.files);}}>
      {queue.length ? (
        <span className="pdfStack" aria-hidden="true" key={queue.length}>
          {Array.from({length: Math.min(queue.length, 5)}, (_, i) =>
            <i key={i} style={{"--depth": Math.min(queue.length, 5) - i - 1, "--delay": i * 85 + "ms"}}>PDF</i>
          )}
          <b>{queue.length}</b>
        </span>
      ) : <CloudUpload />}
      <strong aria-live="polite">{busy ? "Uploaded " + done + " of " + queue.length :
        queue.length ? queue.length + (queue.length === 1 ? " PDF selected" : " PDFs selected") : "Choose PDFs or drop them here"}</strong>
      <span>{busy ? "Processing one file at a time" : queue.length ? "Click to add more files" : "Select multiple PDFs · Up to " + pdfLimit + " MB each"}</span>
      <input aria-label="Choose PDFs" type="file" multiple disabled={busy} accept=".pdf,application/pdf"
        onChange={e => {add(e.target.files); e.target.value = "";}} />
    </label>
    {!!queue.length && <ul className="pdfQueue" aria-label="Selected files">
      {queue.map(({file,status,error,kind},i) => <li key={i} data-status={status}>
        <strong title={file.name}>{file.name}</strong>
        <span>{error || (status === "done" ? "Uploaded · " + kind : status === "uploading" ? "Processing..." :
          Math.max(1, Math.round(file.size / 1024)).toLocaleString() + " KB")}</span>
        {!busy && status !== "done" && <button type="button" aria-label={"Remove " + file.name}
          onClick={() => setQueue(old => old.filter(item => item.file !== file))}><X size={16}/></button>}
      </li>)}
    </ul>}
  </>;
}
function Popup({ close, children, account, busy }) {
  const ref = useRef(null);
  async function dismiss() {
    const dialog = ref.current;
    if (busy || dialog.hasAttribute("data-closing")) return;
    if (account) {
      dialog.setAttribute("data-closing", "");
      dialog.inert = true;
      const motion = dialog.getAnimations().map(animation => animation.finished);
      await Promise.allSettled(motion);
      if (!dialog.isConnected) return;
    }
    close();
  }
  useEffect(() => {
    const d = ref.current;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={account ? "accountDialog" : "deskDialog"}
      aria-labelledby="modal-heading"
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
      onClick={(e) => {
        if (e.target === ref.current) dismiss();
      }}
    >
      <div className="popup">
        <button className="close" aria-label="Close" onClick={dismiss}>
          <X />
        </button>
        {children}
      </div>
    </dialog>
  );
}
const brand = (
  <Link to="/" className="brand">
    <PrashnikMark />
    Prashnik
  </Link>
);
const api = axios.create({ baseURL: "/api", timeout: 95000 });
async function fetchHistory(params, signal) {
  const result = await api.get("/history", { params, signal });
  return { rows: result.data, next: result.headers["x-next-cursor"] };
}
// Keep only the first page in memory for this signed-in account.
function historyStore(empty) {
  let page = empty ? { rows: [] } : null;
  let expires = Date.now() + 30000;
  let pendingPage;
  function clear() {
    page = pendingPage = null;
  }
  function read(params = {}, signal) {
    if (params.q || params.saved || params.before) return fetchHistory(params, signal);
    if (page && Date.now() < expires) return Promise.resolve(page);
    if (pendingPage) return pendingPage;
    const request = fetchHistory({ limit: 12 }).then(data => {
      if (pendingPage === request) {
        page = data;
        expires = Date.now() + 30000;
      }
      return data;
    }).finally(() => { if (pendingPage === request) pendingPage = null; });
    pendingPage = request;
    return request;
  }
  read.peek = () => Date.now() < expires ? page : null;
  async function bookmark(item) {
    await api.post("/history/" + item._id + "/bookmark", { bookmarked: !item.bookmarked });
    clear();
  }
  return { read, clear, bookmark };
}
const requestOptions = key => ({ headers: { "Idempotency-Key": key } });
let pending;
function login({ data }) {
  api.defaults.headers.common.Authorization = "Bearer " + data.token;
  return { history: historyStore(data.emptyWorkspace), empty: data.emptyWorkspace, mode: data.search,
    idleUntil: data.idleUntil, name: data.name, email: data.email, role: data.role, picture: data.picture, initial: data.initial };
}
// Coordinate cookie rotation and activity across tabs in the same browser.
function sessionPost(path, body) {
  const send = () => api.post("/auth/" + path, body);
  return navigator.locks ? navigator.locks.request("prashnik-session", send) : send();
}
function refresh() {
  return (pending ??= sessionPost("refresh")
    .then(login)
    .finally(() => (pending = null)));
}
api.interceptors.response.use(
  (r) => r,
  async (e) => {
    const c = e.config;
    if (e.response?.status !== 401 || c.url.startsWith("/auth") || c.retry)
      throw e;
    try {
      await refresh();
    } catch {
      location.replace("/");
      throw e;
    }
    c.retry = true;
    c.headers.Authorization = api.defaults.headers.common.Authorization;
    return api(c);
  },
);
const message = (e) =>
  e.response?.data?.error || "Could not complete request. Please try again.";
function AccountFields({ register, visible, setVisible }) {
  return (
    <>
      <label htmlFor="account-email">
        Email address
        <span className="credential">
          <Mail size={18} />
          <input
            id="account-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            placeholder="you@college.edu"
          />
        </span>
      </label>
      <div>
        <label htmlFor="account-password">Password</label>
        <div className="credential">
          <LockKeyhole size={18} />
          <input
            id="account-password"
            name="password"
            type={visible ? "text" : "password"}
            required
            minLength={8}
            autoComplete={register ? "new-password" : "current-password"}
            placeholder={
              register ? "At least 8 characters" : "Enter your password"
            }
          />
          <button
            type="button"
            aria-label={visible ? "Hide password" : "Show password"}
            onClick={() => setVisible(!visible)}
          >
            {visible ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
      </div>
    </>
  );
}
function watchActivity(initialDeadline) {
  const events = ["pointerdown", "pointermove", "keydown", "wheel", "touchmove", "scroll"];
  const channel = new BroadcastChannel("prashnik-activity");
  let deadline = initialDeadline;
  let timer, pulse, lastInput, stopped = false;

  function check() {
    clearTimeout(timer);
    const remaining = deadline - Date.now();
    if (remaining > 0) {
      timer = setTimeout(check, remaining);
      return true;
    }
    if (!stopped) {
      stopped = true;
      sessionStorage.removeItem("study-plan");
      sessionStorage.removeItem("study-notes");
      location.replace("/");
    }
    return false;
  }
  async function report() {
    pulse = true;
    if (stopped || !check()) return;
    try {
      const { data } = await sessionPost("activity", { ageMs: Date.now() - lastInput });
      if (stopped) return;
      deadline = Math.max(deadline, data.idleUntil);
      channel.postMessage(deadline);
      check();
    } catch (error) {
      if (error.response?.status === 401 && !stopped) {
        deadline = 0;
        check();
      }
    } finally {
      pulse = undefined;
    }
  }
  function activity() {
    lastInput = Date.now();
    if (stopped || pulse) return;
    if (!check()) return;
    // Batch continuous input and send the last interaction even when input stops.
    if (deadline - Date.now() < 10000) report();
    else pulse = setTimeout(report, 5000);
  }
  channel.onmessage = ({ data }) => {
    deadline = Math.max(deadline, data);
    check();
  };
  check();
  for (const event of events) window.addEventListener(event, activity, { passive: true, capture: true });
  window.addEventListener("pageshow", check);
  document.addEventListener("visibilitychange", check);
  return () => {
    stopped = true;
    clearTimeout(timer);
    clearTimeout(pulse);
    channel.close();
    for (const event of events) window.removeEventListener(event, activity, true);
    window.removeEventListener("pageshow", check);
    document.removeEventListener("visibilitychange", check);
  };
}

function Desk() {
  const [visible, setVisible] = useState(false);
  const { pathname: path } = useLocation();
  const navigate = useNavigate();
  const [account, setAccount] = useState();
  const [importedPhoto, setImportedPhoto] = useState(null);
  useEffect(() => { if (account) return watchActivity(account.idleUntil); }, [account]);
  const role = account === null ? null : account?.role;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [code, setCode] = useState("");
  const mode = account?.mode;
  const [sources, setSources] = useState([]);
  const [loading, setLoading] = useState(true);
  const [docs, setDocs] = useState([]);
  const questionRequest = useRef(null);
  const [turn, setTurn] = useState(null);
  const [modal, show] = useState(path === "/register" ? "register" : "");
  const [invite] = useState(() => new URLSearchParams(location.hash.slice(1)).get("invite"));
  const register = modal === "register";

  const [draft, setDraft] = useState("");

  const [selected, select] = useState(null);
  const page = ["library", "history", "planner"].includes(path.slice(1))
    ? path.slice(1)
    : "dashboard";
  useEffect(() => {
    refresh()
      .then((r) => {
        setAccount(r);
        show("");
      })
      .catch(() => setAccount(null));
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [path]);
  useEffect(() => {
    if (!account) return;
    const warm = () => account.history.read().catch(() => {});
    const timer = setTimeout(warm, 250);
    let active = true;
    let lastRead = account.empty ? Date.now() : 0;
    function load() {
      if (Date.now() - lastRead < 30000) return;
      lastRead = Date.now();
      api.get("/documents").then(d => {
        if (active) {
          setDocs(d.data);
          setSources(old => old.filter(id => d.data.some(doc => doc._id === id)));
        }
      })
      .catch((e) => {
        lastRead = 0;
        if (active) setError(message(e));
      }).finally(() => { if (active) setLoading(false); });
    }
    load();
    window.addEventListener("focus", load);
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener("focus", load);
    };
  }, [account]);
  useEffect(() => {
    if (role === undefined) return;
    if (role && ["/", "/login", "/register"].includes(path))
      navigate("/dashboard", { replace: true });
    if (!role && path !== "/") navigate("/", { replace: true });
  }, [role, path, navigate]);
  function open(type) {
    setVisible(false);
    setError("");
    show(type);
  }
  const [queue, setQueue] = useState([]);
  const pendingCount = queue.filter(pendingPdf).length;
  function upload(files = []) {
    setQueue(addPdfs([], files));
    open("upload");
  }
  function close() {
    if (busy) return;
    setQueue([]);
    open("");
  }
  function enterAccount(response) {
    setAccount(login(response));
    show("");
    navigate("/dashboard", { replace: true });
    window.scrollTo(0, 0);
  }
  async function googleLogin(data) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await api.post("/auth/google", data, {
        headers: { "X-Prashnik-Auth": "google" },
      });
      if (data.action === "photo") {
        setImportedPhoto(response.data.picture);
        show("");
      } else enterAccount(response);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);

    if (!modal && (!docs.length || !draft.trim())) return !docs.length ? upload() : undefined;
    setBusy(true);
    setError("");
    try {
      if (modal === "login" || register) {
        if (register && invite) data.set("invite", invite);
        const r = await api.post(
          register ? "/auth/register" : "/auth/login",
          Object.fromEntries(data),
        );
        enterAccount(r);
      } else if (modal === "upload") {
        let uploaded = 0;
        await uploadPdfs(queue, data, async (form, key) => {
          const { data: doc } = await api.post("/documents", form, requestOptions(key));
          setDocs(old => [doc, ...old.filter(d => d._id !== doc._id)]);
          uploaded++;
          return doc;
        }, (file, patch) => setQueue(old => old.map(item =>
          item.file === file ? {...item, ...patch} : item
        )));
        // Keep errors visible so only failed files need to be retried.
        if (uploaded + queue.filter(item => item.status === "done").length === queue.length) {
          setQueue([]);
          show("");
        }
      } else {
        const body = { question: draft, documentIds: sources };
        const signature = JSON.stringify(body);
        if (questionRequest.current?.signature !== signature)
          questionRequest.current = { signature, key: newId() };
        const r = await api.post("/chat", body, requestOptions(questionRequest.current.key));
        account.history.clear();
        setTurn(r.data);
        questionRequest.current = null;
        setDraft("");
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  const warning = error && <p role="alert">{error}</p>;
  return (
    <>
      {role === undefined ? (
        <div className="loading" role="status">{brand}<span className="sr-only">Loading your workspace</span></div>
      ) : !role || path === "/" ? (
        <Landing signedIn={!!role} open={role ? () => navigate("/dashboard") : open} />
      ) : (
        <Workspace
          page={page}
          bookmark={account.history.bookmark}
          fetchHistory={account.history.read}
          loading={loading && !account.empty && (page === "library" || page === "dashboard")}
          sources={sources}
          setSources={setSources}
          role={role}
          account={account}
          picture={importedPhoto || account?.picture}
          openPhoto={() => open("photo")}
          initial={account?.initial}
          mode={mode}
          docs={docs}
          draft={draft}
          setDraft={setDraft}
          turn={turn}
          clear={() => setTurn(null)}
          submit={submit}
          upload={upload}
          busy={busy}
          searching={busy && !modal}
          removePdf={doc => {
            select(doc);
            open("deletePdf");
          }}
          preview={(doc) => {
            select(doc);
            open("preview");
          }}
          help={() => open("help")}
          logout={async () => {
            if (busy) return;
            setBusy(true);
            try {
              await sessionPost("logout");
              sessionStorage.removeItem("study-plan");
              sessionStorage.removeItem("study-notes");
              location.replace("/");
            } catch (e) {
              setBusy(false);
              setError(message(e));
            }
          }}
        >
          {!modal && warning}
          {page === "library" && role === "admin" && (
            <form
              className="sheet grid gap-4"
              onSubmit={async (e) => {
                e.preventDefault();
                setCode("");
                setError("");
                try {
                  const response = await api.post(
                    "/invitations",
                    Object.fromEntries(new FormData(e.currentTarget)),
                  );
                  setCode(location.origin + "/register#invite=" + encodeURIComponent(response.data.code));
                } catch (e) {
                  setError(message(e));
                }
              }}
            >
              <label>
                Invite a student
                <input name="email" type="email" required />
              </label>
              <button className="primary">Create invitation</button>
              {code && (
                <p>
                  Share privately within 24 hours <code>{code}</code>
                </p>
              )}
            </form>
          )}
        </Workspace>
      )}
      {modal && (
        <Popup close={close} busy={busy} account={register || modal === "login"}>
          {register || modal === "login" ? (
            <div className={register ? "accountBanner" : "accountBanner loginBanner"}>
              <div className="brand">
                <PrashnikMark />
                Prashnik
              </div>
              <h2 id="modal-heading">
                {register ? "Create" : "Welcome"}{" "}
                <em>{register ? "account" : "back"}</em>
              </h2>
              <p>{register ? "Set up your Prashnik study space." : "Sign in to access your study materials."}</p>
            </div>
          ) : (
            <>
              {brand}
              <h2 id="modal-heading">
                {
                  {
                    upload: "Upload PDFs",
                    help: "How to use Prashnik",
                    photo: "Use your Google photo",
                    preview: selected?.name,
                    deletePdf: "Delete PDF?",
                  }[modal]
                }
              </h2>
            </>
          )}
          {modal === "photo" ? (
            <div className="photoPrompt">
              <p>Choose <strong>{account.email}</strong> to use your Google profile photo in Prashnik.</p>
              <GoogleButton photo busy={busy} authenticate={googleLogin} />
              {warning}
            </div>
          ) : modal === "deletePdf" ? (
            <div className="deletePrompt">
              <p>This permanently deletes <strong>{selected.name}</strong> and its extracted text
                {selected.visibility === "shared" ? " for everyone with access" : " from your library"}.
                Saved answers and excerpts will remain in History.</p>
              {warning}
              <div>
                <button disabled={busy} onClick={close}>Cancel</button>
                <button disabled={busy} onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    await api.delete("/documents/" + selected._id);
                    setDocs(old => old.filter(doc => doc._id !== selected._id));
                    setSources(old => old.filter(id => id !== selected._id));
                    select(null);
                    show("");
                  } catch (e) {
                    setError(message(e));
                  } finally {
                    setBusy(false);
                  }
                }}>{busy ? "Deleting..." : "Delete PDF"}</button>
              </div>
            </div>
          ) : modal === "help" ? (
            <div className="helpSteps">
              <p>
                <strong>Add a document</strong>
                In Library, upload a PDF with selectable text up to {pdfLimit} MB.
                Keep it private or share it with your organization.
              </p>
              <p>
                <strong>Find a passage</strong>
                Enter a topic on Study desk. In keyword mode, use words from your
                PDF. Open a source under the result to read the passage.
              </p>
              <p>
                <strong>Plan your revision</strong>
                Set tasks and a focus timer in Planner. Tasks stay in this tab
                until sign-out. Questions are saved to your account in History.
              </p>

            </div>
          ) : modal === "preview" ? (
            <>
              <p className="previewMeta">
                {selected.kind} · {selected.visibility}
              </p>
              <h3>
                {selected.title ||
                  selected.count +
                    (selected.count === 1
                      ? " searchable passage"
                      : " searchable passages")}
              </h3>
              {selected.kind === "PYQ" && <PaperQuestions docs={docs} current={selected._id} expanded />}
              <SourcePassage text={selected.text} />
              <button
                className="primary"
                onClick={() => {
                  if (role) {
                    setSources([selected._id]);
                    close();
                    navigate("/dashboard");
                  } else open("login");
                }}
              >
                Search this PDF
              </button>
            </>
          ) : (
            <form onSubmit={submit}>
              {modal === "upload" ? (
                <>
                  <PdfInput {...{queue, setQueue, busy}} />
                  <label>
                    Document type
                    <select disabled={busy} name="kind" defaultValue="Auto">
                      <option value="Auto">Detect automatically</option>
                      <option>Syllabus</option>
                      <option>PYQ</option>
                    </select>
                  </label>
                  <label>
                    Who can access it?
                    <select disabled={busy} name="visibility">
                      <option value="private">Only me</option>
                      <option value="shared">
                        Everyone in my organization
                      </option>
                    </select>
                  </label>
                </>
              ) : (
                <>
                  {register ? (
                    <>
                      <fieldset className="roleChoice">
                        <legend>Are you a student or a teacher?</legend>
                        <div>
                          <label><input type="radio" name="role" value="student" required /><GraduationCap /> Student</label>
                          <label><input type="radio" name="role" value="teacher" required /><Presentation /> Teacher</label>
                        </div>
                      </fieldset>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}>
                        <label>First name
                          <span className="credential">
                            <input name="firstName" autoComplete="given-name" required maxLength={80} />
                          </span>
                        </label>
                        <label>Last name
                          <span className="credential">
                            <input name="lastName" autoComplete="family-name" required maxLength={80} />
                          </span>
                        </label>
                      </div>
                      <label>College
                        <span className="credential">
                          <input name="college" autoComplete="organization" required maxLength={200} />
                        </span>
                      </label>
                    </>
                  ) : (
                    <GoogleButton busy={busy} authenticate={googleLogin} />
                  )}
                  <AccountFields register={register} visible={visible} setVisible={setVisible} />
                </>
              )}

              {warning}
              <button className="primary" disabled={busy || (modal === "upload" && !pendingCount)}>
                {busy
                  ? modal === "upload"
                    ? "Uploading PDFs..."
                    : "Please wait…"
                  : register
                    ? "Create account"
                    : modal === "upload"
                      ? pendingCount ? "Upload " + pendingCount + (pendingCount === 1 ? " PDF" : " PDFs") : "Upload PDFs"
                      : "Sign in"}
                <ArrowRight />
              </button>
              {modal !== "upload" && (
                <button
                  type="button"
                  className="switch"
                  disabled={busy}
                  onClick={() => open(register ? "login" : "register")}
                >
                  {register ? "Already registered?" : "New to Prashnik?"}{" "}
                  <b>{register ? "Sign in" : "Create account"}</b>
                </button>
              )}
            </form>
          )}
        </Popup>
      )}
    </>
  );
}
export default function App() {
  return (
    <BrowserRouter>
      <Desk />
    </BrowserRouter>
  );
}
