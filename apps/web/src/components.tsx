// The parts every page is built from. Their looks are in /design, under the class names used here.
import {
  useState,
  type ComponentProps,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import { GROUP_ADDRESS } from "@tokencount/shared";
import { Icon, Token, type IconName } from "./artwork.js";

const BUTTON_STYLES = { primary: "primary", secondary: "", danger: "danger", "danger-solid": "danger solid" };

export function Button({
  variant = "secondary",
  isSmall,
  isWide,
  ...properties
}: ComponentProps<"button"> & { variant?: keyof typeof BUTTON_STYLES; isSmall?: boolean; isWide?: boolean }) {
  return (
    <button
      type="button"
      className={["btn", BUTTON_STYLES[variant], isSmall && "sm", isWide && "wide"].filter(Boolean).join(" ")}
      {...properties}
    />
  );
}

/** A raised panel on an otherwise empty page, for sign-in, approval and dead ends. */
export function CenteredPage({ title, icon, children }: { title: string; icon?: IconName; children: ReactNode }) {
  return (
    <main className="app">
      <div className="gate">
        <div className="brand"><Token />tokencount</div>
        <div className="panel lift stack-2">
          {icon && <Icon name={icon} size={48} />}
          <h1>{title}</h1>
          {children}
        </div>
      </div>
    </main>
  );
}

export function HomeLink() {
  return <a className="btn" href="/">Go to my usage</a>;
}

export function Note({ kind = "", icon, children, ...properties }: ComponentProps<"p"> & {
  kind?: "" | "ok" | "warn" | "bad";
  icon?: IconName;
}) {
  return (
    <p className={`note ${kind}`} {...properties}>
      {icon && <Icon name={icon} />}
      <span>{children}</span>
    </p>
  );
}

export function ErrorMessage({ children }: { children: ReactNode }) {
  return <Note kind="bad" icon="warning" role="alert">{children}</Note>;
}

export function Tag({ kind = "", children }: { kind?: "" | "ok" | "warn" | "you"; children: ReactNode }) {
  return <span className={`tag ${kind}`}>{children}</span>;
}

/** Marks a value that exists but may not be seen, so it never looks like zero. */
export function HiddenTag() {
  return <span className="tag hidden"><span>Hidden</span></span>;
}

/** One of the huge numbers in a "tiles" list. Null means the value may not be seen. */
export function Tile({ label, value, note }: { label: string; value: string | null; note?: ReactNode }) {
  return (
    <div className={value === null ? "is-hidden" : undefined}>
      <dt>{label}</dt>
      <dd className="v">{value ?? "Hidden"}</dd>
      {note && <dd>{note}</dd>}
    </div>
  );
}

export function Empty({ icon, title, children }: { icon?: IconName; title: string; children: ReactNode }) {
  return (
    <div className="empty">
      {icon ? <Icon name={icon} size={36} /> : <Token size={36} />}
      <h3>{title}</h3>
      {children}
    </div>
  );
}

export function Loading({ label }: { label: string }) {
  return (
    <div className="panel stack-2" role="status">
      <b>{label}</b>
      <span className="skeleton" style={{ width: "60%" }} />
      <span className="skeleton" />
      <span className="skeleton" style={{ width: "80%" }} />
    </div>
  );
}

/**
 * Text columns come first. The rest are numbers, right aligned so digits line up.
 * In a narrow space "rows" and "board" fold each row into a card, while "sticky"
 * scrolls sideways under its first column.
 */
export function Table({
  headers,
  textColumns,
  rows,
  kind = "rows",
}: {
  headers: string[];
  textColumns: number;
  rows: { key: string; cells: ReactNode[]; isMe?: boolean }[];
  kind?: "rows" | "board" | "sticky";
}) {
  const alignment = (column: number) => (column < textColumns ? undefined : "r");
  return (
    <div className="scroll">
      <table className={`table ${kind}`}>
        <thead>
          <tr>
            {headers.map((header, column) => <th key={header} className={alignment(column)}>{header}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className={row.isMe ? "me" : undefined}>
              {row.cells.map((cell, column) => (
                <td key={column} className={alignment(column)} data-l={headers[column]} data-s={headers[column]?.toLowerCase()}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function TextInput(properties: InputHTMLAttributes<HTMLInputElement>) {
  return <input className="input" {...properties} />;
}

export function Select(properties: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className="select auto" {...properties} />;
}

export function Checkbox({ children, ...properties }: InputHTMLAttributes<HTMLInputElement>) {
  return <label className="check"><input type="checkbox" {...properties} /><span>{children}</span></label>;
}

/** Shows up to six short options at once. Longer lists are better in a Select. */
export function Switch<Value extends string>({ label, value, options, onChange }: {
  label: string;
  value: Value;
  options: Record<Value, string>;
  onChange: (value: Value) => void;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {(Object.entries(options) as [Value, string][]).map(([option, name]) => (
        <button key={option} type="button" aria-pressed={option === value} onClick={() => onChange(option)}>{name}</button>
      ))}
    </div>
  );
}

export function Section({ title, id, children }: { title: ReactNode; id?: string; children: ReactNode }) {
  return (
    <section className="sec" id={id}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

/** Fenced off in red, for what cannot be undone. */
export function DangerZone({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="zone">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

/** A single text field with a save button. Clears itself when used for adding. */
export function NameForm({
  label,
  action,
  initialValue = "",
  isPrimary,
  disabled,
  onSubmit,
}: {
  label: string;
  action: string;
  initialValue?: string;
  isPrimary?: boolean;
  disabled: boolean;
  onSubmit: (name: string) => void;
}) {
  const [name, setName] = useState(initialValue);
  return (
    <form
      className="inline-form"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(name.trim());
        if (!initialValue) setName("");
      }}
    >
      <label className="field">
        {label}
        <TextInput maxLength={100} value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      <Button type="submit" variant={isPrimary ? "primary" : "secondary"} disabled={disabled || !name.trim() || name.trim() === initialValue}>
        {action}
      </Button>
    </form>
  );
}

export function AddressInput({ value, onChange }: { value: string; onChange: (address: string) => void }) {
  return (
    <label className="field">
      Custom address (optional)
      <TextInput
        autoCapitalize="none"
        autoComplete="off"
        spellCheck={false}
        placeholder="acme"
        minLength={GROUP_ADDRESS.minLength}
        maxLength={GROUP_ADDRESS.maxLength}
        pattern={GROUP_ADDRESS.pattern}
        title="Lowercase letters and numbers, with single hyphens between them"
        value={value}
        onChange={(event) => onChange(event.target.value.trim().toLowerCase())}
      />
      <small>{window.location.host}/groups/{value || "acme"}</small>
    </label>
  );
}

/** Deleting a whole group or account needs its name typed out first. */
export function TypeToConfirm({ target, action, disabled, onConfirm }: {
  target: string;
  action: string;
  disabled: boolean;
  onConfirm: () => void;
}) {
  const [typed, setTyped] = useState("");
  return (
    <form
      className="inline-form"
      onSubmit={(event) => {
        event.preventDefault();
        onConfirm();
      }}
    >
      <label className="field">
        Type {target} to confirm
        <TextInput autoComplete="off" value={typed} onChange={(event) => setTyped(event.target.value)} />
      </label>
      <Button type="submit" variant="danger-solid" disabled={disabled || typed.trim().toLowerCase() !== target.toLowerCase()}>{action}</Button>
    </form>
  );
}
