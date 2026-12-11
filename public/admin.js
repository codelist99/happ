const $ = (s) => document.querySelector(s),
  money = (n) =>
    Number(n || 0).toLocaleString("en-US", {
      style: "currency",
      currency: "USD",
    }),
  num = (n) => Number(n || 0).toLocaleString(),
  pct = (a, b) => (b ? ((100 * Number(a)) / Number(b)).toFixed(1) : "0.0"),
  date = (x) => new Date(x).toLocaleString(),
  esc = (x) =>
    String(x ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
let report;
async function api(url, opt) {
  const r = await fetch(url, {
    headers: { "content-type": "application/json" },
    ...opt,
  });
  if (r.status === 401) {
    location.replace("/admin-login");
    throw Error("Sign in required");
  }
  const j = await r.json();
  if (!r.ok) throw Error(j.error || "Request failed");
  return j;
}
function metric(label, value) {
  return `<div class="metric"><span>${label}</span><b>${value}</b></div>`;
}
function render() {
  const s = report.summary;
  $("#kpis").innerHTML = [
    ["Revenue", money(s.revenue), "Approved sales"],
    ["Buyers", num(s.buyers), "Unique customers"],
    ["Front-end sales", num(s.frontSales), "Core offer"],
    ["Approval rate", pct(s.approvals, s.attempts) + "%", "Gateway attempts"],
    ["Average order", money(s.averageOrderValue), "Per buyer"],
    ["Profit", money(s.profit), "After traffic spend"],
  ]
    .map(
      (x) =>
        `<div class="kpi"><span>${x[0]}</span><b>${x[1]}</b><small>${x[2]}</small></div>`,
    )
    .join("");
  $("#health").innerHTML =
    metric("Attempts", num(s.attempts)) +
    metric("Approved", num(s.approvals)) +
    metric("Declined", num(s.declines)) +
    metric("Approval rate", pct(s.approvals, s.attempts) + "%");
  $("#economics").innerHTML =
    metric("Revenue per buyer", money(s.averageOrderValue)) +
    metric("Visitor conversion", Number(s.conversionRate).toFixed(1) + "%") +
    metric("Traffic spend", money(s.trafficSpend)) +
    metric("Net profit", money(s.profit));
  const max = Math.max(...report.trend.map((y) => Number(y.revenue)), 1);
  $("#trend").innerHTML =
    report.trend
      .map(
        (x) =>
          `<div class="bar"><b>${esc(x.sale_day)}</b> · ${num(x.sales)} sales · ${money(x.revenue)}<div><i style="width:${Math.min(100, (Number(x.revenue) / max) * 100)}%"></i></div></div>`,
      )
      .join("") || "No sales in this period.";
  $("#routes").innerHTML =
    report.routes
      .map((x) =>
        metric(
          esc(x.path || "/"),
          `${num(x.visitors)} visitors · ${num(x.views)} views`,
        ),
      )
      .join("") || "Traffic tracking begins with this release.";
  $("#offerRows").innerHTML =
    report.offers
      .map(
        (x) =>
          `<tr><td><b>${esc(x.product_name)}</b></td><td>${num(x.attempts)}</td><td>${num(x.approvals)}</td><td>${num(x.declines)}</td><td>${pct(x.approvals, x.attempts)}%</td><td>${money(x.revenue)}</td></tr>`,
      )
      .join("") || '<tr><td colspan="6">No offer activity.</td></tr>';
  $("#profit").innerHTML =
    metric("Gross revenue", money(s.revenue)) +
    metric("Traffic spend", "− " + money(s.trafficSpend)) +
    metric("Overall profit", money(s.profit));
  $("#devices").innerHTML =
    report.devices
      .map((x) =>
        metric(esc(x.device || "Unknown"), num(x.visitors) + " visitors"),
      )
      .join("") || "No device data yet.";
  $("#updated").textContent = "Updated " + date(report.updatedAt);
}
async function load() {
  report = await api("/api/admin?preset=" + $("#preset").value);
  render();
  await Promise.all([orders(), buyers()]);
}
async function orders() {
  const d = await api(
    "/api/admin?action=orders&preset=" +
      $("#preset").value +
      "&q=" +
      encodeURIComponent($("#orderSearch").value),
  );
  $("#orderRows").innerHTML =
    d.items
      .map(
        (x) =>
          `<tr><td><b>${esc(x.first_name + " " + x.last_name)}</b><br><small>${esc(x.email)}</small></td><td>${esc(x.product_name)}</td><td>${money(x.amount)}</td><td><span class="badge ${esc(x.status)}">${esc(x.status)}</span></td><td>${esc(x.response_message || "Approved")}</td><td>${esc(x.transaction_id || "—")}</td><td>${date(x.created_at)}</td></tr>`,
      )
      .join("") || '<tr><td colspan="7">No transactions.</td></tr>';
}
async function buyers() {
  const d = await api("/api/admin?action=buyers");
  $("#buyerRows").innerHTML =
    d.items
      .map(
        (x) =>
          `<tr><td><b>${esc(x.first_name + " " + x.last_name)}</b></td><td>${esc(x.email)}<br><small>${esc(x.phone || "")}</small></td><td>${num(x.purchases)}</td><td>${esc(x.products || "—")}</td><td>${money(x.revenue)}</td><td>${date(x.created_at)}</td></tr>`,
      )
      .join("") || '<tr><td colspan="6">No buyers.</td></tr>';
}
document.querySelectorAll("nav button").forEach(
  (b) =>
    (b.onclick = () => {
      document
        .querySelectorAll("nav button,.page")
        .forEach((x) => x.classList.remove("active"));
      b.classList.add("active");
      $("#" + b.dataset.tab).classList.add("active");
    }),
);
$("#refresh").onclick = load;
$("#preset").onchange = load;
$("#orderSearch").oninput = () => {
  clearTimeout(window.st);
  window.st = setTimeout(orders, 350);
};
$("#logout").onclick = async () => {
  await api("/api/admin?action=logout", { method: "POST" });
  location = "/admin-login";
};
$("#spend").onsubmit = async (e) => {
  e.preventDefault();
  const b = e.submitter;
  b.disabled = true;
  try {
    await api("/api/admin?action=spend", {
      method: "POST",
      body: JSON.stringify(Object.fromEntries(new FormData(e.target))),
    });
    $("#spendResult").textContent = "Traffic spend saved.";
    e.target.reset();
    e.target.spendDate.value = new Date().toISOString().slice(0, 10);
    await load();
  } catch (x) {
    $("#spendResult").textContent = x.message;
  } finally {
    b.disabled = false;
  }
};
$("#spend").spendDate.value = new Date().toISOString().slice(0, 10);
setInterval(
  () => ($("#clock").textContent = new Date().toLocaleString()),
  1000,
);
load();
