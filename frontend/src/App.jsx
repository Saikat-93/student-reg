import { useEffect, useState } from "react";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:3001";
const fields = [
  ["firstName", "First name", "text"],
  ["lastName", "Last name", "text"],
  ["age", "Age", "number"],
  ["gender", "Gender", "text"],
  ["email", "Email address", "email"],
  ["phone", "Phone number", "tel"],
  ["username", "Username", "text"],
  ["image", "Profile image URL", "url"],
];
const emptyStudent = Object.fromEntries(fields.map(([key]) => [key, ""]));
const authKeys = { token: "student-registry-token", verifier: "student-registry-verifier", state: "student-registry-state", view: "student-registry-view" };

function base64Url(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function api(path, options = {}, token) {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw new Error(result.error || `Request failed (${response.status}).`);
  }
  return response.status === 204 ? null : response.json();
}

function App() {
  const [view, setView] = useState(new URLSearchParams(location.search).get("view") === "admin" ? "admin" : "register");
  const [token, setToken] = useState(sessionStorage.getItem(authKeys.token) || "");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (!params.has("code")) return;
    const exchangeCode = async () => {
      const returnView = sessionStorage.getItem(authKeys.view) || view;
      try {
        const domain = import.meta.env.VITE_COGNITO_DOMAIN;
        const clientId = import.meta.env.VITE_COGNITO_CLIENT_ID;
        const redirectUri = import.meta.env.VITE_COGNITO_REDIRECT_URI || location.origin + "/";
        if (!domain || !clientId) throw new Error("Cognito login is not configured.");
        if (params.get("state") !== sessionStorage.getItem(authKeys.state)) {
          throw new Error("The login request could not be verified. Please sign in again.");
        }
        const response = await fetch(`${domain}/oauth2/token`, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            grant_type: "authorization_code",
            client_id: clientId,
            code: params.get("code"),
            redirect_uri: redirectUri,
            code_verifier: sessionStorage.getItem(authKeys.verifier) || "",
          }),
        });
        const result = await response.json();
        if (!response.ok || !result.access_token) throw new Error(result.error_description || "Could not complete sign in.");
        sessionStorage.setItem(authKeys.token, result.access_token);
        setToken(result.access_token);
        setNotice("Signed in. Admin access is available if your account belongs to the configured admin group.");
      } catch (error) {
        setNotice(error.message);
      } finally {
        sessionStorage.removeItem(authKeys.verifier);
        sessionStorage.removeItem(authKeys.state);
        sessionStorage.removeItem(authKeys.view);
        setView(returnView);
        history.replaceState(null, "", location.pathname + (returnView === "admin" ? "?view=admin" : ""));
      }
    };
    exchangeCode();
  }, []);

  async function signIn() {
    const domain = import.meta.env.VITE_COGNITO_DOMAIN;
    const clientId = import.meta.env.VITE_COGNITO_CLIENT_ID;
    if (!domain || !clientId) {
      setNotice("Configure the Cognito domain and app client in frontend/.env to sign in.");
      return;
    }
    const verifierBytes = crypto.getRandomValues(new Uint8Array(32));
    const verifier = base64Url(verifierBytes);
    const challenge = base64Url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
    const state = base64Url(crypto.getRandomValues(new Uint8Array(24)));
    sessionStorage.setItem(authKeys.verifier, verifier);
    sessionStorage.setItem(authKeys.state, state);
    sessionStorage.setItem(authKeys.view, view);
    const redirectUri = import.meta.env.VITE_COGNITO_REDIRECT_URI || location.origin + "/";
    const url = new URL(`${domain}/oauth2/authorize`);
    url.search = new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: redirectUri,
      scope: "openid email profile",
      state,
      code_challenge: challenge,
      code_challenge_method: "S256",
    });
    location.assign(url);
  }

  function signOut() {
    sessionStorage.removeItem(authKeys.token);
    setToken("");
    const domain = import.meta.env.VITE_COGNITO_DOMAIN;
    const clientId = import.meta.env.VITE_COGNITO_CLIENT_ID;
    const logoutUri = import.meta.env.VITE_COGNITO_LOGOUT_URI || location.origin + "/";
    if (domain && clientId) {
      location.assign(`${domain}/logout?${new URLSearchParams({ client_id: clientId, logout_uri: logoutUri })}`);
    } else {
      setNotice("Signed out.");
    }
  }

  function navigate(nextView) {
    setView(nextView);
    history.pushState(null, "", nextView === "admin" ? "?view=admin" : location.pathname);
    setNotice("");
  }

  return (
    <main className="shell">
      <header className="topbar">
        <a className="brand" href="/" onClick={(event) => { event.preventDefault(); navigate("register"); }}>
          <span className="brand-mark">S</span> Student Registry
        </a>
        <nav>
          <button className={view === "register" ? "nav-link active" : "nav-link"} onClick={() => navigate("register")}>Registration</button>
          <button className={view === "admin" ? "nav-link active" : "nav-link"} onClick={() => navigate("admin")}>Admin</button>
        </nav>
        <div className="account">
          {token ? <button className="button button-quiet" onClick={signOut}>Sign out</button> : <button className="button button-quiet" onClick={signIn}>Admin sign in</button>}
        </div>
      </header>
      {notice && <div className="notice" role="status">{notice}<button onClick={() => setNotice("")} aria-label="Dismiss">×</button></div>}
      {view === "admin"
        ? <AdminPage token={token} signIn={signIn} setNotice={setNotice} />
        : <RegistrationPage setNotice={setNotice} />}
      <footer>Student Registry <span>•</span> Your student information, in one place</footer>
    </main>
  );
}

function RegistrationPage({ setNotice }) {
  const [student, setStudent] = useState(emptyStudent);
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState("");

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setSuccess("");
    setNotice("");
    try {
      const created = await api("/api/students", { method: "POST", body: JSON.stringify({ ...student, age: Number(student.age) }) });
      setSuccess(`Registration complete for ${created.firstName} ${created.lastName}.`);
      setStudent(emptyStudent);
    } catch (error) {
      setNotice(error.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="page">
      <div className="intro">
        <div className="eyebrow"><span className="dot" /> STUDENT SERVICES</div>
        <h1>A fresh start<br /><em>starts here.</em></h1>
        <p>Join our student community. Fill in your details to create a new student record.</p>
        <div className="intro-note"><span className="note-icon">✳</span><span>Already registered? Your information is securely held by the school.</span></div>
        <div className="decoration decoration-one" /><div className="decoration decoration-two" />
      </div>
      <form className="form-card" onSubmit={submit}>
        <div className="card-heading"><div><div className="eyebrow">WELCOME ABOARD</div><h2>Student registration</h2></div><span className="step">01 <i>/ 01</i></span></div>
        <div className="field-grid">
          {fields.map(([key, label, type]) => <label className={key === "image" ? "field full" : "field"} key={key}>
            <span>{label}{!["phone", "image"].includes(key) && <b> *</b>}</span>
            <input
              type={type}
              min={type === "number" ? 1 : undefined}
              max={type === "number" ? 120 : undefined}
              required={!["phone", "image"].includes(key)}
              value={student[key]}
              onChange={(event) => setStudent({ ...student, [key]: event.target.value })}
              placeholder={key === "image" ? "https://example.com/photo.jpg" : ""}
            />
          </label>)}
        </div>
        {success && <p className="success-message" role="status">{success}</p>}
        <div className="form-actions"><span><b>*</b> Required fields</span><button className="button button-primary" disabled={saving}>{saving ? "Submitting…" : "Create student record"} <span>→</span></button></div>
      </form>
    </section>
  );
}

function AdminPage({ token, signIn, setNotice }) {
  const [students, setStudents] = useState([]);
  const [editing, setEditing] = useState(null);
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");

  async function loadStudents() {
    setLoading(true);
    try {
      setStudents(await api("/api/admin/students", {}, token));
    } catch (error) {
      setNotice(error.message);
      if (error.message.includes("invalid") || error.message.includes("Sign in")) signIn();
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (token) loadStudents();
  }, [token]);

  async function saveEdit(event) {
    event.preventDefault();
    try {
      await api(creating ? "/api/admin/students" : `/api/admin/students/${editing.id}`, {
        method: creating ? "POST" : "PUT",
        body: JSON.stringify({ ...editing, age: Number(editing.age) }),
      }, token);
      setEditing(null);
      setCreating(false);
      setNotice(creating ? "Student record added." : "Student record updated.");
      await loadStudents();
    } catch (error) {
      setNotice(error.message);
    }
  }

  async function removeStudent(student) {
    if (!confirm(`Delete ${student.firstName} ${student.lastName}'s record? This cannot be undone.`)) return;
    try {
      await api(`/api/admin/students/${student.id}`, { method: "DELETE" }, token);
      setNotice("Student record deleted.");
      await loadStudents();
    } catch (error) {
      setNotice(error.message);
    }
  }

  if (!token) return <section className="admin-gate"><div className="gate-icon">⌑</div><div className="eyebrow">RESTRICTED AREA</div><h1>Administrator access</h1><p>Sign in with your school administrator account to view and manage student records.</p><button className="button button-primary" onClick={signIn}>Sign in with Cognito <span>→</span></button></section>;
  const filtered = students.filter((student) => `${student.firstName} ${student.lastName} ${student.email} ${student.username}`.toLowerCase().includes(search.toLowerCase()));

  return (
    <section className="admin-page">
      <div className="admin-heading"><div><div className="eyebrow"><span className="dot" /> ADMINISTRATION</div><h1>Student records</h1><p>Review and manage the student directory.</p></div><div className="stat"><strong>{students.length}</strong><span>STUDENTS</span></div></div>
      {editing ? <form className="edit-card" onSubmit={saveEdit}>
        <div className="card-heading"><div><div className="eyebrow">{creating ? "NEW RECORD" : "RECORD EDIT"}</div><h2>{creating ? "Add student" : "Update student"}</h2></div><button type="button" className="button button-quiet" onClick={() => { setEditing(null); setCreating(false); }}>Cancel</button></div>
        <div className="field-grid">{fields.map(([key, label, type]) => <label className={key === "image" ? "field full" : "field"} key={key}><span>{label}{!["phone", "image"].includes(key) && <b> *</b>}</span><input type={type} required={!["phone", "image"].includes(key)} min={type === "number" ? 1 : undefined} max={type === "number" ? 120 : undefined} value={editing[key] ?? ""} onChange={(event) => setEditing({ ...editing, [key]: event.target.value })} /></label>)}</div>
        <div className="form-actions"><span>{creating ? "Add a new student to the directory." : "Changes are saved to the student record."}</span><button className="button button-primary">{creating ? "Add student" : "Save changes"} <span>→</span></button></div>
      </form> : <div className="table-card">
        <div className="table-toolbar"><div><h2>Directory</h2><span>{students.length} total records</span></div><div className="toolbar-actions"><input className="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search students…" aria-label="Search students" /><button className="button button-primary" onClick={() => { setCreating(true); setEditing({ ...emptyStudent }); }}>Add student <span>+</span></button></div></div>
        <div className="table-wrap"><table><thead><tr><th>STUDENT</th><th>EMAIL</th><th>USERNAME</th><th>AGE</th><th>GENDER</th><th>ACTIONS</th></tr></thead>
          <tbody>{loading ? <tr><td colSpan="6" className="empty-state">Loading student records…</td></tr> : filtered.length ? filtered.map((student) => <tr key={student.id}>
            <td><div className="student-name">{student.image ? <img src={student.image} alt="" /> : <span className="avatar">{student.firstName[0]}{student.lastName[0]}</span>}<span>{student.firstName} {student.lastName}<small>{student.phone || "No phone number"}</small></span></div></td>
            <td>{student.email}</td><td>@{student.username}</td><td>{student.age}</td><td className="capitalize">{student.gender}</td>
            <td><div className="row-actions"><button onClick={() => setEditing({ ...student })}>Edit</button><button className="delete-action" onClick={() => removeStudent(student)}>Delete</button></div></td>
          </tr>) : <tr><td colSpan="6" className="empty-state">No student records found.</td></tr>}</tbody>
        </table></div>
      </div>}
    </section>
  );
}

export default App;
