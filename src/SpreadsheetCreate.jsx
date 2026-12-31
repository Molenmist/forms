
import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Plus, Trash2, FileSpreadsheet } from "lucide-react";
import { supabase } from "./supabase";

export default function SpreadsheetCreate() {
  const navigate = useNavigate();

  const [title, setTitle] = useState("");
  const [columns, setColumns] = useState(["Column 1", "Column 2"]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  function updateColumn(index, value) {
    setColumns((current) =>
      current.map((column, i) => i === index ? value : column)
    );
  }

  function addColumn() {
    setColumns((current) => [
      ...current,
      `Column ${current.length + 1}`,
    ]);
  }

  function removeColumn(index) {
    if (columns.length <= 1) {
      setMessage("A spreadsheet must have at least one column.");
      return;
    }

    setColumns((current) =>
      current.filter((_, i) => i !== index)
    );
  }

  async function createSpreadsheet(event) {
    event.preventDefault();
    setMessage("");

    const cleanTitle = title.trim();
    const cleanColumns = columns
      .map((column) => column.trim())
      .filter(Boolean);

    if (!cleanTitle) {
      setMessage("Enter a spreadsheet name.");
      return;
    }

    if (!cleanColumns.length) {
      setMessage("Add at least one column.");
      return;
    }

    if (new Set(cleanColumns.map((c) => c.toLowerCase())).size !== cleanColumns.length) {
      setMessage("Column names must be unique.");
      return;
    }

    setBusy(true);

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError) throw authError;
      if (!user) throw new Error("Please sign in again.");

      const { data: sheet, error: sheetError } = await supabase
        .from("spreadsheets")
        .insert({
          title: cleanTitle,
          created_by: user.id,
        })
        .select("id")
        .single();

      if (sheetError) throw sheetError;

      const columnRows = cleanColumns.map((label, index) => ({
        spreadsheet_id: sheet.id,
        column_key: `column_${index + 1}`,
        label,
        position: index + 1,
      }));

      const { error: columnError } = await supabase
        .from("spreadsheet_columns")
        .insert(columnRows);

      if (columnError) {
        await supabase
          .from("spreadsheets")
          .delete()
          .eq("id", sheet.id);

        throw columnError;
      }

      navigate(`/spreadsheet/${sheet.id}`);
    } catch (error) {
      setMessage(error.message || "Unable to create spreadsheet.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <Link className="brand" to="/">
          <img src="/cfrsi-logo.jpg" alt="CFRSI logo" />
          <span>
            FORMS
            <small>Form &amp; response workspace</small>
          </span>
        </Link>

        <Link to="/" className="text-link">
          <ArrowLeft size={16} /> Dashboard
        </Link>
      </header>

      <main className="editor-wrap">
        <div className="editor-heading">
          <div className="eyebrow">CFRSI / SPREADSHEETS</div>
          <h1>Create spreadsheet</h1>
          <p className="muted">
            Create an independent spreadsheet with your own columns.
            It is separate from form responses.
          </p>
        </div>

        <form className="builder-card" onSubmit={createSpreadsheet}>
          <div className="form-icon">
            <FileSpreadsheet size={26} />
          </div>

          <label>
            Spreadsheet name
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="e.g. Student database"
              required
            />
          </label>

          <div className="divider-title">Spreadsheet columns</div>

          {columns.map((column, index) => (
            <div
              key={index}
              style={{
                display: "flex",
                gap: "8px",
                alignItems: "center",
                marginBottom: "12px",
              }}
            >
              <input
                value={column}
                onChange={(event) =>
                  updateColumn(index, event.target.value)
                }
                placeholder={`Column ${index + 1}`}
                required
              />

              <button
                type="button"
                className="icon-btn danger"
                onClick={() => removeColumn(index)}
                title="Remove column"
              >
                <Trash2 size={17} />
              </button>
            </div>
          ))}

          <button
            type="button"
            className="secondary"
            onClick={addColumn}
          >
            <Plus size={16} /> Add column
          </button>

          {message && (
            <div className="notice error" style={{ marginTop: "16px" }}>
              {message}
            </div>
          )}

          <div className="editor-actions">
            <Link to="/" className="secondary button-link">
              Cancel
            </Link>

            <button className="primary" disabled={busy}>
              {busy ? "Creating…" : "Create spreadsheet"}
            </button>
          </div>
        </form>
      </main>

      <footer>CFRSI Forms Workspace · Powered by Supabase</footer>
    </div>
  );
}
