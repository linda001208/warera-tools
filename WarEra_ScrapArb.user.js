// ==UserScript==
// @name         War Era工具
// @namespace    https://app.warera.io/
// @version      2.5.0
// @description  废料价换算拆解价、实时市场行情与金/PP收益排行、按输出能力推荐战斗场次、绿~红全品质门槛与版本更新
// @updateURL    https://raw.githubusercontent.com/linda001208/warera-tools/main/WarEra_ScrapArb.user.js
// @downloadURL  https://raw.githubusercontent.com/linda001208/warera-tools/main/WarEra_ScrapArb.user.js
// @match        https://app.warera.io/*
// @run-at       document-idle
// @grant        GM_xmlhttpRequest
// @connect      warera.unikhorne.dev
// @connect      api2.warera.io
// @connect      raw.githubusercontent.com
// @connect      127.0.0.1
// @noframes
// ==/UserScript==

(function () {
  "use strict";

  var CHANNEL = "war-era-tool";
  var VERSION = "2.5.0";
  var DEFAULT_UPDATE_URL = "https://raw.githubusercontent.com/linda001208/warera-tools/main/WarEra_ScrapArb.user.js";
  var PREF_KEY = "we-tool-prefs-v1";

  /* ===================== 品质定义（白→红） ===================== */
  var QUALITY = [
    { t: 1, cn: "普通", en: "Common", color: "#d6d9e0", bg: "#3a3f4a", scrap: 6 },
    { t: 2, cn: "精良", en: "Uncommon", color: "#7fe0b0", bg: "#1f4d3a", scrap: 18 },
    { t: 3, cn: "稀有", en: "Rare", color: "#8ec5ff", bg: "#1c3f63", scrap: 54 },
    { t: 4, cn: "史诗", en: "Epic", color: "#d8b6ff", bg: "#4a2f6b", scrap: 162 },
    { t: 5, cn: "传说", en: "Legendary", color: "#ffd09a", bg: "#6b441c", scrap: 486 },
    { t: 6, cn: "神话", en: "Mythic", color: "#ffabc0", bg: "#6b2330", scrap: 1458 }
  ];
  var ITEM_CN = {
    knife: "匕首", gun: "手枪", rifle: "步枪", sniper: "狙击枪", tank: "坦克", jet: "战机",
    helmet: "头盔", chest: "胸甲", gloves: "手套", pants: "护腿", boots: "靴子"
  };
  function itemLabel(code) {
    if (ITEM_CN[code]) return ITEM_CN[code];
    var m = /^([a-z]+)([1-6])$/.exec(code || "");
    if (m && ITEM_CN[m[1]]) return ITEM_CN[m[1]] + m[2] + "级";
    return code || "?";
  }
  function qual(t) { return QUALITY[(t || 1) - 1] || QUALITY[0]; }
  function fmtDmg(v) {
    if (v == null || !isFinite(v)) return "—";
    if (v >= 1e9) return (v / 1e9).toFixed(2) + "B";
    if (v >= 1e6) return (v / 1e6).toFixed(2) + "M";
    if (v >= 1e3) return (v / 1e3).toFixed(1) + "k";
    return String(Math.round(v));
  }
  function fmtLeft(sec) {
    if (!isFinite(sec)) return "—";
    if (sec <= 0) return "即将结算";
    var m = Math.round(sec / 60);
    if (m < 60) return m + "分";
    var h = Math.floor(m / 60);
    return h + "时" + (m % 60) + "分";
  }
  function flagEmoji(cc) {
    if (!cc || cc.length !== 2) return "";
    var u = cc.toUpperCase();
    return String.fromCodePoint(127397 + u.charCodeAt(0)) + String.fromCodePoint(127397 + u.charCodeAt(1));
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  /* ===================== 市场行情 / 配方（金/PP） ===================== */
  // 原料：名称 + 每单位所需生产点数
  var MARKET_RAW = {
    grain: { cn: "谷物", pp: 1 },
    livestock: { cn: "牲畜", pp: 20 },
    limestone: { cn: "石灰石", pp: 1 },
    fish: { cn: "鱼", pp: 40 },
    iron: { cn: "铁", pp: 1 },
    coca: { cn: "古柯", pp: 1 },
    lead: { cn: "铅", pp: 1 },
    petroleum: { cn: "石油", pp: 1 },
    wood: { cn: "木材", pp: 1 }
  };
  // 加工品：配方 PP + 原料用量（与游戏内 productionPoints / productionNeeds 一致）
  var MARKET_PRODUCTS = [
    { code: "paper", cn: "纸", pp: 1, needs: { wood: 1 } },
    { code: "lightAmmo", cn: "轻弹药", pp: 1, needs: { lead: 1 } },
    { code: "ammo", cn: "普通弹药", pp: 4, needs: { lead: 4 } },
    { code: "heavyAmmo", cn: "重弹药", pp: 16, needs: { lead: 16 } },
    { code: "steel", cn: "钢", pp: 10, needs: { iron: 10 } },
    { code: "concrete", cn: "混凝土", pp: 10, needs: { limestone: 10 } },
    { code: "oil", cn: "油", pp: 1, needs: { petroleum: 1 } },
    { code: "bread", cn: "面包", pp: 10, needs: { grain: 10 } },
    { code: "steak", cn: "牛排", pp: 20, needs: { livestock: 1 } },
    { code: "cookedFish", cn: "熟鱼", pp: 40, needs: { fish: 1 } },
    { code: "cocain", cn: "古柯碱", pp: 200, needs: { coca: 200 } }
  ];
  var MARKET_CODES = ["scraps"].concat(Object.keys(MARKET_RAW)).concat(MARKET_PRODUCTS.map(function (p) { return p.code; }));
  var LOOT_CD_MS = 60000;

  // 战利品池最低为精良（绿），没有普通（白）；默认显示 精良~神话 全部 5 个品质
  var LOOT_TIERS = [2, 3, 4, 5, 6];
  var PREFS_VER = 2;

  /* ===================== 偏好持久化 ===================== */
  function loadPrefs() {
    var p = {};
    try { p = JSON.parse(localStorage.getItem(PREF_KEY) || "{}") || {}; } catch (e) {}
    return p;
  }
  function savePrefs() {
    var p = {
      visTiers: state.visTiers,
      overlay: state.overlay,
      overlayPool: state.overlayPool,
      autoCheck: state.autoCheck,
      autoInstall: state.autoInstall,
      updateUrl: state.updateUrl,
      scrapOpen: state.scrapOpen,
      marketOpen: state.marketOpen,
      myDmg: state.myDmg,
      dmgRatio: state.dmgRatio,
      sort: state.sort,
      onlyEligible: state.onlyEligible,
      prefsVer: PREFS_VER
    };
    try { localStorage.setItem(PREF_KEY, JSON.stringify(p)); } catch (e) {}
  }

  /* ===================== 状态 ===================== */
  var prefs = loadPrefs();
  function validTiers(arr) {
    if (!Array.isArray(arr) || !arr.length) return LOOT_TIERS.slice();
    var out = [];
    arr.forEach(function (t) { t = parseInt(t, 10); if (t >= 1 && t <= 6 && out.indexOf(t) < 0) out.push(t); });
    return out.length ? out.sort(function (a, b) { return a - b; }) : LOOT_TIERS.slice();
  }
  var state = {
    scrapBuy: 0,
    scrapSell: 0,
    scrapOverride: null,
    loot: null,
    lootError: "",
    loadErr: "",
    loading: false,
    open: true,
    // 显示/屏蔽品质（可见品质集合；未包含即屏蔽）
    // 旧版偏好（prefsVer<2）默认只显示紫以上，升级后改为默认显示绿~红全部品质
    visTiers: prefs.prefsVer === PREFS_VER ? validTiers(prefs.visTiers) : LOOT_TIERS.slice(),
    // 名次→奖励 控件
    pool: "all",
    sort: ["smart", "need", "time", "round"].indexOf(prefs.sort) >= 0 ? prefs.sort : "smart",
    perPool: 6,
    maxBattles: 12,
    // 我的输出能力与安全线（门槛 ≤ 输出 × 安全线 视为「明显低于输出」）
    myDmg: (typeof prefs.myDmg === "number" && isFinite(prefs.myDmg) && prefs.myDmg > 0) ? Math.round(prefs.myDmg) : 0,
    dmgRatio: (typeof prefs.dmgRatio === "number" && prefs.dmgRatio >= 0.3 && prefs.dmgRatio <= 0.95) ? prefs.dmgRatio : 0.7,
    onlyEligible: prefs.onlyEligible === true,
    // 废料区是否展开（可独立收起）
    scrapOpen: prefs.scrapOpen !== false,
    // 市场行情区
    market: null,
    marketAsOf: 0,
    marketError: "",
    marketOpen: prefs.marketOpen !== false,
    // 战利品手动刷新冷却（毫秒时间戳）
    lootNextAt: 0,
    lootLoading: false,
    // 直接标注到游戏卡片
    overlay: prefs.overlay !== false,
    overlayPool: prefs.overlayPool === "battle" ? "battle" : "round",
    injectedCount: 0,
    matchedCount: 0,
    // 版本更新
    updateUrl: (typeof prefs.updateUrl === "string" && prefs.updateUrl) ? prefs.updateUrl : DEFAULT_UPDATE_URL,
    autoCheck: prefs.autoCheck !== false,
    autoInstall: prefs.autoInstall === true,
    upd: { status: "idle", latest: "", checkedAt: 0, error: "", hasNew: false, note: "" }
  };
  function tierVisible(t) { return state.visTiers.indexOf(t || 1) >= 0; }

  function send(type, payload) {
    window.postMessage({ channel: CHANNEL, from: "content", type: type, payload: payload }, "*");
  }

  /* ===================== 样式 ===================== */
  var css = [
    "#we-tool{position:fixed;right:14px;bottom:14px;z-index:2147483000;width:600px;max-width:calc(100vw - 24px);",
    "font:13px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#e8e6e1;",
    "background:#1b1d22;border:1px solid #343840;border-radius:12px;box-shadow:0 10px 34px rgba(0,0,0,.55);overflow:hidden}",
    "#we-tool *{box-sizing:border-box}",
    "#we-tool .hd{display:flex;align-items:center;gap:8px;padding:9px 12px;background:#242830;border-bottom:1px solid #343840;cursor:move;user-select:none}",
    "#we-tool .hd b{font-size:14px;font-weight:700;letter-spacing:.4px}",
    "#we-tool .hd .sp{flex:1}",
    "#we-tool .hd .btn{background:#313642;border:1px solid #454b58;color:#e8e6e1;border-radius:6px;padding:3px 9px;font-size:12px;cursor:pointer}",
    "#we-tool .hd .btn:hover{background:#3d4452}",
    "#we-tool .hd .btn.new{background:#7a3324;border-color:#c05a3e;color:#ffe3d4;font-weight:600}",
    "#we-tool .bd{padding:10px 12px;max-height:min(76vh,calc(100vh - 96px));overflow:auto}",
    "#we-tool .meta{display:flex;flex-wrap:wrap;gap:5px 12px;font-size:12px;color:#a9b0bd;margin-bottom:10px}",
    "#we-tool .meta b{color:#f0c674;font-weight:600}",
    "#we-tool .sec{margin:0 0 10px;padding:9px 10px;background:#20242c;border:1px solid #2f3542;border-radius:8px}",
    "#we-tool .st{display:flex;align-items:center;gap:8px;margin-bottom:7px;flex-wrap:wrap}",
    "#we-tool .st>b{color:#f0c674;font-weight:600;font-size:13px}",
    "#we-tool .st .sp{flex:1}",
    "#we-tool .st .sub{color:#8b93a3;font-size:11px}",
    "#we-tool table{width:100%;border-collapse:collapse;font-size:12px}",
    "#we-tool th,#we-tool td{padding:4px 6px;text-align:right;border-bottom:1px solid #2c3038;white-space:nowrap}",
    "#we-tool th:first-child,#we-tool td:first-child{text-align:left}",
    "#we-tool th{color:#8b93a3;font-weight:500;font-size:11px}",
    "#we-tool tbody tr:last-child td{border-bottom:0}",
    "#we-tool .q{display:inline-flex;align-items:center;gap:6px;padding:1px 7px;border-radius:10px;font-weight:600;font-size:11.5px}",
    "#we-tool .q .dot{width:8px;height:8px;border-radius:50%;display:inline-block;box-shadow:0 0 0 1px rgba(255,255,255,.25)}",
    "#we-tool .gold{color:#f0c674;font-weight:600}",
    "#we-tool .ctrl{display:flex;flex-wrap:wrap;align-items:center;gap:5px 8px;margin-bottom:8px;font-size:11.5px;color:#a9b0bd}",
    "#we-tool .ctrl label{display:inline-flex;align-items:center;gap:4px}",
    "#we-tool .ctrl select,#we-tool .ctrl input{background:#262a32;border:1px solid #3d4350;color:#e8e6e1;border-radius:5px;padding:2px 5px;font-size:11.5px}",
    "#we-tool .ctrl input[type=number]{width:52px}",
    /* 品质屏蔽条 */
    "#we-tool .qbar{display:flex;flex-wrap:wrap;align-items:center;gap:5px;margin:6px 0 2px}",
    "#we-tool .qbar .lb{font-size:11.5px;color:#a9b0bd;margin-right:2px}",
    "#we-tool .qchip{display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:11px;font-size:11.5px;font-weight:600;cursor:pointer;border:1px solid #454b58;background:#262b34;color:#e8e6e1;user-select:none}",
    "#we-tool .qchip .dot{width:8px;height:8px;border-radius:50%;display:inline-block;box-shadow:0 0 0 1px rgba(255,255,255,.25)}",
    "#we-tool .qchip.off{opacity:.32;filter:grayscale(.85);text-decoration:line-through}",
    "#we-tool .qbar .mini{background:#2a303b;border:1px solid #3d4350;color:#a9b0bd;border-radius:5px;padding:2px 6px;font-size:11px;cursor:pointer}",
    "#we-tool .qbar .mini:hover{background:#363e4c}",
    /* 版本更新区 */
    "#we-tool .ubar{display:flex;flex-wrap:wrap;align-items:center;gap:6px;font-size:11.5px;color:#a9b0bd}",
    "#we-tool .ubar .btn{background:#313642;border:1px solid #454b58;color:#e8e6e1;border-radius:5px;padding:3px 9px;font-size:11.5px;cursor:pointer}",
    "#we-tool .ubar .btn:hover{background:#3d4452}",
    "#we-tool .ubar .btn.go{background:#2f6b4b;border-color:#3f9468;color:#eafff3;font-weight:600}",
    "#we-tool .ubar .btn:disabled{opacity:.45;cursor:not-allowed}",
    "#we-tool .ubar .ver{color:#e8e6e1;font-weight:600}",
    "#we-tool .ubar .ok{color:#7fe0b0}",
    "#we-tool .ubar .new{color:#f0c674;font-weight:600}",
    "#we-tool .uchk{display:flex;flex-wrap:wrap;align-items:center;gap:4px 14px;margin-top:7px;font-size:11.5px;color:#a9b0bd}",
    "#we-tool .uchk label{display:inline-flex;align-items:center;gap:4px;cursor:pointer}",
    "#we-tool .usrc{display:flex;align-items:center;gap:5px;margin-top:7px;font-size:11px;color:#8b93a3}",
    "#we-tool .usrc input{flex:1;min-width:0;background:#262a32;border:1px solid #3d4350;color:#c8ccd4;border-radius:5px;padding:2px 6px;font-size:11px}",
    "#we-tool .usrc button{background:#2a303b;border:1px solid #3d4350;color:#a9b0bd;border-radius:5px;padding:2px 6px;font-size:11px;cursor:pointer}",
    "#we-tool .rlist{display:flex;flex-direction:column;gap:7px;max-height:440px;overflow:auto}",
    "#we-tool .bcard{background:#181b21;border:1px solid #313642;border-radius:8px;padding:7px 9px}",
    "#we-tool .bhd{display:flex;align-items:center;gap:5px;font-size:12px;font-weight:600;color:#e8e6e1;margin-bottom:5px;flex-wrap:wrap}",
    "#we-tool .bhd .flag{font-size:14px}",
    "#we-tool .bhd .vs{color:#7d8593;font-weight:400;font-size:11px}",
    "#we-tool .bhd .rd-tag{background:#2a3040;color:#9fb6d8;border-radius:4px;padding:1px 5px;font-size:10.5px;font-weight:500}",
    "#we-tool .bhd .tm{margin-left:auto;color:#8b93a3;font-size:11px;font-weight:400}",
    "#we-tool .brow{display:flex;align-items:center;flex-wrap:wrap;gap:5px;margin-top:4px}",
    "#we-tool .brow .pl{color:#8b93a3;font-size:11px;min-width:42px}",
    "#we-tool .rank{display:inline-flex;align-items:center;gap:5px;padding:2px 7px;border-radius:11px;font-size:11px;white-space:nowrap;border:1px solid #333844;background:#20242c;cursor:default}",
    "#we-tool .rank .rk{color:#7d8593;font-size:10px}",
    "#we-tool .rank .dot{width:7px;height:7px;border-radius:50%;display:inline-block}",
    "#we-tool .rank .nm{font-weight:600;color:#e8e6e1}",
    "#we-tool .rank .dmg{color:#f0c674}",
    "#we-tool .rank .val{color:#7d8593;font-size:10px}",
    "#we-tool .rank.hit{border-color:#3f9468;background:#1b3025}",
    "#we-tool .etag{display:inline-block;padding:1px 6px;border-radius:9px;font-size:10.5px;font-weight:600;white-space:nowrap}",
    "#we-tool .etag.ok{background:#1d3a2c;color:#8fe6b8;border:1px solid #2f7a55}",
    "#we-tool .etag.warn{background:#3d3016;color:#f0c674;border:1px solid #7a5c24}",
    "#we-tool .etag.bad{background:#3a2420;color:#e8a08a;border:1px solid #6b3a30}",
    "#we-tool .bcard.no{opacity:.78}",
    /* 废料区可单独收起 */
    "#we-tool .scrap-hd{cursor:pointer}",
    "#we-tool .scrap-hd.collapsed{margin-bottom:0}",
    "#we-tool .scrap-hd .mini{background:#2a303b;border:1px solid #3d4350;color:#a9b0bd;border-radius:5px;padding:1px 6px;font-size:11px;cursor:pointer;line-height:1.35}",
    "#we-tool .scrap-hd .mini:hover{background:#363e4c}",
    "#we-tool .ctrl input[type=checkbox]{margin:0 2px 0 0;vertical-align:middle}",
    /* 标题栏小按钮（战利品手动刷新等） */
    "#we-tool .st .btn{background:#313642;border:1px solid #454b58;color:#e8e6e1;border-radius:6px;padding:2px 8px;font-size:11.5px;cursor:pointer}",
    "#we-tool .st .btn:hover:not(:disabled){background:#3d4452}",
    "#we-tool .st .btn:disabled{opacity:.5;cursor:not-allowed}",
    /* 市场行情区 */
    "#we-tool .market-hd{cursor:pointer}",
    "#we-tool .market-hd.collapsed{margin-bottom:0}",
    "#we-tool .market-hd .mini{background:#2a303b;border:1px solid #3d4350;color:#a9b0bd;border-radius:5px;padding:1px 6px;font-size:11px;cursor:pointer;line-height:1.35}",
    "#we-tool .mklist{max-height:252px;overflow:auto}",
    "#we-tool .mklist th{position:sticky;top:0;background:#20242c;z-index:1}",
    "#we-tool .mklist td{font-variant-numeric:tabular-nums}",
    "#we-tool .mkrk{display:inline-block;min-width:16px;color:#7d8593;font-size:10.5px}",
    "#we-tool .mktag{display:inline-block;padding:0 4px;border-radius:4px;font-size:10px;font-weight:500;margin-left:2px}",
    "#we-tool .mktag.raw{background:#233240;color:#9fc6e8}",
    "#we-tool .mktag.prod{background:#33283f;color:#d0b0ef}",
    "#we-tool .gpp{font-weight:700}",
    "#we-tool .gpp.hi{color:#8fe6b8}",
    "#we-tool .gpp.lo{color:#9aa2b1}",
    "#we-tool .mkrow.top td{background:rgba(240,198,116,.06)}",
    "#we-tool .empty{color:#8b93a3;text-align:center;padding:16px 6px}",
    "#we-tool .hint{color:#7d8593;font-size:11px;line-height:1.5;margin-top:6px}",
    "#we-tool .err{color:#e08a5a;font-size:11px;margin-top:5px}",
    /* 直接注入到游戏卡片内的标注胶囊 */
    ".we-ov{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:5px;margin:3px 0 5px;padding:0 4px;width:100%}",
    ".we-ov .we-ov-tag{font-size:10px;color:#9fb6d8;background:rgba(30,36,48,.92);border:1px solid #3d4a60;border-radius:5px;padding:1px 5px;font-weight:600}",
    ".we-ov .we-pill{display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:11px;font-size:11px;font-weight:600;white-space:nowrap;border:1px solid rgba(255,255,255,.14);background:#232730;color:#f0eee9;font-variant-numeric:tabular-nums}",
    ".we-ov .we-pill .we-d{width:7px;height:7px;border-radius:50%;display:inline-block;box-shadow:0 0 0 1px rgba(255,255,255,.28)}",
    ".we-ov .we-pill .we-t{font-size:10px;font-weight:500;opacity:.85}",
    ".we-ov .we-pill .we-v{color:#f5d99b}",
        ".we-ov.we-ov-dense{gap:3px}",
    ".we-ov.we-ov-dense .we-ov-tag{font-size:9px;padding:1px 4px}",
    ".we-ov.we-ov-dense .we-pill{padding:1px 5px;gap:3px;font-size:10px;border-radius:9px}",
    ".we-ov.we-ov-dense .we-pill .we-t{font-size:9px}",
    ".we-ov.we-ov-dense .we-pill .we-d{width:6px;height:6px}",
    ".we-ov .we-pill.we-hot{border-color:#f0c674;box-shadow:0 0 0 1px rgba(240,198,116,.35)}"
  ].join("");

  function qbarHtml() {
    var h = "<div class='qbar'><span class='lb'>显示品质（点击屏蔽）</span>";
    QUALITY.forEach(function (q) {
      var on = tierVisible(q.t);
      var tip = q.t === 1
        ? "战利品池最低为精良（绿），普通只影响拆解价表高亮"
        : (on ? "点击屏蔽" : "点击显示") + " " + q.cn + " 门槛";
      h += "<span class='qchip" + (on ? "" : " off") + "' data-tier='" + q.t + "' title='" + tip + "'>" +
        "<i class='dot' style='background:" + q.color + "'></i>" + q.cn + "</span>";
    });
    h += "<button class='mini we-qall' type='button' title='显示全部战利品品质（绿~红）'>绿以上</button>" +
      "<button class='mini we-qhigh' type='button' title='只显示史诗/传说/神话'>仅紫以上</button></div>";
    return h;
  }

  function build() {
    var root = document.createElement("div");
    root.id = "we-tool";
    root.innerHTML =
      "<style>" + css + "</style>" +
      "<div class='hd'><b>War Era工具</b><span class='sp'></span>" +
      "<button class='btn we-new' type='button' style='display:none'>新版本</button>" +
      "<button class='btn we-refresh' type='button'>刷新</button>" +
      "<button class='btn we-toggle' type='button'>收起</button></div>" +
      "<div class='bd' style='display:none'>" +
      "<div class='meta'></div>" +
      "<div class='st' style='margin-bottom:4px'>" +
      "<label style='display:inline-flex;align-items:center;gap:5px;font-size:12px;color:#e8e6e1;cursor:pointer'>" +
      "<input class='we-ov-toggle' type='checkbox'" + (state.overlay ? " checked" : "") + "> 在游戏战斗卡片上直接标门槛</label>" +
      "<span class='sp'></span>" +
      "<label style='font-size:11.5px;color:#a9b0bd'>池 <select class='we-ov-pool' style='background:#262a32;border:1px solid #3d4350;color:#e8e6e1;border-radius:5px;padding:2px 5px;font-size:11.5px'>" +
      "<option value='round'" + (state.overlayPool === "round" ? " selected" : "") + ">回合池</option>" +
      "<option value='battle'" + (state.overlayPool === "battle" ? " selected" : "") + ">战斗池</option></select></label>" +
      "</div>" +
      "<div class='qbar-host'></div>" +
      "<div class='sec scrap'></div>" +
      "<div class='sec market'></div>" +
      "<div class='sec ranks'></div>" +
      "<div class='sec upd'></div>" +
      "<div class='err'></div>" +
      "</div>";
    (document.body || document.documentElement).appendChild(root);
    return root;
  }

  var root = null;
  function ensure() { if (!root) root = build(); return root; }

  function renderQbar() {
    if (!root) return;
    var el = root.querySelector(".qbar-host");
    var html = qbarHtml();
    if (el._lastHtml !== html) { el._lastHtml = html; el.innerHTML = html; }
  }

  /* ===================== 区块 A：废料价 × 白~红拆解价 ===================== */
  function unitPrice() {
    if (typeof state.scrapOverride === "number" && state.scrapOverride > 0) return state.scrapOverride;
    return state.scrapBuy || 0;
  }
  function renderScrap() {
    if (!root) return;
    var box = root.querySelector(".scrap");
    var p = unitPrice();
    var open = state.scrapOpen;
    var html = "<div class='st scrap-hd" + (open ? "" : " collapsed") + "'>" +
      "<button class='mini we-scrap-toggle' type='button' title='" + (open ? "收起废料区" : "展开废料区") + "'>" + (open ? "▾" : "▸") + "</button>" +
      "<b>废料价 → 各品质拆解价</b>" +
      (!open ? "<span class='sub'>废料 " + (p > 0 ? p.toFixed(3) : "—") + " 金 · 点击展开</span>" : "") +
      "<span class='sp'></span>" +
      "<label style='font-size:11.5px;color:#a9b0bd'>废料单价 <input class='we-price' type='number' step='0.001' placeholder='自动' value='" +
      (state.scrapOverride != null ? state.scrapOverride : "") + "' style='width:62px;background:#262a32;border:1px solid #3d4350;color:#e8e6e1;border-radius:5px;padding:2px 5px;font-size:11.5px'></label></div>";
    if (open) {
      html += "<table><thead><tr><th>品质</th><th>满耐久废料</th><th>拆解价值</th><th>说明</th></tr></thead><tbody>";
      QUALITY.forEach(function (q) {
        var val = p > 0 ? q.scrap * p : null;
        html += "<tr" + (tierVisible(q.t) ? "" : " style='opacity:.45'") + ">" +
          "<td><span class='q' style='background:" + q.bg + ";color:" + q.color + "'><i class='dot' style='background:" + q.color + "'></i>" +
          q.cn + "</span></td>" +
          "<td>" + q.scrap + "</td>" +
          "<td class='gold'>" + (val != null ? val.toFixed(3) + " 金" : "—") + "</td>" +
          "<td style='color:#7d8593;font-size:11px'>" + q.en + "</td>" +
          "</tr>";
      });
      html += "</tbody></table>" +
        "<div class='hint'>公式：满耐久拆解废料 = base + bonus（白 6 / 绿 18 / 蓝 54 / 紫 162 / 橙 486 / 红 1458）；拆解价值 = 废料数 × 废料买一价（卖废料按买一价即时成交，未计拆解能量）。可手动改单价覆盖；变灰品质表示已屏蔽（不影响拆解价计算）。点击标题栏或 ▾ 可单独收起本区。</div>";
    }
    box.innerHTML = html;
  }

  /* ===================== 区块 A2：市场行情 · 做什么最赚（金/PP） ===================== */
  function fmtGold(v) {
    if (v == null || !isFinite(v)) return "—";
    return Math.abs(v) >= 100 ? v.toFixed(2) : v.toFixed(3);
  }
  function fmtAgoMs(ts) {
    if (!ts) return "";
    var s = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (s < 60) return s + "秒前";
    return Math.round(s / 60) + "分前";
  }
  // 基准 1 PP 价值：取石灰石/铁/铅/木材（均 1 PP/个）买一价均值
  function ppBaseline() {
    var m = state.market;
    if (!m) return null;
    var sum = 0, n = 0;
    ["limestone", "iron", "lead", "wood"].forEach(function (c) {
      if (m[c] && m[c].bid != null) { sum += m[c].bid; n++; }
    });
    return n ? sum / n : null;
  }
  function calcMarketRows() {
    var m = state.market;
    if (!m) return [];
    var rows = [];
    Object.keys(MARKET_RAW).forEach(function (code) {
      var meta = MARKET_RAW[code], p = m[code];
      if (!p || p.bid == null) return;
      rows.push({
        code: code, cn: meta.cn, kind: "raw", bid: p.bid, ask: p.ask,
        pp: meta.pp, cost: 0, net: p.bid, gpp: p.bid / meta.pp,
        chainPP: meta.pp, chainGpp: p.bid / meta.pp, needTxt: ""
      });
    });
    MARKET_PRODUCTS.forEach(function (def) {
      var p = m[def.code];
      if (!p || p.bid == null) return;
      var cost = 0, chainPP = def.pp, ok = true, needTxt = [];
      Object.keys(def.needs).forEach(function (ic) {
        var q = def.needs[ic], ip = m[ic], rm = MARKET_RAW[ic];
        needTxt.push(rm.cn + "×" + q);
        if (!ip || ip.ask == null) { ok = false; return; }
        cost += ip.ask * q;
        chainPP += rm.pp * q;
      });
      if (!ok) return;
      rows.push({
        code: def.code, cn: def.cn, kind: "prod", bid: p.bid, ask: p.ask,
        pp: def.pp, cost: cost, net: p.bid - cost, gpp: (p.bid - cost) / def.pp,
        chainPP: chainPP, chainGpp: p.bid / chainPP, needTxt: needTxt.join(" + ")
      });
    });
    rows.sort(function (a, b) { return b.gpp - a.gpp || b.chainGpp - a.chainGpp; });
    return rows;
  }
  function renderMarket() {
    if (!root) return;
    var box = root.querySelector(".market");
    if (!box) return;
    var open = state.marketOpen;
    var base = ppBaseline();
    var head = "<div class='st market-hd" + (open ? "" : " collapsed") + "'>" +
      "<button class='mini we-market-toggle' type='button' title='" + (open ? "收起行情区" : "展开行情区") + "'>" + (open ? "▾" : "▸") + "</button>" +
      "<b>市场行情 · 做什么最赚（金/PP）</b>" +
      (base != null ? "<span class='sub'>1 PP ≈ " + base.toFixed(4) + " 金</span>" : "") +
      "<span class='sp'></span>" +
      (state.market ? "<span class='sub'>行情 " + fmtAgoMs(state.marketAsOf) + "</span>" : "") + "</div>";
    if (!open) { box.innerHTML = head; return; }
    if (state.marketError) {
      box.innerHTML = head + "<div class='err'>行情读取失败：" + esc(state.marketError) + "（点右上「刷新」重试）</div>";
      return;
    }
    if (!state.market) {
      box.innerHTML = head + "<div class='empty'>" + (state.loading ? "读取市场行情…" : "暂无行情，点右上「刷新」") + "</div>";
      return;
    }
    var rows = calcMarketRows();
    if (!rows.length) {
      box.innerHTML = head + "<div class='empty'>行情里没有可用的买卖挂单（可能市场暂无订单）</div>";
      return;
    }
    var html = head +
      "<div class='hint' style='margin:0 0 6px'>即时成交口径：成品按<b>买一价</b>卖出、原料按<b>卖一价</b>买入；净赚 = 卖价 − 原料成本；<b>金/PP</b> = 净赚 ÷ 加工PP（原料为 卖价 ÷ PP）；<b>整链金/PP</b> = 卖价 ÷ (加工PP + 自产原料PP)。未计战略加成、矿脉、税与固定成本。</div>" +
      "<div class='mklist'><table><thead><tr><th>物品</th><th title='成品/原料都取买一价（即时卖出）'>卖价</th>" +
      "<th title='按原料卖一价计算的成本'>料本</th><th>净赚</th><th title='该物品配方消耗的 PP'>加工PP</th>" +
      "<th title='净赚 ÷ 加工PP'>金/PP</th><th title='卖价 ÷ (加工PP + 自产原料PP)'>整链金/PP</th></tr></thead><tbody>";
    rows.forEach(function (r, i) {
      var hi = base != null && r.gpp >= base;
      var tip = r.kind === "raw"
        ? r.cn + "（原料，每单位 " + r.pp + " PP）· 买一价 " + fmtGold(r.bid) +
          (r.ask != null ? " · 卖一价 " + fmtGold(r.ask) : "") + " · 卖价 ÷ PP = " + r.gpp.toFixed(4)
        : r.cn + "（加工 " + r.pp + " PP，需 " + r.needTxt + "）· 买一价 " + fmtGold(r.bid) +
          " · 原料成本 " + fmtGold(r.cost) + " · 净赚 " + fmtGold(r.net) +
          " · 金/PP " + r.gpp.toFixed(4) + " · 整链 " + r.chainPP + " PP → " + r.chainGpp.toFixed(4);
      html += "<tr class='mkrow" + (i < 3 ? " top" : "") + "' title='" + esc(tip) + "'>" +
        "<td><span class='mkrk'>" + (i + 1) + "</span><b>" + r.cn + "</b>" +
        "<span class='mktag " + r.kind + "'>" + (r.kind === "raw" ? "原料" : "加工") + "</span></td>" +
        "<td>" + fmtGold(r.bid) + "</td>" +
        "<td>" + (r.kind === "prod" ? fmtGold(r.cost) : "—") + "</td>" +
        "<td>" + fmtGold(r.net) + "</td>" +
        "<td>" + r.pp + "</td>" +
        "<td class='gpp " + (hi ? "hi" : "lo") + "'>" + r.gpp.toFixed(4) + "</td>" +
        "<td>" + r.chainGpp.toFixed(4) + "</td></tr>";
    });
    html += "</tbody></table></div>";
    var bestProd = rows.filter(function (r) { return r.kind === "prod"; })[0];
    var bestRaw = rows.filter(function (r) { return r.kind === "raw"; })[0];
    var sum = ["综合最赚：" + rows.slice(0, 3).map(function (r) { return r.cn + " " + r.gpp.toFixed(4); }).join("、")];
    if (bestProd) sum.push("加工品第一：<b>" + bestProd.cn + "</b> " + bestProd.gpp.toFixed(4));
    if (bestRaw) sum.push("原料第一：<b>" + bestRaw.cn + "</b> " + bestRaw.gpp.toFixed(4));
    html += "<div class='hint'>" + sum.join(" · ") + "。行内更多数据（配方、卖一价、整链 PP 等）可悬停查看。</div>";
    box.innerHTML = html;
  }

  /* ===================== 区块 B：每场战斗 名次→奖励 ===================== */
  function battleCards() {
    var d = state.loot;
    if (!d) return [];
    var byBP = {};
    (d.items || []).forEach(function (it) {
      var k = it.battle + "|" + it.pool;
      (byBP[k] = byBP[k] || []).push(it);
    });
    var now = Date.now() / 1000;
    var cards = [];
    Object.keys(d.battles || {}).forEach(function (bid) {
      var b = d.battles[bid];
      var pools = {};
      ["round", "battle"].forEach(function (pool) {
        var items = (byBP[bid + "|" + pool] || [])
          .filter(function (it) { return tierVisible(it.tier); })
          .sort(function (a, b) { return a.rank - b.rank; });
        pools[pool] = items;
      });
      var selected = state.pool === "all" ? ["round", "battle"] : [state.pool];
      var keyNeed = Infinity;
      selected.forEach(function (p) {
        (pools[p] || []).slice(0, state.perPool).forEach(function (it) {
          if (it.need < keyNeed) keyNeed = it.need;
        });
      });
      var end = Math.min(b.round_end_at || Infinity, b.battle_end_at || Infinity);
      cards.push({
        id: bid,
        attacker: b.attacker || {},
        defender: b.defender || {},
        round: b.round || 0,
        left: end - now,
        pools: pools,
        keyNeed: keyNeed
      });
    });
    return cards;
  }
  function lootCooldownLeft() {
    return Math.max(0, Math.ceil((state.lootNextAt - Date.now()) / 1000));
  }
  function lootBtnState() {
    if (state.lootLoading) return { text: "刷新中…", disabled: true };
    var left = lootCooldownLeft();
    if (left > 0) return { text: "冷却 " + left + "s", disabled: true };
    return { text: "刷新战利品", disabled: false };
  }
  function lootBtnHtml() {
    var b = lootBtnState();
    return "<button class='btn we-lootrefresh' type='button'" + (b.disabled ? " disabled" : "") +
      " title='手动刷新战利品快照与门槛（冷却 60 秒）'>" + b.text + "</button>";
  }
  function updateLootBtn() {
    if (!root) return;
    var btn = root.querySelector(".we-lootrefresh");
    if (!btn) return;
    var b = lootBtnState();
    if (btn.textContent !== b.text) btn.textContent = b.text;
    if (btn.disabled !== b.disabled) btn.disabled = b.disabled;
  }
  function renderRanks() {
    if (!root) return;
    var box = root.querySelector(".ranks");
    var head = "<div class='st'><b>各场战斗 · 名次 → 奖励</b><span class='sp'></span>" +
      "<span class='sub'>" + (state.loot ? "快照 " + fmtAge(state.loot.as_of) : (state.lootLoading ? "读取中…" : "暂无快照")) + "</span>" +
      lootBtnHtml() + "</div>";

    var ratioOpts = [0.5, 0.6, 0.7, 0.8].map(function (r) {
      var v = Math.round(r * 100);
      return "<option value='" + r + "'" + (Math.abs(state.dmgRatio - r) < 0.001 ? " selected" : "") + ">" + v + "%</option>";
    }).join("");
    var ctrl = "<div class='ctrl'>" +
      "<label>池 <select class='we-pool'>" +
      "<option value='all'" + (state.pool === "all" ? " selected" : "") + ">全部</option>" +
      "<option value='round'" + (state.pool === "round" ? " selected" : "") + ">回合池</option>" +
      "<option value='battle'" + (state.pool === "battle" ? " selected" : "") + ">战斗池</option></select></label>" +
      "<label>排序 <select class='we-sort'>" +
      "<option value='smart'" + (state.sort === "smart" ? " selected" : "") + ">推荐（可打·时间短）</option>" +
      "<option value='need'" + (state.sort === "need" ? " selected" : "") + ">门槛最低</option>" +
      "<option value='time'" + (state.sort === "time" ? " selected" : "") + ">最快结算</option>" +
      "<option value='round'" + (state.sort === "round" ? " selected" : "") + ">回合靠前</option></select></label>" +
      "<label>每池 <input class='we-perpool' type='number' min='1' max='20' value='" + state.perPool + "'></label>" +
      "<label>场次 <input class='we-maxb' type='number' min='1' max='40' value='" + state.maxBattles + "'></label>" +
      "</div>" +
      "<div class='ctrl'>" +
      "<label title='你打算在该池打出的累计伤害，用来判断门槛是否明显低于你的输出'>我的输出 <input class='we-mydmg' type='number' min='0' step='1000' placeholder='如 500000' value='" +
      (state.myDmg > 0 ? state.myDmg : "") + "'> 伤害</label>" +
      "<label title='只把门槛不超过输出的该比例的场次算作「明显低于输出」'>安全线 <select class='we-ratio'>" + ratioOpts + "</select></label>" +
      "<label title='只显示门槛明显低于输出的场次'><input class='we-onlyelig' type='checkbox'" + (state.onlyEligible ? " checked" : "") + "> 只看可打</label>" +
      "<span class='sub' style='color:#8b93a3'>" +
      (state.myDmg > 0
        ? "输出 " + fmtDmg(state.myDmg) + " · 门槛 ≤ " + fmtDmg(state.myDmg * state.dmgRatio) + " 算可打"
        : "填写输出后，自动把门槛明显低于输出的短时场次排最前") +
      "</span></div>";

    if (state.lootError) {
      box.innerHTML = head + "<div class='err'>战斗快照读取失败：" + state.lootError + "（点「刷新」重试）</div>";
      return;
    }
    if (!state.loot) {
      box.innerHTML = head + "<div class='empty'>" + (state.loading ? "读取各场战斗名次与奖励…" : "暂无数据，点「刷新」") + "</div>";
      return;
    }
    var cards = battleCards().filter(function (c) { return isFinite(c.keyNeed); });
    var md = state.myDmg;
    var limit = md > 0 ? md * state.dmgRatio : 0;
    cards.forEach(function (c) {
      c.pct = md > 0 ? c.keyNeed / md : null;
      c.ended = c.left <= 0;
      c.ok = md > 0 && !c.ended && c.keyNeed <= limit;
      c.near = md > 0 && !c.ended && !c.ok && c.keyNeed <= md;
    });
    var filteredOut = 0;
    if (state.onlyEligible && md > 0) {
      var before = cards.length;
      cards = cards.filter(function (c) { return c.ok; });
      filteredOut = before - cards.length;
    }
    if (state.sort === "smart") {
      if (md > 0) {
        cards.sort(function (a, b) {
          if (a.ok !== b.ok) return a.ok ? -1 : 1;
          if (a.ended !== b.ended) return a.ended ? 1 : -1;
          if (a.ok) return a.left - b.left || a.keyNeed - b.keyNeed; // 可打的：剩余时间越短越靠前
          return a.pct - b.pct || a.left - b.left;                   // 其余：离输出线越近越靠前
        });
      } else {
        // 未填输出时退化为按剩余时间从短到长（已结束的排最后）
        cards.sort(function (a, b) {
          if (a.ended !== b.ended) return a.ended ? 1 : -1;
          return a.left - b.left || a.keyNeed - b.keyNeed;
        });
      }
    } else if (state.sort === "time") cards.sort(function (a, b) { return a.left - b.left; });
    else if (state.sort === "round") cards.sort(function (a, b) { return a.round - b.round || a.keyNeed - b.keyNeed; });
    else cards.sort(function (a, b) { return a.keyNeed - b.keyNeed; });
    var total = cards.length;
    cards = cards.slice(0, state.maxBattles);

    var html = head + ctrl;
    if (!cards.length) {
      html += "<div class='empty'>" + (filteredOut
        ? "没有门槛 ≤ 输出 × " + Math.round(state.dmgRatio * 100) + "% 的场次（已隐藏 " + filteredOut + " 场；可提高输出、调整安全线或取消「只看可打」）"
        : "当前没有符合所选品质的战斗（可在上方「显示品质」中勾选更多品质）") + "</div>";
    } else {
      html += "<div class='rlist'>";
      var pools = state.pool === "all" ? ["round", "battle"] : [state.pool];
      cards.forEach(function (c) {
        var cls = "bcard" + (md > 0 && !c.ok ? " no" : "");
        var etag = "";
        if (md > 0) {
          var pct = Math.round(c.pct * 100);
          if (c.ok) {
            etag = "<span class='etag ok' title='门槛 " + fmtDmg(c.keyNeed) + " ≤ 输出 " + fmtDmg(md) + " × " + Math.round(state.dmgRatio * 100) + "%，且尚未结束'>可打 · 门槛 " + pct + "%</span>";
          } else if (c.ended) {
            etag = "<span class='etag bad'>已结束</span>";
          } else if (c.near) {
            etag = "<span class='etag warn' title='门槛 " + fmtDmg(c.keyNeed) + " 接近输出 " + fmtDmg(md) + "，余量不足'>余量不足 · 门槛 " + pct + "%</span>";
          } else {
            etag = "<span class='etag bad' title='门槛 " + fmtDmg(c.keyNeed) + " 高于输出 " + fmtDmg(md) + "'>超出输出 · 门槛 " + pct + "%</span>";
          }
        }
        html += "<div class='" + cls + "'><div class='bhd'>" +
          "<span class='flag'>" + flagEmoji(c.attacker.code) + "</span>" + esc(c.attacker.name || "?") +
          " <span class='vs'>vs</span> " +
          "<span class='flag'>" + flagEmoji(c.defender.code) + "</span>" + esc(c.defender.name || "?") +
          "<span class='rd-tag'>R" + c.round + "</span>" + etag +
          "<span class='tm'>剩 " + fmtLeft(c.left) + "</span></div>";
        pools.forEach(function (p) {
          var items = (c.pools[p] || []).slice(0, state.perPool);
          var pills = items.map(function (it) {
            var q = qual(it.tier);
            var hit = md > 0 && !c.ended && it.need <= limit;
            var tip = "第 " + it.rank + " 名 · " + q.cn + " " + itemLabel(it.code) +
              " · 超过 " + (it.holder_damage || 0).toLocaleString() + " 伤害即可拿到" +
              (it.value != null ? " · 市场价值 " + it.value + " 金" : "") +
              (hit ? " · 在你输出内" : "");
            return "<span class='rank" + (hit ? " hit" : "") + "' title='" + esc(tip) + "'>" +
              "<span class='rk'>#" + it.rank + "</span>" +
              "<i class='dot' style='background:" + q.color + "'></i>" +
              "<span class='nm'>" + q.cn + " " + itemLabel(it.code) + "</span>" +
              "<span class='dmg'>" + fmtDmg(it.need) + "</span>" +
              (it.value != null ? "<span class='val'>" + it.value + "金</span>" : "") +
              "</span>";
          });
          html += "<div class='brow'><span class='pl'>" + (p === "round" ? "回合池" : "战斗池") + "</span>" +
            (pills.length ? pills.join("") : "<span style='color:#5f6673'>该池暂无所选品质名次</span>") + "</div>";
        });
        html += "</div>";
      });
      html += "</div>";
      if (total > cards.length) html += "<div class='hint'>共 " + total + " 场，显示前 " + cards.length + " 场</div>";
      if (filteredOut && total) html += "<div class='hint'>已按「只看可打」隐藏 " + filteredOut + " 场。</div>";
    }
    html += "<div class='hint'>按伤害排名：胶囊数字＝要超过的伤害，超过第 N 名持有者的伤害即可顶替拿到该名次装备。<b>推荐（可打·时间短）</b>：门槛 ≤ 你的输出 × 安全线 的「可打」场次排最前、按剩余时间从短到长；其余场次排在后面。绿色胶囊＝你当前输出能拿到的名次。默认同时显示绿(精良)~红(神话)各品质门槛。快照约每 3 分钟更新，他人继续输出会推高门槛；临结算场次请多留余量。屏蔽品质同时作用于此列表与游戏卡片标注。</div>";
    box.innerHTML = html;
  }
  function fmtAge(asOf) {
    if (!asOf) return "";
    var s = Math.max(0, Math.round(Date.now() / 1000 - asOf));
    if (s < 60) return s + "秒前";
    return Math.round(s / 60) + "分前";
  }

  /* ===================== 区块 C：版本检测 / 手动·自动更新 ===================== */
  function cmpVer(a, b) {
    var x = String(a || "").replace(/^v/i, "").split(".").map(function (n) { return parseInt(n, 10) || 0; });
    var y = String(b || "").replace(/^v/i, "").split(".").map(function (n) { return parseInt(n, 10) || 0; });
    var len = Math.max(x.length, y.length);
    for (var i = 0; i < len; i++) {
      var d = (x[i] || 0) - (y[i] || 0);
      if (d) return d > 0 ? 1 : -1;
    }
    return 0;
  }
  function renderUpdate() {
    if (!root) return;
    var box = root.querySelector(".upd");
    var u = state.upd;
    var status = "";
    if (u.status === "checking") status = "检测中…";
    else if (u.status === "error") status = "<span style='color:#e08a5a'>检测失败：" + esc(u.error) + "</span>";
    else if (u.status === "ok") status = u.hasNew
      ? "<span class='new'>发现新版本 v" + esc(u.latest) + "！</span>"
      : "<span class='ok'>已是最新</span>" + (u.checkedAt ? " · " + fmtAge(u.checkedAt) : "");

    var html = "<div class='st'><b>版本与更新</b><span class='sp'></span><span class='sub'>当前 <span class='ver'>v" + VERSION + "</span></span></div>" +
      "<div class='ubar'>" +
      "<span>最新：" + (u.latest ? "<span class='ver'>v" + esc(u.latest) + "</span>" : "—") + " " + status + "</span>" +
      "<span class='sp'></span>" +
      "<button class='btn we-check' type='button'" + (u.status === "checking" ? " disabled" : "") + ">检查更新</button>" +
      "<button class='btn" + (u.hasNew ? " go" : "") + " we-doupdate' type='button'" + (u.hasNew ? "" : " disabled") + ">立即更新</button>" +
      "</div>" +
      "<div class='uchk'>" +
      "<label><input class='we-autocheck' type='checkbox'" + (state.autoCheck ? " checked" : "") + "> 自动检查更新（定时）</label>" +
      "<label><input class='we-autoinstall' type='checkbox'" + (state.autoInstall ? " checked" : "") + "> 发现新版自动打开更新页</label>" +
      "</div>" +
      "<div class='usrc'><span>更新源</span>" +
      "<input class='we-updurl' type='text' value='" + esc(state.updateUrl) + "'>" +
      "<button class='we-updreset' type='button'>默认</button></div>" +
      "<div class='hint'>" +
      "「检查更新」读取更新源脚本头的 @version 比对；「立即更新」打开安装页，由篡改猴确认安装（浏览器安全限制，脚本无法静默覆盖自身；勾选上方「自动打开更新页」即实现自动更新）。" +
      "扩展版需重新加载扩展包。更新源可改为本地地址（如 http://127.0.0.1:8123/WarEra_ScrapArb.user.js）便于测试。</div>";
    box.innerHTML = html;
    var badge = root.querySelector(".we-new");
    if (badge) badge.style.display = u.hasNew ? "" : "none";
  }
  function httpGetText(url) {
    return new Promise(function (resolve, reject) {
      if (typeof GM_xmlhttpRequest === "function") {
        GM_xmlhttpRequest({
          method: "GET",
          url: url,
          timeout: 20000,
          onload: function (r) {
            if (r.status < 200 || r.status >= 300) { reject(new Error("HTTP " + r.status)); return; }
            resolve(r.responseText || "");
          },
          onerror: function (e) { reject(new Error((e && e.error) || "网络错误")); },
          ontimeout: function () { reject(new Error("请求超时")); }
        });
      } else {
        fetch(url, { cache: "no-store" }).then(function (r) {
          if (!r.ok) throw new Error("HTTP " + r.status);
          return r.text();
        }).then(resolve, reject);
      }
    });
  }
  function checkUpdate(silent) {
    if (state.upd.status === "checking") return;
    state.upd.status = "checking";
    state.upd.error = "";
    renderUpdate();
    var url = state.updateUrl + (state.updateUrl.indexOf("?") >= 0 ? "&" : "?") + "_=" + Date.now();
    httpGetText(url).then(function (text) {
      var m = /\/\/\s*@version\s+([0-9][0-9.]*)/i.exec(text || "");
      if (!m) throw new Error("未找到 @version");
      var latest = m[1];
      state.upd.latest = latest;
      state.upd.status = "ok";
      state.upd.checkedAt = Math.round(Date.now() / 1000);
      state.upd.hasNew = cmpVer(latest, VERSION) > 0;
      renderUpdate();
      // 检测到新版且开启自动更新：打开安装页（篡改猴确认一次）
      if (state.upd.hasNew && state.autoInstall) doUpdate();
    }).catch(function (e) {
      state.upd.status = "error";
      state.upd.error = e.message;
      renderUpdate();
      if (!silent) state.loadErr = "版本检测失败：" + e.message;
    });
  }
  function doUpdate() {
    if (!state.upd.hasNew) return;
    var url = state.updateUrl;
    try {
      var w = window.open(url, "_blank");
      if (!w) state.loadErr = "弹出窗口被浏览器拦截，请允许弹窗或手动打开更新源";
    } catch (e) { state.loadErr = "无法打开更新页：" + e.message; }
    renderMeta();
  }

  function renderMeta() {
    if (!root) return;
    var el = root.querySelector(".meta");
    var u = unitPrice();
    var html =
      "废料 买一 <b>" + (state.scrapBuy ? state.scrapBuy.toFixed(3) : "—") + "</b> / 卖一 " +
      (state.scrapSell ? state.scrapSell.toFixed(3) : "—") + " 金" +
      (state.scrapOverride ? " · 手动单价 <b>" + u.toFixed(3) + "</b>" : "") +
      (state.loot ? " · 战斗 <b>" + Object.keys(state.loot.battles || {}).length + "</b> 场" : "") +
      (state.overlay ? " · 已标 <b>" + state.injectedCount + "</b> 张卡片" : "") +
      " · 显示 " + state.visTiers.length + "/6 品质" +
      (state.loading ? " · 更新中…" : "");
    if (el._lastHtml !== html) { el._lastHtml = html; el.innerHTML = html; }
    root.querySelector(".err").textContent = state.loadErr || "";
  }
  function render() {
    if (!root || !state.open) return;
    renderMeta();
    renderQbar();
    renderScrap();
    renderMarket();
    renderRanks();
    renderUpdate();
  }

  /* ===================== 直接标注到游戏战斗卡片 ===================== */
  var OV_ATTR = "data-we-ov";
  var ovMap = {};      // 国家对 -> 该对里门槛最低的一场（选中卡片 href="/world" 无 id 时兜底）
  var ovById = {};     // 战斗 id -> 该场数据（卡片 href="/battle/<id>" 精确匹配）
  var ovInjected = false;
  var ovTimer = null;

  function codeFromImg(img) {
    var m = /\/flags\/([a-z]{2})\.svg/i.exec(img.getAttribute("src") || "");
    return m ? m[1].toLowerCase() : "";
  }
  function collectCodes(el) {
    var out = [], seen = {};
    var imgs = el.querySelectorAll('img[src*="/flags/"]');
    for (var i = 0; i < imgs.length; i++) {
      var c = codeFromImg(imgs[i]);
      if (c && !seen[c]) { seen[c] = 1; out.push(c); }
    }
    return out;
  }
  function pairKey(a, b) { return a < b ? a + "-" + b : b + "-" + a; }
  function isBattleCardLink(el) {
    if (!el || el.tagName !== "A") return false;
    var h = el.getAttribute("href") || "";
    return h.indexOf("/battle/") === 0 || h === "/world";
  }
  function overlayMount(card) {
    // 卡片 <a> 本身是横向 flex，直接 append 会被挤到右边；放进内部包含旗帜的纵向内容列，显示在卡片底部
    if (isBattleCardLink(card)) {
      var kids = card.children;
      for (var i = 0; i < kids.length; i++) {
        if (kids[i].querySelector && kids[i].querySelector('img[src*="/flags/"]')) return kids[i];
      }
    }
    return card;
  }
  function findBattleCards() {
    // 战斗卡片本体就是 <a href="/battle/<id>">（当前选中的那场是 href="/world"）
    var out = [];
    var links = document.querySelectorAll('a[href^="/battle/"], a[href="/world"]');
    for (var i = 0; i < links.length; i++) {
      var a = links[i];
      if (!a.querySelector('img[src*="/flags/"]')) continue;
      var r = a.getBoundingClientRect();
      if (r.width < 100 || r.height < 32) continue;
      out.push(a);
    }
    return out;
  }
  function minNeed(items, tier) {
    var m = Infinity;
    for (var i = 0; i < items.length; i++) {
      if ((items[i].tier || 0) === tier && items[i].need < m) m = items[i].need;
    }
    return isFinite(m) ? m : null;
  }
  function buildOverlayMap() {
    ovMap = {}; ovById = {};
    var d = state.loot;
    if (!d) return;
    var byBP = {};
    (d.items || []).forEach(function (it) {
      (byBP[it.battle + "|" + it.pool] = byBP[it.battle + "|" + it.pool] || []).push(it);
    });
    Object.keys(d.battles || {}).forEach(function (bid) {
      var b = d.battles[bid];
      var ca = (b.attacker && b.attacker.code || "").toLowerCase();
      var cb = (b.defender && b.defender.code || "").toLowerCase();
      if (!ca || !cb) return;
      var key = pairKey(ca, cb);
      var pools = {};
      ["round", "battle"].forEach(function (pool) {
        var items = byBP[bid + "|" + pool] || [];
        var pl = {};
        QUALITY.forEach(function (q) { pl["t" + q.t] = minNeed(items, q.t); });
        pools[pool] = pl;
      });
      var rec = { id: bid, key: key, ca: ca, cb: cb, round: b.round, pools: pools };
      ovById[bid] = rec;
      // 同一国家对若有多场，取门槛更低（更便宜）的一场
      var prev = ovMap[key];
      var a4 = pools.round.t4 || Infinity, p4 = (prev && prev.pools.round.t4) || Infinity;
      if (!prev || a4 < p4) ovMap[key] = rec;
    });
  }
  // 卡片里可能不止两面国旗：玩家在该场有战斗指令时，卡片右上角会多出带本国旗的 #1/#2 徽章（BattleOrder）。
  // 所以先按 href 里的战斗 id 精确匹配（同国家对多场也能各对各的）；选中场 /world 没有 id、或快照里没这场时，
  // 再拿卡片里所有国旗两两组合去快照里找国家对。
  function findBattleForCard(card) {
    var h = (card.getAttribute && card.getAttribute("href")) || "";
    var m = /^\/battle\/([^\/?#]+)/.exec(h);
    if (m && ovById[m[1]]) return ovById[m[1]];
    var codes = collectCodes(card);
    for (var i = 0; i < codes.length; i++) {
      for (var j = i + 1; j < codes.length; j++) {
        var b = ovMap[pairKey(codes[i], codes[j])];
        if (b) return b;
      }
    }
    return null;
  }
  function overlayVisibleDefs() {
    // 战利品池只会出现 精良(2)~神话(6)，没有普通(1)
    return QUALITY.filter(function (q) { return q.t >= 2 && tierVisible(q.t); });
  }
  function overlayRowClass() {
    return overlayVisibleDefs().length >= 4 ? "we-ov we-ov-dense" : "we-ov";
  }
  function overlayHtml(pl) {
    if (!pl) return "";
    var defs = overlayVisibleDefs();
    if (!defs.length) return "";
    var out = "<span class='we-ov-tag'>" + (state.overlayPool === "round" ? "回合池" : "战斗池") + "门槛</span>";
    var md = state.myDmg;
    var limit = md > 0 ? md * state.dmgRatio : 0;
    defs.forEach(function (o) {
      var v = pl["t" + o.t];
      var hot = md > 0 && v != null && v <= limit;
      out += "<span class='we-pill" + (hot ? " we-hot" : "") + "' title='超过此伤害即可拿到" + o.cn + "装备" +
        (hot ? " · 在你输出内" : "") + "'>" +
        "<i class='we-d' style='background:" + o.color + "'></i>" +
        "<span class='we-t'>" + o.cn + "</span>" +
        "<span class='we-v'>" + (v != null ? fmtDmg(v) : "—") + "</span></span>";
    });
    return out;
  }
  function ensureOverlayCss() {
    if (document.getElementById("we-ov-style")) return;
    var s = document.createElement("style");
    s.id = "we-ov-style";
    s.textContent =
      ".we-ov{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:5px;margin:3px 0 5px;padding:0 4px;width:100%}" +
      ".we-ov .we-ov-tag{font-size:10px;color:#9fb6d8;background:rgba(30,36,48,.92);border:1px solid #3d4a60;border-radius:5px;padding:1px 5px;font-weight:600}" +
      ".we-ov .we-pill{display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:11px;font-size:11px;font-weight:600;white-space:nowrap;border:1px solid rgba(255,255,255,.14);background:#232730;color:#f0eee9;font-variant-numeric:tabular-nums}" +
      ".we-ov .we-pill .we-d{width:7px;height:7px;border-radius:50%;display:inline-block;box-shadow:0 0 0 1px rgba(255,255,255,.28)}" +
      ".we-ov .we-pill .we-t{font-size:10px;font-weight:500;opacity:.85}" +
      ".we-ov .we-pill .we-v{color:#f5d99b}" +
      ".we-ov.we-ov-dense{gap:3px}" +
      ".we-ov.we-ov-dense .we-ov-tag{font-size:9px;padding:1px 4px}" +
      ".we-ov.we-ov-dense .we-pill{padding:1px 5px;gap:3px;font-size:10px;border-radius:9px}" +
      ".we-ov.we-ov-dense .we-pill .we-t{font-size:9px}" +
      ".we-ov.we-ov-dense .we-pill .we-d{width:6px;height:6px}" +
      ".we-ov .we-pill.we-hot{border-color:#f0c674;box-shadow:0 0 0 1px rgba(240,198,116,.35)}";
    (document.head || document.documentElement).appendChild(s);
  }
  function injectOverlay() {
    var stale = document.querySelectorAll("[" + OV_ATTR + "]");
    if (!state.overlay) {
      for (var s = 0; s < stale.length; s++) stale[s].remove();
      state.injectedCount = 0; state.matchedCount = 0;
      renderMeta();
      return;
    }
    buildOverlayMap();
    ensureOverlayCss();
    var cards = findBattleCards();
    var matched = 0;
    ovInjected = true;
    try {
      for (var i = 0; i < cards.length; i++) {
        var card = cards[i];
        var battle = findBattleForCard(card);
        if (!battle) continue;
        matched++;
        var pl = battle.pools[state.overlayPool] || battle.pools.round;
        var mount = overlayMount(card);
        var row = mount.querySelector("[" + OV_ATTR + "]");
        var html = overlayHtml(pl);
        if (!html) { if (row) row.remove(); continue; }
        var rc = overlayRowClass();
        if (row) {
          if (row.getAttribute("data-we-ov") !== battle.id || row.getAttribute("data-we-pool") !== state.overlayPool || row.innerHTML !== html) {
            row.setAttribute("data-we-ov", battle.id);
            row.setAttribute("data-we-pool", state.overlayPool);
            row.innerHTML = html;
          }
          if (row.className !== rc) row.className = rc;
        } else {
          row = document.createElement("div");
          row.setAttribute(OV_ATTR, battle.id);
          row.setAttribute("data-we-pool", state.overlayPool);
          row.className = rc;
          row.innerHTML = html;
          mount.appendChild(row);
        }
      }
    } finally { ovInjected = false; }
    state.matchedCount = matched;
    state.injectedCount = document.querySelectorAll("[" + OV_ATTR + "]").length;
    renderMeta();
  }
  function scheduleOverlay() {
    if (ovTimer) clearTimeout(ovTimer);
    ovTimer = setTimeout(injectOverlay, 160);
  }
  function watchDom() {
    var obs = new MutationObserver(function () {
      if (!ovInjected) scheduleOverlay();
    });
    obs.observe(document.body, { childList: true, subtree: true });
    setInterval(injectOverlay, 5000);
  }

  /* ===================== 数据获取 ===================== */
  // 优先用 GM_xmlhttpRequest 绕过 app.warera.io 的 CSP connect-src 限制
  function httpGetJson(url) {
    return new Promise(function (resolve, reject) {
      if (typeof GM_xmlhttpRequest === "function") {
        GM_xmlhttpRequest({
          method: "GET",
          url: url,
          timeout: 20000,
          onload: function (r) {
            if (r.status < 200 || r.status >= 300) { reject(new Error("HTTP " + r.status)); return; }
            try { resolve(JSON.parse(r.responseText)); }
            catch (e) { reject(new Error("响应解析失败")); }
          },
          onerror: function (e) { reject(new Error((e && e.error) || "网络错误")); },
          ontimeout: function () { reject(new Error("请求超时")); }
        });
      } else {
        fetch(url, { cache: "no-store" }).then(function (r) {
          if (!r.ok) throw new Error("HTTP " + r.status);
          return r.json();
        }).then(resolve, reject);
      }
    });
  }
  function fetchMarket() {
    var q = encodeURIComponent(JSON.stringify({ itemCodes: MARKET_CODES, limit: 1 }));
    return httpGetJson("https://api2.warera.io/trpc/tradingOrder.getTopOrdersPerItemCode?input=" + q)
      .then(function (j) {
        var data = j && j.result && j.result.data;
        if (!data) throw new Error("无行情数据");
        var prices = {};
        MARKET_CODES.forEach(function (code) {
          var o = data[code] || {};
          var bid = o.buyOrders && o.buyOrders[0] ? o.buyOrders[0].price : null;
          var ask = o.sellOrders && o.sellOrders[0] ? o.sellOrders[0].price : null;
          prices[code] = { bid: bid, ask: ask };
        });
        state.market = prices;
        state.marketAsOf = Date.now();
        state.marketError = "";
        var sc = prices.scraps || {};
        if (sc.bid != null || sc.ask != null) {
          state.scrapBuy = sc.bid || 0;
          state.scrapSell = sc.ask || sc.bid || 0;
        }
      });
  }
  function fetchLoot() {
    return httpGetJson("https://warera.unikhorne.dev/api/loot")
      .then(function (d) {
        if (!d || !d.ok) throw new Error((d && d.error) || "无数据");
        state.loot = d;
        state.lootError = "";
      });
  }
  // 战利品区手动刷新（冷却 60 秒）
  function manualLootRefresh() {
    if (state.lootLoading || lootCooldownLeft() > 0) return;
    state.lootNextAt = Date.now() + LOOT_CD_MS;
    state.lootLoading = true;
    state.lootError = "";
    renderRanks();
    updateLootBtn();
    fetchLoot().then(function () {
      state.lootLoading = false;
      renderRanks();
      updateLootBtn();
      scheduleOverlay();
    }).catch(function (e) {
      state.lootLoading = false;
      state.lootError = e.message;
      renderRanks();
      updateLootBtn();
    });
  }
  function refresh(opts) {
    if (state.loading) return;
    var manual = !!(opts && opts.manual === true);
    var doLoot = true;
    if (manual) {
      if (lootCooldownLeft() > 0 || state.lootLoading) doLoot = false;
      else state.lootNextAt = Date.now() + LOOT_CD_MS;
    }
    if (state.lootLoading) doLoot = false;
    state.loading = true;
    render();
    var jobs = [
      fetchMarket().catch(function (e) {
        state.marketError = e.message;
        state.loadErr = "行情：" + e.message;
      })
    ];
    if (doLoot) {
      jobs.push(fetchLoot().catch(function (e) { state.lootError = e.message; }));
    }
    Promise.all(jobs).then(function () {
      state.loading = false;
      if (!state.lootError && !state.marketError && state.scrapBuy > 0) state.loadErr = "";
      render();
      scheduleOverlay();
    });
  }

  /* ===================== 拖动 ===================== */
  function setupDrag(r) {
    var drag = null;
    var hd = r.querySelector(".hd");
    hd.addEventListener("mousedown", function (e) {
      if (e.button !== 0) return;
      if (e.target && e.target.closest && e.target.closest(".btn")) return;
      var rect = r.getBoundingClientRect();
      drag = { x: e.clientX, y: e.clientY, left: rect.left, top: rect.top, moved: false };
      e.preventDefault();
    });
    document.addEventListener("mousemove", function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
      drag.moved = true;
      r.style.left = Math.max(4, Math.min(window.innerWidth - r.offsetWidth - 4, drag.left + dx)) + "px";
      r.style.top = Math.max(4, Math.min(window.innerHeight - 40, drag.top + dy)) + "px";
      r.style.right = "auto";
      r.style.bottom = "auto";
    });
    document.addEventListener("mouseup", function () {
      if (drag && drag.moved) {
        r.dataset.dragged = "1";
        setTimeout(function () { r.dataset.dragged = ""; }, 120);
      }
      drag = null;
    });
  }

  function bind() {
    var r = root;
    function toggleOpen() {
      state.open = !state.open;
      r.querySelector(".bd").style.display = state.open ? "" : "none";
      r.querySelector(".we-toggle").textContent = state.open ? "收起" : "展开";
      if (state.open) render();
    }
    r.querySelector(".hd").addEventListener("click", function (e) {
      if (e.target.classList.contains("btn") || r.dataset.dragged === "1") return;
      toggleOpen();
    });
    r.querySelector(".we-toggle").addEventListener("click", toggleOpen);
    r.querySelector(".we-new").addEventListener("click", function (e) {
      e.stopPropagation();
      state.open = true;
      r.querySelector(".bd").style.display = "";
      r.querySelector(".we-toggle").textContent = "收起";
      render();
      r.querySelector(".upd").scrollIntoView({ block: "nearest" });
    });
    r.querySelector(".we-refresh").addEventListener("click", function () { refresh({ manual: true }); });
    r.querySelector(".we-ov-toggle").addEventListener("change", function (e) {
      state.overlay = e.target.checked;
      savePrefs();
      injectOverlay();
    });
    r.querySelector(".we-ov-pool").addEventListener("change", function (e) {
      state.overlayPool = e.target.value;
      savePrefs();
      injectOverlay();
    });
    // 品质屏蔽条（点击切换 + 快捷按钮）
    r.querySelector(".qbar-host").addEventListener("click", function (e) {
      var t = e.target;
      if (t.classList.contains("we-qall")) {
        state.visTiers = [2, 3, 4, 5, 6];
      } else if (t.classList.contains("we-qhigh")) {
        state.visTiers = [4, 5, 6];
      } else {
        var chip = t.closest ? t.closest(".qchip") : null;
        if (!chip) return;
        var tier = parseInt(chip.getAttribute("data-tier"), 10);
        var idx = state.visTiers.indexOf(tier);
        if (idx >= 0) {
          if (state.visTiers.length === 1) return; // 至少保留一个可见品质
          state.visTiers.splice(idx, 1);
        } else {
          state.visTiers.push(tier);
          state.visTiers.sort(function (a, b) { return a - b; });
        }
      }
      savePrefs();
      render();
      injectOverlay();
    });
    r.querySelector(".scrap").addEventListener("change", function (e) {
      if (!e.target.classList.contains("we-price")) return;
      state.scrapOverride = e.target.value === "" ? null : parseFloat(e.target.value);
      render();
    });
    // 废料区单独收起/展开（点标题栏或箭头；点输入框不触发）
    r.querySelector(".scrap").addEventListener("click", function (e) {
      var t = e.target;
      if (!t || !t.closest || !t.closest(".scrap-hd")) return;
      if (t.closest("label") || t.closest("input")) return;
      state.scrapOpen = !state.scrapOpen;
      savePrefs();
      renderScrap();
    });
    // 市场行情区单独收起/展开
    r.querySelector(".market").addEventListener("click", function (e) {
      var t = e.target;
      if (!t || !t.closest || !t.closest(".market-hd")) return;
      state.marketOpen = !state.marketOpen;
      savePrefs();
      renderMarket();
    });
    // 战利品手动刷新（60 秒冷却）
    r.querySelector(".ranks").addEventListener("click", function (e) {
      var t = e.target;
      if (t && t.closest && t.closest(".we-lootrefresh")) manualLootRefresh();
    });
    r.querySelector(".ranks").addEventListener("change", function (e) {
      var t = e.target;
      if (t.classList.contains("we-pool")) state.pool = t.value;
      else if (t.classList.contains("we-sort")) { state.sort = t.value; savePrefs(); }
      else if (t.classList.contains("we-perpool")) { state.perPool = Math.min(20, Math.max(1, parseInt(t.value, 10) || 6)); t.value = state.perPool; }
      else if (t.classList.contains("we-maxb")) { state.maxBattles = Math.min(40, Math.max(1, parseInt(t.value, 10) || 12)); t.value = state.maxBattles; }
      else if (t.classList.contains("we-mydmg")) {
        var v = parseFloat(t.value);
        state.myDmg = isFinite(v) && v > 0 ? Math.min(1e12, Math.round(v)) : 0;
        t.value = state.myDmg > 0 ? state.myDmg : "";
        savePrefs();
        injectOverlay();
      } else if (t.classList.contains("we-ratio")) {
        var rr = parseFloat(t.value);
        state.dmgRatio = isFinite(rr) && rr >= 0.3 && rr <= 0.95 ? rr : 0.7;
        savePrefs();
        injectOverlay();
      } else if (t.classList.contains("we-onlyelig")) { state.onlyEligible = t.checked; savePrefs(); }
      else return;
      renderRanks();
    });
    // 版本更新区
    r.querySelector(".upd").addEventListener("click", function (e) {
      var t = e.target;
      if (t.classList.contains("we-check")) checkUpdate(false);
      else if (t.classList.contains("we-doupdate")) doUpdate();
      else if (t.classList.contains("we-updreset")) {
        state.updateUrl = DEFAULT_UPDATE_URL;
        savePrefs();
        renderUpdate();
      }
    });
    r.querySelector(".upd").addEventListener("change", function (e) {
      var t = e.target;
      if (t.classList.contains("we-autocheck")) state.autoCheck = t.checked;
      else if (t.classList.contains("we-autoinstall")) state.autoInstall = t.checked;
      else if (t.classList.contains("we-updurl")) {
        var v = (t.value || "").trim();
        if (/^https?:\/\//i.test(v)) { state.updateUrl = v; state.upd.hasNew = false; state.upd.latest = ""; state.upd.status = "idle"; }
        else { t.value = state.updateUrl; state.loadErr = "更新源需以 http:// 或 https:// 开头"; renderMeta(); }
      } else return;
      savePrefs();
      renderUpdate();
    });
    setupDrag(r);
  }

  // 清理旧版 WeEra Scrap Arbitrage 残留面板，避免重叠
  function killLegacy() {
    var old = document.getElementById("we-scrap");
    if (old) old.remove();
  }
  killLegacy();
  setInterval(killLegacy, 1500);

  ensure(); bind();
  // 默认收起浮动面板，主打直接标注到游戏卡片
  state.open = false;
  root.querySelector(".bd").style.display = "none";
  root.querySelector(".we-toggle").textContent = "展开";
  renderMeta();
  refresh();
  watchDom();
  setInterval(refresh, 180000);
  // 战利品刷新按钮冷却倒计时
  setInterval(updateLootBtn, 1000);
  // 自动版本检查：启动后 6 秒首次检测，之后每 30 分钟
  if (state.autoCheck) {
    setTimeout(function () { if (state.autoCheck) checkUpdate(true); }, 6000);
    setInterval(function () { if (state.autoCheck) checkUpdate(true); }, 1800000);
  }
})();
