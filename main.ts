// Fastest Nested JSON Flattener to Dotted CSV.
//
// Reads the single /input/<id>.in file (a JSON array of objects), flattens
// nested plain objects into dotted column names, keeps arrays as compact
// JSON text, and writes /output/<id>.out as CSV: columns sorted with
// JavaScript's default string order, LF line ends, fields quoted only when
// they hold a comma, a double quote, an LF or a CR.
//
// Speed notes: one JSON.parse and a recursive walk. Each column gets an
// index the first time it is seen, kept in a null-prototype object used as
// a map (so keys like __proto__ and constructor are ordinary columns);
// each row is stored as a flat [columnIndex, field, ...] pairs array with
// cells already in their final CSV field form. After the walk the column
// names are sorted, first-sight indexes are remapped to sorted positions,
// and each output line is built by filling a reused fields array and
// joining it; the lines are joined once and written in one go. Numbers
// and booleans go through String(), which matches JSON.stringify for
// every finite number; JSON.stringify is only used for array cells.

import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const NEEDS_QUOTE = /[",\n\r]/;

// The CSV field form of a string cell (or a header name): quoted, with
// inner double quotes doubled, exactly when it holds , " LF or CR.
function field(s) {
  if (!NEEDS_QUOTE.test(s)) return s;
  return '"' + (s.indexOf('"') === -1 ? s : s.replaceAll('"', '""')) + '"';
}

const name = readdirSync('/input')[0];
const rows = JSON.parse(readFileSync('/input/' + name, 'utf8'));

const colIndex = Object.create(null); // column name -> first-sight index
const colNames = []; // first-sight index -> column name
const rowPairs = new Array(rows.length);

function walk(obj, prefix, pairs) {
  for (const key in obj) {
    const v = obj[key];
    const col = prefix + key;
    if (typeof v === 'object' && v !== null && !Array.isArray(v)) {
      walk(v, col + '.', pairs);
    } else {
      let idx = colIndex[col];
      if (idx === undefined) {
        idx = colNames.length;
        colIndex[col] = idx;
        colNames.push(col);
      }
      pairs.push(
        idx,
        v === null
          ? ''
          : typeof v === 'string'
            ? field(v)
            : Array.isArray(v)
              ? field(JSON.stringify(v))
              : String(v),
      );
    }
  }
}

for (let r = 0; r < rows.length; r++) {
  const pairs = [];
  walk(rows[r], '', pairs);
  rowPairs[r] = pairs;
}

const cols = colNames.slice().sort();
const ncols = cols.length;
const remap = new Array(ncols); // first-sight index -> sorted position
for (let c = 0; c < ncols; c++) remap[colIndex[cols[c]]] = c;

const pieces = new Array(rows.length + 1);
pieces[0] = cols.map(field).join(',') + '\n';

const fields = new Array(ncols);
for (let r = 0; r < rows.length; r++) {
  fields.fill('');
  const pairs = rowPairs[r];
  for (let i = 0; i < pairs.length; i += 2) fields[remap[pairs[i]]] = pairs[i + 1];
  pieces[r + 1] = fields.join(',') + '\n';
}

mkdirSync('/output', { recursive: true });
writeFileSync('/output/' + name.slice(0, -3) + '.out', pieces.join(''));
