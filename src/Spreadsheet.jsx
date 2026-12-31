
import React, { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Plus,
  Download,
  Trash2,
  Save,
  RefreshCw,
  FileSpreadsheet,
  History,
  X,
  Pencil,
  RotateCcw,
} from "lucide-react";
import { supabase } from "./supabase";

export default function Spreadsheet({ session, profile }) {
  const { id } = useParams();

  const role = String(profile?.role ?? "").trim().toLowerCase();
  const admin = role === "admin";
  const editor = role === "editor";
  const canEdit = admin || editor;

  const [sheet, setSheet] = useState(null);
  const [columns, setColumns] = useState([]);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState({});
  const [audit, setAudit] = useState([]);
  const [showAudit, setShowAudit] = useState(false);
  const [restoringId, setRestoringId] = useState(null);

  useEffect(() => {
    loadSpreadsheet();
  }, [id]);

  async function loadSpreadsheet() {
    setLoading(true);
    setMessage("");

    try {
      const { data: sheetData, error: sheetError } = await supabase
        .from("spreadsheets")
        .select("*")
        .eq("id", id)
        .single();

      if (sheetError) throw sheetError;

      const { data: columnData, error: columnError } = await supabase
        .from("spreadsheet_columns")
        .select("*")
        .eq("spreadsheet_id", id)
        .order("position", { ascending: true });

      if (columnError) throw columnError;

      const { data: rowData, error: rowError } = await supabase
        .from("spreadsheet_rows")
        .select("*")
        .eq("spreadsheet_id", id)
        .order("created_at", { ascending: true });

      if (rowError) throw rowError;

      setSheet(sheetData);
      setColumns(columnData ?? []);
      setRows(rowData ?? []);
    } catch (error) {
      setMessage(error.message || "Unable to load spreadsheet.");
    } finally {
      setLoading(false);
    }
  }

  async function loadAudit() {
    if (!admin) return;

    const { data, error } = await supabase
      .from("spreadsheet_cell_audit_logs")
      .select("*")
      .eq("spreadsheet_id", id)
      .order("created_at", { ascending: false })
      .limit(200);

    if (error) {
      setMessage(error.message);
      return;
    }

    setAudit(data ?? []);
    setShowAudit(true);
  }

  async function restoreCell(item) {
    if (!admin || busy || restoringId) return;

    if (String(item.operation).toUpperCase() !== "UPDATE") {
      setMessage("Only updated cells can be restored using this option.");
      return;
    }

    if (!item.row_id || !item.column_key) {
      setMessage("The audit entry is missing its row or column reference.");
      return;
    }

    const column = columns.find(
      (col) => col.column_key === item.column_key
    );

    if (!column) {
      setMessage("The original column could not be found.");
      return;
    }

    const confirmed = window.confirm(
      `Restore "${column.label}" to its previous value? The current value will be replaced.`
    );

    if (!confirmed) return;

    setRestoringId(item.id);
    setMessage("");

    try {
      const { data: currentRow, error: fetchError } = await supabase
        .from("spreadsheet_rows")
        .select("id, cells")
        .eq("id", item.row_id)
        .eq("spreadsheet_id", id)
        .single();

      if (fetchError) throw fetchError;

      const restoredCells = {
        ...(currentRow.cells ?? {}),
        [item.column_key]: item.old_value,
      };

      const { data: updatedRow, error: updateError } = await supabase
        .from("spreadsheet_rows")
        .update({
          cells: restoredCells,
          updated_at: new Date().toISOString(),
        })
        .eq("id", item.row_id)
        .eq("spreadsheet_id", id)
        .select("*")
        .single();

      if (updateError) throw updateError;

      setRows((current) =>
        current.map((row) =>
          row.id === updatedRow.id ? updatedRow : row
        )
      );

      setMessage(`Cell "${column.label}" restored successfully.`);

      await loadAudit();
    } catch (error) {
      setMessage(
        error.message || "Unable to restore the previous cell value."
      );
    } finally {
      setRestoringId(null);
    }
  }

  async function addRow() {
    if (!canEdit || busy) return;

    setBusy(true);
    setMessage("");

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError) throw authError;
      if (!user) throw new Error("Please sign in again.");

      const cells = {};

      columns.forEach((column) => {
        cells[column.column_key] = "";
      });

      const { data, error } = await supabase
        .from("spreadsheet_rows")
        .insert({
          spreadsheet_id: id,
          cells,
          created_by: user.id,
        })
        .select("*")
        .single();

      if (error) throw error;

      setRows((current) => [...current, data]);
      setMessage("New row added successfully.");
    } catch (error) {
      setMessage(error.message || "Unable to add row.");
    } finally {
      setBusy(false);
    }
  }

  function startEdit(row) {
    if (!canEdit || busy) return;

    setEditing(row.id);
    setDraft({ ...(row.cells ?? {}) });
    setMessage("");
  }

  function updateDraft(key, value) {
    setDraft((current) => ({
      ...current,
      [key]: value,
    }));
  }

  function cancelEdit() {
    setEditing(null);
    setDraft({});
  }

  async function saveRow(rowId) {
    if (!canEdit || busy) return;

    setBusy(true);
    setMessage("");

    try {
      const { data, error } = await supabase
        .from("spreadsheet_rows")
        .update({
          cells: draft,
          updated_at: new Date().toISOString(),
        })
        .eq("id", rowId)
        .eq("spreadsheet_id", id)
        .select("*")
        .single();

      if (error) throw error;

      setRows((current) =>
        current.map((row) =>
          row.id === rowId ? data : row
        )
      );

      setEditing(null);
      setDraft({});
      setMessage("Cell data updated successfully.");
    } catch (error) {
      setMessage(error.message || "Unable to save changes.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteRow(row) {
    if (!admin || busy) return;

    if (
      !window.confirm(
        "Delete this spreadsheet row? This cannot be undone."
      )
    ) {
      return;
    }

    setBusy(true);
    setMessage("");

    try {
      const { error } = await supabase
        .from("spreadsheet_rows")
        .delete()
        .eq("id", row.id)
        .eq("spreadsheet_id", id);

      if (error) throw error;

      setRows((current) =>
        current.filter((item) => item.id !== row.id)
      );

      setMessage("Row deleted successfully.");
    } catch (error) {
      setMessage(error.message || "Unable to delete row.");
    } finally {
      setBusy(false);
    }
  }

  function exportCSV() {
    const headers = columns.map((column) => column.label);

    const values = rows.map((row) =>
      columns.map((column) => row.cells?.[column.column_key] ?? "")
    );

    const quote = (value) =>
      `"${String(value ?? "").replace(/"/g, '""')}"`;

    const csv = [headers, ...values]
      .map((line) => line.map(quote).join(","))
      .join("\r\n");

    const blob = new Blob(["\ufeff", csv], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");

    anchor.href = url;
    anchor.download = `${(sheet?.title || "spreadsheet")
      .replace(/[^a-z0-9]+/gi, "-")
      .toLowerCase()}-data.csv`;

    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  const totalCells = useMemo(
    () => rows.length * columns.length,
    [rows, columns]
  );

  if (loading) {
    return (
      <div className="center-screen">
        Loading spreadsheet…
      </div>
    );
  }

  if (!sheet) {
    return (
      <div className="center-screen">
        <h2>Spreadsheet unavailable</h2>
        <p>{message || "The spreadsheet could not be found."}</p>

        {admin && (
          <Link to="/">Back to dashboard</Link>
        )}
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        {admin ? (
          <Link className="brand" to="/">
            <img src="/cfrsi-logo.jpg" alt="CFRSI logo" />
            <span>
              FORMS
              <small>Form &amp; response workspace</small>
            </span>
          </Link>
        ) : (
          <div className="brand">
            <img src="/cfrsi-logo.jpg" alt="CFRSI logo" />
            <span>
              FORMS
              <small>Form &amp; response workspace</small>
            </span>
          </div>
        )}

        {admin && (
          <Link to="/" className="text-link">
            <ArrowLeft size={16} /> Dashboard
          </Link>
        )}
      </header>

      <main className="content">
        <div className="welcome">
          <div>
            <div className="eyebrow">
              CFRSI / SPREADSHEETS
            </div>

            <h1>{sheet.title}</h1>

            <p className="muted">
              Independent spreadsheet workspace
            </p>
          </div>

          <div className="welcome-actions">
            <button
              className="secondary"
              onClick={loadSpreadsheet}
              disabled={busy || !!restoringId}
            >
              <RefreshCw size={16} /> Refresh
            </button>

            <button
              className="secondary"
              onClick={exportCSV}
              disabled={!rows.length}
            >
              <Download size={16} /> Export CSV
            </button>

            {admin && (
              <button
                className="secondary"
                onClick={loadAudit}
              >
                <History size={16} /> Audit history
              </button>
            )}
          </div>
        </div>

        <div className="stats">
          <div className="stat">
            <span>Rows</span>
            <b>{rows.length}</b>
          </div>

          <div className="stat">
            <span>Columns</span>
            <b>{columns.length}</b>
          </div>

          <div className="stat">
            <span>Cells</span>
            <b>{totalCells}</b>
          </div>
        </div>

        <div className="section-head">
          <h2>
            <FileSpreadsheet size={19} /> Spreadsheet data
          </h2>

          {canEdit && (
            <button
              className="primary"
              onClick={addRow}
              disabled={busy || !!restoringId}
            >
              <Plus size={16} /> Add row
            </button>
          )}
        </div>

        {message && (
          <div className="notice info">{message}</div>
        )}

        <div className="spreadsheet-wrap">
          <table className="response-table">
            <thead>
              <tr>
                <th className="row-number">#</th>

                {columns.map((column) => (
                  <th key={column.id}>
                    {column.label}
                  </th>
                ))}

                <th>Actions</th>
              </tr>
            </thead>

            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={columns.length + 2}>
                    <div className="empty">
                      <FileSpreadsheet size={28} />
                      <b>No rows yet</b>
                      <span>
                        Click Add row to start entering data.
                      </span>
                    </div>
                  </td>
                </tr>
              ) : (
                rows.map((row, index) => (
                  <tr key={row.id}>
                    <td className="row-number">
                      {index + 1}
                    </td>

                    {columns.map((column) => (
                      <td
                        key={column.id}
                        className={
                          editing === row.id
                            ? "editable-cell"
                            : ""
                        }
                      >
                        {editing === row.id ? (
                          <input
                            className="cell-editor"
                            value={
                              draft[column.column_key] ?? ""
                            }
                            onChange={(event) =>
                              updateDraft(
                                column.column_key,
                                event.target.value
                              )
                            }
                            disabled={busy}
                          />
                        ) : (
                          row.cells?.[column.column_key] ?? ""
                        )}
                      </td>
                    ))}

                    <td>
                      <div className="card-actions">
                        {editing === row.id ? (
                          <>
                            <button
                              className="icon-btn"
                              title="Save row"
                              disabled={busy}
                              onClick={() => saveRow(row.id)}
                            >
                              <Save size={16} />
                            </button>

                            <button
                              className="icon-btn"
                              title="Cancel editing"
                              disabled={busy}
                              onClick={cancelEdit}
                            >
                              <X size={16} />
                            </button>
                          </>
                        ) : (
                          <>
                            {canEdit && (
                              <button
                                className="icon-btn"
                                title="Edit row"
                                disabled={busy}
                                onClick={() => startEdit(row)}
                              >
                                <Pencil size={16} />
                              </button>
                            )}

                            {admin && (
                              <button
                                className="icon-btn danger"
                                title="Delete row"
                                disabled={busy}
                                onClick={() => deleteRow(row)}
                              >
                                <Trash2 size={16} />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="permission-note">
          <FileSpreadsheet size={17} />

          <span>
            <b>Spreadsheet permissions:</b>{" "}
            Editors can add rows and edit existing cell data.
            Admins can add, edit, delete, restore previous cell
            values, and view audit history.
          </span>
        </div>

        {showAudit && admin && (
          <section className="audit-section">
            <div className="section-head">
              <h2>
                <History size={19} /> Cell audit history
              </h2>

              <button
                className="icon-btn"
                onClick={() => setShowAudit(false)}
                title="Close audit history"
              >
                <X size={17} />
              </button>
            </div>

            {audit.length === 0 ? (
              <p className="muted">
                No audit records found.
              </p>
            ) : (
              <div className="audit-list">
                {audit.map((item) => {
                  const isUpdate =
                    String(item.operation).toUpperCase() ===
                    "UPDATE";

                  const isRestoring =
                    restoringId === item.id;

                  return (
                    <div
                      className="audit-card"
                      key={item.id}
                    >
                      <div className="audit-operation">
                        {item.operation}
                      </div>

                      <div>
                        <b>
                          {item.actor_email ||
                            item.actor_id ||
                            "Unknown user"}
                        </b>

                        <p>
                          Column: {item.column_key || "—"}
                        </p>

                        <p>
                          Previous:{" "}
                          {JSON.stringify(
                            item.old_value ?? null
                          )}
                        </p>

                        <p>
                          New:{" "}
                          {JSON.stringify(
                            item.new_value ?? null
                          )}
                        </p>

                        <small>
                          {new Date(
                            item.created_at
                          ).toLocaleString()}
                        </small>

                        {isUpdate && (
                          <div style={{ marginTop: "12px" }}>
                            <button
                              className="secondary"
                              disabled={
                                !!restoringId || busy
                              }
                              onClick={() =>
                                restoreCell(item)
                              }
                            >
                              <RotateCcw size={15} />

                              {isRestoring
                                ? "Restoring..."
                                : "Restore previous value"}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>

      <footer>
        CFRSI Forms Workspace · Securely powered by Supabase
      </footer>
    </div>
  );
}
