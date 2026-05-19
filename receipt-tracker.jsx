import { useState, useRef, useCallback, useEffect } from "react";

const CATEGORIES = ["餐饮", "交通", "住宿", "购物", "娱乐", "医疗", "其他"];
const CATEGORY_COLORS = {
  餐饮: "#FF6B35",
  交通: "#4ECDC4",
  住宿: "#45B7D1",
  购物: "#96CEB4",
  娱乐: "#FFEAA7",
  医疗: "#DDA0DD",
  其他: "#B0B0B0",
};
const MODEL_OPTIONS = [
  { value: "gpt-5.4", label: "gpt-5.4" },
  { value: "gpt-5.4-mini", label: "gpt-5.4-mini" },
  { value: "gpt-5-mini", label: "gpt-5-mini" },
  { value: "model-router", label: "model-router" },
  { value: "custom", label: "自定义 deployment" },
];
const RECEIPTS_KEY = "receipt_tracker_react_receipts_v1";
const AZURE_CONFIG_KEY = "receipt_tracker_react_azure_v1";
const DEFAULT_CONFIG = {
  endpoint: "",
  apiKey: "",
  modelPreset: "gpt-5.4",
  customModel: "",
};
const FONTS = `@import url('https://fonts.googleapis.com/css2?family=Bebas+Neue&family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@300;400;500;600&display=swap');`;

function readJsonStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function normalizeAzureEndpoint(endpoint) {
  let normalized = String(endpoint || "").trim();
  if (!normalized) return "";
  try {
    const url = new URL(normalized);
    normalized = `${url.origin}${url.pathname}`;
  } catch {
    // Keep the raw value if URL parsing fails so validation can surface it.
  }
  return normalized
    .replace(/\/+$/, "")
    .replace(/\/openai\/responses$/i, "")
    .replace(/\/openai\/v1\/responses$/i, "")
    .replace(/\/openai\/deployments\/[^/]+\/responses$/i, "")
    .replace(/\/openai\/v1$/i, "")
    .replace(/\/openai$/i, "");
}

function getSelectedModel(config) {
  if (!config) return "";
  return config.modelPreset === "custom"
    ? String(config.customModel || "").trim()
    : String(config.modelPreset || "").trim();
}

function isAzureConfigReady(config) {
  return !!(
    normalizeAzureEndpoint(config?.endpoint) &&
    config?.apiKey &&
    getSelectedModel(config)
  );
}

function extractResponseText(data) {
  if (typeof data?.output_text === "string" && data.output_text.trim()) {
    return data.output_text;
  }
  const textParts = [];
  (data?.output || []).forEach((item) => {
    (item?.content || []).forEach((part) => {
      if (typeof part?.text === "string") textParts.push(part.text);
    });
  });
  return textParts.join("\n").trim();
}

async function parseReceiptWithAzure(base64Image, mediaType, config) {
  const endpoint = normalizeAzureEndpoint(config.endpoint);
  const model = getSelectedModel(config);
  const response = await fetch(`${endpoint}/openai/v1/responses`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-key": config.apiKey,
    },
    body: JSON.stringify({
      model,
      max_output_tokens: 1200,
      input: [
        {
          role: "user",
          content: [
            {
              type: "input_text",
              text: `分析这张收据/小票图片，提取以下信息并只返回 JSON，不要有任何其他文字：
{
  "merchant": "商家名称",
  "date": "日期(YYYY-MM-DD格式，如果没有则用今天)",
  "amount_usd": 金额数字(美元，只要数字),
  "category": "分类(从以下选择：餐饮/交通/住宿/购物/娱乐/医疗/其他)",
  "items": "主要消费项目简述",
  "payment_method": "支付方式(如 Credit Card/Cash/等)",
  "line_items": [
    { "name": "项目名称", "qty": 数量, "amount": 金额 }
  ]
}`,
            },
            {
              type: "input_image",
              image_url: `data:${mediaType};base64,${base64Image}`,
            },
          ],
        },
      ],
    }),
  });

  const data = await response.json();
  if (!response.ok || data?.error) {
    throw new Error(data?.error?.message || `HTTP ${response.status}`);
  }

  const text = extractResponseText(data);
  return JSON.parse(text.replace(/```json|```/g, "").trim());
}

export default function ReceiptTracker() {
  const [receipts, setReceipts] = useState(() =>
    readJsonStorage(RECEIPTS_KEY, [])
  );
  const [loading, setLoading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [filterCategory, setFilterCategory] = useState("全部");
  const [sortBy, setSortBy] = useState("date_desc");
  const [selectedReceipt, setSelectedReceipt] = useState(null);
  const [azureConfig, setAzureConfig] = useState(() =>
    ({ ...DEFAULT_CONFIG, ...readJsonStorage(AZURE_CONFIG_KEY, {}) })
  );
  const [configDraft, setConfigDraft] = useState(() =>
    ({ ...DEFAULT_CONFIG, ...readJsonStorage(AZURE_CONFIG_KEY, {}) })
  );
  const [showConfig, setShowConfig] = useState(
    () => !isAzureConfigReady({ ...DEFAULT_CONFIG, ...readJsonStorage(AZURE_CONFIG_KEY, {}) })
  );
  const fileRef = useRef(null);

  useEffect(() => {
    localStorage.setItem(RECEIPTS_KEY, JSON.stringify(receipts));
  }, [receipts]);

  useEffect(() => {
    localStorage.setItem(AZURE_CONFIG_KEY, JSON.stringify(azureConfig));
  }, [azureConfig]);

  useEffect(() => {
    if (!selectedReceipt) return;
    const latest = receipts.find((receipt) => receipt.id === selectedReceipt.id) || null;
    setSelectedReceipt(latest);
  }, [receipts, selectedReceipt]);

  const processFile = useCallback(
    async (file) => {
      if (!file || !file.type.startsWith("image/")) return;
      if (!isAzureConfigReady(azureConfig)) {
        setConfigDraft(azureConfig);
        setShowConfig(true);
        return;
      }

      setLoading(true);
      const reader = new FileReader();
      reader.onload = async (event) => {
        const previewUrl = event.target.result;
        const base64 = previewUrl.split(",")[1];
        try {
          const parsed = await parseReceiptWithAzure(base64, file.type, azureConfig);
          const lineItems = Array.isArray(parsed.line_items)
            ? parsed.line_items.map((item, index) => ({
                id: `${Date.now()}-${index}`,
                name: item?.name || "",
                qty: Number(item?.qty) || 1,
                amount: Number(item?.amount) || 0,
              }))
            : [];

          const nextReceipt = {
            id: Date.now() + Math.random(),
            merchant: parsed.merchant || "未知商家",
            date: parsed.date || new Date().toISOString().split("T")[0],
            amount_usd: parseFloat(parsed.amount_usd) || 0,
            category: CATEGORIES.includes(parsed.category) ? parsed.category : "其他",
            items:
              parsed.items ||
              lineItems.map((item) => item.name).filter(Boolean).join(", "),
            payment_method: parsed.payment_method || "",
            line_items: lineItems,
            image: previewUrl,
          };
          setReceipts((prev) => [nextReceipt, ...prev]);
        } catch {
          const nextReceipt = {
            id: Date.now() + Math.random(),
            merchant: file.name.replace(/\.[^.]+$/, ""),
            date: new Date().toISOString().split("T")[0],
            amount_usd: 0,
            category: "其他",
            items: "解析失败，请手动编辑",
            payment_method: "",
            line_items: [],
            image: previewUrl,
          };
          setReceipts((prev) => [nextReceipt, ...prev]);
        } finally {
          setLoading(false);
        }
      };
      reader.readAsDataURL(file);
    },
    [azureConfig]
  );

  const handleDrop = useCallback(
    (event) => {
      event.preventDefault();
      setDragOver(false);
      Array.from(event.dataTransfer.files).forEach(processFile);
    },
    [processFile]
  );

  const handleFileInput = (event) => {
    Array.from(event.target.files).forEach(processFile);
    event.target.value = "";
  };

  const updateReceipt = (id, field, value) => {
    setReceipts((prev) =>
      prev.map((receipt) =>
        receipt.id === id
          ? {
              ...receipt,
              [field]:
                field === "amount_usd" ? parseFloat(value) || 0 : value,
            }
          : receipt
      )
    );
  };

  const deleteReceipt = (id) => {
    setReceipts((prev) => prev.filter((receipt) => receipt.id !== id));
    setSelectedReceipt((prev) => (prev?.id === id ? null : prev));
  };

  const saveConfig = () => {
    const normalized = {
      ...configDraft,
      endpoint: normalizeAzureEndpoint(configDraft.endpoint),
      apiKey: configDraft.apiKey.trim(),
      customModel: configDraft.customModel.trim(),
    };
    if (!normalized.endpoint.startsWith("https://")) return;
    if (!normalized.apiKey) return;
    if (!getSelectedModel(normalized)) return;
    setAzureConfig(normalized);
    setConfigDraft(normalized);
    setShowConfig(false);
  };

  const filtered = receipts.filter(
    (receipt) =>
      filterCategory === "全部" || receipt.category === filterCategory
  );

  const sorted = [...filtered].sort((a, b) => {
    if (sortBy === "date_desc") return new Date(b.date) - new Date(a.date);
    if (sortBy === "date_asc") return new Date(a.date) - new Date(b.date);
    if (sortBy === "amount_desc") return b.amount_usd - a.amount_usd;
    if (sortBy === "amount_asc") return a.amount_usd - b.amount_usd;
    return 0;
  });

  const totalUSD = receipts.reduce((sum, receipt) => sum + receipt.amount_usd, 0);
  const totalCNY = totalUSD * 7.25;
  const byCategory = CATEGORIES.map((category) => ({
    name: category,
    total: receipts
      .filter((receipt) => receipt.category === category)
      .reduce((sum, receipt) => sum + receipt.amount_usd, 0),
    count: receipts.filter((receipt) => receipt.category === category).length,
  })).filter((category) => category.count > 0);

  return (
    <>
      <style>{FONTS}</style>
      <style>{`
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { background: #0a0a0a; }
        ::-webkit-scrollbar { width: 4px; }
        ::-webkit-scrollbar-track { background: #111; }
        ::-webkit-scrollbar-thumb { background: #333; border-radius: 2px; }
        .app { min-height: 100vh; background: #0a0a0a; color: #e8e8e0; font-family: 'IBM Plex Sans', sans-serif; }
        .header { border-bottom: 1px solid #1e1e1e; padding: 0 32px; display: flex; align-items: center; gap: 24px; height: 64px; }
        .logo { font-family: 'Bebas Neue', sans-serif; font-size: 28px; letter-spacing: 3px; color: #f0e040; }
        .subtitle { font-family: 'IBM Plex Mono', monospace; font-size: 11px; color: #444; letter-spacing: 2px; text-transform: uppercase; }
        .header-actions { margin-left: auto; display: flex; align-items: center; gap: 10px; }
        .config-btn { background: transparent; border: 1px solid #222; color: #888; padding: 8px 12px; font-family: 'IBM Plex Mono', monospace; font-size: 11px; border-radius: 3px; cursor: pointer; }
        .config-btn:hover { color: #e8e8e0; border-color: #555; }
        .config-badge { font-family: 'IBM Plex Mono', monospace; font-size: 10px; color: #666; }
        .main { display: grid; grid-template-columns: 280px 1fr; min-height: calc(100vh - 64px); }
        .sidebar { border-right: 1px solid #1e1e1e; padding: 24px; display: flex; flex-direction: column; gap: 24px; }
        .stat-card { background: #111; border: 1px solid #1e1e1e; border-radius: 4px; padding: 16px; }
        .stat-label { font-family: 'IBM Plex Mono', monospace; font-size: 10px; color: #555; text-transform: uppercase; letter-spacing: 1.5px; margin-bottom: 6px; }
        .stat-value { font-family: 'Bebas Neue', sans-serif; font-size: 36px; color: #f0e040; letter-spacing: 1px; }
        .stat-sub { font-family: 'IBM Plex Mono', monospace; font-size: 11px; color: #444; margin-top: 2px; }
        .section-title { font-family: 'IBM Plex Mono', monospace; font-size: 10px; color: #444; text-transform: uppercase; letter-spacing: 2px; padding-bottom: 8px; border-bottom: 1px solid #1a1a1a; }
        .cat-item { display: flex; align-items: center; gap: 8px; padding: 6px 0; cursor: pointer; border-radius: 3px; transition: all 0.15s; }
        .cat-dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
        .cat-name { font-size: 13px; color: #888; flex: 1; transition: color 0.15s; }
        .cat-item:hover .cat-name, .cat-item.active .cat-name { color: #e8e8e0; }
        .cat-amount { font-family: 'IBM Plex Mono', monospace; font-size: 12px; color: #555; }
        .content { padding: 24px; display: flex; flex-direction: column; gap: 16px; overflow: hidden; }
        .toolbar { display: flex; align-items: center; gap: 12px; }
        .upload-btn { background: #f0e040; color: #0a0a0a; border: none; padding: 8px 20px; font-family: 'IBM Plex Mono', monospace; font-size: 12px; font-weight: 600; letter-spacing: 1px; cursor: pointer; border-radius: 3px; text-transform: uppercase; transition: all 0.15s; }
        .upload-btn:hover { background: #ffe000; transform: translateY(-1px); }
        .upload-btn:disabled { opacity: 0.5; cursor: not-allowed; transform: none; }
        select { background: #111; border: 1px solid #222; color: #888; padding: 8px 12px; font-family: 'IBM Plex Mono', monospace; font-size: 11px; border-radius: 3px; cursor: pointer; }
        select:focus, .config-input:focus { outline: none; border-color: #f0e040; }
        .count-badge { font-family: 'IBM Plex Mono', monospace; font-size: 11px; color: #444; margin-left: auto; }
        .drop-zone { border: 1px dashed #2a2a2a; border-radius: 4px; padding: 32px; text-align: center; transition: all 0.2s; cursor: pointer; }
        .drop-zone.over { border-color: #f0e040; background: rgba(240,224,64,0.03); }
        .drop-icon { font-size: 32px; margin-bottom: 8px; }
        .drop-text { font-family: 'IBM Plex Mono', monospace; font-size: 12px; color: #333; }
        .loading-bar { height: 2px; background: #1a1a1a; border-radius: 1px; overflow: hidden; }
        .loading-bar-fill { height: 100%; background: linear-gradient(90deg, transparent, #f0e040, transparent); animation: loading 1.2s infinite; }
        @keyframes loading { 0% { transform: translateX(-100%); } 100% { transform: translateX(200%); } }
        .table-wrap { overflow: auto; flex: 1; }
        table { width: 100%; border-collapse: collapse; }
        thead tr { border-bottom: 1px solid #1e1e1e; }
        th { font-family: 'IBM Plex Mono', monospace; font-size: 10px; color: #444; text-transform: uppercase; letter-spacing: 1.5px; padding: 10px 12px; text-align: left; font-weight: 500; white-space: nowrap; }
        tbody tr { border-bottom: 1px solid #131313; transition: background 0.1s; cursor: pointer; }
        tbody tr:hover { background: #111; }
        tbody tr.selected { background: #151500; }
        td { padding: 12px; font-size: 13px; color: #888; vertical-align: middle; }
        td.primary { color: #e8e8e0; }
        .receipt-thumb { width: 36px; height: 36px; object-fit: cover; border-radius: 3px; border: 1px solid #222; }
        .cat-tag { display: inline-flex; align-items: center; gap: 5px; padding: 3px 8px; border-radius: 2px; font-family: 'IBM Plex Mono', monospace; font-size: 10px; }
        .amount-cell { font-family: 'IBM Plex Mono', monospace; font-size: 14px; font-weight: 600; color: #f0e040 !important; }
        .edit-input { background: transparent; border: none; border-bottom: 1px solid #333; color: #e8e8e0; font-family: 'IBM Plex Sans', sans-serif; font-size: 13px; width: 100%; padding: 2px 4px; outline: none; }
        .edit-input:focus { border-bottom-color: #f0e040; }
        .delete-btn { background: none; border: none; color: #333; cursor: pointer; font-size: 16px; padding: 4px; border-radius: 3px; transition: all 0.15s; }
        .delete-btn:hover { color: #ff4444; background: rgba(255,68,68,0.1); }
        .detail-panel { position: fixed; right: 0; top: 64px; width: 340px; height: calc(100vh - 64px); background: #0d0d0d; border-left: 1px solid #1e1e1e; padding: 24px; overflow-y: auto; z-index: 10; display: flex; flex-direction: column; gap: 16px; }
        .detail-img { width: 100%; border-radius: 4px; border: 1px solid #1e1e1e; }
        .detail-field { display: flex; flex-direction: column; gap: 4px; }
        .detail-label { font-family: 'IBM Plex Mono', monospace; font-size: 10px; color: #444; text-transform: uppercase; letter-spacing: 1.5px; }
        .detail-value { font-size: 14px; color: #e8e8e0; }
        .line-items { display: grid; gap: 6px; }
        .line-item { display: flex; justify-content: space-between; gap: 12px; padding: 8px 10px; background: #111; border: 1px solid #1b1b1b; border-radius: 3px; font-size: 12px; }
        .close-btn { background: none; border: none; color: #555; cursor: pointer; font-size: 20px; align-self: flex-end; padding: 4px; }
        .close-btn:hover { color: #e8e8e0; }
        .empty-state { text-align: center; padding: 80px 32px; }
        .empty-icon { font-size: 48px; margin-bottom: 16px; opacity: 0.3; }
        .empty-text { font-family: 'IBM Plex Mono', monospace; font-size: 13px; color: #333; }
        .modal-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.78); display: flex; align-items: center; justify-content: center; z-index: 50; padding: 24px; }
        .config-modal { width: 520px; max-width: 100%; background: #0f0f0f; border: 1px solid #242424; border-radius: 6px; padding: 28px; display: grid; gap: 14px; }
        .config-title { font-family: 'Bebas Neue', sans-serif; font-size: 32px; color: #f0e040; letter-spacing: 2px; }
        .config-copy { font-family: 'IBM Plex Mono', monospace; font-size: 11px; color: #666; line-height: 1.8; }
        .config-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
        .config-field { display: grid; gap: 6px; }
        .config-field label { font-family: 'IBM Plex Mono', monospace; font-size: 10px; color: #555; text-transform: uppercase; letter-spacing: 1.4px; }
        .config-input { width: 100%; background: #111; border: 1px solid #222; color: #e8e8e0; padding: 10px 12px; border-radius: 4px; font-family: 'IBM Plex Mono', monospace; font-size: 12px; }
        .config-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 4px; }
        .ghost-btn { background: transparent; border: 1px solid #222; color: #888; padding: 9px 12px; border-radius: 4px; cursor: pointer; font-family: 'IBM Plex Mono', monospace; font-size: 11px; }
        .ghost-btn:hover { color: #e8e8e0; border-color: #555; }
        .primary-btn { background: #f0e040; border: none; color: #0a0a0a; padding: 9px 14px; border-radius: 4px; cursor: pointer; font-family: 'IBM Plex Mono', monospace; font-size: 11px; font-weight: 600; }
        .primary-btn:disabled { opacity: 0.5; cursor: not-allowed; }
      `}</style>

      <div className="app">
        <header className="header">
          <div className="logo">RECEIPT LOG</div>
          <div className="subtitle">Azure OpenAI Trip Tracker</div>
          <div className="header-actions">
            <div className="config-badge">
              {isAzureConfigReady(azureConfig)
                ? `Azure: ${getSelectedModel(azureConfig)}`
                : "Azure: 未配置"}
            </div>
            <button className="config-btn" onClick={() => setShowConfig(true)}>
              Azure 配置
            </button>
          </div>
        </header>

        <div className="main">
          <aside className="sidebar">
            <div className="stat-card">
              <div className="stat-label">Total Spent</div>
              <div className="stat-value">${totalUSD.toFixed(2)}</div>
              <div className="stat-sub">≈ ¥{totalCNY.toFixed(0)} CNY</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Receipts</div>
              <div className="stat-value">{receipts.length}</div>
              <div className="stat-sub">
                {receipts.length > 0
                  ? `Avg $${(totalUSD / receipts.length).toFixed(2)}`
                  : "No receipts yet"}
              </div>
            </div>

            <div>
              <div className="section-title" style={{ marginBottom: 12 }}>
                By Category
              </div>
              <div
                className={`cat-item ${filterCategory === "全部" ? "active" : ""}`}
                onClick={() => setFilterCategory("全部")}
              >
                <div className="cat-dot" style={{ background: "#f0e040" }} />
                <span className="cat-name">全部</span>
                <span className="cat-amount">{receipts.length}</span>
              </div>
              {byCategory.map((category) => (
                <div
                  key={category.name}
                  className={`cat-item ${filterCategory === category.name ? "active" : ""}`}
                  onClick={() => setFilterCategory(category.name)}
                >
                  <div
                    className="cat-dot"
                    style={{ background: CATEGORY_COLORS[category.name] }}
                  />
                  <span className="cat-name">{category.name}</span>
                  <span className="cat-amount">${category.total.toFixed(0)}</span>
                </div>
              ))}
            </div>
          </aside>

          <main className="content">
            <div className="toolbar">
              <button
                className="upload-btn"
                disabled={loading || !isAzureConfigReady(azureConfig)}
                onClick={() => fileRef.current?.click()}
              >
                {loading ? "解析中..." : "+ 上传收据"}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                multiple
                style={{ display: "none" }}
                onChange={handleFileInput}
              />
              <select value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
                <option value="date_desc">日期 ↓</option>
                <option value="date_asc">日期 ↑</option>
                <option value="amount_desc">金额 ↓</option>
                <option value="amount_asc">金额 ↑</option>
              </select>
              <span className="count-badge">{sorted.length} records</span>
            </div>

            {loading && (
              <div className="loading-bar">
                <div className="loading-bar-fill" />
              </div>
            )}

            <div
              className={`drop-zone ${dragOver ? "over" : ""}`}
              onDragOver={(event) => {
                event.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              onClick={() => {
                if (!isAzureConfigReady(azureConfig)) {
                  setConfigDraft(azureConfig);
                  setShowConfig(true);
                  return;
                }
                fileRef.current?.click();
              }}
            >
              <div className="drop-icon">📄</div>
              <div className="drop-text">
                拖拽收据图片到此处，或点击上传 · Azure OpenAI 解析
              </div>
            </div>

            {sorted.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon">🧾</div>
                <div className="empty-text">
                  No receipts yet. Configure Azure and upload your first one.
                </div>
              </div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th></th>
                      <th>商家</th>
                      <th>日期</th>
                      <th>金额 (USD)</th>
                      <th>分类</th>
                      <th>明细</th>
                      <th>支付方式</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {sorted.map((receipt) => (
                      <tr
                        key={receipt.id}
                        className={selectedReceipt?.id === receipt.id ? "selected" : ""}
                        onClick={() =>
                          setSelectedReceipt(
                            selectedReceipt?.id === receipt.id ? null : receipt
                          )
                        }
                      >
                        <td>
                          {receipt.image && (
                            <img src={receipt.image} alt="" className="receipt-thumb" />
                          )}
                        </td>
                        <td className="primary" onClick={(event) => event.stopPropagation()}>
                          {editingId === receipt.id ? (
                            <input
                              className="edit-input"
                              value={receipt.merchant}
                              onChange={(event) =>
                                updateReceipt(receipt.id, "merchant", event.target.value)
                              }
                              onBlur={() => setEditingId(null)}
                              autoFocus
                            />
                          ) : (
                            <span onDoubleClick={() => setEditingId(receipt.id)}>
                              {receipt.merchant}
                            </span>
                          )}
                        </td>
                        <td onClick={(event) => event.stopPropagation()}>
                          <input
                            className="edit-input"
                            type="date"
                            value={receipt.date}
                            onChange={(event) =>
                              updateReceipt(receipt.id, "date", event.target.value)
                            }
                            style={{ width: 130 }}
                          />
                        </td>
                        <td className="amount-cell" onClick={(event) => event.stopPropagation()}>
                          $<input
                            className="edit-input"
                            type="number"
                            value={receipt.amount_usd}
                            onChange={(event) =>
                              updateReceipt(
                                receipt.id,
                                "amount_usd",
                                parseFloat(event.target.value) || 0
                              )
                            }
                            style={{ width: 70 }}
                          />
                        </td>
                        <td onClick={(event) => event.stopPropagation()}>
                          <div
                            className="cat-tag"
                            style={{
                              background: `${CATEGORY_COLORS[receipt.category]}22`,
                              color: CATEGORY_COLORS[receipt.category],
                              border: `1px solid ${CATEGORY_COLORS[receipt.category]}44`,
                            }}
                          >
                            <select
                              value={receipt.category}
                              onChange={(event) =>
                                updateReceipt(receipt.id, "category", event.target.value)
                              }
                              style={{
                                background: "transparent",
                                border: "none",
                                color: CATEGORY_COLORS[receipt.category],
                                fontFamily: "'IBM Plex Mono', monospace",
                                fontSize: 10,
                                cursor: "pointer",
                                padding: 0,
                              }}
                            >
                              {CATEGORIES.map((category) => (
                                <option
                                  key={category}
                                  value={category}
                                  style={{ background: "#111", color: "#e8e8e0" }}
                                >
                                  {category}
                                </option>
                              ))}
                            </select>
                          </div>
                        </td>
                        <td onClick={(event) => event.stopPropagation()}>
                          {editingId === `items-${receipt.id}` ? (
                            <input
                              className="edit-input"
                              value={receipt.items}
                              onChange={(event) =>
                                updateReceipt(receipt.id, "items", event.target.value)
                              }
                              onBlur={() => setEditingId(null)}
                              autoFocus
                            />
                          ) : (
                            <span
                              onDoubleClick={() => setEditingId(`items-${receipt.id}`)}
                              style={{ fontSize: 12, color: "#666" }}
                            >
                              {receipt.items || "—"}
                            </span>
                          )}
                        </td>
                        <td style={{ fontSize: 12 }}>
                          {receipt.payment_method || "—"}
                        </td>
                        <td onClick={(event) => event.stopPropagation()}>
                          <button className="delete-btn" onClick={() => deleteReceipt(receipt.id)}>
                            ×
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </main>
        </div>

        {selectedReceipt && (
          <div className="detail-panel">
            <button className="close-btn" onClick={() => setSelectedReceipt(null)}>
              ×
            </button>
            {selectedReceipt.image && (
              <img src={selectedReceipt.image} alt="receipt" className="detail-img" />
            )}
            <div className="detail-field">
              <div className="detail-label">Merchant</div>
              <div className="detail-value">{selectedReceipt.merchant}</div>
            </div>
            <div className="detail-field">
              <div className="detail-label">Amount</div>
              <div
                className="detail-value"
                style={{
                  color: "#f0e040",
                  fontFamily: "'Bebas Neue', sans-serif",
                  fontSize: 28,
                }}
              >
                ${selectedReceipt.amount_usd.toFixed(2)}
                <span
                  style={{
                    fontSize: 14,
                    color: "#555",
                    fontFamily: "'IBM Plex Mono', monospace",
                    marginLeft: 8,
                  }}
                >
                  ≈ ¥{(selectedReceipt.amount_usd * 7.25).toFixed(0)}
                </span>
              </div>
            </div>
            <div className="detail-field">
              <div className="detail-label">Date</div>
              <div className="detail-value">{selectedReceipt.date}</div>
            </div>
            <div className="detail-field">
              <div className="detail-label">Category</div>
              <div
                className="cat-tag"
                style={{
                  background: `${CATEGORY_COLORS[selectedReceipt.category]}22`,
                  color: CATEGORY_COLORS[selectedReceipt.category],
                  border: `1px solid ${CATEGORY_COLORS[selectedReceipt.category]}44`,
                  display: "inline-flex",
                }}
              >
                {selectedReceipt.category}
              </div>
            </div>
            <div className="detail-field">
              <div className="detail-label">Items</div>
              <div className="detail-value" style={{ fontSize: 13, color: "#888" }}>
                {selectedReceipt.items || "—"}
              </div>
            </div>
            <div className="detail-field">
              <div className="detail-label">Payment</div>
              <div className="detail-value">
                {selectedReceipt.payment_method || "—"}
              </div>
            </div>
            <div className="detail-field">
              <div className="detail-label">Line Items</div>
              {selectedReceipt.line_items?.length ? (
                <div className="line-items">
                  {selectedReceipt.line_items.map((item) => (
                    <div className="line-item" key={item.id}>
                      <span>{item.name || "未命名项目"}</span>
                      <span>
                        {item.qty || 1} × ${Number(item.amount || 0).toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="detail-value" style={{ color: "#666" }}>
                  —
                </div>
              )}
            </div>
          </div>
        )}

        {showConfig && (
          <div className="modal-backdrop">
            <div className="config-modal">
              <div className="config-title">Azure OpenAI</div>
              <div className="config-copy">
                这个版本已经从 Anthropic 改成 Azure OpenAI。
                `model` 字段默认使用 deployment name，所以如果你的部署名不是
                `gpt-5.4`，请改成自定义 deployment。
              </div>
              <div className="config-field">
                <label>Azure Endpoint</label>
                <input
                  className="config-input"
                  value={configDraft.endpoint}
                  onChange={(event) =>
                    setConfigDraft((prev) => ({
                      ...prev,
                      endpoint: event.target.value,
                    }))
                  }
                  placeholder="https://YOUR-RESOURCE.openai.azure.com"
                />
              </div>
              <div className="config-grid">
                <div className="config-field">
                  <label>Azure API Key</label>
                  <input
                    type="password"
                    className="config-input"
                    value={configDraft.apiKey}
                    onChange={(event) =>
                      setConfigDraft((prev) => ({
                        ...prev,
                        apiKey: event.target.value,
                      }))
                    }
                    placeholder="Azure API Key"
                  />
                </div>
                <div className="config-field">
                  <label>Deployment / Model</label>
                  <select
                    className="config-input"
                    value={configDraft.modelPreset}
                    onChange={(event) =>
                      setConfigDraft((prev) => ({
                        ...prev,
                        modelPreset: event.target.value,
                      }))
                    }
                  >
                    {MODEL_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {configDraft.modelPreset === "custom" && (
                <div className="config-field">
                  <label>Custom Deployment Name</label>
                  <input
                    className="config-input"
                    value={configDraft.customModel}
                    onChange={(event) =>
                      setConfigDraft((prev) => ({
                        ...prev,
                        customModel: event.target.value,
                      }))
                    }
                    placeholder="例如 receipt-parser-prod"
                  />
                </div>
              )}
              <div className="config-actions">
                <button
                  className="ghost-btn"
                  onClick={() => setShowConfig(false)}
                  disabled={!isAzureConfigReady(azureConfig)}
                >
                  关闭
                </button>
                <button
                  className="primary-btn"
                  onClick={saveConfig}
                  disabled={
                    !normalizeAzureEndpoint(configDraft.endpoint).startsWith("https://") ||
                    !configDraft.apiKey.trim() ||
                    !getSelectedModel(configDraft)
                  }
                >
                  保存配置
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
