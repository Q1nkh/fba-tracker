/* ============================================================
   Vercel Serverless Function - 货代系统数据同步代理
   代理 cherry.nextsls.com API，解决跨域问题
   ============================================================ */

const FORWARDER_BASE = "http://cherry.nextsls.com";

async function loginToForwarder(username, password) {
  // 尝试通过 API 登录
  const loginUrl = `${FORWARDER_BASE}/tms/wos/auth/login`;
  
  // 先获取登录页面以提取 CSRF token (如果有)
  const loginPageRes = await fetch(`${FORWARDER_BASE}/tms/wos/login`);
  const loginPageHtml = await loginPageRes.text();
  
  // 尝试通过 API 登录
  const formData = new URLSearchParams();
  formData.append("username", username);
  formData.append("password", password);

  const loginRes = await fetch(loginUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "Accept": "application/json, text/plain, */*",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
    },
    body: formData.toString(),
    redirect: "manual"
  });

  // 获取 cookies
  const cookies = loginRes.headers.get("set-cookie") || "";
  
  // 检查是否成功 (可能返回重定向或 JSON)
  if (loginRes.status === 302 || loginRes.status === 200) {
    return { success: true, cookies };
  }

  // 尝试 JSON 响应
  try {
    const json = await loginRes.json();
    if (json.code === 0 || json.success) {
      return { success: true, cookies, token: json.token || json.data?.token };
    }
    return { success: false, error: json.message || "登录失败" };
  } catch {
    return { success: false, error: `登录返回异常状态: ${loginRes.status}` };
  }
}

async function fetchForwarderData(cookies, token) {
  // 尝试多个可能的 API 端点
  const headers = {
    "Cookie": cookies,
    "Accept": "application/json",
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
  };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const endpoints = [
    "/rest/shipment/list",
    "/rest/tracking/list", 
    "/rest/order/list",
    "/tms/wos/home",
    "/rest/dashboard/data"
  ];

  for (const endpoint of endpoints) {
    try {
      const res = await fetch(`${FORWARDER_BASE}${endpoint}`, { headers });
      if (res.ok) {
        const data = await res.json();
        if (data && (data.data || data.list || Array.isArray(data))) {
          return parseShipmentData(data);
        }
      }
    } catch {
      continue;
    }
  }

  return [];
}

function parseShipmentData(rawData) {
  const items = rawData.data || rawData.list || (Array.isArray(rawData) ? rawData : []);
  
  return items.map(item => ({
    tracking_code: item.tracking_code || item.trackingCode || item.awb || "",
    shipment_id: item.shipment_id || item.shipmentId || item.reference || "",
    status: mapForwarderStatus(item.status || item.state || ""),
    date: item.date || item.update_time || item.updateTime || "",
    location: item.location || item.current_location || "",
    description: item.description || item.remark || item.note || ""
  }));
}

function mapForwarderStatus(fwdStatus) {
  const statusMap = {
    "已创建": "created",
    "已发货": "shipped",
    "已到仓": "arrived_forwarder",
    "已离港": "departed",
    "已到港": "arrived_port",
    "清关中": "customs",
    "陆运中": "inland_transit",
    "已提柜": "container_picked",
    "已入仓": "checked_in",
    "created": "created",
    "shipped": "shipped",
    "departed": "departed",
    "arrived": "arrived_port",
    "customs": "customs",
    "delivered": "checked_in"
  };
  
  const lower = (fwdStatus || "").toLowerCase().trim();
  for (const [key, value] of Object.entries(statusMap)) {
    if (lower.includes(key.toLowerCase())) return value;
  }
  return null;
}

// ==================== Vercel Handler ====================
export default async function handler(req, res) {
  // CORS
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { username, password, action } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: "缺少用户名或密码" });
  }

  try {
    // 登录货代系统
    const loginResult = await loginToForwarder(username, password);
    if (!loginResult.success) {
      return res.status(401).json({ error: loginResult.error });
    }

    if (action === "sync") {
      const data = await fetchForwarderData(loginResult.cookies, loginResult.token);
      return res.status(200).json({ success: true, data, count: data.length });
    }

    return res.status(200).json({ success: true, message: "连接成功" });
  } catch (err) {
    return res.status(500).json({ error: err.message || "服务器内部错误" });
  }
}
