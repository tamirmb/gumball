import { useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";

export function Button({
  variant = "secondary",
  ...properties
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" }) {
  const colors =
    variant === "primary"
      ? "bg-neutral-900 text-white hover:bg-neutral-700 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-300"
      : "border border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800";
  return (
    <button
      type="button"
      className={`rounded-md px-4 py-2 text-sm font-medium disabled:opacity-50 ${colors}`}
      {...properties}
    />
  );
}

/** A narrow centered page for sign-in and approval. */
export function CenteredPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 px-6">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {children}
    </main>
  );
}

export function ErrorMessage({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-sm text-red-700 dark:text-red-400">
      {children}
    </p>
  );
}

/** Numeric columns are right aligned so digits line up. */
export function Table({
  headers,
  textColumns,
  rows,
}: {
  headers: string[];
  textColumns: number;
  rows: { key: string; cells: ReactNode[] }[];
}) {
  const alignment = (column: number) => (column < textColumns ? "text-left" : "text-right tabular-nums");
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm whitespace-nowrap">
        <thead>
          <tr className="border-b border-neutral-300 dark:border-neutral-700">
            {headers.map((header, column) => (
              <th key={header} className={`px-3 py-2 font-medium first:pl-0 last:pr-0 ${alignment(column)}`}>
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-b border-neutral-200 dark:border-neutral-800">
              {row.cells.map((cell, column) => (
                <td key={column} className={`px-3 py-2 first:pl-0 last:pr-0 ${alignment(column)}`}>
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

const fieldStyle =
  "rounded-md border border-neutral-300 bg-transparent px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-950";

export function TextInput(properties: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`${fieldStyle} min-w-0`} {...properties} />;
}

export function Select(properties: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={fieldStyle} {...properties} />;
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <h2 className="text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** A single text field with a save button. Clears itself when used for adding. */
export function NameForm({
  label,
  action,
  initialValue = "",
  disabled,
  onSubmit,
}: {
  label: string;
  action: string;
  initialValue?: string;
  disabled: boolean;
  onSubmit: (name: string) => void;
}) {
  const [name, setName] = useState(initialValue);
  return (
    <form
      className="flex flex-wrap gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(name.trim());
        if (!initialValue) setName("");
      }}
    >
      <TextInput aria-label={label} placeholder={label} maxLength={100} value={name} onChange={(event) => setName(event.target.value)} />
      <Button type="submit" disabled={disabled || !name.trim() || name.trim() === initialValue}>
        {action}
      </Button>
    </form>
  );
}
