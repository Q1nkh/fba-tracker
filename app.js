/* ============================================================
   FBA货件全链路追踪管理系统 - 主应用脚本
   部署前请在下方填入 Supabase 项目信息
   ============================================================ */

// ==================== 配置 ====================
const SUPABASE_URL = "https://bereuccqgumrxweblqvy.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_8izFUyjVw4kPbl-2s0IO9Q_egUxRTCv";

// 阶段定义
const STATUSES = [
  { key: "created",           label: "已创建",     color: "#6b7280", icon: "📋" },
  { key: "shipped",           label: "已发货",     color: "#4338ca", icon: "📦" },
  { key: "arrived_forwarder", label: "已到货代仓", color: "#0e7490", icon: "🏭" },
  { key: "departed",          label: "ETD 已离港", color: "#1d4ed8", icon: "🚢" },
  { key: "arrived_port",      label: "ETA 已到港", color: "#065f46", icon: "⚓" },
  { key: "customs",           label: "清关中",     color: "#92400e", icon: "🛃" },
  { key: "inland_transit",    label: "陆运中",     color: "#9d174d", icon: "🚛" },
  { key: "container_picked",  label: "已提柜",     color: "#3730a3", icon: "🏗️" },
  { key: "checked_in",        label: "已入仓",     color: "#16a34a", icon: "✅" }
];

const STATUS_LABEL_MAP = {};
STATUSES.forEach(function(s) { STATUS_LABEL_MAP[s.label] = s.key; });

const TIMEOUT_DAYS = {
  created: 7, shipped: 5, arrived_forwarder: 7, departed: 25,
  arrived_port: 5, customs: 7, inland_transit: 5, container_picked: 3, checked_in: -1
};

let supabaseClient = null;
let currentUser = null;

function initSupabase() {
  if (!window.supabase) { showToast("Supabase SDK 加载失败，请检查网络", "error"); return false; } if (!SUPABASE_URL || SUPABASE_URL === "YOUR_SUPABASE_URL") {
    showToast("请先在 app.js 中配置 SUPABASE_URL 和 SUPABASE_ANON_KEY", "error");
    return false;
  }
  supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  return true;
}

let toastTimer;
function showToast(msg, type) {
  type = type || "info";
  var el = document.getElementById("toast");
  el.textContent = msg;
  el.className = "toast toast-" + type + " show";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function() { el.className = "toast hidden"; }, 3000);
}

function openModal(id) { document.getElementById(id).classList.remove("hidden"); }
function closeModal(id) { document.getElementById(id).classList.add("hidden"); }

// ==================== 认证模块 ====================
let isLoginMode = true;

function setupAuth() {
  document.getElementById("auth-form").addEventListener("submit", handleAuth);
  document.getElementById("auth-switch-link").addEventListener("click", toggleAuthMode);
  document.getElementById("logout-btn").addEventListener("click", handleLogout);
  checkSession();
}

async function checkSession() {
  var result = await supabaseClient.auth.getSession();
  if (result.data.session) { currentUser = result.data.session.user; showApp(); }
}

async function handleAuth(e) {
  e.preventDefault();
  var email = document.getElementById("auth-email").value.trim();
  var password = document.getElementById("auth-password").value;
  var errorEl = document.getElementById("auth-error");
  errorEl.classList.add("hidden");
  if (!email || !password) {
    errorEl.textContent = "请填写邮箱和密码";
    errorEl.classList.remove("hidden"); return;
  }
  var btn = document.getElementById("auth-submit-btn");
  btn.disabled = true;
  btn.textContent = isLoginMode ? "登录中..." : "注册中...";
  var result = isLoginMode
    ? await supabaseClient.auth.signInWithPassword({ email: email, password: password })
    : await supabaseClient.auth.signUp({ email: email, password: password });
  btn.disabled = false;
  btn.textContent = isLoginMode ? "登 录" : "注 册";
  if (result.error) {
    errorEl.textContent = result.error.message;
    errorEl.classList.remove("hidden"); return;
  }
  if (!isLoginMode) {
    showToast("注册成功！如已开启邮箱确认请查收邮件", "success");
    toggleAuthMode(); return;
  }
  currentUser = result.data.user; showApp();
}

function toggleAuthMode(e) {
  if (e) e.preventDefault();
  isLoginMode = !isLoginMode;
  document.getElementById("auth-submit-btn").textContent = isLoginMode ? "登 录" : "注 册";
  document.getElementById("auth-switch-text").textContent = isLoginMode ? "还没有账号？" : "已有账号？";
  document.getElementById("auth-switch-link").textContent = isLoginMode ? "立即注册" : "去登录";
  document.getElementById("auth-error").classList.add("hidden");
}

async function handleLogout() {
  await supabaseClient.auth.signOut();
  currentUser = null; hideApp();
}

function showApp() {
  document.getElementById("auth-page").classList.add("hidden");
  document.getElementById("app-page").classList.remove("hidden");
  document.getElementById("user-email-display").textContent = currentUser.email;
  initApp();
}

function hideApp() {
  document.getElementById("app-page").classList.add("hidden");
  document.getElementById("auth-page").classList.remove("hidden");
  document.getElementById("auth-email").value = "";
  document.getElementById("auth-password").value = "";
}

// ==================== 货件数据 ====================
let shipments = [];
let currentFilters = { status: "", country: "", channel: "", dateFrom: "", dateTo: "", search: "" };
let currentPage = 1;
var PAGE_SIZE = 25;

async function loadShipments() {
  var query = supabaseClient.from("shipments").select("*")
    .eq("user_id", currentUser.id)
    .order("handover_date", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });
  if (currentFilters.status) query = query.eq("status", currentFilters.status);
  if (currentFilters.country) query = query.eq("country", currentFilters.country);
  if (currentFilters.channel) query = query.eq("channel", currentFilters.channel);
  if (currentFilters.dateFrom) query = query.gte("handover_date", currentFilters.dateFrom);
  if (currentFilters.dateTo) query = query.lte("handover_date", currentFilters.dateTo);
  if (currentFilters.search) {
    var s = "%" + currentFilters.search + "%";
    query = query.or("shipment_id.ilike." + s + ",tracking_code.ilike." + s + ",sku_list.ilike." + s + ",po_number.ilike." + s);
  }
  var result = await query;
  if (result.error) { showToast("加载失败: " + result.error.message, "error"); return; }
  shipments = result.data || [];
  currentPage = 1;
  renderTable();
  updateStats();
}

async function saveShipment(formData, uuid) {
  var data = {
    user_id: currentUser.id,
    shipment_id: formData.shipment_id,
    tracking_code: formData.tracking_code || "",
    po_number: formData.po_number || "",
    sku_list: formData.sku_list || "",
    box_count: parseInt(formData.box_count) || 0,
    channel: formData.channel || "",
    address_book: formData.address_book || "",
    country: formData.country || "",
    postal_code: formData.postal_code || "",
    weight_volume: formData.weight_volume || "",
    unit_price: parseFloat(formData.unit_price) || 0,
    total_cost: parseFloat(formData.total_cost) || 0,
    handover_date: formData.handover_date || null,
    status: formData.status || "created",
    notes: formData.notes || ""
  };
  var result = uuid
    ? await supabaseClient.from("shipments").update(data).eq("id", uuid).eq("user_id", currentUser.id).select()
    : await supabaseClient.from("shipments").insert(data).select();
  if (result.error) { showToast("保存失败: " + result.error.message, "error"); return null; }
  await saveStatusDates(result.data[0].id, formData.status_dates || {});
  return result.data[0];
}

async function saveStatusDates(shipmentId, statusDates) {
  await supabaseClient.from("status_logs").delete().eq("shipment_id", shipmentId).eq("synced_from_forwarder", false);
  var logs = [];
  for (var key in statusDates) {
    if (statusDates.hasOwnProperty(key) && statusDates[key]) {
      logs.push({ shipment_id: shipmentId, status: key, actual_date: statusDates[key], synced_from_forwarder: false });
    }
  }
  if (logs.length > 0) await supabaseClient.from("status_logs").insert(logs);
}

async function loadStatusDates(shipmentId) {
  var result = await supabaseClient.from("status_logs").select("status, actual_date, synced_from_forwarder")
    .eq("shipment_id", shipmentId).order("actual_date", { ascending: true });
  var map = {};
  if (result.data) result.data.forEach(function(d) { if (!map[d.status]) map[d.status] = d; });
  return map;
}

async function deleteShipment(id) {
  if (!confirm("确定删除该货件？此操作不可恢复。")) return;
  var result = await supabaseClient.from("shipments").delete().eq("id", id).eq("user_id", currentUser.id);
  if (result.error) { showToast("删除失败: " + result.error.message, "error"); return; }
  showToast("已删除", "success"); loadShipments();
}

function checkOverdue(shipment) {
  if (!shipment.status || shipment.status === "checked_in") return "none";
  var maxDays = TIMEOUT_DAYS[shipment.status];
  if (maxDays < 0) return "none";
  var sIdx = STATUSES.findIndex(function(st) { return st.key === shipment.status; });
  if (sIdx < 0) return "none";
  var refDate = shipment.handover_date ? new Date(shipment.handover_date) : new Date(shipment.created_at);
  var now = new Date();
  var diffDays = Math.floor((now - refDate) / (1000 * 60 * 60 * 24));
  var threshold = maxDays * (sIdx > 0 ? 1 + sIdx * 0.5 : 1);
  if (diffDays > threshold * 1.2) return "overdue";
  if (diffDays > threshold) return "warning";
  return "none";
}

// ==================== 表格渲染 ====================
function renderTable() {
  var tbody = document.getElementById("shipment-tbody");
  if (shipments.length === 0) {
    tbody.innerHTML = "<tr class=\"empty-row\"><td colspan=\"11\">暂无货件数据，点击 [ + 新增货件 ] 开始</td></tr>";
    document.getElementById("shipment-count").textContent = "0 条货件";
    document.getElementById("pagination").innerHTML = "";
    return;
  }
  var totalPages = Math.ceil(shipments.length / PAGE_SIZE);
  if (currentPage > totalPages) currentPage = totalPages;
  var start = (currentPage - 1) * PAGE_SIZE;
  var pageData = shipments.slice(start, start + PAGE_SIZE);
  tbody.innerHTML = pageData.map(function(s) {
    var si = STATUSES.find(function(st) { return st.key === s.status; }) || STATUSES[0];
    var ov = checkOverdue(s);
    var rc = "";
    if (ov === "overdue") rc = "row-overdue";
    else if (ov === "warning") rc = "row-warning";
    var costDisplay = s.total_cost ? "¥" + Number(s.total_cost).toFixed(2) : "-";
    var dateDisplay = s.handover_date ? formatDate(s.handover_date) : "-";
    return "<tr class=\"" + rc + "\" onclick=\"openDetail('" + s.id + "')\">" +
      "<td><span class=\"status-badge status-" + s.status + "\">" + si.icon + " " + si.label + "</span></td>" +
      "<td><strong>" + escHtml(s.shipment_id) + "</strong></td>" +
      "<td>" + escHtml(s.tracking_code || "-") + "</td>" +
      "<td>" + escHtml(s.po_number || "-") + "</td>" +
      "<td title=\"" + escHtml(s.sku_list) + "\">" + truncate(s.sku_list, 20) + "</td>" +
      "<td>" + (s.box_count || "-") + "</td>" +
      "<td>" + escHtml(s.channel || "-") + "</td>" +
      "<td>" + escHtml(s.country || "-") + "</td>" +
      "<td>" + dateDisplay + "</td>" +
      "<td>" + costDisplay + "</td>" +
      "<td onclick=\"event.stopPropagation()\"><div class=\"action-btns\">" +
        "<button class=\"btn btn-outline btn-xs\" onclick=\"openEditForm('" + s.id + "')\" title=\"编辑\">✏️</button>" +
        "<button class=\"btn btn-danger btn-xs\" onclick=\"deleteShipment('" + s.id + "')\" title=\"删除\">🗑️</button>" +
      "</div></td></tr>";
  }).join("");
  document.getElementById("shipment-count").textContent = shipments.length + " 条货件";
  renderPagination(totalPages);
}

function renderPagination(totalPages) {
  var el = document.getElementById("pagination");
  if (totalPages <= 1) { el.innerHTML = ""; return; }
  var html = "<button " + (currentPage === 1 ? "disabled" : "") + " onclick=\"goPage(" + (currentPage - 1) + ")\">prev</button>";
  for (var i = 1; i <= totalPages; i++) {
    html += "<button class=\"" + (i === currentPage ? "active" : "") + "\" onclick=\"goPage(" + i + ")\">" + i + "</button>";
  }
  html += "<button " + (currentPage === totalPages ? "disabled" : "") + " onclick=\"goPage(" + (currentPage + 1) + ")\">next</button>";
  html += "<span>" + currentPage + " / " + totalPages + "</span>";
  el.innerHTML = html;
}

function goPage(page) { currentPage = page; renderTable(); }

// ==================== 统计与筛选 ====================
function updateStats() {
  var counts = {};
  STATUSES.forEach(function(s) { counts[s.key] = 0; });
  shipments.forEach(function(s) { if (counts[s.status] !== undefined) counts[s.status]++; });
  var items = [{ key: "", label: "全部货件", count: shipments.length, color: "#6b7280" }];
  STATUSES.forEach(function(s) { items.push({ key: s.key, label: s.label, count: counts[s.key] || 0, color: s.color }); });
  var container = document.getElementById("status-filters");
  container.innerHTML = items.map(function(item) {
    var active = currentFilters.status === item.key ? " active" : "";
    return "<div class=\"status-filter-item" + active + "\" onclick=\"filterByStatus('" + item.key + "')\">" +
      "<span class=\"status-dot\" style=\"background:" + item.color + "\"></span>" +
      item.label + "<span class=\"status-count\">" + item.count + "</span></div>";
  }).join("");
  updateFilterOptions();
}

function updateFilterOptions() {
  var countries = []; var channels = [];
  var countrySet = {}; var channelSet = {};
  shipments.forEach(function(s) {
    if (s.country && !countrySet[s.country]) { countrySet[s.country] = true; countries.push(s.country); }
    if (s.channel && !channelSet[s.channel]) { channelSet[s.channel] = true; channels.push(s.channel); }
  });
  countries.sort(); channels.sort();
  var cs = document.getElementById("country-filter");
  cs.innerHTML = "<option value=\"\">全部国家</option>" +
    countries.map(function(c) { return "<option value=\"" + escHtml(c) + "\"" + (currentFilters.country === c ? " selected" : "") + ">" + escHtml(c) + "</option>"; }).join("");
  var chs = document.getElementById("channel-filter");
  chs.innerHTML = "<option value=\"\">全部渠道</option>" +
    channels.map(function(c) { return "<option value=\"" + escHtml(c) + "\"" + (currentFilters.channel === c ? " selected" : "") + ">" + escHtml(c) + "</option>"; }).join("");
}

function filterByStatus(status) {
  currentFilters.status = status; currentPage = 1; loadShipments();
}

// ==================== 详情弹窗 ====================
async function openDetail(id) {
  var shipment = shipments.find(function(s) { return s.id === id; });
  if (!shipment) return;
  var statusDates = await loadStatusDates(id);
  var si = STATUSES.find(function(st) { return st.key === shipment.status; }) || STATUSES[0];
  var title = "货件详情 - " + shipment.shipment_id;
  document.getElementById("detail-modal-title").textContent = title;
  var body = "<div class=\"detail-section\"><h4>基本信息</h4><div class=\"detail-grid\">";
  body += detailItem("货件编号", shipment.shipment_id);
  body += detailItem("追踪码", shipment.tracking_code);
  body += detailItem("PO Number", shipment.po_number);
  body += detailItem("SKU", shipment.sku_list);
  body += detailItem("箱数", shipment.box_count);
  body += detailItem("渠道", shipment.channel);
  body += detailItem("国家", shipment.country);
  body += detailItem("邮编", shipment.postal_code);
  body += detailItem("地址库", shipment.address_book);
  body += "</div></div>";
  body += "<div class=\"detail-section\"><h4>费用信息</h4><div class=\"detail-grid\">";
  body += detailItem("总重量/体积", shipment.weight_volume);
  body += detailItem("单价", shipment.unit_price ? "¥" + Number(shipment.unit_price).toFixed(2) : "");
  body += detailItem("总费用", shipment.total_cost ? "¥" + Number(shipment.total_cost).toFixed(2) : "");
  body += "</div></div>";
  body += "<div class=\"detail-section\"><h4>状态追踪 · 当前: <span class=\"status-badge status-" + shipment.status + "\">" + si.icon + " " + si.label + "</span></h4>";
  body += "<div class=\"timeline\">";
  STATUSES.forEach(function(st) {
    var de = statusDates[st.key];
    var isDone = de && de.actual_date;
    var isCur = st.key === shipment.status;
    var cls = isCur ? "current" : (isDone ? "completed" : "");
    body += "<div class=\"timeline-item " + cls + "\">";
    body += "<div class=\"timeline-date\">" + (isDone ? formatDate(de.actual_date) : "-") + (de && de.synced_from_forwarder ? " [auto]" : "") + "</div>";
    body += "<div class=\"timeline-label\">" + st.icon + " " + st.label + "</div></div>";
  });
  body += "</div></div>";
  if (shipment.notes) {
    body += "<div class=\"detail-section\"><h4>备注</h4><p style=\"font-size:14px;color:var(--gray-600)\">" + escHtml(shipment.notes) + "</p></div>";
  }
  body += "<div class=\"form-actions\"><button class=\"btn btn-outline\" onclick=\"closeModal('detail-modal');openEditForm('" + shipment.id + "')\">编辑</button><button class=\"btn btn-ghost\" onclick=\"closeModal('detail-modal')\">关闭</button></div>";
  document.getElementById("detail-modal-body").innerHTML = body;
  openModal("detail-modal");
}

function detailItem(label, value) {
  return "<div class=\"detail-item\"><span class=\"detail-label\">" + escHtml(label) + "</span><span class=\"detail-value\">" + escHtml(value || "-") + "</span></div>";
}

// ==================== 表单弹窗 ====================
function renderStatusDateInputs(statusDates) {
  var container = document.getElementById("form-status-dates");
  container.innerHTML = STATUSES.map(function(s) {
    var dv = (statusDates[s.key] && statusDates[s.key].actual_date) ? statusDates[s.key].actual_date : "";
    var synced = statusDates[s.key] && statusDates[s.key].synced_from_forwarder;
    var readonly = synced ? " readonly" : "";
    return "<div class=\"status-date-item\"><span class=\"status-date-label\">" + s.icon + " " + s.label + (synced ? " [auto]" : "") + "</span>" +
      "<input type=\"date\" class=\"status-date-input\" name=\"status_date_" + s.key + "\" value=\"" + dv + "\"" + readonly + "></div>";
  }).join("");
}

async function openAddForm() {
  document.getElementById("form-modal-title").textContent = "新增货件";
  document.getElementById("form-shipment-uuid").value = "";
  document.getElementById("shipment-form").reset();
  document.getElementById("form-status").value = "created";
  document.getElementById("form-status").disabled = true;
  renderStatusDateInputs({});
  openModal("form-modal");
}

async function openEditForm(id) {
  var shipment = shipments.find(function(s) { return s.id === id; });
  if (!shipment) return;
  var statusDates = await loadStatusDates(id);
  document.getElementById("form-modal-title").textContent = "编辑货件";
  document.getElementById("form-shipment-uuid").value = shipment.id;
  document.getElementById("form-shipment-id").value = shipment.shipment_id || "";
  document.getElementById("form-tracking-code").value = shipment.tracking_code || "";
  document.getElementById("form-po-number").value = shipment.po_number || "";
  document.getElementById("form-sku-list").value = shipment.sku_list || "";
  document.getElementById("form-box-count").value = shipment.box_count || "";
  document.getElementById("form-channel").value = shipment.channel || "";
  document.getElementById("form-address-book").value = shipment.address_book || "";
  document.getElementById("form-country").value = shipment.country || "";
  document.getElementById("form-postal-code").value = shipment.postal_code || "";
  document.getElementById("form-weight-volume").value = shipment.weight_volume || "";
  document.getElementById("form-unit-price").value = shipment.unit_price || "";
  document.getElementById("form-total-cost").value = shipment.total_cost || "";
  document.getElementById("form-handover-date").value = shipment.handover_date || "";
  document.getElementById("form-status").value = shipment.status || "created";
  document.getElementById("form-status").disabled = false;
  document.getElementById("form-notes").value = shipment.notes || "";
  renderStatusDateInputs(statusDates);
  openModal("form-modal");
}

function getFormData() {
  var data = {
    shipment_id: document.getElementById("form-shipment-id").value.trim(),
    tracking_code: document.getElementById("form-tracking-code").value.trim(),
    po_number: document.getElementById("form-po-number").value.trim(),
    sku_list: document.getElementById("form-sku-list").value.trim(),
    box_count: document.getElementById("form-box-count").value,
    channel: document.getElementById("form-channel").value.trim(),
    address_book: document.getElementById("form-address-book").value.trim(),
    country: document.getElementById("form-country").value.trim(),
    postal_code: document.getElementById("form-postal-code").value.trim(),
    weight_volume: document.getElementById("form-weight-volume").value.trim(),
    unit_price: document.getElementById("form-unit-price").value,
    total_cost: document.getElementById("form-total-cost").value,
    handover_date: document.getElementById("form-handover-date").value,
    status: document.getElementById("form-status").value,
    notes: document.getElementById("form-notes").value.trim(),
    status_dates: {}
  };
  STATUSES.forEach(function(s) {
    var input = document.querySelector("[name=\"status_date_" + s.key + "\"]");
    if (input && input.value && !input.readOnly) {
      data.status_dates[s.key] = input.value;
    }
  });
  return data;
}

async function handleFormSubmit(e) {
  e.preventDefault();
  var formData = getFormData();
  var uuid = document.getElementById("form-shipment-uuid").value;
  if (!formData.shipment_id) { showToast("请输入货件编号", "error"); return; }
  var result = await saveShipment(formData, uuid || null);
  if (result) {
    showToast(uuid ? "货件已更新" : "货件已创建", "success");
    closeModal("form-modal"); loadShipments();
  }
}

// ==================== CSV 导入导出 ====================
var CSV_HEADER_MAP = {
  "货件编号": "shipment_id", "追踪码": "tracking_code", "PO Number": "po_number",
  "PO": "po_number", "SKU": "sku_list", "SKU列表": "sku_list",
  "箱数": "box_count", "渠道": "channel", "地址库": "address_book",
  "国家": "country", "邮政编码": "postal_code", "邮编": "postal_code",
  "总重量/体积": "weight_volume", "重量体积": "weight_volume",
  "单价": "unit_price", "费用": "total_cost", "总费用": "total_cost",
  "交货代日期": "handover_date", "交货日期": "handover_date",
  "状态": "status", "备注": "notes"
};

window._importData = null;

async function handleFileImport(e) {
  var file = e.target.files[0];
  if (!file) return;
  e.target.value = "";
  var ext = file.name.split(".").pop().toLowerCase();
  var rows = [];
  if (ext === "csv") {
    var text = await file.text();
    var result = Papa.parse(text, { header: true, skipEmptyLines: true, encoding: "UTF-8" });
    rows = result.data;
  } else if (ext === "xlsx" || ext === "xls") {
    var buffer = await file.arrayBuffer();
    var workbook = XLSX.read(buffer, { type: "array" });
    var sheet = workbook.Sheets[workbook.SheetNames[0]];
    rows = XLSX.utils.sheet_to_json(sheet);
  }
  if (rows.length === 0) { showToast("文件中没有数据", "error"); return; }
  var mappedRows = rows.map(function(row) {
    var mapped = {};
    for (var key in row) {
      if (!row.hasOwnProperty(key)) continue;
      var field = CSV_HEADER_MAP[key] || CSV_HEADER_MAP[key.trim()];
      if (field) {
        if (field === "status") {
          mapped[field] = STATUS_LABEL_MAP[String(row[key]).trim()] || "created";
        } else {
          mapped[field] = String(row[key] || "").trim();
        }
      }
    }
    if (!mapped.shipment_id && row["货件编号"]) mapped.shipment_id = String(row["货件编号"]).trim();
    return mapped;
  });
  renderImportPreview(mappedRows);
  openModal("import-modal");
  window._importData = mappedRows;
}

function renderImportPreview(rows) {
  var preview = document.getElementById("import-preview");
  var sampleRows = rows.slice(0, 5);
  var allKeys = [];
  var seen = {};
  sampleRows.forEach(function(r) {
    for (var k in r) { if (r.hasOwnProperty(k) && !seen[k]) { seen[k] = true; allKeys.push(k); } }
  });
  var html = "<p style=\"margin-bottom:12px;font-size:14px\">共解析 <strong>" + rows.length + "</strong> 条数据，前5条预览：</p>";
  html += "<div class=\"table-container\" style=\"max-height:300px\"><table class=\"shipment-table\"><thead><tr>";
  allKeys.forEach(function(k) { html += "<th>" + escHtml(k) + "</th>"; });
  html += "</tr></thead><tbody>";
  sampleRows.forEach(function(row) {
    html += "<tr>";
    allKeys.forEach(function(k) { html += "<td>" + escHtml(String(row[k] || "-")) + "</td>"; });
    html += "</tr>";
  });
  html += "</tbody></table></div>";
  if (rows.length > 5) html += "<p style=\"margin-top:8px;color:var(--gray-500);font-size:13px\">... 还有 " + (rows.length - 5) + " 条</p>";
  preview.innerHTML = html;
}

async function confirmImport() {
  var data = window._importData;
  if (!data || data.length === 0) return;
  var success = 0, fail = 0;
  for (var i = 0; i < data.length; i++) {
    var row = data[i];
    if (!row.shipment_id) { fail++; continue; }
    var formData = {
      shipment_id: row.shipment_id, tracking_code: row.tracking_code || "",
      po_number: row.po_number || "", sku_list: row.sku_list || "",
      box_count: row.box_count || "0", channel: row.channel || "",
      address_book: row.address_book || "", country: row.country || "",
      postal_code: row.postal_code || "", weight_volume: row.weight_volume || "",
      unit_price: row.unit_price || "0", total_cost: row.total_cost || "0",
      handover_date: row.handover_date || "", status: row.status || "created",
      notes: row.notes || "", status_dates: {}
    };
    var result = await saveShipment(formData, null);
    result ? success++ : fail++;
  }
  closeModal("import-modal");
  showToast("导入完成：成功 " + success + " 条" + (fail > 0 ? "，失败 " + fail + " 条" : ""), success > 0 ? "success" : "error");
  loadShipments();
}

function exportCSV() {
  if (shipments.length === 0) { showToast("没有可导出的数据", "info"); return; }
  var headers = ["货件编号", "追踪码", "PO Number", "SKU", "箱数", "渠道", "地址库", "国家", "邮政编码", "总重量/体积", "单价", "费用", "交货代日期", "状态", "备注"];
  var labelMap = {};
  STATUSES.forEach(function(s) { labelMap[s.key] = s.label; });
  var rows = shipments.map(function(s) {
    return [
      s.shipment_id, s.tracking_code, s.po_number, s.sku_list,
      s.box_count, s.channel, s.address_book, s.country, s.postal_code,
      s.weight_volume, s.unit_price, s.total_cost, s.handover_date || "",
      labelMap[s.status] || s.status, s.notes
    ];
  });
  var csv = Papa.unparse({ fields: headers, data: rows });
  var BOM = "\uFEFF";
  var blob = new Blob([BOM + csv], { type: "text/csv;charset=utf-8" });
  var url = URL.createObjectURL(blob);
  var a = document.createElement("a");
  a.href = url; a.download = "货件导出_" + new Date().toISOString().slice(0, 10) + ".csv"; a.click();
  URL.revokeObjectURL(url);
}

// ==================== 货代 API 同步 ====================
async function syncFromForwarder() {
  showToast("货代同步需要部署后端函数，当前环境不支持", "info");
}
async function _syncFromForwarderOriginal() {
  showToast("正在连接货代系统...", "info");
  try {
    var response = await fetch("/api/forwarder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "南昌石尚", password: "NCSS123456", action: "sync" })
    });
    if (!response.ok) {
      showToast("同步代理未部署，请部署 Vercel API 函数后重试", "error");
      return;
    }
    var result = await response.json();
    if (result.error) { showToast("同步失败: " + result.error, "error"); return; }
    var updated = 0;
    if (result.data && result.data.length > 0) {
      for (var i = 0; i < result.data.length; i++) {
        var item = result.data[i];
        var match = null;
        for (var j = 0; j < shipments.length; j++) {
          var s = shipments[j];
          if ((item.tracking_code && s.tracking_code === item.tracking_code) ||
              (item.shipment_id && s.shipment_id.indexOf(item.shipment_id) >= 0)) {
            match = s; break;
          }
        }
        if (match) {
          await supabaseClient.from("status_logs").upsert({
            shipment_id: match.id,
            status: item.status || match.status,
            actual_date: item.date || new Date().toISOString().slice(0, 10),
            synced_from_forwarder: true
          }, { onConflict: "shipment_id,status" });
          updated++;
        }
      }
    }
    showToast("同步完成：更新了 " + updated + " 条货件状态", "success");
    loadShipments();
  } catch (err) {
    showToast("同步连接失败，请确认已部署 Vercel API", "error");
  }
}

// ==================== 浏览器通知 ====================
function checkOverdueNotifications() {
  if (!("Notification" in window)) return;
  if (Notification.permission === "denied") return;
  var overdue = shipments.filter(function(s) { return checkOverdue(s) === "overdue"; });
  if (overdue.length === 0) return;
  if (Notification.permission === "default") {
    Notification.requestPermission().then(function(perm) {
      if (perm === "granted") sendOverdueNotification(overdue.length);
    });
  } else {
    sendOverdueNotification(overdue.length);
  }
}

function sendOverdueNotification(count) {
  new Notification("货件超时提醒", { body: "您有 " + count + " 条货件已超过预计时效，请及时处理！", icon: "🚢", tag: "shipment-overdue" });
}

// ==================== 事件绑定 ====================
function bindEvents() {
  document.getElementById("add-shipment-btn").addEventListener("click", openAddForm);
  document.getElementById("shipment-form").addEventListener("submit", handleFormSubmit);

  document.getElementById("country-filter").addEventListener("change", function() {
    currentFilters.country = this.value; currentPage = 1; loadShipments();
  });
  document.getElementById("channel-filter").addEventListener("change", function() {
    currentFilters.channel = this.value; currentPage = 1; loadShipments();
  });
  document.getElementById("date-from").addEventListener("change", function() {
    currentFilters.dateFrom = this.value; currentPage = 1; loadShipments();
  });
  document.getElementById("date-to").addEventListener("change", function() {
    currentFilters.dateTo = this.value; currentPage = 1; loadShipments();
  });

  document.getElementById("clear-filters-btn").addEventListener("click", function() {
    currentFilters = { status: "", country: "", channel: "", dateFrom: "", dateTo: "", search: "" };
    document.getElementById("country-filter").value = "";
    document.getElementById("channel-filter").value = "";
    document.getElementById("date-from").value = "";
    document.getElementById("date-to").value = "";
    document.getElementById("search-input").value = "";
    currentPage = 1; loadShipments();
  });

  var searchInput = document.getElementById("search-input");
  var searchTimer = null;
  searchInput.addEventListener("input", function() {
    clearTimeout(searchTimer);
    var self = this;
    searchTimer = setTimeout(function() {
      currentFilters.search = self.value.trim(); currentPage = 1; loadShipments();
    }, 400);
  });

  document.getElementById("export-csv-btn").addEventListener("click", exportCSV);
  document.getElementById("import-csv-btn").addEventListener("click", function() {
    document.getElementById("import-file-input").click();
  });
  document.getElementById("import-file-input").addEventListener("change", handleFileImport);
  document.getElementById("confirm-import-btn").addEventListener("click", confirmImport);

  document.getElementById("sync-forwarder-btn").addEventListener("click", syncFromForwarder);

  document.querySelectorAll(".modal-overlay").forEach(function(overlay) {
    overlay.addEventListener("click", function() { this.closest(".modal").classList.add("hidden"); });
  });

  document.addEventListener("keydown", function(e) {
    if (e.key === "Escape") document.querySelectorAll(".modal:not(.hidden)").forEach(function(m) { m.classList.add("hidden"); });
  });
}

// ==================== 工具函数 ====================
function escHtml(str) {
  if (!str) return "";
  var div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

function truncate(str, len) {
  if (!str) return "-";
  return str.length > len ? str.slice(0, len) + "..." : str;
}

function formatDate(dateStr) {
  if (!dateStr) return "-";
  var d = new Date(dateStr);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

// ==================== 应用初始化 ====================
async function initApp() {
  bindEvents();
  await loadShipments();
  setTimeout(checkOverdueNotifications, 2000);
}

// ==================== 启动 ====================
function init() {
  if (!initSupabase()) {
    var errEl = document.getElementById("auth-error");
    errEl.textContent = "请先在 app.js 中配置 Supabase 连接信息";
    errEl.classList.remove("hidden");
    return;
  }
  setupAuth();
}

document.addEventListener("DOMContentLoaded", init);
