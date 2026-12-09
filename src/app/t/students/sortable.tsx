"use client";
import { useMemo, useState } from "react";

export type SortKey = "name" | "grade" | "group" | "phone" | "status" | "expiry" | "last";
type Val = string | number | null;
export type SortRow = { id: number; keys: Record<SortKey, Val>; node: React.ReactNode };

const COLS: SortKey[] = ["name", "grade", "group", "phone", "status", "expiry", "last"];
const collator = new Intl.Collator(["ar", "en"], { numeric: true, sensitivity: "base" });

function cmp(a: Val, b: Val) {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return collator.compare(String(a), String(b));
}

/**
 * Students table whose column headers sort the rows on click: first click
 * sorts ascending, the next click on the same header flips to descending.
 * Empty values (no group, no phone, never paid…) always go to the bottom.
 * Rows are rendered on the server and only reordered here, so sorting is
 * instant and needs no reload. The choice is kept in the address (?sort=&dir=).
 */
export default function SortableStudents({ labels, rows, empty, initialSort, initialDir }: {
  labels: Record<SortKey, string>; rows: SortRow[]; empty: React.ReactNode;
  initialSort?: string; initialDir?: string;
}) {
  const [sort, setSort] = useState<SortKey | null>(COLS.includes(initialSort as SortKey) ? (initialSort as SortKey) : null);
  const [dir, setDir] = useState<1 | -1>(initialDir === "desc" ? -1 : 1);

  const sorted = useMemo(() => {
    if (!sort) return rows;
    return [...rows].sort((x, y) => {
      const a = x.keys[sort], b = y.keys[sort];
      const ea = a === null || a === "", eb = b === null || b === "";
      if (ea || eb) return ea === eb ? cmp(x.keys.name, y.keys.name) : ea ? 1 : -1;
      return dir * cmp(a, b) || cmp(x.keys.name, y.keys.name);
    });
  }, [rows, sort, dir]);

  const click = (k: SortKey) => {
    const nd: 1 | -1 = sort === k ? (dir === 1 ? -1 : 1) : 1;
    setSort(k); setDir(nd);
    const u = new URL(window.location.href);
    u.searchParams.set("sort", k); u.searchParams.set("dir", nd === 1 ? "asc" : "desc");
    window.history.replaceState(window.history.state, "", u);
  };

  return (
    <table className="tbl">
      <thead>
        <tr>
          <th className="w-8"></th>
          {COLS.map((k) => {
            const on = sort === k;
            return (
              <th key={k} aria-sort={on ? (dir === 1 ? "ascending" : "descending") : "none"} className="p-0">
                <button type="button" onClick={() => click(k)}
                  className={`flex w-full items-center gap-1 px-3 py-2 font-semibold hover:text-blue-800 ${on ? "text-blue-800" : ""}`}>
                  {labels[k]}
                  <span aria-hidden className={`text-xs ${on ? "" : "text-slate-300"}`}>{on ? (dir === 1 ? "▲" : "▼") : "↕"}</span>
                </button>
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody>
        {sorted.map((r) => <Frag key={r.id}>{r.node}</Frag>)}
        {!rows.length && empty}
      </tbody>
    </table>
  );
}

function Frag({ children }: { children: React.ReactNode }) { return <>{children}</>; }
