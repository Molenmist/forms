
import React, { useEffect, useMemo, useState } from "react";
import Responses from "./Responses";
import SpreadsheetCreate from "./SpreadsheetCreate";
import Spreadsheet from "./Spreadsheet";
import {
  Link,
  Route,
  Routes,
  useNavigate,
  useParams,
  useLocation,
} from "react-router-dom";
import {
  Plus,
  LogOut,
  Download,
  Pencil,
  Trash2,
  Copy,
  ExternalLink,
  ShieldCheck,
  FileText,
  Search,
  CheckCircle2,
  FileSpreadsheet,
  LockKeyhole,
  Mail,
  ArrowLeft,
  Eye,
  EyeOff,
} from "lucide-react";
import { supabase } from "./supabase";

const emptyForm = {
  title: "",
  description: "",
  fields: [],
  status: "draft",
  dedupe_field: "",
};

const uid = () => crypto.randomUUID();

const slugify = (value) =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || `form-${Date.now()}`;

const norm = (value) =>
  String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

const safeReturnTo = (value) => {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//")
  ) {
    return "/";
  }

  return value;
};

function Brand() {
  return (
    <Link className="brand" to="/">
      <img src="/cfrsi-logo.jpg" alt="CFRSI logo" />
      <span>
        FORMS <small>Form &amp; response workspace</small>
      </span>
    </Link>
  );
}

function Notice({ children, kind = "info" }) {
  return children ? (
    <div className={`notice ${kind}`}>{children}</div>
  ) : null;
}

/* =========================================================
   MAIN APP
========================================================= */

function App() {
  const navigate = useNavigate();
  const location = useLocation();

  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [profileError, setProfileError] = useState("");
  const [profileLoading, setProfileLoading] = useState(false);
  const [booting, setBooting] = useState(true);
  const [configError, setConfigError] = useState("");

  const returnTo = safeReturnTo(
    `${location.pathname}${location.search}${location.hash}` || "/"
  );

  useEffect(() => {
    if (!supabase) {
      setConfigError(
        "Supabase is not configured. Add your project URL and anon key to the .env file."
      );
      setBooting(false);
      return undefined;
    }

    let active = true;

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;

        if (error) setConfigError(error.message);

        setSession(data?.session ?? null);
        setBooting(false);
      })
      .catch((error) => {
        if (!active) return;

        setConfigError(
          error.message || "Unable to load the session."
        );
        setBooting(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);

      // Record that Supabase has recognised a recovery event.
      // This marker is used only by the reset-password screen.
      if (event === "PASSWORD_RECOVERY") {
        try {
          sessionStorage.setItem(
            "cfrsi_password_recovery",
            "verified"
          );
        } catch {
          // Ignore storage errors.
        }
      }

      if (event === "SIGNED_OUT") {
        try {
          sessionStorage.removeItem(
            "cfrsi_password_recovery"
          );
          sessionStorage.removeItem("cfrsi_return_to");
        } catch {
          // Ignore storage errors.
        }
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  /* LOAD USER PROFILE */

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      if (!session?.user) {
        setProfile(null);
        setProfileError("");
        setProfileLoading(false);
        return;
      }

      setProfile(null);
      setProfileError("");
      setProfileLoading(true);

      const { data, error } = await supabase
        .from("profiles")
        .select("id, role")
        .eq("id", session.user.id)
        .maybeSingle();

      if (!active) return;

      if (error) {
        console.error("CFRSI profile lookup failed:", error);

        setProfile(null);
        setProfileError(
          `Could not read your profile from Supabase: ${error.message}. Check the profiles table and SELECT RLS policy.`
        );

        setProfileLoading(false);
        return;
      }

      if (!data) {
        setProfile(null);
        setProfileError(
          `No profile row was found for the signed-in user (${session.user.id}). The profiles.id value must match this Auth user ID.`
        );

        setProfileLoading(false);
        return;
      }

      const normalizedRole = String(data.role ?? "")
        .trim()
        .toLowerCase();

      if (!["admin", "editor"].includes(normalizedRole)) {
        setProfile(null);
        setProfileError(
          `A profile was found, but its role is "${data.role ?? ""}". The role must be exactly "admin" or "editor".`
        );

        setProfileLoading(false);
        return;
      }

      setProfile({
        ...data,
        role: normalizedRole,
      });

      setProfileError("");
      setProfileLoading(false);
    }

    loadProfile().catch((error) => {
      if (!active) return;

      console.error("CFRSI profile loading error:", error);

      setProfile(null);
      setProfileError(
        error?.message || "Unexpected error while loading your profile."
      );

      setProfileLoading(false);
    });

    return () => {
      active = false;
    };
  }, [session]);

  /* RESTORE ORIGINAL SHARED LINK AFTER OAUTH */

  useEffect(() => {
    if (!session || !profile || profileLoading) return;

    let savedDestination = null;

    try {
      savedDestination = sessionStorage.getItem(
        "cfrsi_return_to"
      );
    } catch {
      savedDestination = null;
    }

    if (!savedDestination) return;

    const destination = safeReturnTo(savedDestination);

    try {
      sessionStorage.removeItem("cfrsi_return_to");
    } catch {
      // Ignore storage errors.
    }

    const current =
      `${location.pathname}${location.search}${location.hash}` || "/";

    if (destination !== current) {
      navigate(destination, { replace: true });
    }
  }, [
    session,
    profile,
    profileLoading,
    location.pathname,
    location.search,
    location.hash,
    navigate,
  ]);

  if (booting) {
    return (
      <div className="center-screen">
        Loading CFRSI Forms…
      </div>
    );
  }

  if (configError) {
    return (
      <main className="setup">
        <Brand />

        <h1>Connect your Supabase project</h1>

        <p>{configError}</p>

        <p>
          Follow the setup instructions in <b>README.md</b>,
          then restart the app.
        </p>
      </main>
    );
  }

  const protectedElement = (element) =>
    session ? (
      profile ? (
        element
      ) : (
        <NoRole
          message={
            profileLoading
              ? "Checking your assigned role…"
              : profileError
          }
        />
      )
    ) : (
      <Login returnTo={returnTo} />
    );

  return (
    <Routes>

      {/* PASSWORD RECOVERY ROUTES */}

      <Route
        path="/forgot-password"
        element={<ForgotPassword />}
      />

      <Route
        path="/reset-password"
        element={<ResetPassword />}
      />

      {/* SHARED FORM - SIGN IN REQUIRED */}

      <Route
        path="/f/:slug"
        element={protectedElement(<PublicForm />)}
      />

      {/* FORM BUILDER */}

      <Route
        path="/new"
        element={protectedElement(<FormEditor />)}
      />

      <Route
        path="/edit/:id"
        element={protectedElement(<FormEditor />)}
      />

      {/* FORM RESPONSES */}

      <Route
        path="/responses/:id"
        element={protectedElement(
          <Responses
            session={session}
            profile={profile}
          />
        )}
      />

      {/* SPREADSHEETS */}

      <Route
        path="/spreadsheet/new"
        element={protectedElement(<SpreadsheetCreate />)}
      />

      <Route
        path="/spreadsheet/:id"
        element={protectedElement(
          <Spreadsheet
            session={session}
            profile={profile}
          />
        )}
      />

      {/* DASHBOARD */}

      <Route
        path="*"
        element={protectedElement(
          <Dashboard
            session={session}
            profile={profile}
          />
        )}
      />

    </Routes>
  );
}

/* =========================================================
   LOGIN
========================================================= */

function Login({ returnTo = "/" }) {
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const destination = safeReturnTo(returnTo);

  async function signInWithGoogle() {
    setBusy(true);
    setMessage("");

    try {
      sessionStorage.setItem(
        "cfrsi_return_to",
        destination
      );

      const redirectUrl =
        `${window.location.origin}${destination}`;

      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: redirectUrl,
        },
      });

      if (error) throw error;

    } catch (error) {
      try {
        sessionStorage.removeItem("cfrsi_return_to");
      } catch {
        // Ignore.
      }

      setMessage(error.message || "Google sign-in failed.");
      setBusy(false);
    }
  }

  async function submit(event) {
    event.preventDefault();

    setBusy(true);
    setMessage("");

    try {
      const { error } =
        await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

      if (error) throw error;

      try {
        sessionStorage.removeItem("cfrsi_return_to");
      } catch {
        // Ignore.
      }

      navigate(destination, { replace: true });

    } catch (error) {
      setMessage(error.message || "Unable to sign in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-shell">
      <div className="login-card">

        <Brand />

        <div className="eyebrow">
          CFRSI WORKSPACE
        </div>

        <h1>Sign in to access CFRSI</h1>

        <p className="muted">
          Sign in to access shared forms, spreadsheets
          and your response management workspace.
        </p>

        <button
          type="button"
          className="secondary full"
          disabled={busy}
          onClick={signInWithGoogle}
        >
          {busy
            ? "Connecting…"
            : "Continue with Google"}
        </button>

        <div className="oauth-divider">
          OR SIGN IN WITH EMAIL
        </div>

        <form onSubmit={submit}>

          <label>
            Email address

            <input
              type="email"
              value={email}
              onChange={(event) =>
                setEmail(event.target.value)
              }
              required
              autoComplete="username"
            />
          </label>

          <label>
            Password

            <div className="password-field">
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(event) =>
                  setPassword(event.target.value)
                }
                required
                autoComplete="current-password"
              />

              <button
                type="button"
                className="password-toggle"
                onClick={() =>
                  setShowPassword(!showPassword)
                }
                aria-label={
                  showPassword
                    ? "Hide password"
                    : "Show password"
                }
              >
                {showPassword ? (
                  <EyeOff size={18} />
                ) : (
                  <Eye size={18} />
                )}
              </button>
            </div>
          </label>

          <div className="forgot-password-row">
            <Link to="/forgot-password">
              Forgot password?
            </Link>
          </div>

          <button
            className="primary full"
            disabled={busy}
          >
            {busy ? "Signing in…" : "Sign in"}
          </button>

        </form>

        <Notice kind="error">
          {message}
        </Notice>

        <p className="tiny muted">
          New workspace accounts receive the Editor role
          automatically, subject to your profile setup.
        </p>

      </div>
    </div>
  );
}

/* =========================================================
   FORGOT PASSWORD
========================================================= */

function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();

    setMessage("");
    setError("");

    const cleanEmail = email.trim().toLowerCase();

    if (!cleanEmail) {
      setError("Please enter your registered email address.");
      return;
    }

    setBusy(true);

    try {
      const { error } =
        await supabase.auth.resetPasswordForEmail(
          cleanEmail,
          {
            redirectTo:
              `${window.location.origin}/reset-password`,
          }
        );

      if (error) throw error;

      setMessage(
        "If an account matches this email address, a password recovery link has been sent. Please check your inbox and spam folder."
      );

    } catch (error) {
      setError(
        error.message || "Unable to send the recovery email."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-shell">
      <div className="login-card">

        <Brand />

        <div className="recovery-icon">
          <LockKeyhole size={27} />
        </div>

        <div className="eyebrow">
          ACCOUNT RECOVERY
        </div>

        <h1>Forgot Password?</h1>

        <p className="muted">
          Enter your registered CFRSI email address.
          We will send you a secure password recovery link.
        </p>

        <form onSubmit={submit}>

          <label>
            Registered email address

            <div className="password-field">
              <input
                type="email"
                placeholder="name@example.com"
                value={email}
                onChange={(event) =>
                  setEmail(event.target.value)
                }
                required
                autoComplete="email"
              />

              <Mail size={18} />
            </div>
          </label>

          <button
            type="submit"
            className="primary full"
            disabled={busy}
          >
            {busy
              ? "Sending recovery email…"
              : "Send Reset Link"}
          </button>

        </form>

        {message && (
          <Notice kind="success">
            {message}
          </Notice>
        )}

        {error && (
          <Notice kind="error">
            {error}
          </Notice>
        )}

        <Link to="/" className="recovery-back">
          <ArrowLeft size={16} />
          Back to Sign In
        </Link>

      </div>
    </div>
  );
}

/* =========================================================
   RESET PASSWORD
========================================================= */

function ResetPassword() {
  const navigate = useNavigate();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] =
    useState("");

  const [recoveryReady, setRecoveryReady] =
    useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  useEffect(() => {
    let active = true;

    async function checkRecovery() {
      try {
        const { data, error } =
          await supabase.auth.getSession();

        if (!active) return;

        let marker = null;

        try {
          marker = sessionStorage.getItem(
            "cfrsi_password_recovery"
          );
        } catch {
          marker = null;
        }

        if (
          !error &&
          data?.session &&
          marker === "verified"
        ) {
          setRecoveryReady(true);
          setError("");
        } else {
          setRecoveryReady(false);
          setError(
            "Your recovery link is invalid or expired. Please request a new password recovery link."
          );
        }

      } catch {
        if (!active) return;

        setRecoveryReady(false);
        setError(
          "Unable to verify your recovery link. Please request a new one."
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    checkRecovery();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (!active) return;

        if (
          event === "PASSWORD_RECOVERY" &&
          session
        ) {
          try {
            sessionStorage.setItem(
              "cfrsi_password_recovery",
              "verified"
            );
          } catch {
            // Ignore storage errors.
          }

          setRecoveryReady(true);
          setError("");
          setLoading(false);
        }

        if (event === "SIGNED_OUT") {
          setRecoveryReady(false);
        }
      }
    );

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  async function updatePassword(event) {
    event.preventDefault();

    setMessage("");
    setError("");

    if (!recoveryReady) {
      setError(
        "Your recovery session is not valid. Request a new link."
      );
      return;
    }

    if (password.length < 8) {
      setError(
        "Password must contain at least 8 characters."
      );
      return;
    }

    if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      setError(
        "Use at least one letter and one number in your password."
      );
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSaving(true);

    try {
      const { data: sessionData, error: sessionError } =
        await supabase.auth.getSession();

      if (sessionError) throw sessionError;

      if (!sessionData?.session) {
        throw new Error(
          "Your recovery session has expired. Request a new link."
        );
      }

      const { error } = await supabase.auth.updateUser({
        password,
      });

      if (error) throw error;

      setMessage(
        "Your password has been updated successfully. Redirecting to sign in…"
      );

      try {
        sessionStorage.removeItem(
          "cfrsi_password_recovery"
        );
      } catch {
        // Ignore.
      }

      setPassword("");
      setConfirmPassword("");

      await supabase.auth.signOut();

      setTimeout(() => {
        navigate("/", { replace: true });
      }, 1200);

    } catch (error) {
      setError(
        error.message || "Unable to update your password."
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="center-screen">
        <Brand />
        <p>Verifying password recovery link…</p>
      </div>
    );
  }

  return (
    <div className="login-shell">
      <div className="login-card">

        <Brand />

        <div className="recovery-icon">
          <LockKeyhole size={27} />
        </div>

        <div className="eyebrow">
          ACCOUNT SECURITY
        </div>

        <h1>Set New Password</h1>

        {recoveryReady ? (
          <>
            <p className="muted">
              Create a new password for your CFRSI account.
            </p>

            <form onSubmit={updatePassword}>

              <label>
                New password

                <div className="password-field">
                  <input
                    type={
                      showPassword ? "text" : "password"
                    }
                    value={password}
                    onChange={(event) =>
                      setPassword(event.target.value)
                    }
                    minLength={8}
                    autoComplete="new-password"
                    required
                  />

                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() =>
                      setShowPassword(!showPassword)
                    }
                  >
                    {showPassword ? (
                      <EyeOff size={18} />
                    ) : (
                      <Eye size={18} />
                    )}
                  </button>
                </div>
              </label>

              <label>
                Confirm new password

                <div className="password-field">
                  <input
                    type={
                      showConfirm ? "text" : "password"
                    }
                    value={confirmPassword}
                    onChange={(event) =>
                      setConfirmPassword(event.target.value)
                    }
                    minLength={8}
                    autoComplete="new-password"
                    required
                  />

                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() =>
                      setShowConfirm(!showConfirm)
                    }
                  >
                    {showConfirm ? (
                      <EyeOff size={18} />
                    ) : (
                      <Eye size={18} />
                    )}
                  </button>
                </div>
              </label>

              <p className="tiny muted">
                Use at least 8 characters, including a letter
                and a number.
              </p>

              <button
                type="submit"
                className="primary full"
                disabled={saving}
              >
                {saving
                  ? "Updating password…"
                  : "Update Password"}
              </button>

            </form>
          </>
        ) : (
          <>
            <Notice kind="error">
              {error}
            </Notice>

            <p className="muted">
              Your password recovery session could not be
              verified.
            </p>

            <Link
              to="/forgot-password"
              className="primary button-link full"
            >
              Request New Recovery Link
            </Link>
          </>
        )}

        {message && (
          <Notice kind="success">
            {message}
          </Notice>
        )}

        {error && recoveryReady && (
          <Notice kind="error">
            {error}
          </Notice>
        )}

        <Link to="/" className="recovery-back">
          <ArrowLeft size={16} />
          Back to Sign In
        </Link>

      </div>
    </div>
  );
}

/* =========================================================
   NO ROLE
========================================================= */

function NoRole({ message = "" }) {
  async function signOut() {
    await supabase.auth.signOut();
  }

  return (
    <div className="center-screen">
      <Brand />

      <h2>
        {message
          ? "Unable to verify your access"
          : "Access not assigned"}
      </h2>

      <p>
        {message ||
          "Your account is authenticated, but an administrator has not assigned an Admin or Editor role."}
      </p>

      <p className="tiny muted">
        If your role is already admin in Supabase, check that
        profiles.id matches your authenticated user ID and
        that the profiles table allows this user to read
        their own profile.
      </p>

      <button onClick={signOut} className="secondary">
        Sign out
      </button>
    </div>
  );
}

/* =========================================================
   DASHBOARD
========================================================= */

function Dashboard({ session, profile }) {
  const [forms, setForms] = useState([]);
  const [spreadsheets, setSpreadsheets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("");

  const admin =
    String(profile?.role ?? "").trim().toLowerCase() === "admin";

  async function refresh() {
    setLoading(true);
    setNotice("");

    const [formsResult, spreadsheetsResult] = await Promise.all([
      supabase
        .from("forms")
        .select("*")
        .order("updated_at", { ascending: false }),

      supabase
        .from("spreadsheets")
        .select("*")
        .order("updated_at", { ascending: false }),
    ]);

    setForms(formsResult.data ?? []);
    setSpreadsheets(spreadsheetsResult.data ?? []);

    const errors = [
      formsResult.error?.message,
      spreadsheetsResult.error?.message,
    ].filter(Boolean);

    if (errors.length) {
      setNotice(errors.join(" | "));
    }

    setLoading(false);
  }

  useEffect(() => {
    refresh();
  }, []);

  const filteredForms = useMemo(
    () =>
      forms.filter((form) =>
        `${form.title} ${form.description ?? ""}`
          .toLowerCase()
          .includes(search.toLowerCase())
      ),
    [forms, search]
  );

  const filteredSpreadsheets = useMemo(
    () =>
      spreadsheets.filter((sheet) =>
        String(sheet.title ?? "")
          .toLowerCase()
          .includes(search.toLowerCase())
      ),
    [spreadsheets, search]
  );

  async function copyLink(path, label) {
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}${path}`
      );

      setNotice(`${label} link copied.`);
    } catch {
      setNotice(
        `Could not copy the ${label.toLowerCase()} link.`
      );
    }
  }

  async function removeForm(form) {
    if (
      !admin ||
      !window.confirm(
        `Delete “${form.title}” and all its responses? This cannot be undone.`
      )
    ) {
      return;
    }

    const { error } = await supabase
      .from("forms")
      .delete()
      .eq("id", form.id);

    setNotice(error?.message ?? "Form deleted.");

    if (!error) await refresh();
  }

  async function removeSpreadsheet(sheet) {
    if (!admin) return;

    if (
      !window.confirm(
        `Delete spreadsheet “${sheet.title}” and its rows and columns? This cannot be undone.`
      )
    ) {
      return;
    }

    const { error } = await supabase
      .from("spreadsheets")
      .delete()
      .eq("id", sheet.id);

    setNotice(error?.message ?? "Spreadsheet deleted.");

    if (!error) await refresh();
  }

  async function exportCSV(form) {
    const { data, error } = await supabase
      .from("submissions")
      .select("*")
      .eq("form_id", form.id)
      .order("created_at", { ascending: true });

    if (error) {
      setNotice(error.message);
      return;
    }

    const fields = form.fields ?? [];

    const headers = [
      "Submitted at",
      ...fields.map((field) => field.label),
    ];

    const rows = (data ?? []).map((submission) => [
      submission.created_at,
      ...fields.map(
        (field) => submission.answers?.[field.id] ?? ""
      ),
    ]);

    const quote = (value) =>
      `"${String(value ?? "").replace(/"/g, '""')}"`;

    const csv = [headers, ...rows]
      .map((row) => row.map(quote).join(","))
      .join("\r\n");

    const blob = new Blob(["\ufeff", csv], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");

    anchor.href = url;
    anchor.download = `${slugify(form.title)}-responses.csv`;

    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();

    URL.revokeObjectURL(url);
  }

  async function cleanDuplicates() {
    if (!admin) return;

    if (
      !window.confirm(
        "Scan all responses and delete repeated identical answer sets, keeping the earliest submission?"
      )
    ) {
      return;
    }

    const { data, error } = await supabase
      .from("submissions")
      .select("id, form_id, answers, created_at")
      .order("created_at", { ascending: true });

    if (error) {
      setNotice(error.message);
      return;
    }

    const seen = new Set();
    const remove = [];

    for (const row of data ?? []) {
      const canonical = JSON.stringify(
        Object.entries(row.answers ?? {}).sort(([a], [b]) =>
          a.localeCompare(b)
        )
      );

      const key = `${row.form_id}:${canonical}`;

      if (seen.has(key)) {
        remove.push(row.id);
      } else {
        seen.add(key);
      }
    }

    if (remove.length) {
      const { error: deleteError } = await supabase
        .from("submissions")
        .delete()
        .in("id", remove);

      if (deleteError) {
        setNotice(deleteError.message);
        return;
      }
    }

    setNotice(
      remove.length
        ? `Removed ${remove.length} duplicate response(s).`
        : "No duplicate responses found."
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <Brand />

        <div className="top-actions">
          <span className="role-pill">
            {admin ? (
              <ShieldCheck size={14} />
            ) : (
              <FileText size={14} />
            )}

            {profile.role}
          </span>

          <span className="user-email">
            {session.user.email}
          </span>

          <button
            className="icon-btn"
            title="Sign out"
            onClick={() => supabase.auth.signOut()}
          >
            <LogOut size={17} />
          </button>
        </div>
      </header>

      <main className="content">
        <div className="welcome">
          <div>
            <div className="eyebrow">
              CFRSI / WORKSPACE
            </div>

            <h1>Workspace dashboard</h1>

            <p className="muted">
              Manage your forms, spreadsheets and responses.
            </p>
          </div>

          <div className="welcome-actions">
            <Link className="primary button-link" to="/new">
              <Plus size={17} /> Create form
            </Link>

            <Link
              className="secondary button-link"
              to="/spreadsheet/new"
            >
              <FileSpreadsheet size={17} />
              Create Spreadsheet
            </Link>
          </div>
        </div>

        <div className="stats">
          <div className="stat">
            <span>Forms</span>
            <b>{forms.length}</b>
          </div>

          <div className="stat">
            <span>Published</span>
            <b>
              {
                forms.filter(
                  (form) => form.status === "published"
                ).length
              }
            </b>
          </div>

          <div className="stat">
            <span>Spreadsheets</span>
            <b>{spreadsheets.length}</b>
          </div>

          <div className="stat">
            <span>Role</span>
            <b className="capitalize">{profile.role}</b>
          </div>
        </div>

        <div className="section-head">
          <h2>Your workspace</h2>

          <div className="section-tools">
            {admin && (
              <button
                className="secondary"
                onClick={cleanDuplicates}
              >
                <Copy size={14} />
                Clean duplicates
              </button>
            )}

            <div className="search">
              <Search size={16} />

              <input
                placeholder="Search forms and spreadsheets…"
                value={search}
                onChange={(event) =>
                  setSearch(event.target.value)
                }
              />
            </div>
          </div>
        </div>

        <Notice kind="error">{notice}</Notice>

        {loading ? (
          <p className="muted">Loading workspace…</p>
        ) : (
          <>
            <div className="section-head">
              <h2>Your forms</h2>
              <span className="muted">
                {filteredForms.length} forms
              </span>
            </div>

            {filteredForms.length === 0 ? (
              <div className="empty">
                <FileText size={28} />
                <b>No forms found</b>
                <span>
                  Create a form to start collecting responses.
                </span>
              </div>
            ) : (
              <div className="form-list">
                {filteredForms.map((form) => (
                  <article className="form-card" key={form.id}>
                    <div className="form-icon">
                      <FileText />
                    </div>

                    <div className="form-info">
                      <div className="card-title">
                        {form.title}
                      </div>

                      <p>
                        {form.description || "No description"}
                      </p>

                      <div className="meta">
                        <span className={`status ${form.status}`}>
                          {form.status}
                        </span>

                        <span>
                          {(form.fields ?? []).length} questions
                        </span>

                        <span>
                          Updated{" "}
                          {form.updated_at
                            ? new Date(
                                form.updated_at
                              ).toLocaleDateString()
                            : "—"}
                        </span>
                      </div>
                    </div>

                    <div className="card-actions">
                      <button
                        className="icon-btn"
                        title="Copy shareable form link"
                        onClick={() =>
                          copyLink(`/f/${form.slug}`, "Form")
                        }
                      >
                        <Copy size={17} />
                      </button>

                      <a
                        className="icon-btn"
                        title="Open form"
                        href={`/f/${form.slug}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <ExternalLink size={17} />
                      </a>

                      <button
                        className="icon-btn"
                        title="Export CSV"
                        onClick={() => exportCSV(form)}
                      >
                        <Download size={17} />
                      </button>

                      <Link
                        className="icon-btn"
                        title="View responses"
                        to={`/responses/${form.id}`}
                      >
                        <FileText size={17} />
                      </Link>

                      {admin && (
                        <>
                          <Link
                            className="icon-btn"
                            title="Edit form"
                            to={`/edit/${form.id}`}
                          >
                            <Pencil size={17} />
                          </Link>

                          <button
                            className="icon-btn danger"
                            title="Delete form"
                            onClick={() => removeForm(form)}
                          >
                            <Trash2 size={17} />
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}

            <div className="section-head">
              <h2>Your spreadsheets</h2>

              <span className="muted">
                {filteredSpreadsheets.length} spreadsheets
              </span>
            </div>

            {filteredSpreadsheets.length === 0 ? (
              <div className="empty">
                <FileSpreadsheet size={28} />

                <b>No spreadsheets found</b>

                <span>
                  Create a spreadsheet to organise and manage your data.
                </span>

                <Link
                  className="secondary button-link"
                  to="/spreadsheet/new"
                >
                  <Plus size={16} />
                  Create Spreadsheet
                </Link>
              </div>
            ) : (
              <div className="form-list">
                {filteredSpreadsheets.map((sheet) => (
                  <article className="form-card" key={sheet.id}>
                    <div className="form-icon">
                      <FileSpreadsheet />
                    </div>

                    <div className="form-info">
                      <div className="card-title">
                        {sheet.title}
                      </div>

                      <p>Shared CFRSI spreadsheet</p>

                      <div className="meta">
                        <span className="status published">
                          Spreadsheet
                        </span>

                        <span>
                          Created{" "}
                          {sheet.created_at
                            ? new Date(
                                sheet.created_at
                              ).toLocaleDateString()
                            : "—"}
                        </span>

                        <span>
                          Updated{" "}
                          {sheet.updated_at
                            ? new Date(
                                sheet.updated_at
                              ).toLocaleDateString()
                            : "—"}
                        </span>
                      </div>
                    </div>

                    <div className="card-actions">
                      <button
                        className="icon-btn"
                        title="Copy shareable spreadsheet link"
                        onClick={() =>
                          copyLink(
                            `/spreadsheet/${sheet.id}`,
                            "Spreadsheet"
                          )
                        }
                      >
                        <Copy size={17} />
                      </button>

                      <Link
                        className="icon-btn"
                        title="Open spreadsheet"
                        to={`/spreadsheet/${sheet.id}`}
                      >
                        <ExternalLink size={17} />
                      </Link>

                      {admin && (
                        <button
                          className="icon-btn danger"
                          title="Delete spreadsheet"
                          onClick={() =>
                            removeSpreadsheet(sheet)
                          }
                        >
                          <Trash2 size={17} />
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </>
        )}

        <div className="permission-note">
          <ShieldCheck size={17} />

          <span>
            <b>Role permissions:</b> Editors can create forms
            and spreadsheets and work with spreadsheet data.
            Admins can edit and delete existing forms, manage
            spreadsheets, clean duplicate responses and manage
            workspace access. Shared links require sign-in.
          </span>
        </div>
      </main>

      <footer>
        CFRSI Forms Workspace · Securely powered by Supabase
      </footer>
    </div>
  );
}

/* =========================================================
   FORM EDITOR
========================================================= */

function FormEditor() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(Boolean(id));

  useEffect(() => {
    let mounted = true;

    async function loadData() {
      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError) throw authError;
        if (!user) {
          throw new Error("Please sign in again.");
        }

        const { data: userProfile, error: profileError } =
          await supabase
            .from("profiles")
            .select("id, full_name, role")
            .eq("id", user.id)
            .maybeSingle();

        if (profileError) throw profileError;

        if (!userProfile) {
          throw new Error(
            "Your profile has not been created."
          );
        }

        const normalizedRole = String(userProfile.role ?? "")
          .trim()
          .toLowerCase();

        if (!["admin", "editor"].includes(normalizedRole)) {
          throw new Error(
            "Your account does not have an assigned role."
          );
        }

        if (id && normalizedRole !== "admin") {
          throw new Error(
            "Only admins can edit existing forms."
          );
        }

        if (!mounted) return;

        setProfile({
          ...userProfile,
          role: normalizedRole,
        });

        if (id) {
          const {
            data: existingForm,
            error: formError,
          } = await supabase
            .from("forms")
            .select("*")
            .eq("id", id)
            .single();

          if (formError) throw formError;

          if (mounted) setForm(existingForm);
        }
      } catch (error) {
        if (mounted) {
          setMessage(
            error.message || "Unable to load the editor."
          );
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }

    loadData();

    return () => {
      mounted = false;
    };
  }, [id]);

  function patch(key, value) {
    setForm((current) => ({
      ...current,
      [key]: value,
    }));
  }

  function addField(type = "short_text") {
    const options =
      type === "select" || type === "radio"
        ? ["Option 1", "Option 2"]
        : [];

    patch("fields", [
      ...(form.fields ?? []),
      {
        id: uid(),
        label: "Untitled question",
        type,
        required: false,
        options,
      },
    ]);
  }

  function updateField(fieldId, key, value) {
    patch(
      "fields",
      (form.fields ?? []).map((field) =>
        field.id === fieldId
          ? { ...field, [key]: value }
          : field
      )
    );
  }

  function deleteField(fieldId) {
    patch(
      "fields",
      (form.fields ?? []).filter(
        (field) => field.id !== fieldId
      )
    );

    if (form.dedupe_field === fieldId) {
      patch("dedupe_field", "");
    }
  }

  async function save(status = form.status) {
    if (!form.title.trim()) {
      setMessage("Enter a form title.");
      return;
    }

    if (!(form.fields ?? []).length) {
      setMessage("Add at least one question.");
      return;
    }

    setBusy(true);
    setMessage("");

    try {
      const payload = {
        title: form.title.trim(),
        description: form.description ?? "",
        fields: form.fields,
        status,
        dedupe_field: form.dedupe_field || null,
        slug: form.slug || slugify(form.title),
        updated_at: new Date().toISOString(),
      };

      let result;

      if (id) {
        result = await supabase
          .from("forms")
          .update(payload)
          .eq("id", id);
      } else {
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();

        if (userError) throw userError;
        if (!user) {
          throw new Error("Please sign in again.");
        }

        result = await supabase
          .from("forms")
          .insert({
            ...payload,
            created_by: user.id,
          });
      }

      if (result.error) throw result.error;

      navigate("/");
    } catch (error) {
      setMessage(
        error.message || "Unable to save the form."
      );
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="center-screen">
        Loading editor…
      </div>
    );
  }

  if (message && !profile) {
    return (
      <div className="center-screen">
        <h2>Unable to open form editor</h2>
        <p>{message}</p>
        <Link to="/">Back to dashboard</Link>
      </div>
    );
  }

  if (id && profile?.role !== "admin") {
    return (
      <div className="center-screen">
        <h2>Admin permission required</h2>
        <Link to="/">Back to dashboard</Link>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <Brand />

        <Link to="/" className="text-link">
          ← Dashboard
        </Link>
      </header>

      <main className="editor-wrap">
        <div className="editor-heading">
          <div className="eyebrow">
            {id ? "ADMIN EDITOR" : "FORM BUILDER"}
          </div>

          <h1>
            {id ? "Edit form" : "Create a form"}
          </h1>

          <p className="muted">
            Build a clear form and choose which answer
            should be used to detect duplicate submissions.
          </p>
        </div>

        <section className="builder-card">
          <label>
            Form title

            <input
              value={form.title}
              onChange={(event) =>
                patch("title", event.target.value)
              }
              placeholder="e.g. Student registration"
            />
          </label>

          <label>
            Description

            <textarea
              rows="2"
              value={form.description ?? ""}
              onChange={(event) =>
                patch("description", event.target.value)
              }
              placeholder="Tell people what this form is for."
            />
          </label>

          <div className="divider-title">
            Questions
          </div>

          {(form.fields ?? []).map((field, index) => (
            <div className="question-editor" key={field.id}>
              <div className="q-top">
                <b>Question {index + 1}</b>

                <button
                  type="button"
                  className="icon-btn danger"
                  onClick={() => deleteField(field.id)}
                  aria-label={`Delete question ${index + 1}`}
                >
                  <Trash2 size={16} />
                </button>
              </div>

              <input
                value={field.label}
                onChange={(event) =>
                  updateField(
                    field.id,
                    "label",
                    event.target.value
                  )
                }
                placeholder="Question label"
              />

              <div className="q-controls">
                <select
                  value={field.type}
                  onChange={(event) =>
                    updateField(
                      field.id,
                      "type",
                      event.target.value
                    )
                  }
                >
                  <option value="short_text">
                    Short answer
                  </option>
                  <option value="long_text">
                    Paragraph
                  </option>
                  <option value="email">Email</option>
                  <option value="number">Number</option>
                  <option value="date">Date</option>
                  <option value="select">Dropdown</option>
                  <option value="radio">
                    Multiple choice
                  </option>
                </select>

                <label className="check">
                  <input
                    type="checkbox"
                    checked={Boolean(field.required)}
                    onChange={(event) =>
                      updateField(
                        field.id,
                        "required",
                        event.target.checked
                      )
                    }
                  />
                  Required
                </label>
              </div>

              {(field.type === "select" ||
                field.type === "radio") && (
                <label>
                  Options (one per line)

                  <textarea
                    rows="3"
                    value={(field.options ?? []).join("\n")}
                    onChange={(event) =>
                      updateField(
                        field.id,
                        "options",
                        event.target.value
                          .split("\n")
                          .map((option) => option.trim())
                          .filter(Boolean)
                      )
                    }
                  />
                </label>
              )}
            </div>
          ))}

          <div className="add-row">
            <button
              type="button"
              className="secondary"
              onClick={() => addField("short_text")}
            >
              <Plus size={16} /> Short answer
            </button>

            <button
              type="button"
              className="secondary"
              onClick={() => addField("long_text")}
            >
              Paragraph
            </button>

            <button
              type="button"
              className="secondary"
              onClick={() => addField("select")}
            >
              Dropdown
            </button>

            <button
              type="button"
              className="secondary"
              onClick={() => addField("radio")}
            >
              Multiple choice
            </button>

            <button
              type="button"
              className="secondary"
              onClick={() => addField("email")}
            >
              Email
            </button>
          </div>

          <div className="divider-title">
            Duplicate prevention
          </div>

          <label>
            Unique answer field

            <select
              value={form.dedupe_field ?? ""}
              onChange={(event) =>
                patch("dedupe_field", event.target.value)
              }
            >
              <option value="">
                No specific field (compare all answers)
              </option>

              {(form.fields ?? []).map((field) => (
                <option key={field.id} value={field.id}>
                  {field.label || "Untitled question"}
                </option>
              ))}
            </select>

            <small className="muted">
              The selected field is normalized before
              duplicate checking. If no field is selected,
              the complete answer set is compared.
            </small>
          </label>

          <Notice kind="error">{message}</Notice>

          <div className="editor-actions">
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => save("draft")}
            >
              Save draft
            </button>

            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => save("published")}
            >
              {busy ? "Saving…" : "Publish form"}
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}

/* =========================================================
   PUBLIC FORM
========================================================= */

function PublicForm() {
  const { slug } = useParams();

  const [form, setForm] = useState(null);
  const [answers, setAnswers] = useState({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function loadForm() {
      const { data, error: loadError } = await supabase
        .from("forms")
        .select("*")
        .eq("slug", slug)
        .eq("status", "published")
        .single();

      if (!active) return;

      setForm(data ?? null);

      if (loadError) {
        setError(
          "This form is unavailable or has not been published."
        );
      }

      setLoading(false);
    }

    loadForm().catch((loadError) => {
      if (!active) return;

      setError(
        loadError.message || "Unable to load this form."
      );

      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [slug]);

  function setAnswer(fieldId, value) {
    setAnswers((current) => ({
      ...current,
      [fieldId]: value,
    }));
  }

  async function submit(event) {
    event.preventDefault();

    if (!form || busy) return;

    setBusy(true);
    setError("");

    const missing = (form.fields ?? []).find(
      (field) =>
        field.required &&
        !String(answers[field.id] ?? "").trim()
    );

    if (missing) {
      setError(`Please answer: ${missing.label}`);
      setBusy(false);
      return;
    }

    try {
      const uniqueValue = form.dedupe_field
        ? norm(answers[form.dedupe_field])
        : JSON.stringify(
            Object.entries(answers)
              .map(([key, value]) => [key, norm(value)])
              .sort(([a], [b]) => a.localeCompare(b))
          );

      const dedupeKey = await hash(
        `${form.id}:${uniqueValue}`
      );

      const { error: submitError } = await supabase
        .from("submissions")
        .insert({
          form_id: form.id,
          answers,
          dedupe_key: dedupeKey,
        });

      if (submitError) {
        if (submitError.code === "23505") {
          throw new Error(
            "A response with the same unique answer has already been submitted. Please check your details."
          );
        }

        throw submitError;
      }

      setDone(true);

    } catch (submitError) {
      setError(
        submitError.message ||
          "Unable to submit your response."
      );
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="center-screen">
        Loading form…
      </div>
    );
  }

  if (!form) {
    return (
      <div className="public-shell">
        <Brand />

        <div className="builder-card">
          <h2>Form unavailable</h2>
          <p>{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="public-shell">
      <div className="public-top">
        <Brand />
        <span>Powered by CFRSI</span>
      </div>

      <div className="public-form-card">
        <div className="form-cover" />

        {done ? (
          <div className="success-state">
            <CheckCircle2 size={42} />

            <h1>Response submitted</h1>

            <p>
              Thank you. Your response has been recorded.
            </p>
          </div>
        ) : (
          <>
            <div className="public-title">
              <h1>{form.title}</h1>
              <p>{form.description}</p>
              <small>* Indicates required question</small>
            </div>

            <form
              onSubmit={submit}
              className="public-fields"
            >
              {(form.fields ?? []).map((field) => (
                <label
                  className="public-question"
                  key={field.id}
                >
                  <span>
                    {field.label}
                    {field.required && <em> *</em>}
                  </span>

                  {field.type === "long_text" ? (
                    <textarea
                      required={field.required}
                      rows="4"
                      value={answers[field.id] ?? ""}
                      onChange={(event) =>
                        setAnswer(
                          field.id,
                          event.target.value
                        )
                      }
                    />
                  ) : field.type === "select" ||
                    field.type === "radio" ? (
                    <select
                      required={field.required}
                      value={answers[field.id] ?? ""}
                      onChange={(event) =>
                        setAnswer(
                          field.id,
                          event.target.value
                        )
                      }
                    >
                      <option value="">
                        Choose an option
                      </option>

                      {(field.options ?? []).map(
                        (option) => (
                          <option
                            key={option}
                            value={option}
                          >
                            {option}
                          </option>
                        )
                      )}
                    </select>
                  ) : (
                    <input
                      type={
                        field.type === "short_text"
                          ? "text"
                          : field.type
                      }
                      required={field.required}
                      value={answers[field.id] ?? ""}
                      onChange={(event) =>
                        setAnswer(
                          field.id,
                          event.target.value
                        )
                      }
                    />
                  )}
                </label>
              ))}

              <Notice kind="error">{error}</Notice>

              <button
                className="primary"
                disabled={busy}
              >
                {busy
                  ? "Submitting…"
                  : "Submit response"}
              </button>

              <span className="tiny muted">
                Your response is stored securely for CFRSI.
              </span>
            </form>
          </>
        )}
      </div>

      <footer>
        CFRSI · Future Ready Skilling and Innovation
      </footer>
    </div>
  );
}

/* =========================================================
   HASH
========================================================= */

async function hash(value) {
  const data = new TextEncoder().encode(value);

  const digest = await crypto.subtle.digest(
    "SHA-256",
    data
  );

  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/* =========================================================
   APP ROOT
========================================================= */

export default function AppRoot() {
  return <App />;
}
