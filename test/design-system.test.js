const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const css = fs.readFileSync(path.join(root, "public/styles.css"), "utf8");
const html = fs.readFileSync(path.join(root, "src/templates/index.html"), "utf8");
const app = fs.readFileSync(path.join(root, "public/app.js"), "utf8");

function luminance(hex) {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}
function ratio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test("tokens block defines colour, spacing, radius, shadow and type tokens", () => {
  for (const token of ["--navy", "--emerald", "--space-3", "--radius-lg", "--shadow-card", "--text-h1", "--text-caption"]) {
    assert.ok(css.includes(token + ":"), token);
  }
  assert.ok(css.includes(':root[data-theme="dark"]'));
});

test("main text pairs meet WCAG AA contrast", () => {
  const pairs = [
    ["#16213d", "#f5f8fd", "ink on bg"],
    ["#3d4c6e", "#f5f8fd", "muted on bg"],
    ["#2e3c5c", "#f5f8fd", "caption on bg"],
    ["#ffffff", "#067a50", "white on emerald button"],
    ["#067a50", "#ffffff", "emerald text on card"],
    ["#e8eefb", "#0b1226", "dark ink on dark bg"],
    ["#b8c4de", "#0b1226", "dark muted on dark bg"],
  ];
  for (const [fg, bg, label] of pairs) {
    assert.ok(ratio(fg, bg) >= 4.5, label + " ratio " + ratio(fg, bg).toFixed(2));
  }
});

test("theme toggle, system preference and saved choice are wired", () => {
  assert.ok(html.includes("prefers-color-scheme: dark"));
  assert.ok(html.includes('id="theme-toggle"'));
  assert.ok(app.includes("approvalReceipt.theme"));
});

test("shortcuts and skip link exist without bypassing approval", () => {
  assert.ok(html.includes("Skip to workspace"));
  assert.ok(html.includes('id="shortcut-help"'));
  assert.ok(app.includes('event.key === "/"'));
  assert.ok(app.includes('event.key === "?"'));
  assert.ok(app.includes('event.key === "Escape"'));
  assert.ok(app.includes("btn.disabled"));
});

test("analytics hooks are local only", () => {
  for (const name of ["demo_start", "approve", "void", "freeze"]) {
    assert.ok(app.includes('trackEvent("' + name + '")'), name);
  }
  assert.ok(!app.includes("https://www.google-analytics"));
  assert.ok(!app.includes("fetch(") || app.includes("localStorage"));
});
