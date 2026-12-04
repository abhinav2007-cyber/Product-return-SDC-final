const $ = (id) => document.getElementById(id);
const nf = new Intl.NumberFormat("en-GB");
const money = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 });
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

let activeDatasetId = "default";
let currentUser = null;
function withDataset(url) {
    const sep = url.includes("?") ? "&" : "?";
    return `${url}${sep}dataset_id=${encodeURIComponent(activeDatasetId)}`;
}

async function getJSON(url, options) {
    const res = await fetch(url, options);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(body.error || `Request failed (${res.status})`), { body });
    return body;
}

function showError(message) {
    const box = $("error");
    box.textContent = message;
    box.hidden = false;
}

function showToast(message, variant = "info") {
    const wrap = $("toastContainer");
    if (!wrap) return;
    const t = document.createElement("div");
    t.className = `toast ${variant === "ok" ? "toast-ok" : variant === "warn" ? "toast-warn" : ""}`;
    t.textContent = message;
    wrap.appendChild(t);
    setTimeout(() => {
        t.style.opacity = "0";
        t.style.transform = "translateY(8px)";
        t.style.transition = "all 0.2s ease";
        setTimeout(() => t.remove(), 220);
    }, 3200);
}

function animateValue(el, target, formatter = (v) => nf.format(Math.round(v)), duration = 520) {
    if (!el) return;
    const end = Number(target) || 0;
    const start = Number(el.dataset.val || 0);
    el.dataset.val = String(end);
    if (start === end) {
        el.textContent = formatter(end);
        return;
    }
    const t0 = performance.now();
    function tick(now) {
        const p = Math.min(1, (now - t0) / duration);
        const eased = 1 - Math.pow(1 - p, 3);
        const cur = start + (end - start) * eased;
        el.textContent = formatter(cur);
        if (p < 1) requestAnimationFrame(tick);
        else el.textContent = formatter(end);
    }
    requestAnimationFrame(tick);
}

const trunc = (s, n = 30) => (String(s).length > n ? String(s).slice(0, n - 1) + "…" : String(s));
const monthLabel = (ym) => {
    const [y, m] = ym.split("-");
    return `${MONTHS[Number(m) - 1]} ${y}`;
};

/* ---------- View Router (#overview, #merchandising, #customers, #finance, #method, #upload) ---------- */
const VIEWS = ["overview", "merchandising", "customers", "finance", "method", "upload", "admin"];
const VIEW_TITLES = {
    overview: "Overview & Operations",
    merchandising: "Products & Merchandising",
    customers: "Customer Segments & Drill-Down",
    finance: "Finance, Anomalies & Risk Log",
    method: "Methodology & Live ML Predictor",
    upload: "Analyze Your Custom Dataset",
    admin: "Stakeholder User & Role Management",
};

const ROLE_CONFIG = {
    Guest: {
        views: ["overview", "merchandising", "customers", "finance", "method", "upload"],
        canRename: false, canDeleteDs: false, canReview: false, canDeleteLogs: false, canUpload: true, canAdmin: false,
        banner: "Public Preview (Viewer) · Sign in to switch stakeholder roles or edit records.",
    },
    Admin: {
        views: ["overview", "merchandising", "customers", "finance", "method", "upload", "admin"],
        canRename: true, canDeleteDs: true, canReview: true, canDeleteLogs: true, canUpload: true, canAdmin: true,
        banner: "Admin Mode · Full access: all views, dataset CRUD, record reviews, ML simulator & user management.",
    },
    Finance: {
        views: ["overview", "customers", "finance", "method"],
        canRename: false, canDeleteDs: false, canReview: true, canDeleteLogs: true, canUpload: false, canAdmin: false,
        banner: "Finance & Risk Mode · Access to Overview, Customers, Finance Review CRUD & ML Risk Simulator.",
    },
    Merchandising: {
        views: ["overview", "merchandising", "customers", "upload"],
        canRename: true, canDeleteDs: false, canReview: false, canDeleteLogs: false, canUpload: true, canAdmin: false,
        banner: "Merchandising Mode · Access to Overview, Products Catalogue, Customers & Dataset Upload/Rename.",
    },
    Viewer: {
        views: ["overview", "merchandising", "customers", "finance"],
        canRename: false, canDeleteDs: false, canReview: false, canDeleteLogs: false, canUpload: false, canAdmin: false,
        banner: "Viewer Mode (Read-Only) · Inspect analytics and export reports; mutations & Admin tools hidden.",
    },
};

function getRolePerms() {
    const role = currentUser?.role || "Guest";
    return ROLE_CONFIG[role] || ROLE_CONFIG.Viewer;
}
function updateView() {
    const hash = (window.location.hash || "#overview").replace("#", "").toLowerCase();
    const active = VIEWS.includes(hash) ? hash : "overview";
    VIEWS.forEach((v) => {
        const el = $("view-" + v);
        if (el) el.hidden = (v !== active);
        const tab = document.querySelector(`.nav-tab[href="#${v}"]`);
        if (tab) tab.classList.toggle("active", v === active);
    });
    if ($("viewTitle")) $("viewTitle").textContent = VIEW_TITLES[active] || "Product Return & Cancellation Analysis";
    $("appSidebar")?.classList.remove("open");
    // Trigger Chart.js recalculation when visible
    setTimeout(() => {
        Object.values(charts).forEach((c) => {
            if (c && typeof c.resize === "function") c.resize();
        });
    }, 50);
}
window.addEventListener("hashchange", updateView);

/* ---------- Charts ---------- */
const charts = {};
function draw(id, config) {
    if (charts[id]) charts[id].destroy();
    Chart.defaults.font.family = '"IBM Plex Sans", system-ui, sans-serif';
    Chart.defaults.color = css("--muted");
    config.options = {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false }, ...(config.options?.plugins || {}) },
        ...config.options,
    };
    charts[id] = new Chart($(id), config);
}

const gridScale = (extra = {}) => ({
    grid: { color: css("--chart-grid"), borderDash: [4, 4] },
    border: { display: false },
    beginAtZero: true,
    ...extra,
});

function barChart(id, labels, values, label, { horizontal = false, fullLabels = labels, onClick = null } = {}) {
    const canvas = $(id);
    let bg = css("--accent");
    if (canvas && canvas.getContext) {
        const ctx = canvas.getContext("2d");
        const grad = horizontal
            ? ctx.createLinearGradient(0, 0, 420, 0)
            : ctx.createLinearGradient(0, 0, 0, 280);
        grad.addColorStop(0, css("--accent-hover") || css("--accent"));
        grad.addColorStop(1, css("--accent") + "88");
        bg = grad;
    }
    draw(id, {
        type: "bar",
        data: { labels, datasets: [{ label, data: values, backgroundColor: bg, borderRadius: 6, borderSkipped: false }] },
        options: {
            indexAxis: horizontal ? "y" : "x",
            onClick: (e, elements) => {
                if (elements.length > 0 && onClick) {
                    onClick(labels[elements[0].index]);
                }
            },
            scales: horizontal ? { x: gridScale(), y: { grid: { display: false }, border: { display: false } } }
                               : { y: gridScale(), x: { grid: { display: false }, border: { display: false } } },
            plugins: { tooltip: { callbacks: { title: (items) => fullLabels[items[0].dataIndex] } } },
        },
    });
}

let countryRows = [];
function drawCountries() {
    const rows = $("noUK").checked ? countryRows.filter((r) => r.Country !== "United Kingdom") : countryRows;
    barChart("countryChart", rows.map((r) => r.Country), rows.map((r) => r.negative_records), "Negative-quantity lines", {
        onClick: (country) => navigateToFilteredRecords({ country }),
    });
}

function navigateToFilteredRecords({ country = null, month = null } = {}) {
    if (country !== null && $("countryFilter")) $("countryFilter").value = country;
    if (month !== null && $("monthFilter")) $("monthFilter").value = String(month);
    window.location.hash = "#finance";
    resetAndLoad();
    const label = country ? `Country: ${country}` : month ? `Month: ${MONTHS[month - 1]}` : "Filtered";
    showToast(`Filtered Finance & Risk by ${label}`, "ok");
}

function renderCharts(d) {
    if (d.monthly && d.monthly.length > 0) {
        const peak = d.monthly.reduce((a, b) => (b.negative_records > a.negative_records ? b : a));
        $("n-monthly").textContent = `Peak: ${monthLabel(peak.Month)} with ${nf.format(peak.negative_records)} negative-quantity lines. Click any point to inspect that month.`;
        const ctx = $("monthlyChart").getContext("2d");
        const grad = ctx.createLinearGradient(0, 0, 0, 280);
        grad.addColorStop(0, css("--accent") + "44");
        grad.addColorStop(1, css("--accent") + "00");
        draw("monthlyChart", {
            type: "line",
            data: {
                labels: d.monthly.map((r) => monthLabel(r.Month)),
                datasets: [{
                    label: "Negative-quantity lines", data: d.monthly.map((r) => r.negative_records),
                    borderColor: css("--accent"), backgroundColor: grad, fill: true, tension: 0.32, pointRadius: 4, pointHoverRadius: 6,
                }],
            },
            options: {
                scales: { y: gridScale(), x: { grid: { display: false } } },
                onClick: (e, elements) => {
                    if (elements.length > 0) {
                        const row = d.monthly[elements[0].index];
                        if (row && row.Month) {
                            const m = Number(row.Month.split("-")[1]);
                            if (m >= 1 && m <= 12) navigateToFilteredRecords({ month: m });
                        }
                    }
                },
            },
        });
    }

    const p = d.products;
    if ($("n-products")) {
        $("n-products").textContent = p.length ? `${trunc(p[0].Description, 40)} leads with ${p[0].negative_records} (${(p[0].return_rate * 100).toFixed(1)}% of its lines).` : "";
    }
    barChart("productChart", p.map((r) => trunc(r.Description)), p.map((r) => r.negative_records), "Negative-quantity lines",
             { horizontal: true, fullLabels: p.map((r) => r.Description) });

    countryRows = d.countries;
    drawCountries();

    const c = d.customers;
    if ($("n-customers")) {
        $("n-customers").textContent = c.length ? `Customer ${c[0].CustomerID} has ${c[0].negative_records} negative-quantity lines. Click a customer bar to filter their records.` : "";
    }
    barChart("customerChart", c.map((r) => r.CustomerID), c.map((r) => r.negative_records), "Negative-quantity lines", {
        onClick: (cid) => {
            selectCustomer(cid);
        }
    });
}

function selectCustomer(cid) {
    openCustomerDrawer(cid);
}

async function openCustomerDrawer(cid) {
    const drawer = $("customerDrawer");
    const backdrop = $("drawerBackdrop");
    if (!drawer || !backdrop) return;
    try {
        const data = await getJSON(withDataset(`/api/customers/${encodeURIComponent(cid)}`));
        const c = data.customer;
        $("drawerTitle").textContent = `Customer ${c.CustomerID}`;
        $("drawerSegment").textContent = `Segment: ${c.segment}`;
        facts($("drawerFacts"), [
            ["Total invoices", nf.format(c.total_invoices)],
            ["Total lines", nf.format(c.total_lines)],
            ["Negative lines", nf.format(c.negative_records)],
            ["Return rate", pct1(c.return_rate)],
            ["Net spending", money.format(c.total_spending)],
        ]);
        const tbody = $("drawerRecords");
        tbody.replaceChildren();
        const recs = data.recent_flagged_records || [];
        if (!recs.length) {
            tbody.innerHTML = `<tr class="empty-row"><td colspan="5">No flagged records for this customer.</td></tr>`;
        } else {
            recs.forEach((r) => {
                addRow(tbody, [r.InvoiceNo, String(r.InvoiceDate).slice(0, 10), trunc(r.Description, 28), nf.format(r.Quantity), r.Reason], [3]);
            });
        }
        drawer.hidden = false;
        backdrop.hidden = false;
    } catch (err) {
        showError(`Could not load customer ${cid}: ${err.message}`);
    }
}

function setupCustomerDrawer() {
    const closeBtn = $("drawerClose");
    const backdrop = $("drawerBackdrop");
    const drawer = $("customerDrawer");
    const close = () => { if (drawer) drawer.hidden = true; if (backdrop) backdrop.hidden = true; };
    if (closeBtn) closeBtn.addEventListener("click", close);
    if (backdrop) backdrop.addEventListener("click", close);
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && drawer && !drawer.hidden) close();
    });
}

/* ---------- KPIs and model ---------- */
function renderSummary(s) {
    animateValue($("k-total"), s.total_invoices);
    animateValue($("k-cancel"), s.cancellations);
    $("k-rate").textContent = `${(s.cancellation_rate * 100).toFixed(1)}% of invoices`;
    animateValue($("k-negative"), s.negative_records);
    animateValue($("k-flagged"), s.flagged_records);
    animateValue($("k-value"), s.return_value, (v) => money.format(Math.round(v)));
    $("period").textContent = `Data: ${s.period.start} to ${s.period.end}`;

    if ($("breakdownChart")) {
        const completed = Math.max(0, (s.total_invoices || 0) - (s.cancellations || 0));
        const cancelled = s.cancellations || 0;
        draw("breakdownChart", {
            type: "doughnut",
            data: {
                labels: ["Completed Invoices", "Cancelled Invoices"],
                datasets: [{
                    data: [completed, cancelled],
                    backgroundColor: [css("--accent"), css("--warn")],
                    borderWidth: 0,
                    hoverOffset: 6,
                }],
            },
            options: {
                cutout: "66%",
                plugins: {
                    legend: { display: true, position: "bottom" },
                },
            },
        });
    }
}

function renderModel(m) {
    const t = m.test, pct = (v) => (v * 100).toFixed(1) + "%";
    const box = $("model");
    box.replaceChildren();
    const h = document.createElement("h3");
    h.textContent = `Baseline: ${m.name}, held-out data`;
    const dl = document.createElement("dl");
    [["Precision", pct(t.precision)], ["Recall", pct(t.recall)], ["F1", pct(t.f1)],
     ["ROC AUC", t.roc_auc.toFixed(3)], ["PR AUC", t.pr_auc.toFixed(3)]].forEach(([k, v]) => {
        const dt = document.createElement("dt"), dd = document.createElement("dd");
        dt.textContent = k; dd.textContent = v;
        dl.append(dt, dd);
    });
    const note = document.createElement("p");
    note.textContent = `Of ${nf.format(m.test_rows)} test invoices, it caught ${t.confusion.tp} of ${t.confusion.tp + t.confusion.fn} cancellations and raised ${t.confusion.fp} false alarms.`;
    box.append(h, dl, note);
}

function fillSelect(select, options) {
    select.replaceChildren(...options.map(([value, text]) => {
        const o = document.createElement("option");
        o.value = value; o.textContent = text;
        return o;
    }));
}

/* ---------- Analysis sections ---------- */
const pct1 = (v) => (v * 100).toFixed(1) + "%";
function addRow(tbody, cells, numeric = []) {
    const tr = tbody.insertRow();
    cells.forEach((v, i) => { const td = tr.insertCell(); td.textContent = v; if (numeric.includes(i)) td.className = "num"; });
}
function facts(el, pairs) {
    el.replaceChildren();
    pairs.forEach(([k, v]) => {
        const dt = document.createElement("dt"), dd = document.createElement("dd");
        dt.textContent = k; dd.textContent = v;
        el.append(dt, dd);
    });
}

function renderLineModel(m) {
    const t = m.test, base = Object.entries(m.baseline_pr_auc).sort((a, b) => b[1] - a[1])[0];
    $("lm-label").textContent = m.label + ` Tested on sales from ${m.test_period_start} onward, so the model never sees the future.`;
    facts($("lm-facts"), [
        ["Chosen model", m.name],
        ["Share of sales that come back", pct1(m.base_rate)],
        ["Model PR AUC", t.pr_auc.toFixed(3)],
        [`Best single-rule baseline (${base[0].toLowerCase()})`, base[1].toFixed(3)],
        ["Top 10% riskiest lines", `${t.lift_top10}× more likely to return`],
        ["Precision / recall at threshold", `${pct1(t.precision)} / ${pct1(t.recall)}`],
        ["Test lines / returned", `${nf.format(m.rows.test)} / ${nf.format(m.rows.positives_test)}`],
    ]);
    $("lm-caveat").textContent = "Limits: only customers with an ID are included, and returns after the dataset ends are not visible.";
    const imp = m.importances.slice(0, 7);
    draw("importanceChart", {
        type: "bar",
        data: { labels: imp.map((r) => r.feature), datasets: [{ label: "Drop in PR AUC when shuffled", data: imp.map((r) => r.importance), backgroundColor: css("--accent"), borderRadius: 3 }] },
        options: { indexAxis: "y", scales: { x: gridScale(), y: { grid: { display: false } } } },
    });
}

function renderSegments(s) {
    const names = [...new Set(s.summary.map((r) => r.segment))];
    const palette = ["#0f766e", "#b45309", "#6d5bd0", "#b42318", "#2f7d4f", "#0369a1"];
    $("n-seg").textContent = `${s.k} groups found by clustering on activity and return behaviour (silhouette ${s.silhouette}). Labels are assigned from each group's profile.`;
    draw("segmentChart", {
        type: "scatter",
        data: { datasets: names.map((n, i) => ({
            label: n, backgroundColor: palette[i % palette.length] + "99", pointRadius: 3,
            data: s.points.filter((p) => p.segment === n).map((p) => ({ x: p.pc1, y: p.pc2 })),
        })) },
        options: {
            plugins: { legend: { display: true, position: "bottom" } },
            scales: { x: { grid: { color: css("--chart-grid") }, title: { display: true, text: "Component 1" } },
                      y: { grid: { color: css("--chart-grid") }, title: { display: true, text: "Component 2" } } },
        },
    });
    const body = $("segTable");
    body.replaceChildren();
    s.summary.forEach((r) => addRow(body, [r.segment, nf.format(r.customers), r.median_invoices, pct1(r.return_line_rate), pct1(r.share_of_returned_value)], [1, 2, 3, 4]));
}

function renderAnomalies(a) {
    $("n-anom").textContent = `${nf.format(a.flagged)} of ${nf.format(a.invoices)} invoices stand out from similar invoices (Isolation Forest). Largest shown.`;
    const body = $("anomTable");
    body.replaceChildren();
    a.rows.slice(0, 10).forEach((r) => addRow(body, [r.InvoiceNo, r.Type, nf.format(r.units), money.format(r.value), r.Reason], [2, 3]));
    if (!a.rows.length) addRow(body, ["No unusual invoices found."]);
}

function renderCleaning(c) {
    facts($("cleaning"), [
        ["Rows in raw file", nf.format(c.raw_rows)],
        ["Exact duplicates removed", nf.format(c.duplicates_removed)],
        ["Rows with unreadable dates", nf.format(c.unparseable_dates)],
        ["Rows without a customer ID", nf.format(c.missing_customer)],
        ["Non-product rows (postage, fees, adjustments)", nf.format(c.non_product_rows)],
        ["Zero or negative price rows", nf.format(c.zero_or_negative_price)],
        ["Negative quantity without a cancellation invoice", nf.format(c.negative_not_cancelled)],
    ]);
}

/* ---------- Products Table (Merchandising View) ---------- */
async function loadProducts(q = "") {
    try {
        const data = await getJSON(withDataset(`/api/products?q=${encodeURIComponent(q)}&per_page=10`));
        const tbody = $("productTableBody");
        if (!tbody) return;
        tbody.replaceChildren();
        // Feature 4: Update product CSV download link with current query
        const pLink = $("productExportLink");
        if (pLink) pLink.href = withDataset(`/api/products.csv?q=${encodeURIComponent(q)}`);
        if (!data.rows.length) {
            const tr = tbody.insertRow();
            const td = tr.insertCell();
            td.colSpan = 6;
            td.textContent = "No products found.";
            td.style.textAlign = "center";
            return;
        }
        // Find max return_rate for insight threshold (Feature 3)
        const maxRate = data.rows.reduce((m, r) => Math.max(m, r.return_rate), 0);
        data.rows.forEach((r) => {
            const tr = tbody.insertRow();
            const tdDesc = tr.insertCell();
            tdDesc.textContent = r.Description;
            const tdTot = tr.insertCell();
            tdTot.textContent = nf.format(r.total_records);
            tdTot.className = "num";
            const tdQty = tr.insertCell();
            tdQty.textContent = nf.format(r.total_quantity);
            tdQty.className = "num";
            const tdNeg = tr.insertCell();
            tdNeg.textContent = nf.format(r.negative_records);
            tdNeg.className = "num neg";
            const tdRate = tr.insertCell();
            tdRate.textContent = pct1(r.return_rate);
            tdRate.className = "num";
            // Feature 3: Insight badge
            const tdInsight = tr.insertCell();
            if (r.return_rate >= 0.4) {
                const badge = document.createElement("span");
                badge.className = "insight-badge insight-high";
                badge.textContent = "⚠ High return rate";
                tdInsight.appendChild(badge);
            } else if (r.return_rate >= 0.2) {
                const badge = document.createElement("span");
                badge.className = "insight-badge insight-mid";
                badge.textContent = "↑ Elevated";
                tdInsight.appendChild(badge);
            } else {
                tdInsight.textContent = "–";
                tdInsight.style.color = "var(--muted)";
            }
        });
    } catch (err) {
        console.error("Failed loading products", err);
    }
}

/* ---------- Predictor ---------- */
function buildGauge(probability, risk) {
    const wrap = document.createElement("div");
    wrap.className = "risk-gauge-wrap";
    const r = 58;
    const circ = Math.PI * r; // semicircle arc length
    const offset = circ * (1 - Math.max(0, Math.min(1, probability)));
    wrap.innerHTML = `
        <svg class="risk-gauge" viewBox="0 0 140 82" aria-hidden="true">
            <path class="risk-gauge-bg" d="M 12 72 A 58 58 0 0 1 128 72"></path>
            <path class="risk-gauge-arc risk-${risk}" d="M 12 72 A 58 58 0 0 1 128 72"
                  stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${circ.toFixed(1)}"></path>
        </svg>`;
    requestAnimationFrame(() => {
        const arc = wrap.querySelector(".risk-gauge-arc");
        if (arc) arc.style.strokeDashoffset = offset.toFixed(1);
    });
    return wrap;
}

function renderResult(r) {
    const box = $("result");
    box.replaceChildren();
    const gauge = buildGauge(r.probability, r.risk);
    const pct = document.createElement("div");
    pct.className = `pct risk-${r.risk}`;
    pct.textContent = (r.probability * 100).toFixed(1) + "%";
    const verdict = document.createElement("div");
    verdict.className = `verdict risk-${r.risk}`;
    verdict.textContent = `${r.risk} risk: ${r.flagged ? "likely a cancellation" : "probably not a cancellation"}`;
    const bar = document.createElement("div");
    bar.className = `bar risk-${r.risk}`;
    const fill = document.createElement("i");
    fill.style.width = Math.max(2, r.probability * 100) + "%";
    const mark = document.createElement("b");
    mark.style.left = r.threshold * 100 + "%";
    mark.title = "Decision threshold";
    bar.append(fill, mark);
    const hint = document.createElement("p");
    hint.className = "note";
    hint.textContent = `The black marker is the decision threshold (${(r.threshold * 100).toFixed(0)}%).`;
    box.append(gauge, pct, verdict, bar, hint);
    loadRecentPredictions();
}

function setupPredictor(countries) {
    const form = $("predictForm");
    fillSelect(form.month, MONTHS.map((m, i) => [i + 1, m]));
    fillSelect(form.weekday, DAYS.map((d, i) => [i, d]));
    fillSelect(form.country, countries.map((c) => [c, c]));
    form.country.value = countries.includes("United Kingdom") ? "United Kingdom" : countries[0];
    form.month.value = 6;

    form.addEventListener("submit", async (e) => {
        e.preventDefault();
        form.querySelectorAll(".field-error").forEach((n) => n.remove());
        form.querySelectorAll(".invalid").forEach((n) => n.classList.remove("invalid"));
        const btn = form.querySelector("button");
        btn.disabled = true;
        try {
            const payload = Object.fromEntries(new FormData(form));
            // Cast numeric fields
            payload.line_count = Number(payload.line_count);
            payload.unique_products = Number(payload.unique_products);
            payload.total_abs_quantity = Number(payload.total_abs_quantity);
            payload.average_unit_price = Number(payload.average_unit_price);
            payload.month = Number(payload.month);
            payload.weekday = Number(payload.weekday);
            payload.hour = Number(payload.hour);

            renderResult(await getJSON("/predict", {
                method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
            }));
        } catch (err) {
            Object.entries(err.body?.errors || {}).forEach(([name, msg]) => {
                const field = form.elements[name];
                if (field) {
                    field.classList.add("invalid");
                    const span = document.createElement("span");
                    span.className = "field-error";
                    span.textContent = msg;
                    field.parentElement.append(span);
                }
            });
            if (!err.body?.errors) showError(err.message);
        } finally {
            btn.disabled = false;
        }
    });
}

/* ---------- Records table ---------- */
const state = { page: 1, sort: "InvoiceDate", dir: "desc" };

function queryString(extra = {}) {
    const params = new URLSearchParams({ q: $("search").value, country: $("countryFilter").value, reason: $("reasonFilter").value, month: $("monthFilter").value, ...extra });
    return params.toString();
}

async function loadRecords() {
    renderActiveFilters();
    try {
        const data = await getJSON(withDataset(`/api/records?${queryString({ page: state.page, sort: state.sort, dir: state.dir })}`));
        state.page = data.page;
        const tbody = $("records");
        tbody.replaceChildren();
        if (!data.rows.length) {
            const tr = tbody.insertRow();
            tr.className = "empty-row";
            const td = tr.insertCell();
            td.colSpan = 7;
            td.textContent = "No records match these filters. Clear the search or choose All countries.";
        }
        data.rows.forEach((r) => {
            const tr = tbody.insertRow();
            [r.InvoiceNo, r.InvoiceDate, r.Description, r.Quantity, Number(r.UnitPrice).toFixed(2), r.Country, r.Reason].forEach((v, i) => {
                const td = tr.insertCell();
                if (i === 0 && r.CustomerID) {
                    const span = document.createElement("span");
                    span.textContent = v;
                    td.appendChild(span);
                } else {
                    td.textContent = v;
                }
                if (i === 3 || i === 4) td.className = "num" + (i === 3 && r.Quantity < 0 ? " neg" : "");
            });
            // Feature 2: Cancellation risk badge + inline mini probability bar
            const tdRisk = tr.insertCell();
            const risk = r.cancel_risk || "–";
            tdRisk.className = "num";
            if (risk !== "–") {
                const wrap = document.createElement("span");
                wrap.className = "risk-cell";
                const probPct = r.cancel_prob !== undefined ? Math.round(r.cancel_prob * 100) : 0;
                const mini = document.createElement("span");
                mini.className = `risk-mini-bar risk-${risk}`;
                mini.innerHTML = `<i style="width:${Math.max(4, probPct)}%"></i>`;
                const badge = document.createElement("span");
                badge.className = `risk-badge risk-badge-${risk}`;
                badge.textContent = `${risk} (${r.cancel_prob !== undefined ? probPct + "%" : "–"})`;
                wrap.append(mini, badge);
                tdRisk.appendChild(wrap);
            } else {
                tdRisk.textContent = "–";
            }
            // Review status dropdown (MySQL CRUD Update)
            const tdReview = tr.insertCell();
            const selRev = document.createElement("select");
            selRev.className = "review-select";
            selRev.setAttribute("aria-label", `Review status for ${r.InvoiceNo}`);
            ["Pending", "Verified", "Dismissed"].forEach((st) => selRev.append(new Option(st, st)));
            selRev.value = r.review_status || "Pending";
            if (!getRolePerms().canReview) {
                selRev.disabled = true;
                selRev.title = "Sign in as Finance or Admin to update review status";
            }
            selRev.addEventListener("change", async () => {
                try {
                    await getJSON("/api/records/review", {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            dataset_id: activeDatasetId,
                            invoice_no: String(r.InvoiceNo),
                            stock_code: String(r.StockCode || ""),
                            status: selRev.value,
                        }),
                    });
                    showToast(`Updated ${r.InvoiceNo} → ${selRev.value}`, "ok");
                } catch (err) {
                    showToast(err.message, "warn");
                    if (err.message.toLowerCase().includes("authentication")) $("authOpenBtn")?.click();
                }
            });
            tdReview.appendChild(selRev);
        });
        $("pageInfo").textContent = `${nf.format(data.total)} records · page ${data.page} of ${data.pages}`;
        $("prev").disabled = data.page <= 1;
        $("next").disabled = data.page >= data.pages;
        $("exportLink").href = withDataset(`/api/records.csv?${queryString({ sort: state.sort, dir: state.dir })}`);
    } catch (err) {
        showError(err.message);
    }
}

function resetAndLoad() { state.page = 1; loadRecords(); }

function renderActiveFilters() {
    const bar = $("activeFilters");
    if (!bar) return;
    bar.replaceChildren();
    const chips = [];
    const q = $("search")?.value?.trim();
    const country = $("countryFilter")?.value;
    const reason = $("reasonFilter")?.value;
    const month = $("monthFilter")?.value;

    if (q) chips.push({ label: `Search: "${q}"`, clear: () => { $("search").value = ""; } });
    if (country) chips.push({ label: `Country: ${country}`, clear: () => { $("countryFilter").value = ""; } });
    if (reason) chips.push({ label: `Reason: ${reason}`, clear: () => { $("reasonFilter").value = ""; } });
    if (month && month !== "0") chips.push({ label: `Month: ${MONTHS[Number(month) - 1]}`, clear: () => { $("monthFilter").value = "0"; } });

    if (!chips.length) {
        bar.hidden = true;
        return;
    }
    chips.forEach((c) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "filter-chip";
        btn.textContent = `${c.label} ×`;
        btn.addEventListener("click", () => { c.clear(); resetAndLoad(); });
        bar.appendChild(btn);
    });
    const clearAll = document.createElement("button");
    clearAll.type = "button";
    clearAll.className = "filter-clear-btn";
    clearAll.textContent = "Clear all";
    clearAll.addEventListener("click", () => {
        chips.forEach((c) => c.clear());
        resetAndLoad();
    });
    bar.appendChild(clearAll);
    bar.hidden = false;
}

function setupTable(countries) {
    countries.forEach((c) => $("countryFilter").append(new Option(c, c)));
    let timer;
    $("search").addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(resetAndLoad, 250); });
    $("countryFilter").addEventListener("change", resetAndLoad);
    $("reasonFilter").addEventListener("change", resetAndLoad);
    // Feature 1: Month filter
    const mf = $("monthFilter");
    if (mf) mf.addEventListener("change", resetAndLoad);
    $("prev").addEventListener("click", () => { state.page--; loadRecords(); });
    $("next").addEventListener("click", () => { state.page++; loadRecords(); });
    document.querySelectorAll("th[data-sort]").forEach((th) => th.addEventListener("click", () => {
        const key = th.dataset.sort;
        state.dir = state.sort === key && state.dir === "desc" ? "asc" : "desc";
        state.sort = key;
        document.querySelectorAll("th[data-sort]").forEach((h) => h.removeAttribute("aria-sort"));
        th.setAttribute("aria-sort", state.dir === "asc" ? "ascending" : "descending");
        resetAndLoad();
    }));
    const defaultSortTh = document.querySelector('th[data-sort="InvoiceDate"]');
    if (defaultSortTh) defaultSortTh.setAttribute("aria-sort", "descending");

    const pSearch = $("productSearch");
    if (pSearch) {
        let pTimer;
        pSearch.addEventListener("input", () => {
            clearTimeout(pTimer);
            pTimer = setTimeout(() => loadProducts(pSearch.value), 250);
        });
    }
}

/* ---------- Feature 5: Model Comparison ---------- */
function renderModelComparison(mc) {
    const whyEl = $("mc-why");
    if (whyEl) whyEl.textContent = mc.why || "";

    const tbody = $("modelCompTable");
    if (tbody) {
        tbody.replaceChildren();
        (mc.models || []).forEach((r) => {
            const tr = tbody.insertRow();
            const tdName = tr.insertCell();
            tdName.textContent = r.model;
            if (r.selected) { tdName.style.fontWeight = "600"; }
            const tdScore = tr.insertCell();
            tdScore.textContent = r.cv_pr_auc.toFixed(4);
            tdScore.className = "num";
            const tdSel = tr.insertCell();
            tdSel.textContent = r.selected ? "✓ Selected" : "";
            tdSel.style.color = r.selected ? "var(--ok)" : "var(--muted)";
            tdSel.style.fontWeight = r.selected ? "600" : "400";
        });
    }

    const names = (mc.models || []).map((r) => r.model);
    const scores = (mc.models || []).map((r) => r.cv_pr_auc);
    const bgColors = (mc.models || []).map((r) => r.selected ? css("--accent") : css("--accent") + "66");
    if ($("modelCompChart")) {
        draw("modelCompChart", {
            type: "bar",
            data: { labels: names, datasets: [{ label: "CV PR AUC", data: scores, backgroundColor: bgColors, borderRadius: 4 }] },
            options: {
                scales: { y: gridScale({ min: 0, max: 1 }), x: { grid: { display: false } } },
                plugins: { legend: { display: false }, tooltip: { callbacks: { label: (item) => `PR AUC: ${item.raw.toFixed(4)}` } } },
            },
        });
    }
}

/* ---------- Dataset Switcher ---------- */
function setupDatasetSwitcher() {
    const sel = $("datasetSelector");
    if (!sel) return;
    getJSON("/api/datasets").then((data) => {
        const datasets = data.datasets || [];
        sel.replaceChildren();
        datasets.forEach((ds) => {
            const opt = new Option(ds.label || ds.id, ds.id);
            sel.appendChild(opt);
        });
        sel.value = activeDatasetId;
    }).catch(() => {});

    sel.addEventListener("change", async () => {
        activeDatasetId = sel.value;
        updateDatasetCrudButtons();
        document.body.classList.add("is-loading");
        try {
            const [summary, chartData, segs, anoms, insights] = await Promise.all([
                getJSON(withDataset("/api/summary")),
                getJSON(withDataset("/api/charts")),
                getJSON(withDataset("/api/segments")),
                getJSON(withDataset("/api/anomalies")),
                getJSON(withDataset("/api/insights")),
            ]);
            renderSummary(summary);
            renderInsightsStrip(insights);
            renderCharts(chartData);
            renderSegments(segs);
            renderAnomalies(anoms);
            showToast(`Loaded dataset: ${sel.options[sel.selectedIndex]?.text || activeDatasetId}`, "ok");
        } catch (err) {
            showError("Dataset switch failed: " + err.message);
        } finally {
            document.body.classList.remove("is-loading");
        }
        loadRecords();
        loadProducts();
    });
}

/* ---------- Theme Toggle ---------- */
function setupThemeToggle() {
    const btn = $("themeToggle");
    if (!btn) return;
    const html = document.documentElement;
    const saved = localStorage.getItem("theme");
    if (saved) html.dataset.theme = saved;
    btn.textContent = (html.dataset.theme === "light") ? "🌙" : "☀️";

    btn.addEventListener("click", () => {
        const isDark = html.dataset.theme !== "light";
        html.dataset.theme = isDark ? "light" : "dark";
        localStorage.setItem("theme", html.dataset.theme);
        btn.textContent = isDark ? "🌙" : "☀️";
        setTimeout(() => {
            Chart.defaults.color = css("--muted");
            Object.values(charts).forEach((c) => { if (c && typeof c.update === "function") c.update(); });
        }, 50);
    });
}

/* ---------- Dual Predictor Tabs ---------- */
function setupDualPredictor(countries) {
    const tabInvoice = $("tabInvoicePred");
    const tabLine = $("tabLinePred");
    const wrapInvoice = $("invoicePredWrap");
    const wrapLine = $("linePredWrap");

    if (tabInvoice && tabLine && wrapInvoice && wrapLine) {
        tabInvoice.addEventListener("click", () => {
            tabInvoice.classList.add("active"); tabLine.classList.remove("active");
            wrapInvoice.hidden = false; wrapLine.hidden = true;
        });
        tabLine.addEventListener("click", () => {
            tabLine.classList.add("active"); tabInvoice.classList.remove("active");
            wrapLine.hidden = false; wrapInvoice.hidden = true;
        });
    }

    const lineForm = $("linePredictForm");
    if (lineForm) {
        const lineCountrySel = lineForm.elements["country"];
        if (lineCountrySel && countries && countries.length) {
            fillSelect(lineCountrySel, countries.map((c) => [c, c]));
            lineCountrySel.value = countries.includes("United Kingdom") ? "United Kingdom" : countries[0];
        }
        const weekdaySel = lineForm.elements["weekday"];
        if (weekdaySel) fillSelect(weekdaySel, DAYS.map((d, i) => [i, d]));

        lineForm.addEventListener("submit", async (e) => {
            e.preventDefault();
            lineForm.querySelectorAll(".field-error").forEach((n) => n.remove());
            lineForm.querySelectorAll(".invalid").forEach((n) => n.classList.remove("invalid"));
            const btn = lineForm.querySelector("button[type='submit']");
            if (btn) btn.disabled = true;
            try {
                const raw = Object.fromEntries(new FormData(lineForm));
                const payload = {
                    stock_code: String(raw.stock_code || "").trim(),
                    quantity: Number(raw.quantity),
                    unit_price: Number(raw.unit_price),
                    basket_size: Number(raw.basket_size),
                    hour: Number(raw.hour),
                    weekday: Number(raw.weekday),
                    country: raw.country,
                    customer_id: raw.customer_id ? Number(raw.customer_id) : null,
                };

                const r = await getJSON("/predict/return-risk", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(payload),
                });
                const p = r.probability_returned_within_60_days ?? 0;
                const thresh = r.threshold ?? 0.5;
                const riskLabel = r.flagged ? "High" : (p >= thresh * 0.6 ? "Medium" : "Low");
                const resBox = $("result");
                if (resBox) {
                    resBox.replaceChildren();
                    const gauge = buildGauge(p, riskLabel);
                    const pct = document.createElement("div");
                    pct.className = `pct risk-${riskLabel}`;
                    pct.textContent = `${(p * 100).toFixed(1)}%`;
                    const verdict = document.createElement("div");
                    verdict.className = `verdict risk-${riskLabel}`;
                    verdict.textContent = `${riskLabel} risk: ${r.flagged ? "likely returned within 60 days" : "low 60-day return likelihood"}`;
                    const bar = document.createElement("div");
                    bar.className = `bar risk-${riskLabel}`;
                    const fill = document.createElement("i");
                    fill.style.width = Math.max(2, p * 100) + "%";
                    const mark = document.createElement("b");
                    mark.style.left = (thresh * 100) + "%";
                    mark.title = "Decision threshold";
                    bar.append(fill, mark);
                    const hint = document.createElement("p");
                    hint.className = "note";
                    hint.textContent = `Threshold: ${(thresh * 100).toFixed(1)}% · Product history: ${r.known_product ? "known" : "new"} · Customer history: ${r.known_customer ? "known" : "new"}.`;
                    resBox.append(gauge, pct, verdict, bar, hint);
                    loadRecentPredictions();
                }
            } catch (err) {
                const resBox = $("result");
                if (resBox) { resBox.textContent = "Prediction failed: " + err.message; }
            } finally {
                if (btn) btn.disabled = false;
            }
        });
    }
}

/* ---------- Live MySQL Status, ML Presets & Recent Predictions ---------- */
async function loadDbStatus() {
    const pill = $("dbStatusPill");
    if (!pill) return;
    try {
        const s = await getJSON("/api/db/status");
        if (s.connected) {
            const inv = s.tables?.invoices ? ` · ${nf.format(s.tables.invoices)} invoices` : "";
            pill.innerHTML = `<i class="dot"></i> ${(s.dialect || "DB").toUpperCase()} Live${inv}`;
        }
    } catch {
        // keep default API Live label
    }
}

async function loadRecentPredictions() {
    const tbody = $("recentPredictionsBody");
    if (!tbody) return;
    try {
        const data = await getJSON("/api/predictions/recent?limit=5");
        const rows = data.predictions || [];
        if (!rows.length) return;
        tbody.replaceChildren();
        rows.forEach((r) => {
            const tr = tbody.insertRow();
            tr.insertCell().textContent = r.created_at || "–";
            tr.insertCell().textContent = r.model_type === "line_return_60d" ? "60-Day Line Return" : "Invoice Risk";
            const tdProb = tr.insertCell();
            tdProb.textContent = `${(Number(r.probability) * 100).toFixed(1)}%`;
            tdProb.className = "num";
            const tdRisk = tr.insertCell();
            tdRisk.innerHTML = `<span class="risk-badge risk-badge-${r.risk_level}">${r.risk_level}</span>`;
            tr.insertCell().textContent = r.flagged ? "Yes" : "No";
            const tdAct = tr.insertCell();
            tdAct.className = "num";
            if (getRolePerms().canDeleteLogs) {
                const delBtn = document.createElement("button");
                delBtn.type = "button";
                delBtn.className = "mini-del-btn";
                delBtn.textContent = "Delete";
                delBtn.addEventListener("click", async () => {
                    try {
                        await getJSON(`/api/predictions/${r.id}`, { method: "DELETE" });
                        showToast("Prediction log deleted", "ok");
                        loadRecentPredictions();
                    } catch (err) {
                        showToast(err.message, "warn");
                        if (err.message.toLowerCase().includes("authentication")) $("authOpenBtn")?.click();
                    }
                });
                tdAct.appendChild(delBtn);
            } else {
                tdAct.textContent = "–";
            }
        });
    } catch {
        // non-fatal
    }
}

function setupPresets() {
    const bar = $("presetBar");
    const form = $("predictForm");
    if (!bar || !form) return;
    const presets = {
        normal: { line_count: 8, unique_products: 8, total_abs_quantity: 48, average_unit_price: 2.95, month: 6, weekday: 2, hour: 12, country: "United Kingdom" },
        bulk: { line_count: 2, unique_products: 1, total_abs_quantity: 1200, average_unit_price: 1.85, month: 11, weekday: 4, hour: 19, country: "United Kingdom" },
        intl: { line_count: 14, unique_products: 12, total_abs_quantity: 160, average_unit_price: 18.5, month: 12, weekday: 1, hour: 9, country: "France" },
    };
    bar.querySelectorAll(".preset-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            const p = presets[btn.dataset.preset];
            if (!p) return;
            Object.entries(p).forEach(([k, v]) => {
                if (form.elements[k]) form.elements[k].value = v;
            });
            form.requestSubmit();
        });
    });
}

function updateDatasetCrudButtons() {
    const isCustom = activeDatasetId && activeDatasetId !== "default";
    const perms = getRolePerms();
    if ($("renameDatasetBtn")) $("renameDatasetBtn").hidden = !(isCustom && perms.canRename);
    if ($("deleteDatasetBtn")) $("deleteDatasetBtn").hidden = !(isCustom && perms.canDeleteDs);
}

async function loadAdminUsers() {
    const tbody = $("adminUsersBody");
    if (!tbody || !getRolePerms().canAdmin) return;
    try {
        const data = await getJSON("/api/admin/users");
        const users = data.users || [];
        tbody.replaceChildren();
        users.forEach((u) => {
            const tr = tbody.insertRow();
            tr.insertCell().textContent = u.id;
            tr.insertCell().textContent = u.username;
            tr.insertCell().textContent = u.email;
            const tdRole = tr.insertCell();
            const sel = document.createElement("select");
            sel.className = "review-select";
            ["Admin", "Finance", "Merchandising", "Viewer"].forEach((r) => sel.append(new Option(r, r)));
            sel.value = u.role;
            sel.addEventListener("change", async () => {
                try {
                    await getJSON(`/api/admin/users/${u.id}/role`, {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ role: sel.value }),
                    });
                    showToast(`Updated ${u.username} → ${sel.value}`, "ok");
                } catch (err) {
                    showToast(err.message, "warn");
                }
            });
            tdRole.appendChild(sel);
            tr.insertCell().textContent = u.created_at || "–";
        });
    } catch {
        // non-admin or error
    }
}

function applyRolePermissions() {
    const perms = getRolePerms();
    if ($("roleBanner")) $("roleBanner").textContent = perms.banner;

    // Show/hide sidebar nav tabs based on allowed views
    VIEWS.forEach((v) => {
        const tab = document.querySelector(`.nav-tab[href="#${v}"]`);
        if (tab) tab.hidden = !perms.views.includes(v);
    });

    // Redirect if current hash is not permitted for this stakeholder role
    const currentHash = (window.location.hash || "#overview").replace("#", "").toLowerCase();
    if (!perms.views.includes(currentHash)) {
        window.location.hash = "#overview";
        updateView();
    }

    updateDatasetCrudButtons();
    // Re-render role-dependent controls in tables
    if ($("records")?.children.length) loadRecords();
    if ($("recentPredictionsBody")?.children.length) loadRecentPredictions();
    if (perms.canAdmin) loadAdminUsers();
}

function renderAuthUser(user) {
    currentUser = user;
    const openBtn = $("authOpenBtn");
    const badgeWrap = $("userBadgeWrap");
    const badge = $("userRoleBadge");
    if (user) {
        if (openBtn) openBtn.hidden = true;
        if (badgeWrap) badgeWrap.hidden = false;
        if (badge) badge.textContent = `${user.username} (${user.role})`;
    } else {
        if (openBtn) openBtn.hidden = false;
        if (badgeWrap) badgeWrap.hidden = true;
    }
    applyRolePermissions();
}

async function setupAuthAndCrud() {
    try {
        const me = await getJSON("/api/auth/me");
        renderAuthUser(me.user || null);
    } catch {
        renderAuthUser(null);
    }

    const modal = $("authModal");
    const backdrop = $("authBackdrop");
    const errBox = $("authError");
    const openModal = () => { if (modal) modal.hidden = false; if (backdrop) backdrop.hidden = false; if (errBox) errBox.hidden = true; };
    const closeModal = () => { if (modal) modal.hidden = true; if (backdrop) backdrop.hidden = true; };

    $("authOpenBtn")?.addEventListener("click", openModal);
    $("authCloseBtn")?.addEventListener("click", closeModal);
    backdrop?.addEventListener("click", closeModal);

    $("tabSignIn")?.addEventListener("click", () => {
        $("tabSignIn").classList.add("active"); $("tabRegister").classList.remove("active");
        $("loginForm").hidden = false; $("registerForm").hidden = true;
    });
    $("tabRegister")?.addEventListener("click", () => {
        $("tabRegister").classList.add("active"); $("tabSignIn").classList.remove("active");
        $("registerForm").hidden = false; $("loginForm").hidden = true;
    });

    $("loginForm")?.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (errBox) errBox.hidden = true;
        try {
            const payload = Object.fromEntries(new FormData(e.target));
            const res = await getJSON("/api/auth/login", {
                method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
            });
            renderAuthUser(res.user);
            closeModal();
            showToast(`Signed in as ${res.user.username} (${res.user.role})`, "ok");
        } catch (err) {
            if (errBox) { errBox.textContent = err.message; errBox.hidden = false; }
        }
    });

    $("registerForm")?.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (errBox) errBox.hidden = true;
        try {
            const payload = Object.fromEntries(new FormData(e.target));
            const res = await getJSON("/api/auth/register", {
                method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
            });
            renderAuthUser(res.user);
            closeModal();
            showToast(`Account created: ${res.user.username} (${res.user.role})`, "ok");
        } catch (err) {
            if (errBox) { errBox.textContent = err.message; errBox.hidden = false; }
        }
    });

    document.querySelectorAll(".demo-login-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
            try {
                const res = await getJSON("/api/auth/login", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ username: btn.dataset.user, password: btn.dataset.pass }),
                });
                renderAuthUser(res.user);
                closeModal();
                showToast(`Demo login: ${res.user.username} (${res.user.role})`, "ok");
            } catch (err) {
                if (errBox) { errBox.textContent = err.message; errBox.hidden = false; }
            }
        });
    });

    $("logoutBtn")?.addEventListener("click", async () => {
        await getJSON("/api/auth/logout", { method: "POST" }).catch(() => {});
        renderAuthUser(null);
        showToast("Signed out", "info");
    });

    $("renameDatasetBtn")?.addEventListener("click", async () => {
        if (!activeDatasetId || activeDatasetId === "default") return;
        const sel = $("datasetSelector");
        const curLabel = sel?.options[sel.selectedIndex]?.text || activeDatasetId;
        const nextLabel = window.prompt("Enter new dataset label:", curLabel);
        if (!nextLabel || nextLabel.trim() === curLabel) return;
        try {
            const res = await getJSON(`/api/datasets/${encodeURIComponent(activeDatasetId)}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ label: nextLabel.trim() }),
            });
            if (sel && sel.options[sel.selectedIndex]) sel.options[sel.selectedIndex].text = res.label;
            showToast(`Renamed dataset to "${res.label}"`, "ok");
        } catch (err) {
            showToast(err.message, "warn");
            if (err.message.toLowerCase().includes("authentication")) openModal();
        }
    });

    $("deleteDatasetBtn")?.addEventListener("click", async () => {
        if (!activeDatasetId || activeDatasetId === "default") return;
        if (!window.confirm("Delete this uploaded dataset from MySQL and disk?")) return;
        try {
            await getJSON(`/api/datasets/${encodeURIComponent(activeDatasetId)}`, { method: "DELETE" });
            const sel = $("datasetSelector");
            const opt = sel?.querySelector(`option[value="${activeDatasetId}"]`);
            if (opt) opt.remove();
            activeDatasetId = "default";
            if (sel) {
                sel.value = "default";
                sel.dispatchEvent(new Event("change"));
            }
            showToast("Uploaded dataset deleted", "ok");
        } catch (err) {
            showToast(err.message, "warn");
            if (err.message.toLowerCase().includes("authentication")) openModal();
        }
    });
}

/* ---------- Start ---------- */
async function init() {
    $("noUK").addEventListener("change", drawCountries);
    $("sidebarToggle")?.addEventListener("click", () => $("appSidebar")?.classList.toggle("open"));
    setupCustomerDrawer();
    setupThemeToggle();
    setupDatasetSwitcher();
    setupAuthAndCrud();
    updateDatasetCrudButtons();
    setupPresets();
    loadDbStatus();
    loadRecentPredictions();
    try {
        const [summary, chartData, model, segs, anoms, modelComp, insights] = await Promise.all([
            getJSON("/api/summary"), getJSON("/api/charts"), getJSON("/api/model"),
            getJSON("/api/segments"), getJSON("/api/anomalies"), getJSON("/api/model-comparison"),
            getJSON("/api/insights")]);
        renderSummary(summary);
        renderInsightsStrip(insights);
        renderCharts(chartData);
        renderModel(model);
        renderLineModel(model.line_model);
        renderSegments(segs);
        renderAnomalies(anoms);
        renderCleaning(model.cleaning);
        renderModelComparison(modelComp);
        setupPredictor(model.countries);
        setupDualPredictor(model.countries);
        setupTable(model.countries);
        loadRecords();
        loadProducts();
        setupUploadAnalyzer();
        updateView();
    } catch (err) {
        showError(`Could not load the dashboard: ${err.message}`);
    }
}

function renderInsightsStrip(ins) {
    const strip = $("insightsStrip");
    if (!strip || !ins || !Array.isArray(ins.insights) || !ins.insights.length) return;
    strip.replaceChildren();
    ins.insights.forEach((text) => {
        const div = document.createElement("div");
        div.className = "insight-chip";
        div.textContent = text;
        strip.appendChild(div);
    });
    strip.hidden = false;
}

/* ---------- Feature 6: Seller / Business Dataset Upload & Report ---------- */
function setupUploadAnalyzer() {
    const dropZone = $("dropZone");
    const fileInput = $("uploadFileInput");
    const analyzeBtn = $("analyzeBtn");
    const statusEl = $("uploadStatus");
    const fileNameEl = $("uploadFileName");
    if (!dropZone || !fileInput || !analyzeBtn) return;

    let selectedFile = null;

    function pickFile(file) {
        if (!file) return;
        selectedFile = file;
        fileNameEl.textContent = `Selected: ${file.name} (${(file.size / 1024).toFixed(1)} KB)`;
        analyzeBtn.disabled = false;
        statusEl.textContent = "";
    }

    dropZone.addEventListener("click", () => fileInput.click());
    dropZone.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInput.click(); }
    });
    fileInput.addEventListener("change", () => {
        if (fileInput.files && fileInput.files[0]) pickFile(fileInput.files[0]);
    });
    dropZone.addEventListener("dragover", (e) => {
        e.preventDefault();
        dropZone.classList.add("dragover");
    });
    dropZone.addEventListener("dragleave", () => dropZone.classList.remove("dragover"));
    dropZone.addEventListener("drop", (e) => {
        e.preventDefault();
        dropZone.classList.remove("dragover");
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
            pickFile(e.dataTransfer.files[0]);
        }
    });

    const sampleBtn = $("sampleCsvBtn");
    if (sampleBtn) {
        sampleBtn.addEventListener("click", async () => {
            sampleBtn.disabled = true;
            try {
                const res = await fetch("/api/sample-template.csv");
                if (!res.ok) throw new Error("Could not fetch sample template");
                const blob = await res.blob();
                const sampleFile = new File([blob], "sample_retail_transactions.csv", { type: "text/csv" });
                pickFile(sampleFile);
                analyzeBtn.click();
            } catch (err) {
                showToast(err.message, "warn");
            } finally {
                sampleBtn.disabled = false;
            }
        });
    }

    analyzeBtn.addEventListener("click", async () => {
        if (!selectedFile) return;
        analyzeBtn.disabled = true;
        statusEl.textContent = "";

        const overlay = $("analyzingOverlay");
        const fill = $("analyzeProgressFill");
        const pctEl = $("analyzeProgressPct");
        const stepLabel = $("analyzeStepLabel");
        const stepItems = Array.from(document.querySelectorAll("#analyzeStepsList li"));
        const stepMessages = [
            { pct: 18, text: "Parsing CSV/Excel & normalizing columns..." },
            { pct: 42, text: "Cleaning dates, quantities & flagging anomalies..." },
            { pct: 65, text: "Aggregating invoice-level features..." },
            { pct: 86, text: "Scoring cancellation risk with Random Forest..." },
            { pct: 96, text: "Compiling charts & downloadable reports..." },
        ];

        function setStep(idx) {
            const m = stepMessages[Math.min(idx, stepMessages.length - 1)];
            if (fill) fill.style.width = `${m.pct}%`;
            if (pctEl) pctEl.textContent = `${m.pct}%`;
            if (stepLabel) stepLabel.textContent = m.text;
            stepItems.forEach((li, i) => {
                li.classList.toggle("done", i < idx);
                li.classList.toggle("active", i === idx);
            });
        }

        if (overlay) overlay.hidden = false;
        let currentStep = 0;
        setStep(0);
        const stepTimer = setInterval(() => {
            if (currentStep < stepMessages.length - 1) {
                currentStep++;
                setStep(currentStep);
            }
        }, 260);

        const startedAt = Date.now();
        try {
            const fd = new FormData();
            fd.append("file", selectedFile);
            const res = await fetch("/api/analyze-upload", { method: "POST", body: fd });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(data.detail || data.error || `Upload failed (${res.status})`);
            }
            const elapsed = Date.now() - startedAt;
            if (elapsed < 1100) {
                await new Promise((r) => setTimeout(r, 1100 - elapsed));
            }
            clearInterval(stepTimer);
            stepItems.forEach((li) => { li.classList.remove("active"); li.classList.add("done"); });
            if (fill) fill.style.width = "100%";
            if (pctEl) pctEl.textContent = "100%";
            if (stepLabel) stepLabel.textContent = "Analysis complete!";
            await new Promise((r) => setTimeout(r, 250));

            renderUploadReport(data);
            statusEl.textContent = "Analysis complete! Download your reports below.";
            statusEl.style.color = "var(--ok)";
        } catch (err) {
            clearInterval(stepTimer);
            statusEl.textContent = err.message;
            statusEl.style.color = "var(--warn)";
        } finally {
            if (overlay) overlay.hidden = true;
            analyzeBtn.disabled = false;
        }
    });
}

function renderUploadReport(data) {
    const resWrap = $("uploadResults");
    resWrap.hidden = false;
    resWrap.style.display = "grid";

    const s = data.summary;
    $("uploadReportTitle").textContent = `Report: ${data.filename}`;
    $("uploadReportSub").textContent = `Report ID: ${data.report_id} · Decision threshold: ${(s.threshold * 100).toFixed(1)}%`;

    $("dlInvoicesCsv").href = data.download_urls.invoices_csv;
    $("dlFlaggedCsv").href = data.download_urls.flagged_csv;
    $("dlSummaryTxt").href = data.download_urls.summary_txt;

    $("u-rows").textContent = nf.format(s.total_rows);
    $("u-invoices").textContent = nf.format(s.total_invoices);
    $("u-highrisk").textContent = nf.format(s.high_risk_invoices);
    $("u-medrisk").textContent = `${nf.format(s.medium_risk_invoices)} medium risk`;
    $("u-flagged").textContent = nf.format(s.flagged_rows);
    $("u-value").textContent = money.format(s.return_value);
    $("u-net").textContent = `Net revenue: ${money.format(s.net_revenue)}`;

    const prods = data.top_products || [];
    barChart(
        "uploadProductChart",
        prods.map((p) => trunc(p.Description, 28)),
        prods.map((p) => p.negative_lines),
        "Negative/return lines",
        { horizontal: true, fullLabels: prods.map((p) => p.Description) },
    );

    const ctrs = data.countries || [];
    barChart(
        "uploadCountryChart",
        ctrs.map((c) => c.Country),
        ctrs.map((c) => c.negative_lines),
        "Negative/return lines",
    );

    const tbody = $("uploadInvoiceTable");
    tbody.replaceChildren();
    const rows = data.high_risk_invoices || [];
    if (!rows.length) {
        tbody.innerHTML = `<tr class="empty-row"><td colspan="9">No invoices found.</td></tr>`;
        return;
    }
    rows.forEach((r) => {
        const tr = tbody.insertRow();
        tr.insertCell().textContent = r.InvoiceNo;
        tr.insertCell().textContent = r.InvoiceDateStr;
        tr.insertCell().textContent = r.country;
        const tdLines = tr.insertCell(); tdLines.textContent = nf.format(r.line_count); tdLines.className = "num";
        const tdQty = tr.insertCell(); tdQty.textContent = nf.format(r.total_abs_quantity); tdQty.className = "num";
        const tdPrice = tr.insertCell(); tdPrice.textContent = `£${Number(r.average_unit_price).toFixed(2)}`; tdPrice.className = "num";
        const tdProb = tr.insertCell(); tdProb.textContent = `${(Number(r.cancel_probability) * 100).toFixed(1)}%`; tdProb.className = "num";
        const tdRisk = tr.insertCell();
        tdRisk.innerHTML = `<span class="risk-badge risk-badge-${r.risk_level}">${r.risk_level}</span>`;
        const tdVal = tr.insertCell(); tdVal.textContent = `£${Number(r.return_value).toFixed(2)}`; tdVal.className = "num";
    });

    // "Open Full Dashboard" button wires up dataset switcher
    const switchBtn = $("switchToUploadBtn");
    if (switchBtn) {
        switchBtn.onclick = () => {
            activeDatasetId = data.report_id;
            const sel = $("datasetSelector");
            if (sel) {
                if (!sel.querySelector(`option[value="${data.report_id}"]`)) {
                    sel.appendChild(new Option(`${data.filename} (uploaded)`, data.report_id));
                }
                sel.value = data.report_id;
                sel.dispatchEvent(new Event("change"));
            }
            window.location.hash = "#overview";
        };
    }
}
init();