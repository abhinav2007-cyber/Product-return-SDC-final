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
const TELESCOPE_SHORT_LABELS = {
    overview: "Overview",
    merchandising: "Products",
    customers: "Customers",
    finance: "Finance & Risk",
    method: "Predictor",
    upload: "Analyze Data",
    admin: "Admin",
};

function updateMetallicPill() {
    const nav = document.querySelector("#telescopeNav .telescope-items");
    const pill = nav?.querySelector(".metallic-pill-h");
    const activeTab = nav?.querySelector(".nav-tab.active");
    if (!nav || !pill || !activeTab || activeTab.hidden) {
        if (pill) pill.style.opacity = "0";
        return;
    }
    if (activeTab.classList.contains("nav-tab-cta")) {
        pill.style.opacity = "0";
        return;
    }
    pill.style.opacity = "1";
    pill.style.width = `${activeTab.offsetWidth}px`;
    pill.style.transform = `translateX(${activeTab.offsetLeft}px)`;
}

function setupTelescopeRail() {
    const rail = $("telescopeNav");
    const toggle = $("telescopeToggle");
    if (!rail || !toggle) return;

    const saved = localStorage.getItem("rg_rail_expanded");
    const startExpanded = saved === null ? true : saved === "1";
    rail.classList.toggle("expanded", startExpanded);
    toggle.setAttribute("aria-expanded", String(startExpanded));

    toggle.addEventListener("click", () => {
        const expanded = rail.classList.toggle("expanded");
        toggle.setAttribute("aria-expanded", String(expanded));
        localStorage.setItem("rg_rail_expanded", expanded ? "1" : "0");
        setTimeout(updateMetallicPill, 180);
    });

    rail.addEventListener("mousemove", (e) => {
        const rect = rail.getBoundingClientRect();
        rail.style.setProperty("--mx", `${e.clientX - rect.left}px`);
        rail.style.setProperty("--my", `${e.clientY - rect.top}px`);
    });

    window.addEventListener("resize", () => requestAnimationFrame(updateMetallicPill));
    requestAnimationFrame(updateMetallicPill);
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
    if ($("telescopeActiveLabel")) $("telescopeActiveLabel").textContent = TELESCOPE_SHORT_LABELS[active] || "Overview";
    requestAnimationFrame(updateMetallicPill);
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
    ticks: {
        callback: (v) => {
            if (typeof v !== "number") return v;
            if (Math.abs(v) >= 1000) return `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k`;
            return v;
        },
    },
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
            onHover: (e, elements) => {
                if (e.native && e.native.target) {
                    e.native.target.style.cursor = (onClick && elements.length > 0) ? "pointer" : "default";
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
    const wrap = $("noUKWrap");
    const chk = $("noUK");
    const lbl = $("noUKLabel");
    const topCountry = countryRows.length ? countryRows[0].Country : "";
    const totalNeg = countryRows.reduce((s, r) => s + (r.negative_records || 0), 0);
    const topShare = totalNeg > 0 && countryRows.length ? (countryRows[0].negative_records || 0) / totalNeg : 0;
    const showDominantToggle = countryRows.length >= 3 && topShare > 0.5 && topCountry;

    if (wrap) wrap.hidden = !showDominantToggle;
    if (lbl && topCountry) lbl.textContent = `Hide ${topCountry} to compare the rest`;
    if (!showDominantToggle && chk) chk.checked = false;

    const rows = (showDominantToggle && chk && chk.checked)
        ? countryRows.filter((r) => r.Country !== topCountry)
        : countryRows;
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

let productRows = [];
let productChartMode = "volume";
let productMinRate = 0;
let customerRows = [];
let customerChartMode = "volume";

function drawProductChart() {
    if (!productRows.length) return;
    const isRate = productChartMode === "rate";
    const sorted = isRate
        ? [...productRows].sort((a, b) => b.return_rate - a.return_rate)
        : productRows;
    const labels = sorted.map((r) => trunc(r.Description));
    const fullLabels = sorted.map((r) => r.Description);
    const values = sorted.map((r) => (isRate ? Number((r.return_rate * 100).toFixed(1)) : r.negative_records));
    const metricLabel = isRate ? "Return rate (%)" : "Returned lines";
    barChart("productChart", labels, values, metricLabel, {
        horizontal: true,
        fullLabels,
        onClick: (label) => {
            const idx = labels.indexOf(label);
            const full = idx >= 0 ? fullLabels[idx] : label;
            if ($("productSearch")) $("productSearch").value = full;
            loadProducts(full);
        },
    });
}

function renderProductKpis(p) {
    if (!p || !p.length) return;
    const top = p[0];
    const peak = p.reduce((best, r) => (r.return_rate > best.return_rate ? r : best), p[0]);
    const avgRate = p.reduce((acc, r) => acc + r.return_rate, 0) / p.length;
    const totalNeg = p.reduce((acc, r) => acc + r.negative_records, 0);

    if ($("p-top-count")) $("p-top-count").textContent = `${nf.format(top.negative_records)} lines`;
    if ($("p-top-name")) $("p-top-name").textContent = trunc(top.Description, 34);
    if ($("p-peak-rate")) $("p-peak-rate").textContent = pct1(peak.return_rate);
    if ($("p-peak-name")) $("p-peak-name").textContent = trunc(peak.Description, 34);
    if ($("p-avg-rate")) $("p-avg-rate").textContent = pct1(avgRate);
    if ($("p-total-neg")) $("p-total-neg").textContent = nf.format(totalNeg);
}

function drawCustomerChart() {
    if (!customerRows.length) return;
    const isRate = customerChartMode === "rate";
    const sorted = isRate
        ? [...customerRows].sort((a, b) => (b.return_rate || 0) - (a.return_rate || 0))
        : customerRows;
    const labels = sorted.map((r) => r.CustomerID);
    const values = sorted.map((r) => (isRate ? Number(((r.return_rate || 0) * 100).toFixed(1)) : r.negative_records));
    const metricLabel = isRate ? "Return rate (%)" : "Returned lines";
    barChart("customerChart", labels, values, metricLabel, {
        onClick: (cid) => {
            selectCustomer(cid);
        }
    });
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
                onHover: (e, elements) => {
                    if (e.native && e.native.target) {
                        e.native.target.style.cursor = elements.length > 0 ? "pointer" : "default";
                    }
                },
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

    productRows = d.products || [];
    renderProductKpis(productRows);
    if ($("n-products")) {
        $("n-products").textContent = productRows.length
            ? `${trunc(productRows[0].Description, 40)} leads with ${productRows[0].negative_records} returned lines (${(productRows[0].return_rate * 100).toFixed(1)}% of its orders).`
            : "";
    }
    drawProductChart();

    countryRows = d.countries;
    drawCountries();

    customerRows = d.customers || [];
    if (customerRows.length) {
        if ($("c-top-count")) $("c-top-count").textContent = `${nf.format(customerRows[0].negative_records)} lines`;
        if ($("c-top-id")) $("c-top-id").textContent = `Customer ${customerRows[0].CustomerID} (${pct1(customerRows[0].return_rate || 0)} rate)`;
    }
    if ($("n-customers")) {
        $("n-customers").textContent = customerRows.length
            ? `Customer ${customerRows[0].CustomerID} leads with ${customerRows[0].negative_records} returned lines.`
            : "";
    }
    drawCustomerChart();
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
        if ($("breakdownPct")) $("breakdownPct").textContent = `${(s.cancellation_rate * 100).toFixed(1)}%`;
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
    if ($("m-best-name")) $("m-best-name").textContent = m.name || "Random Forest";
    if ($("m-best-auc") && t?.pr_auc != null) $("m-best-auc").textContent = t.pr_auc.toFixed(3);
    if ($("m-threshold")) $("m-threshold").textContent = m.threshold != null ? `${(m.threshold * 100).toFixed(1)}%` : "73.3%";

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
    if ($("m-line-auc") && t?.pr_auc != null) $("m-line-auc").textContent = t.pr_auc.toFixed(3);
    if ($("m-line-lift") && t?.lift_top10 != null) $("m-line-lift").textContent = `${t.lift_top10}× lift in top 10% riskiest lines`;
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
    const palette = ["#2dd4bf", "#f59e0b", "#818cf8", "#f87171", "#34d399", "#38bdf8"];

    const totalCust = s.summary.reduce((acc, r) => acc + (r.customers || 0), 0);
    const topSeg = s.summary.reduce((best, r) => (r.share_of_returned_value > best.share_of_returned_value ? r : best), s.summary[0] || {});
    if ($("c-total-cust")) $("c-total-cust").textContent = nf.format(totalCust);
    if ($("c-risk-share") && topSeg.share_of_returned_value !== undefined) $("c-risk-share").textContent = pct1(topSeg.share_of_returned_value);
    if ($("c-risk-seg") && topSeg.segment) $("c-risk-seg").textContent = `${topSeg.segment} segment`;
    if ($("c-silhouette")) $("c-silhouette").textContent = Number(s.silhouette).toFixed(3);
    if ($("c-sil-label")) {
        const q = s.silhouette >= 0.5 ? "Strong separation" : (s.silhouette >= 0.3 ? "Moderate-good separation" : "Overlapping clusters");
        $("c-sil-label").textContent = `${s.k} clusters · ${q}`;
    }

    $("n-seg").textContent = `${s.k} behavioral groups clustered on order frequency & return activity (silhouette ${s.silhouette}).`;
    draw("segmentChart", {
        type: "scatter",
        data: { datasets: names.map((n, i) => ({
            label: n,
            backgroundColor: palette[i % palette.length] + "aa",
            borderColor: palette[i % palette.length],
            borderWidth: 1,
            pointRadius: 3.5,
            pointHoverRadius: 6,
            data: s.points.filter((p) => p.segment === n).map((p) => ({ x: p.pc1, y: p.pc2 })),
        })) },
        options: {
            plugins: { legend: { display: true, position: "bottom" } },
            scales: {
                x: { grid: { color: css("--chart-grid") }, title: { display: true, text: "Order Activity (Low → High)" } },
                y: { grid: { color: css("--chart-grid") }, title: { display: true, text: "Return Frequency (Low → High)" } },
            },
        },
    });
    const body = $("segTable");
    body.replaceChildren();
    s.summary.forEach((r, idx) => {
        const color = palette[names.indexOf(r.segment) % palette.length];
        const tr = body.insertRow();

        const tdSeg = tr.insertCell();
        const segBadge = document.createElement("span");
        segBadge.className = "seg-badge";
        segBadge.innerHTML = `<i class="seg-dot" style="background:${color};box-shadow:0 0 8px ${color}88"></i>`;
        segBadge.appendChild(document.createTextNode(r.segment));
        tdSeg.appendChild(segBadge);

        const tdCust = tr.insertCell();
        tdCust.className = "num";
        tdCust.textContent = nf.format(r.customers);

        const tdMed = tr.insertCell();
        tdMed.className = "num";
        tdMed.textContent = r.median_invoices;

        const tdRate = tr.insertCell();
        tdRate.className = "num";
        const rTier = r.return_line_rate >= 0.25 ? "High" : (r.return_line_rate >= 0.12 ? "Medium" : "Low");
        const rW = Math.min(100, Math.max(4, Math.round(r.return_line_rate * 100)));
        tdRate.innerHTML = `<span class="risk-cell"><span>${pct1(r.return_line_rate)}</span><span class="risk-mini-bar risk-${rTier}"><i style="width:${rW}%"></i></span></span>`;

        const tdShare = tr.insertCell();
        tdShare.className = "num";
        const sW = Math.min(100, Math.max(4, Math.round(r.share_of_returned_value * 100)));
        tdShare.innerHTML = `<span class="risk-cell"><span>${pct1(r.share_of_returned_value)}</span><span class="risk-mini-bar risk-Medium"><i style="width:${sW}%"></i></span></span>`;

        const tdAct = tr.insertCell();
        const actBadge = document.createElement("span");
        if (r.share_of_returned_value >= 0.5 || r.return_line_rate >= 0.25) {
            actBadge.className = "insight-badge insight-high";
            actBadge.textContent = "VIP / Quality Outreach";
        } else if (r.return_line_rate >= 0.12) {
            actBadge.className = "insight-badge insight-mid";
            actBadge.textContent = "Monitor Return Policy";
        } else {
            actBadge.className = "risk-badge risk-badge-Low";
            actBadge.textContent = "Standard Retention";
        }
        tdAct.appendChild(actBadge);
    });
}

function renderAnomalies(a) {
    $("n-anom").textContent = `${nf.format(a.flagged)} of ${nf.format(a.invoices)} invoices stand out from similar invoices (Isolation Forest). Largest shown.`;
    const topRows = a.rows.slice(0, 10);
    const pctFlagged = a.invoices ? ((a.flagged / a.invoices) * 100).toFixed(2) : "0.00";
    const maxRow = topRows.reduce((best, r) => (Math.abs(r.value) > Math.abs(best.value || 0) ? r : best), topRows[0] || {});
    const totalExposure = topRows.reduce((acc, r) => acc + Math.abs(r.value || 0), 0);

    if ($("f-anom-count")) $("f-anom-count").textContent = nf.format(a.flagged);
    if ($("f-anom-pct")) $("f-anom-pct").textContent = `${pctFlagged}% of ${nf.format(a.invoices)} invoices`;
    if ($("f-top-val") && maxRow.value !== undefined) $("f-top-val").textContent = money.format(Math.abs(maxRow.value));
    if ($("f-top-inv") && maxRow.InvoiceNo) $("f-top-inv").textContent = `Invoice ${maxRow.InvoiceNo} (${maxRow.Type})`;
    if ($("f-exposure")) $("f-exposure").textContent = money.format(totalExposure);

    const body = $("anomTable");
    body.replaceChildren();
    if (!a.rows.length) {
        addRow(body, ["No unusual invoices found."]);
        return;
    }
    topRows.forEach((r) => {
        const tr = body.insertRow();

        const tdInv = tr.insertCell();
        const invBtn = document.createElement("button");
        invBtn.type = "button";
        invBtn.className = "cust-link anom-inv-btn";
        invBtn.textContent = r.InvoiceNo;
        invBtn.title = "Inspect line items for this invoice below";
        invBtn.addEventListener("click", () => {
            if ($("search")) $("search").value = r.InvoiceNo;
            resetAndLoad();
            $("recordsPanel")?.scrollIntoView({ behavior: "smooth", block: "start" });
        });
        tdInv.appendChild(invBtn);

        const tdType = tr.insertCell();
        const isCancel = String(r.Type || "").toLowerCase().includes("cancel");
        const typeBadge = document.createElement("span");
        typeBadge.className = isCancel ? "risk-badge risk-badge-High" : "risk-badge risk-badge-Low";
        typeBadge.textContent = r.Type;
        tdType.appendChild(typeBadge);

        const tdUnits = tr.insertCell();
        tdUnits.className = "num";
        tdUnits.textContent = nf.format(r.units);

        const tdVal = tr.insertCell();
        tdVal.className = "num";
        tdVal.textContent = money.format(r.value);

        const tdWhy = tr.insertCell();
        tdWhy.textContent = r.Reason;
    });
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
let productsAbort = null;
async function loadProducts(q = "") {
    if (productsAbort) productsAbort.abort();
    productsAbort = new AbortController();
    try {
        const limit = Number($("productLimit")?.value || 10);
        const data = await getJSON(withDataset(`/api/products?q=${encodeURIComponent(q)}&per_page=${limit}`), { signal: productsAbort.signal });
        const tbody = $("productTableBody");
        if (!tbody) return;
        tbody.replaceChildren();
        const pLink = $("productExportLink");
        if (pLink) pLink.href = withDataset(`/api/products.csv?q=${encodeURIComponent(q)}`);
        const rows = (data.rows || []).filter((r) => r.return_rate >= productMinRate);
        if (!rows.length) {
            const tr = tbody.insertRow();
            tr.className = "empty-row";
            const td = tr.insertCell();
            td.colSpan = 6;
            td.textContent = "No products match the current search or risk filter.";
            return;
        }
        rows.forEach((r) => {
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
            tdRate.className = "num";
            const riskTier = r.return_rate >= 0.4 ? "High" : (r.return_rate >= 0.25 ? "Medium" : "Low");
            const barW = Math.min(100, Math.max(4, Math.round(r.return_rate * 100)));
            tdRate.innerHTML = `<span class="risk-cell"><span>${pct1(r.return_rate)}</span><span class="risk-mini-bar risk-${riskTier}"><i style="width:${barW}%"></i></span></span>`;

            const tdInsight = tr.insertCell();
            if (r.return_rate >= 0.4) {
                const badge = document.createElement("span");
                badge.className = "insight-badge insight-high";
                badge.textContent = "⚠ High Return Risk";
                tdInsight.appendChild(badge);
            } else if (r.return_rate >= 0.25) {
                const badge = document.createElement("span");
                badge.className = "insight-badge insight-mid";
                badge.textContent = "↑ Watch Closely";
                tdInsight.appendChild(badge);
            } else {
                const badge = document.createElement("span");
                badge.className = "risk-badge risk-badge-Low";
                badge.textContent = "✓ Normal";
                tdInsight.appendChild(badge);
            }
        });
    } catch (err) {
        if (err.name === "AbortError") return;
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
    appendSessionPrediction("Invoice Risk", r.probability, r.risk, r.flagged);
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

let recordsAbort = null;
async function loadRecords() {
    renderActiveFilters();
    if (recordsAbort) recordsAbort.abort();
    recordsAbort = new AbortController();
    try {
        const data = await getJSON(withDataset(`/api/records?${queryString({ page: state.page, sort: state.sort, dir: state.dir })}`), { signal: recordsAbort.signal });
        state.page = data.page;
        const tbody = $("records");
        tbody.replaceChildren();
        if ($("f-records-total")) $("f-records-total").textContent = nf.format(data.total);
        if (!data.rows.length) {
            const tr = tbody.insertRow();
            tr.className = "empty-row";
            const td = tr.insertCell();
            td.colSpan = 8;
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
                } else if (i === 6) {
                    const reasonText = String(v || "");
                    const pill = document.createElement("span");
                    const lower = reasonText.toLowerCase();
                    if (lower.includes("cancel")) pill.className = "risk-badge risk-badge-High";
                    else if (lower.includes("negative")) pill.className = "risk-badge risk-badge-Medium";
                    else pill.className = "reason-pill-indigo";
                    pill.textContent = reasonText;
                    td.appendChild(pill);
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
        });
        $("pageInfo").textContent = `${nf.format(data.total)} records · page ${data.page} of ${data.pages}`;
        $("prev").disabled = data.page <= 1;
        $("next").disabled = data.page >= data.pages;
        $("exportLink").href = withDataset(`/api/records.csv?${queryString({ sort: state.sort, dir: state.dir })}`);
    } catch (err) {
        if (err.name === "AbortError") return;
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

    $("prodChartVolBtn")?.addEventListener("click", () => {
        productChartMode = "volume";
        $("prodChartVolBtn").classList.add("active");
        $("prodChartRateBtn")?.classList.remove("active");
        drawProductChart();
    });
    $("prodChartRateBtn")?.addEventListener("click", () => {
        productChartMode = "rate";
        $("prodChartRateBtn").classList.add("active");
        $("prodChartVolBtn")?.classList.remove("active");
        drawProductChart();
    });
    $("productLimit")?.addEventListener("change", () => loadProducts(pSearch?.value || ""));
    document.querySelectorAll(".prod-risk-filter").forEach((btn) => {
        btn.addEventListener("click", () => {
            productMinRate = Number(btn.dataset.minrate || 0);
            document.querySelectorAll(".prod-risk-filter").forEach((b) => b.classList.toggle("active", b === btn));
            loadProducts(pSearch?.value || "");
        });
    });

    $("custChartVolBtn")?.addEventListener("click", () => {
        customerChartMode = "volume";
        $("custChartVolBtn").classList.add("active");
        $("custChartRateBtn")?.classList.remove("active");
        drawCustomerChart();
    });
    $("custChartRateBtn")?.addEventListener("click", () => {
        customerChartMode = "rate";
        $("custChartRateBtn").classList.add("active");
        $("custChartVolBtn")?.classList.remove("active");
        drawCustomerChart();
    });
    $("customerLookupForm")?.addEventListener("submit", (e) => {
        e.preventDefault();
        const cid = ($("customerLookupInput")?.value || "").trim();
        if (!cid) return;
        openCustomerDrawer(cid);
    });

    document.querySelectorAll(".fin-reason-pill").forEach((btn) => {
        btn.addEventListener("click", () => {
            const val = btn.dataset.reason || "";
            if ($("reasonFilter")) $("reasonFilter").value = val;
            document.querySelectorAll(".fin-reason-pill").forEach((b) => b.classList.toggle("active", b === btn));
            resetAndLoad();
        });
    });
    $("reasonFilter")?.addEventListener("change", () => {
        const val = $("reasonFilter")?.value || "";
        document.querySelectorAll(".fin-reason-pill").forEach((b) => b.classList.toggle("active", (b.dataset.reason || "") === val));
    });
    $("resetFinanceFilters")?.addEventListener("click", () => {
        if ($("search")) $("search").value = "";
        if ($("countryFilter")) $("countryFilter").value = "";
        if ($("reasonFilter")) $("reasonFilter").value = "";
        if ($("monthFilter")) $("monthFilter").value = "0";
        document.querySelectorAll(".fin-reason-pill").forEach((b) => b.classList.toggle("active", (b.dataset.reason || "") === ""));
        resetAndLoad();
    });
}

/* ---------- Feature 5: Model Comparison ---------- */
function renderModelComparison(mc) {
    const whyEl = $("mc-why");
    if (whyEl) whyEl.textContent = mc.why || "";
    const winner = (mc.models || []).find((r) => r.selected);
    if (winner) {
        if ($("m-best-name")) $("m-best-name").textContent = winner.model;
        if ($("m-best-auc")) $("m-best-auc").textContent = winner.cv_pr_auc.toFixed(4);
    }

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
    btn.textContent = (html.dataset.theme === "light") ? "🌙 Dark" : "☀️ Light";

    btn.addEventListener("click", () => {
        const isDark = html.dataset.theme !== "light";
        html.dataset.theme = isDark ? "light" : "dark";
        localStorage.setItem("theme", html.dataset.theme);
        btn.textContent = isDark ? "🌙 Dark" : "☀️ Light";
        setTimeout(() => {
            const muted = css("--muted");
            const gridColor = css("--chart-grid");
            Chart.defaults.color = muted;
            Object.values(charts).forEach((c) => {
                if (!c || typeof c.update !== "function") return;
                if (c.options?.scales) {
                    Object.values(c.options.scales).forEach((s) => {
                        if (s.grid) s.grid.color = gridColor;
                        if (s.ticks) s.ticks.color = muted;
                    });
                }
                c.update();
            });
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
            if ($("predictorHeading")) $("predictorHeading").textContent = "Check an order";
        });
        tabLine.addEventListener("click", () => {
            tabLine.classList.add("active"); tabInvoice.classList.remove("active");
            wrapLine.hidden = false; wrapInvoice.hidden = true;
            if ($("predictorHeading")) $("predictorHeading").textContent = "Check 60-day item return";
        });
    }

    const LINE_PRESETS = {
        staple: { stock_code: "85123A", quantity: 4, unit_price: 2.55, basket_size: 10, hour: 13, weekday: 2, country: "United Kingdom", customer_id: 17850 },
        wholesale: { stock_code: "22423", quantity: 48, unit_price: 10.95, basket_size: 35, hour: 9, weekday: 1, country: "United Kingdom", customer_id: 14646 },
        returner: { stock_code: "22423", quantity: 12, unit_price: 12.75, basket_size: 18, hour: 16, weekday: 4, country: "EIRE", customer_id: 14911 },
    };
    document.querySelectorAll(".line-preset-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            const p = LINE_PRESETS[btn.dataset.linepreset];
            const lf = $("linePredictForm");
            if (!p || !lf) return;
            Object.entries(p).forEach(([k, v]) => {
                if (lf.elements[k]) lf.elements[k].value = v;
            });
            document.querySelectorAll(".line-preset-btn").forEach((b) => b.classList.toggle("active", b === btn));
        });
    });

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
                    appendSessionPrediction("60-Day Line Return", p, riskLabel, r.flagged);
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

const sessionPredictions = [];

function appendSessionPrediction(modelLabel, probability, riskLevel, flagged) {
    sessionPredictions.unshift({
        created_at: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
        model_label: modelLabel,
        probability,
        risk_level: riskLevel,
        flagged,
    });
    if (sessionPredictions.length > 8) sessionPredictions.pop();
}

function renderPredictionRows(rows) {
    const tbody = $("recentPredictionsBody");
    if (!tbody || !rows.length) return;
    tbody.replaceChildren();
    rows.forEach((r) => {
        const tr = tbody.insertRow();
        tr.insertCell().textContent = r.created_at || "–";
        tr.insertCell().textContent = r.model_label || (r.model_type === "line_return_60d" ? "60-Day Line Return" : "Invoice Risk");
        const tdProb = tr.insertCell();
        tdProb.textContent = `${(Number(r.probability) * 100).toFixed(1)}%`;
        tdProb.className = "num";
        const tdRisk = tr.insertCell();
        tdRisk.innerHTML = `<span class="risk-badge risk-badge-${r.risk_level}">${r.risk_level}</span>`;
        tr.insertCell().textContent = r.flagged ? "Yes" : "No";
    });
}

async function loadRecentPredictions() {
    const tbody = $("recentPredictionsBody");
    if (!tbody) return;
    if (sessionPredictions.length) {
        renderPredictionRows(sessionPredictions);
    }
    try {
        const data = await getJSON("/api/predictions/recent?limit=5");
        const dbRows = data.predictions || [];
        if (dbRows.length) {
            renderPredictionRows([...sessionPredictions, ...dbRows].slice(0, 8));
        }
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
    VIEWS.forEach((v) => {
        const tab = document.querySelector(`.nav-tab[href="#${v}"]`);
        if (tab) tab.hidden = !perms.views.includes(v);
    });
    updateDatasetCrudButtons();
}

function setupDatasetCrud() {
    applyRolePermissions();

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
        }
    });
}

/* ---------- Start ---------- */
async function init() {
    $("noUK").addEventListener("change", drawCountries);
    $("printReportBtn")?.addEventListener("click", () => window.print());
    setupTelescopeRail();
    setupCustomerDrawer();
    setupThemeToggle();
    setupDatasetSwitcher();
    setupDatasetCrud();
    updateDatasetCrudButtons();
    setupPresets();
    loadDbStatus();
    loadRecentPredictions();
    document.body.classList.add("is-loading");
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
    } finally {
        document.body.classList.remove("is-loading");
    }
}

function renderInsightsStrip(ins) {
    const strip = $("insightsStrip");
    if (!strip || !ins || !Array.isArray(ins.insights) || !ins.insights.length) return;
    strip.replaceChildren();
    ins.insights.forEach((text, i) => {
        const div = document.createElement("div");
        div.className = "insight-chip";
        const tag = document.createElement("span");
        tag.className = "insight-chip-tag";
        tag.textContent = `✦ Insight 0${i + 1}`;
        const body = document.createElement("span");
        body.textContent = text;
        div.append(tag, body);
        strip.appendChild(div);
    });
    strip.hidden = false;
}

/* ---------- Feature 6: Seller / Business Dataset Upload & Report ---------- */
function setupUploadAnalyzer() {
    const dropZone = $("dropZone");
    const fileInput = $("uploadFileInput");
    const analyzeBtn = $("analyzeBtn");
    const browseBtn = $("browseFileBtn");
    const clearBtn = $("clearFileBtn");
    const fileCard = $("selectedFileCard");
    const fileSizeEl = $("uploadFileSize");
    const statusEl = $("uploadStatus");
    const fileNameEl = $("uploadFileName");
    if (!dropZone || !fileInput || !analyzeBtn) return;

    let selectedFile = null;

    function pickFile(file) {
        if (!file) return;
        selectedFile = file;
        if (fileNameEl) fileNameEl.textContent = file.name;
        if (fileSizeEl) {
            fileSizeEl.textContent = file.size >= 1024 * 1024
                ? `${(file.size / (1024 * 1024)).toFixed(2)} MB`
                : `${(file.size / 1024).toFixed(1)} KB`;
        }
        if (fileCard) fileCard.hidden = false;
        dropZone.classList.add("has-file");
        analyzeBtn.disabled = false;
        if (statusEl) statusEl.textContent = "";
    }

    function clearFile() {
        selectedFile = null;
        fileInput.value = "";
        if (fileCard) fileCard.hidden = true;
        dropZone.classList.remove("has-file");
        analyzeBtn.disabled = true;
        if (statusEl) statusEl.textContent = "";
    }

    dropZone.addEventListener("click", () => fileInput.click());
    browseBtn?.addEventListener("click", () => fileInput.click());
    clearBtn?.addEventListener("click", clearFile);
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