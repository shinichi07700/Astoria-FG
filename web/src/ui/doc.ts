import { Engine } from "../lib/engine";
import type { Meta } from "../lib/store/types";

export type InfoPair = [string, string];

export function docShell(
  meta: Meta,
  title: string,
  info: InfoPair[],
  bodyHTML: string,
  signs: string[],
  noteHTML?: string,
): string {
  const esc = Engine.esc;
  const half = Math.ceil(info.length / 2);
  let infoRows = "";
  for (let i = 0; i < half; i++) {
    const l = info[i] ?? ["", ""];
    const r = info[i + half] ?? ["", ""];
    infoRows += `<tr><td class='lbl'>${esc(l[0])}</td><td>: ${esc(l[1])}</td>` +
      `<td class='lbl' style='width:80px'>${esc(r[0])}</td><td>: ${esc(r[1])}</td></tr>`;
  }
  const signHTML = (signs.length ? signs : ["Dibuat oleh", "Diperiksa oleh", "Disetujui oleh"]).map((s) =>
    `<div class='sign-cell'><div>${esc(s)}</div><div class='sign-space'></div>` +
    `<div class='sign-line'>( &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; )</div></div>`,
  ).join("");
  return "<div class='doc'>" +
    "<table class='doc-head'><tr>" +
    `<td class='logo-cell' rowspan='2'><img src='${import.meta.env.BASE_URL}logo.png' alt='PT Astoria Prima' style='height:44px;width:auto'></td>` +
    `<td class='doc-co'>${esc(meta.company)}</td>` +
    "<td style='width:12%'><b>No Dokumen</b></td><td style='width:10%'><b>Revisi</b></td>" +
    "<td style='width:14%'><b>Mulai Berlaku</b></td><td style='width:12%'><b>Halaman</b></td>" +
    "</tr><tr>" +
    `<td class='doc-title'>${esc(title)}</td>` +
    "<td style='text-align:center'>FR-PD-</td><td style='text-align:center'>0</td>" +
    `<td style='text-align:center'>${Engine.todayISO()}</td><td style='text-align:center'>1 dari 1</td>` +
    "</tr></table>" +
    `<table class='info' style='margin-top:8px'>${infoRows}</table>` +
    bodyHTML +
    `<div class='sign-block'>${signHTML}</div>` +
    (noteHTML ? `<div class='doc-note'>${noteHTML}</div>` : "") +
    `<div class='doc-foot'><span>${esc(meta.company)} - generated ${Engine.nowWIB()} WIB by ${esc(meta.user.name)}</span><span>Controlled document</span></div>` +
    "</div>";
}

export function printHTML(html: string): void {
  const area = document.getElementById("print-area");
  if (!area) return;
  area.innerHTML = html;
  setTimeout(() => window.print(), 60);
}
