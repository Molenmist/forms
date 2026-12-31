
import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  RefreshCw,
  History,
  Download,
  Save,
  Trash2,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { supabase } from "./supabase";

export default function Responses({ profile, session }) {
  const { id } = useParams();
  const admin = profile?.role === "admin";

  const [form, setForm] = useState(null);
  const [rows, setRows] = useState([]);
  const [audit, setAudit] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState(null);
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);

  async function loadWorkspace() {
    setLoading(true);
    setNotice("");

    try {
      const { data: formData, error: formError } = await supabase
        .from("forms")
        .select("*")
        .eq("id", id)
        .single();

      if (formError) throw formError;

      const { data: submissions, error: submissionError } =
        await supabase
          .from("submissions")
          .select("*")
          .eq("form_id", id)
          .order("created_at", { ascending: true });

      if (submissionError) throw submissionError;

      setForm(formData);
      setRows(submissions || []);

      if (admin) {
        const { data: history, error: auditError } = await supabase
          .from("cell_audit_logs")
          .select("*")
          .eq("form_id", id)
          .order("created_at", { ascending: false })
          .limit(300);

        if (auditError) throw auditError;
        setAudit(history || []);
      }

      // Record this workspace visit.
      const { error: accessError } = await supabase
        .from("access_logs")
        .insert({
          user_id: session.user.id,
          user_email: session.user.email,
          resource_type: "spreadsheet",
          resource_id: id,
          action: "OPEN",
        });

      if (accessError) {
        console.warn("Access log could not be recorded:", accessError);
      }
    } catch (error) {
      setNotice(error.message || "Unable to load responses.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadWorkspace();
  }, [id]);

  function beginEdit(row, field) {
    if (!admin) return;

    setEditing({
      submissionId: row.id,
      fieldId: field.id,
    });

    const current = row.answers?.[field.id];
    setValue(
      current == null
        ? ""
        : typeof current === "string"
          ? current
          : JSON.stringify(current)
    );
  }

  async function saveCell() {
    if (!admin || !editing) return;

    setSaving(true);
    setNotice("");

    try {
      const row = rows.find(
        item => item.id === editing.submissionId
      );

      if (!row) throw new Error("Submission not found.");

      const updatedAnswers = {
        ...(row.answers || {}),
        [editing.fieldId]: value,
      };

      const { error } = await supabase
        .from("submissions")
        .update({ answers: updatedAnswers })
        .eq("id", editing.submissionId);

      if (error) throw error;

      setEditing(null);
      setNotice("Cell updated. Audit history recorded.");
      await loadWorkspace();
    } catch (error) {
      setNotice(error.message || "Unable to update cell.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteSubmission(row) {
    if (!admin) return;

    if (!window.confirm("Permanently delete this submission?")) {
      return;
    }

    const { error } = await supabase
      .from("submissions")
      .delete()
      .eq("id", row.id);

    if (error) {
      setNotice(error.message);
      return;
    }

    setNotice("Submission deleted.");
    await loadWorkspace();
  }

  async function restoreCell(log) {
    if (!admin) return;

    if (
      !window.confirm(
        "Restore this cell to its previous value?"
      )
    ) {
      return;
    }

    try {
      const row = rows.find(
        item => item.id === log.submission_id
      );

      if (!row) {
        throw new Error(
          "The original submission no longer exists."
        );
      }

      const restoredAnswers = { ...(row.answers || {}) };

      if (log.operation === "CREATE") {
        delete restoredAnswers[log.field_id];
      } else {
        restoredAnswers[log.field_id] = log.old_value;
      }

      const { error } = await supabase
        .from("submissions")
        .update({ answers: restoredAnswers })
        .eq("id", log.submission_id);

      if (error) throw error;

      setNotice(
        "Previous value restored. This restoration has also been audited."
      );

      await loadWorkspace();
    } catch (error) {
      setNotice(error.message || "Unable to restore the value.");
    }
  }

  function exportCSV() {
    if (!form) return;

    const fields = form.fields || [];
    const headers = [
      "Submission ID",
      "Submitted at",
      ...fields.map(field => field.label),
    ];

    const data = rows.map(row => [
      row.id,
      row.created_at,
      ...fields.map(field => row.answers?.[field.id] ?? ""),
    ]);

    const quote = value =>
      `"${String(value ?? "").replace(/"/g, '""')}"`;

    const csv = [headers, ...data]
      .map(row => row.map(quote).join(","))
      .join("\r\n");

    const blob = new Blob(["\ufeff", csv], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");

    anchor.href = url;
    anchor.download = `${form.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")}-responses.csv`;

    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  if (loading) {
    return (
      <div className="center-screen">
        Loading response workspace…
      </div>
    );
  }

  if (!form) {
    return (
      <div className="center-screen">
        <p>{notice || "Form unavailable."}</p>
        <Link to="/">Back to dashboard</Link>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <Link to="/" className="text-link">
          <ArrowLeft size={16} /> Dashboard
        </Link>

        <span className="role-pill">
          <ShieldCheck size={14} />
          {profile.role}
        </span>
      </header>

      <main className="content">
        <div className="welcome">
          <div>
            <div className="eyebrow">
              CFRSI / RESPONSE MANAGEMENT
            </div>
            <h1>{form.title}</h1>
            <p className="muted">
              {rows.length} submissions ·{" "}
              {admin ? "Administrator access" : "Read-only access"}
            </p>
          </div>

          <div className="section-tools">
            <button
              className="secondary"
              onClick={loadWorkspace}
            >
              <RefreshCw size={15} /> Refresh
            </button>

            <button
              className="primary"
              onClick={exportCSV}
            >
              <Download size={15} /> Export CSV
            </button>
          </div>
        </div>

        {notice && (
          <div className="notice info">{notice}</div>
        )}

        <div className="spreadsheet-wrap">
          <table className="response-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Submitted at</th>

                {(form.fields || []).map(field => (
                  <th key={field.id}>
                    {field.label}
                  </th>
                ))}

                {admin && <th>Actions</th>}
              </tr>
            </thead>

            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={
                      (form.fields || []).length +
                      (admin ? 3 : 2)
                    }
                  >
                    No responses received yet.
                  </td>
                </tr>
              ) : (
                rows.map((row, index) => (
                  <tr key={row.id}>
                    <td>{index + 1}</td>

                    <td>
                      {new Date(
                        row.created_at
                      ).toLocaleString()}
                    </td>

                    {(form.fields || []).map(field => {
                      const isEditing =
                        editing?.submissionId === row.id &&
                        editing?.fieldId === field.id;

                      const cellValue =
                        row.answers?.[field.id];

                      return (
                        <td
                          key={field.id}
                          className={
                            admin ? "editable-cell" : ""
                          }
                          onClick={() =>
                            admin && !isEditing &&
                            beginEdit(row, field)
                          }
                          title={
                            admin
                              ? "Click to edit this cell"
                              : ""
                          }
                        >
                          {isEditing ? (
                            <div className="cell-editor">
                              <input
                                autoFocus
                                value={value}
                                onChange={event =>
                                  setValue(event.target.value)
                                }
                                onKeyDown={event => {
                                  if (event.key === "Enter") {
                                    saveCell();
                                  }
                                  if (event.key === "Escape") {
                                    setEditing(null);
                                  }
                                }}
                              />

                              <button
                                className="primary"
                                disabled={saving}
                                onClick={saveCell}
                              >
                                <Save size={13} />
                              </button>

                              <button
                                className="secondary"
                                onClick={() => setEditing(null)}
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            cellValue == null
                              ? "—"
                              : typeof cellValue === "string"
                                ? cellValue
                                : JSON.stringify(cellValue)
                          )}
                        </td>
                      );
                    })}

                    {admin && (
                      <td>
                        <button
                          className="icon-btn danger"
                          title="Delete submission"
                          onClick={() =>
                            deleteSubmission(row)
                          }
                        >
                          <Trash2 size={16} />
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {admin && (
          <section className="audit-section">
            <div className="section-head">
              <h2>
                <History size={19} /> Cell audit history
              </h2>
              <span className="muted">
                Latest {audit.length} events
              </span>
            </div>

            {audit.length === 0 ? (
              <p className="muted">
                No cell changes have been recorded yet.
              </p>
            ) : (
              <div className="audit-list">
                {audit.map(log => {
                  const field = (form.fields || []).find(
                    item => item.id === log.field_id
                  );

                  return (
                    <article
                      className="audit-card"
                      key={log.id}
                    >
                      <div>
                        <b>
                          {field?.label || log.field_id}
                        </b>

                        <span className="audit-operation">
                          {log.operation}
                        </span>

                        <p>
                          Previous:{" "}
                          {log.old_value == null
                            ? "—"
                            : JSON.stringify(log.old_value)}
                        </p>

                        <p>
                          New:{" "}
                          {log.new_value == null
                            ? "—"
                            : JSON.stringify(log.new_value)}
                        </p>

                        <small>
                          {log.actor_email || "Public / anonymous"} ·{" "}
                          {new Date(
                            log.created_at
                          ).toLocaleString()}
                        </small>
                      </div>

                      {log.operation !== "DELETE" && (
                        <button
                          className="secondary"
                          onClick={() => restoreCell(log)}
                        >
                          <RotateCcw size={14} />
                          Restore previous value
                        </button>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
