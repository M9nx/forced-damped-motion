import type { ReactNode } from "react";
import { docsHref } from "./route";

export function DocLink({ to, children }: { to: string; children: ReactNode }) {
  return <a href={docsHref(to)}>{children}</a>;
}

export function Callout({
  tone = "note",
  title,
  children,
}: {
  tone?: "note" | "warn" | "tip";
  title: string;
  children: ReactNode;
}) {
  return (
    <aside className="callout" data-tone={tone}>
      <p className="callout-title">{title}</p>
      {children}
    </aside>
  );
}

/** A displayed equation or formula block, kept as plain monospace text. */
export function Eq({ children }: { children: string }) {
  return <pre className="eq">{children}</pre>;
}

export function Table({
  head,
  rows,
  caption,
  numeric = false,
}: {
  head: string[];
  rows: ReactNode[][];
  caption?: string;
  /** Number columns: keep each value on one line and align digits. */
  numeric?: boolean;
}) {
  return (
    <div className={numeric ? "doc-table numeric" : "doc-table"}>
      <table>
        {caption ? <caption>{caption}</caption> : null}
        <thead>
          <tr>
            {head.map((cell) => (
              <th key={cell} scope="col">
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, column) => (
                <td key={column}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Ext({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer noopener">
      {children}
    </a>
  );
}
