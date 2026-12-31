import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "./supabase";

export default function ResetPassword() {
  const navigate = useNavigate();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [validSession, setValidSession] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function checkRecoverySession() {
      const { data, error } =
        await supabase.auth.getSession();

      if (!active) return;

      if (error || !data.session) {
        setError(
          "Your recovery link is invalid or expired. Please request a new one."
        );
        setValidSession(false);
      } else {
        setValidSession(true);
      }

      setLoading(false);
    }

    checkRecoverySession();

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (event === "PASSWORD_RECOVERY" && session) {
          setValidSession(true);
          setError("");
          setLoading(false);
        }
      }
    );

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  async function handleUpdate(e) {
    e.preventDefault();

    setError("");
    setMessage("");

    if (password.length < 8) {
      setError("Password must contain at least 8 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    if (!validSession) {
      setError("Please request a new recovery link.");
      return;
    }

    setSaving(true);

    try {
      const { error } = await supabase.auth.updateUser({
        password
      });

      if (error) throw error;

      setMessage("Password updated successfully.");

      await supabase.auth.signOut();

      setTimeout(() => {
        navigate("/login", { replace: true });
      }, 1500);

    } catch (err) {
      setError(err.message || "Unable to update password.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <p>Verifying recovery link...</p>;
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h1>Set New Password</h1>

        {!validSession ? (
          <>
            <p>{error}</p>
            <button onClick={() => navigate("/forgot-password")}>
              Request New Link
            </button>
          </>
        ) : (
          <form onSubmit={handleUpdate}>
            <label>New Password</label>

            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              required
            />

            <label>Confirm New Password</label>

            <input
              type="password"
              value={confirmPassword}
              onChange={(e) =>
                setConfirmPassword(e.target.value)
              }
              minLength={8}
              required
            />

            <button type="submit" disabled={saving}>
              {saving ? "Updating..." : "Update Password"}
            </button>
          </form>
        )}

        {message && <p>{message}</p>}
        {error && validSession && <p>{error}</p>}
      </div>
    </div>
  );
}
