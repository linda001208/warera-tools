// ==UserScript==
// @name         War Era工具
// @namespace    https://app.warera.io/
// @version      2.1.3
// @description  当前废料价对应白~红各品质拆解价，以及每场战斗名次→奖励
// @updateURL    https://raw.githubusercontent.com/linda001208/warera-tools/main/WarEra_ScrapArb.user.js
// @downloadURL  https://raw.githubusercontent.com/linda001208/warera-tools/main/WarEra_ScrapArb.user.js
// @match        https://app.warera.io/*
// @run-at       document-idle
// @grant        GM_xmlhttpRequest
// @connect      warera.unikhorne.dev
// @connect      api2.warera.io
// @noframes
// ==/UserScript==

(function () {
  "use strict";

  var CHANNEL = "war-era-tool";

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

  /* ===================== 状态 ===================== */
  var state = {
    scrapBuy: 0,
    scrapSell: 0,
    scrapOverride: null,
    loot: null,
    lootError: "",
    loadErr: "",
    loading: false,
    open: true,
    // 名次→奖励 控件
    minTier: 4,
    pool: "all",
    sort: "need",
    perPool: 6,
    maxBattles: 12,
    // 直接标注到游戏卡片
    overlay: true,
    overlayPool: "round",
    injectedCount: 0,
    matchedCount: 0
  };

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
    "#we-tool .bd{padding:10px 12px;max-height:min(76vh,calc(100vh - 96px));overflow:auto}",
    "#we-tool .meta{display:flex;flex-wrap:wrap;gap:5px 12px;font-size:12px;color:#a9b0bd;margin-bottom:10px}",
    "#we-tool .meta b{color:#f0c674;font-weight:600}",
    "#we-tool .sec{margin:0 0 10px;padding:9px 10px;background:#20242c;border:1px solid #2f3542;border-radius:8px}",
    "#we-tool .st{display:flex;align-items:center;gap:8px;margin-bottom:7px}",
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
    "#we-tool .ctrl select,.we-tool .ctrl input{background:#262a32;border:1px solid #3d4350;color:#e8e6e1;border-radius:5px;padding:2px 5px;font-size:11.5px}",
    "#we-tool .ctrl input[type=number]{width:52px}",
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
    ".we-ov .we-pill.we-hot{border-color:#f0c674;box-shadow:0 0 0 1px rgba(240,198,116,.35)}"
  ].join("");

  function build() {
    var root = document.createElement("div");
    root.id = "we-tool";
    root.innerHTML =
      "<style>" + css + "</style>" +
      "<div class='hd'><b>War Era工具</b><span class='sp'></span>" +
      "<button class='btn we-refresh' type='button'>刷新</button>" +
      "<button class='btn we-toggle' type='button'>收起</button></div>" +
      "<div class='bd' style='display:none'>" +
      "<div class='meta'></div>" +
      "<div class='st' style='margin-bottom:10px'>" +
      "<label style='display:inline-flex;align-items:center;gap:5px;font-size:12px;color:#e8e6e1;cursor:pointer'>" +
      "<input class='we-ov-toggle' type='checkbox'" + (state.overlay ? " checked" : "") + "> 在游戏战斗卡片上直接标门槛</label>" +
      "<span class='sp'></span>" +
      "<label style='font-size:11.5px;color:#a9b0bd'>池 <select class='we-ov-pool' style='background:#262a32;border:1px solid #3d4350;color:#e8e6e1;border-radius:5px;padding:2px 5px;font-size:11.5px'>" +
      "<option value='round'" + (state.overlayPool === "round" ? " selected" : "") + ">回合池</option>" +
      "<option value='battle'" + (state.overlayPool === "battle" ? " selected" : "") + ">战斗池</option></select></label>" +
      "</div>" +
      "<div class='sec scrap'></div>" +
      "<div class='sec ranks'></div>" +
      "<div class='err'></div>" +
      "</div>";
    (document.body || document.documentElement).appendChild(root);
    return root;
  }

  var root = null;
  function ensure() { if (!root) root = build(); return root; }

  /* ===================== 区块 A：废料价 × 白~红拆解价 ===================== */
  function unitPrice() {
    if (typeof state.scrapOverride === "number" && state.scrapOverride > 0) return state.scrapOverride;
    return state.scrapBuy || 0;
  }
  function renderScrap() {
    if (!root) return;
    var box = root.querySelector(".scrap");
    var p = unitPrice();
    var html = "<div class='st'><b>废料价 → 各品质拆解价</b><span class='sp'></span>" +
      "<label style='font-size:11.5px;color:#a9b0bd'>废料单价 <input class='we-price' type='number' step='0.001' placeholder='自动' value='" +
      (state.scrapOverride != null ? state.scrapOverride : "") + "' style='width:62px;background:#262a32;border:1px solid #3d4350;color:#e8e6e1;border-radius:5px;padding:2px 5px;font-size:11.5px'></label></div>" +
      "<table><thead><tr><th>品质</th><th>满耐久废料</th><th>拆解价值</th><th>说明</th></tr></thead><tbody>";
    QUALITY.forEach(function (q) {
      var val = p > 0 ? q.scrap * p : null;
      html += "<tr>" +
        "<td><span class='q' style='background:" + q.bg + ";color:" + q.color + "'><i class='dot' style='background:" + q.color + "'></i>" +
        q.cn + "</span></td>" +
        "<td>" + q.scrap + "</td>" +
        "<td class='gold'>" + (val != null ? val.toFixed(3) + " 金" : "—") + "</td>" +
        "<td style='color:#7d8593;font-size:11px'>" + q.en + "</td>" +
        "</tr>";
    });
    html += "</tbody></table>" +
      "<div class='hint'>公式：满耐久拆解废料 = base + bonus（白 6 / 绿 18 / 蓝 54 / 紫 162 / 橙 486 / 红 1458）；拆解价值 = 废料数 × 废料买一价（卖废料按买一价即时成交，未计拆解能量）。可手动改单价覆盖。</div>";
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
          .filter(function (it) { return (it.tier || 0) >= state.minTier; })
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
  function renderRanks() {
    if (!root) return;
    var box = root.querySelector(".ranks");
    var head = "<div class='st'><b>各场战斗 · 名次 → 奖励</b><span class='sp'></span>" +
      "<span class='sub'>" + (state.loot ? "快照 " + fmtAge(state.loot.as_of) : "读取中…") + "</span></div>";

    var ctrl = "<div class='ctrl'>" +
      "<label>品质 <select class='we-min-tier'>" +
      "<option value='2'" + (state.minTier === 2 ? " selected" : "") + ">精良以上</option>" +
      "<option value='3'" + (state.minTier === 3 ? " selected" : "") + ">稀有以上</option>" +
      "<option value='4'" + (state.minTier === 4 ? " selected" : "") + ">史诗以上</option>" +
      "<option value='5'" + (state.minTier === 5 ? " selected" : "") + ">传说以上</option>" +
      "<option value='6'" + (state.minTier === 6 ? " selected" : "") + ">仅神话</option></select></label>" +
      "<label>池 <select class='we-pool'>" +
      "<option value='all'" + (state.pool === "all" ? " selected" : "") + ">全部</option>" +
      "<option value='round'" + (state.pool === "round" ? " selected" : "") + ">回合池</option>" +
      "<option value='battle'" + (state.pool === "battle" ? " selected" : "") + ">战斗池</option></select></label>" +
      "<label>排序 <select class='we-sort'>" +
      "<option value='need'" + (state.sort === "need" ? " selected" : "") + ">门槛最低</option>" +
      "<option value='time'" + (state.sort === "time" ? " selected" : "") + ">最快结算</option>" +
      "<option value='round'" + (state.sort === "round" ? " selected" : "") + ">回合靠前</option></select></label>" +
      "<label>每池 <input class='we-perpool' type='number' min='1' max='20' value='" + state.perPool + "'></label>" +
      "<label>场次 <input class='we-maxb' type='number' min='1' max='40' value='" + state.maxBattles + "'></label>" +
      "</div>";

    if (state.lootError) {
      box.innerHTML = head + "<div class='err'>战斗快照读取失败：" + state.lootError + "（点「刷新」重试）</div>";
      return;
    }
    if (!state.loot) {
      box.innerHTML = head + "<div class='empty'>" + (state.loading ? "读取各场战斗名次与奖励…" : "暂无数据，点「刷新」") + "</div>";
      return;
    }
    var cards = battleCards().filter(function (c) { return isFinite(c.keyNeed); });
    if (state.sort === "time") cards.sort(function (a, b) { return a.left - b.left; });
    else if (state.sort === "round") cards.sort(function (a, b) { return a.round - b.round || a.keyNeed - b.keyNeed; });
    else cards.sort(function (a, b) { return a.keyNeed - b.keyNeed; });
    var total = cards.length;
    cards = cards.slice(0, state.maxBattles);

    var html = head + ctrl;
    if (!cards.length) {
      html += "<div class='empty'>当前没有符合品质的战斗（可调低品质门槛）</div>";
    } else {
      html += "<div class='rlist'>";
      var pools = state.pool === "all" ? ["round", "battle"] : [state.pool];
      cards.forEach(function (c) {
        html += "<div class='bcard'><div class='bhd'>" +
          "<span class='flag'>" + flagEmoji(c.attacker.code) + "</span>" + esc(c.attacker.name || "?") +
          " <span class='vs'>vs</span> " +
          "<span class='flag'>" + flagEmoji(c.defender.code) + "</span>" + esc(c.defender.name || "?") +
          "<span class='rd-tag'>R" + c.round + "</span>" +
          "<span class='tm'>剩 " + fmtLeft(c.left) + "</span></div>";
        pools.forEach(function (p) {
          var items = (c.pools[p] || []).slice(0, state.perPool);
          var pills = items.map(function (it) {
            var q = qual(it.tier);
            var tip = "第 " + it.rank + " 名 · " + q.cn + " " + itemLabel(it.code) +
              " · 超过 " + (it.holder_damage || 0).toLocaleString() + " 伤害即可拿到" +
              (it.value != null ? " · 市场价值 " + it.value + " 金" : "");
            return "<span class='rank' title='" + esc(tip) + "'>" +
              "<span class='rk'>#" + it.rank + "</span>" +
              "<i class='dot' style='background:" + q.color + "'></i>" +
              "<span class='nm'>" + q.cn + " " + itemLabel(it.code) + "</span>" +
              "<span class='dmg'>" + fmtDmg(it.need) + "</span>" +
              (it.value != null ? "<span class='val'>" + it.value + "金</span>" : "") +
              "</span>";
          });
          html += "<div class='brow'><span class='pl'>" + (p === "round" ? "回合池" : "战斗池") + "</span>" +
            (pills.length ? pills.join("") : "<span style='color:#5f6673'>该池暂无此品质名次</span>") + "</div>";
        });
        html += "</div>";
      });
      html += "</div>";
      if (total > cards.length) html += "<div class='hint'>共 " + total + " 场，显示前 " + cards.length + " 场</div>";
    }
    html += "<div class='hint'>按伤害排名：胶囊数字＝要超过的伤害，超过第 N 名持有者的伤害即可顶替拿到该名次装备。<b>门槛最低</b>＝挑最容易拿到好装备的战斗。快照约每 3 分钟更新，他人继续输出会推高门槛。</div>";
    box.innerHTML = html;
  }
  function fmtAge(asOf) {
    if (!asOf) return "";
    var s = Math.max(0, Math.round(Date.now() / 1000 - asOf));
    if (s < 60) return s + "秒前";
    return Math.round(s / 60) + "分前";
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
      (state.loading ? " · 更新中…" : "");
    if (el._lastHtml !== html) { el._lastHtml = html; el.innerHTML = html; }
    root.querySelector(".err").textContent = state.loadErr || "";
  }
  function render() {
    if (!root || !state.open) return;
    renderMeta();
    renderScrap();
    renderRanks();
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
      if ((items[i].tier || 0) >= tier && items[i].need < m) m = items[i].need;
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
        pools[pool] = { t4: minNeed(items, 4), t5: minNeed(items, 5), t6: minNeed(items, 6) };
      });
      var rec = { id: bid, key: key, ca: ca, cb: cb, round: b.round, pools: pools };
      ovById[bid] = rec;
      // 同一国家对若有多场，取门槛更低（更便宜）的一场
      var prev = ovMap[key];
      if (!prev || (pools.round.t4 || Infinity) < (prev.pools.round.t4 || Infinity)) {
        ovMap[key] = rec;
      }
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
  function overlayHtml(pl) {
    if (!pl) return "";
    var defs = [
      { t: 4, color: "#d8b6ff", name: "史诗" },
      { t: 5, color: "#ffd09a", name: "传说" },
      { t: 6, color: "#ffabc0", name: "神话" }
    ];
    var out = "<span class='we-ov-tag'>" + (state.overlayPool === "round" ? "回合池" : "战斗池") + "门槛</span>";
    defs.forEach(function (o) {
      var v = pl["t" + o.t];
      out += "<span class='we-pill' title='超过此伤害即可拿到" + o.name + "或更好装备'>" +
        "<i class='we-d' style='background:" + o.color + "'></i>" +
        "<span class='we-t'>" + o.name + "</span>" +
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
      ".we-ov .we-pill .we-v{color:#f5d99b}";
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
        if (row) {
          if (row.getAttribute("data-we-ov") !== battle.id || row.getAttribute("data-we-pool") !== state.overlayPool || row.innerHTML !== html) {
            row.setAttribute("data-we-ov", battle.id);
            row.setAttribute("data-we-pool", state.overlayPool);
            row.innerHTML = html;
          }
        } else {
          row = document.createElement("div");
          row.setAttribute(OV_ATTR, battle.id);
          row.setAttribute("data-we-pool", state.overlayPool);
          row.className = "we-ov";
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
  function fetchScrapPrice() {
    var q = encodeURIComponent(JSON.stringify({ itemCodes: ["scraps"], limit: 1 }));
    return httpGetJson("https://api2.warera.io/trpc/tradingOrder.getTopOrdersPerItemCode?input=" + q)
      .then(function (j) {
        var s = j && j.result && j.result.data && j.result.data.scraps;
        var buy = s && s.buyOrders && s.buyOrders[0] ? s.buyOrders[0].price : 0;
        var sell = s && s.sellOrders && s.sellOrders[0] ? s.sellOrders[0].price : buy;
        state.scrapBuy = buy || 0;
        state.scrapSell = sell || 0;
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
  function refresh() {
    if (state.loading) return;
    state.loading = true;
    render();
    Promise.all([
      fetchScrapPrice().catch(function (e) { state.loadErr = "废料价：" + e.message; }),
      fetchLoot().catch(function (e) { state.lootError = e.message; })
    ]).then(function () {
      state.loading = false;
      if (!state.lootError && state.scrapBuy > 0) state.loadErr = "";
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
    r.querySelector(".hd").addEventListener("click", function (e) {
      if (e.target.classList.contains("btn") || r.dataset.dragged === "1") return;
      state.open = !state.open;
      r.querySelector(".bd").style.display = state.open ? "" : "none";
      r.querySelector(".we-toggle").textContent = state.open ? "收起" : "展开";
      if (state.open) render();
    });
    r.querySelector(".we-toggle").addEventListener("click", function () {
      state.open = !state.open;
      r.querySelector(".bd").style.display = state.open ? "" : "none";
      r.querySelector(".we-toggle").textContent = state.open ? "收起" : "展开";
      if (state.open) render();
    });
    r.querySelector(".we-refresh").addEventListener("click", refresh);
    r.querySelector(".we-ov-toggle").addEventListener("change", function (e) {
      state.overlay = e.target.checked;
      injectOverlay();
    });
    r.querySelector(".we-ov-pool").addEventListener("change", function (e) {
      state.overlayPool = e.target.value;
      injectOverlay();
    });
    r.querySelector(".scrap").addEventListener("change", function (e) {
      if (!e.target.classList.contains("we-price")) return;
      state.scrapOverride = e.target.value === "" ? null : parseFloat(e.target.value);
      render();
    });
    r.querySelector(".ranks").addEventListener("change", function (e) {
      var t = e.target;
      if (t.classList.contains("we-min-tier")) state.minTier = parseInt(t.value, 10) || 4;
      else if (t.classList.contains("we-pool")) state.pool = t.value;
      else if (t.classList.contains("we-sort")) state.sort = t.value;
      else if (t.classList.contains("we-perpool")) { state.perPool = Math.min(20, Math.max(1, parseInt(t.value, 10) || 6)); t.value = state.perPool; }
      else if (t.classList.contains("we-maxb")) { state.maxBattles = Math.min(40, Math.max(1, parseInt(t.value, 10) || 12)); t.value = state.maxBattles; }
      else return;
      renderRanks();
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
})();
