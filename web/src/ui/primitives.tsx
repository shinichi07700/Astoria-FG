import {
  createContext, useCallback, useContext, useEffect, useMemo, useState,
  type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import { Engine } from "../lib/engine";

/* ---------- layout ---------- */
export function PageHead({ title, sub, actions }: { title: string; sub?: string; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div><h1>{title}</h1>{sub && <div className="sub">{sub}</div>}</div>
      <div className="page-actions">{actions}</div>
    </div>
  );
}
export function Card(props: { title: string; hint?: string; actions?: ReactNode; tight?: boolean; children: ReactNode }) {
  return (
    <section className="card">
      <div className="card-head">
        <h3>{props.title}</h3>
        {props.hint && <span className="hint">{props.hint}</span>}
        <div className="btn-row">{props.actions}</div>
      </div>
      <div className={"card-body" + (props.tight ? " tight" : "")}>{props.children}</div>
    </section>
  );
}

/* ---------- table ---------- */
export interface Col<T> { label: string; cls?: string; render(row: T): ReactNode }
export function DataTable<T>(props: {
  cols: Col<T>[]; rows: T[]; emptyText?: string;
  onRowClick?(row: T): void; getKey?(row: T): string | number;
}) {
  return (
    <div className="table-wrap">
      <table className="tbl">
        <thead>
          <tr>{props.cols.map((c, i) => <th key={i} className={c.cls}>{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {props.rows.length === 0 ? (
            <tr><td className="empty" colSpan={props.cols.length}>{props.emptyText ?? "No data yet."}</td></tr>
          ) : props.rows.map((r, ri) => (
            <tr
              key={props.getKey ? props.getKey(r) : ri}
              className={props.onRowClick ? "clickable" : undefined}
              onClick={props.onRowClick ? () => props.onRowClick!(r) : undefined}
            >
              {props.cols.map((c, ci) => <td key={ci} className={c.cls}>{c.render(r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------- badges ---------- */
export function StatusPill({ status }: { status: string }) {
  return <span className={"pill " + Engine.statusClass(status)}>{status || "(empty)"}</span>;
}
export function Tag({ children }: { children: ReactNode }) {
  return <span className="tag">{children}</span>;
}
export function Chip({ active, onClick, children }: { active?: boolean; onClick?(): void; children: ReactNode }) {
  return (
    <button type="button" className={"chip" + (active ? " active" : "")} onClick={onClick}>
      {children}
    </button>
  );
}

/* ---------- controls ---------- */
export function Btn(props: {
  children: ReactNode; onClick?(): void; variant?: "danger" | "primary" | "";
  disabled?: boolean; title?: string;
}) {
  return (
    <button type="button" className={"btn " + (props.variant ?? "")} disabled={props.disabled}
      title={props.title} onClick={props.onClick}>
      {props.children}
    </button>
  );
}
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}{hint && <span className="hint">{hint}</span>}</label>;
}
export function TextInput({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...rest} className={"input " + (className ?? "")} />;
}
export function TextArea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...rest} className={"input " + (className ?? "")} />;
}
export function Select({ options, value, onChange, ...rest }: {
  options: [string, string][]; value: string; onChange(value: string): void;
} & Omit<SelectHTMLAttributes<HTMLSelectElement>, "value" | "onChange">) {
  return (
    <select {...rest} className={"input " + (rest.className ?? "")} value={value}
      onChange={(e) => onChange(e.target.value)}>
      {options.map(([val, lab]) => <option key={val} value={val}>{lab}</option>)}
    </select>
  );
}
export function CheckRow({ label, checked, onChange }: { label: string; checked: boolean; onChange(v: boolean): void }) {
  return (
    <label className="check-row">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export function ComboBox({ options, value, onChange, placeholder }: {
  options: [string, string][]; value: string; onChange(value: string): void; placeholder?: string;
}) {
  const labelOf = useCallback(
    (v: string) => options.find(([val]) => String(val) === String(v))?.[1] ?? "",
    [options],
  );
  const [text, setText] = useState(value ? labelOf(value) : "");
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(-1);
  useEffect(() => { setText(value ? labelOf(value) : ""); }, [value, labelOf]);

  const q = text.trim().toLowerCase();
  const visible = useMemo(
    () => options.filter(([val, lab]) =>
      !q || lab.toLowerCase().includes(q) || String(val).toLowerCase().includes(q)).slice(0, 200),
    [options, q],
  );
  const pick = (val: string) => { onChange(val); setOpen(false); setText(labelOf(val)); };

  return (
    <div className={"combo" + (open ? " open" : "")}>
      <input
        className="input combo-box" type="text" autoComplete="off"
        placeholder={placeholder ?? "Type to search..."} value={text}
        onFocus={() => setOpen(true)}
        onChange={(e) => { setText(e.target.value); setOpen(true); }}
        onBlur={() => { setTimeout(() => { setOpen(false); setText(value ? labelOf(value) : ""); }, 120); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!open) setOpen(true);
            const n = visible.length;
            if (n) setHi((h) => (h + (e.key === "ArrowDown" ? 1 : -1) + n) % n);
          } else if (e.key === "Enter" && open) {
            e.preventDefault();
            const row = visible[hi >= 0 ? hi : 0];
            if (row) pick(row[0]);
          } else if (e.key === "Escape") {
            setOpen(false);
            setText(value ? labelOf(value) : "");
          }
        }}
      />
      <div className="combo-list">
        {visible.length === 0
          ? <div className="combo-opt empty">No match</div>
          : visible.map(([val, lab], i) => (
            <div key={val} className={"combo-opt" + (String(val) === value ? " sel" : "") + (i === hi ? " hi" : "")}
              onMouseDown={(e) => { e.preventDefault(); pick(val); }}>
              {lab}
            </div>
          ))}
      </div>
    </div>
  );
}

/* ---------- overlays ---------- */
export function Modal(props: {
  title: string; wide?: boolean; onClose(): void; children: ReactNode;
  actions?: { label: string; cls?: string; onClick(): void }[];
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") props.onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [props.onClose]);

  const root = typeof document === "undefined" ? null : document.getElementById("modal-root");
  if (!root) return null;
  return createPortal(
    <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) props.onClose(); }}>
      <div className={"modal" + (props.wide ? " wide" : "")}>
        <div className="modal-head">
          <h3>{props.title}</h3>
          <button type="button" className="modal-x" onClick={props.onClose}>&times;</button>
        </div>
        <div className="modal-body">{props.children}</div>
        <div className="modal-foot">
          {(props.actions ?? []).map((a) => (
            <Btn key={a.label} variant={a.cls as "danger" | "primary" | ""} onClick={a.onClick}>{a.label}</Btn>
          ))}
          <Btn onClick={props.onClose}>Close</Btn>
        </div>
      </div>
    </div>,
    root,
  );
}

interface ToastItem { id: number; msg: string; type?: string }
interface ConfirmItem { message: string; onYes(): void; yesLabel?: string }
const FeedbackCtx = createContext<{
  toast(msg: string, type?: string): void;
  confirm(message: string, onYes: () => void, yesLabel?: string): void;
} | null>(null);

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [ask, setAsk] = useState<ConfirmItem | null>(null);
  const toast = useCallback((msg: string, type?: string) => {
    const id = Date.now() + Math.random();
    setToasts((list) => [...list, { id, msg, type }]);
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 4200);
  }, []);
  const confirm = useCallback((message: string, onYes: () => void, yesLabel?: string) => {
    setAsk({ message, onYes, yesLabel });
  }, []);
  const value = useMemo(() => ({ toast, confirm }), [toast, confirm]);
  const toastRoot = typeof document === "undefined" ? null : document.getElementById("toast-root");
  return (
    <FeedbackCtx.Provider value={value}>
      {children}
      {toastRoot && createPortal(
        <>{toasts.map((t) => <div key={t.id} className={"toast " + (t.type ?? "")}>{t.msg}</div>)}</>,
        toastRoot,
      )}
      {ask && (
        <Modal title="Please confirm" onClose={() => setAsk(null)}
          actions={[{
            label: ask.yesLabel ?? "Yes, continue", cls: "danger",
            onClick: () => { const go = ask.onYes; setAsk(null); go(); },
          }]}>
          <p style={{ margin: 0, fontSize: 13.5 }}>{ask.message}</p>
        </Modal>
      )}
    </FeedbackCtx.Provider>
  );
}

export function useToast() {
  const ctx = useContext(FeedbackCtx);
  if (!ctx) throw new Error("useToast must be used inside FeedbackProvider");
  return ctx.toast;
}
export function useConfirm() {
  const ctx = useContext(FeedbackCtx);
  if (!ctx) throw new Error("useConfirm must be used inside FeedbackProvider");
  return ctx.confirm;
}
