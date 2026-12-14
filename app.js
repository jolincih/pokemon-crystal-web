/* Pokémon Crystal [T+Chi] web version — app wiring + cheat panel. */
(function () {
  "use strict";

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const hex2 = (n) => n.toString(16).toUpperCase().padStart(2, "0");
  const hex4 = (n) => n.toString(16).toUpperCase().padStart(4, "0");

  function b64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  // ---------------------------------------------------------------- audio
  let audioCtx = null;
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  } catch (e) { /* no audio */ }

  function resumeAudio() {
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
  }

  // ---------------------------------------------------------------- emulator
  const ns = window["jsgbc-core"];
  const GameBoy = ns.default;
  const util = ns.util;

  const canvas = $("#lcd");
  const gb = new GameBoy({
    lcd: { canvas },
    audio: audioCtx ? { context: audioCtx } : undefined,
  });
  window.gameboy = gb; // debug handle
  window.blog("gb created, audioCtx=" + (audioCtx ? audioCtx.state : "none"));

  // ---------------------------------------------------------------- boot
  const SAVE_KEY_PREFIXES = ["ram-", "rtc-", "state-"];
  const CHEAT_STORAGE_KEY = "crystalweb-cheats-v1";

  function clearStorageSaves() {
    const doomed = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (SAVE_KEY_PREFIXES.some((p) => k.startsWith(p))) doomed.push(k);
    }
    doomed.forEach((k) => localStorage.removeItem(k));
  }

  async function insertRom(bytes) {
    gb.replaceCartridge(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  }

  async function loadEmbeddedSave() {
    if (!window.CRYSTAL_SAVE_B64) return;
    const bytes = b64ToBytes(window.CRYSTAL_SAVE_B64);
    await gb.loadBatteryFileArrayBuffer(bytes.buffer.slice(0));
  }

  async function boot() {
    window.blog("boot: inserting rom");
    await insertRom(b64ToBytes(window.CRYSTAL_ROM_B64));
    window.blog("boot: rom inserted, title=" + gb.cartridge.name + " gbc=" + gb.cartridge.useGbcMode);
    // Cartridge.setupRAM() already tried to restore from localStorage.
    // If storage was empty, fall back to the embedded save.
    const restored = gb.loadRam();
    window.blog("boot: storage restore=" + restored);
    if (restored === false) {
      await loadEmbeddedSave();
      window.blog("boot: embedded save loaded");
    }
    $("#screen-overlay").classList.add("hidden");
    window.blog("boot: overlay hidden");
    restoreCheatState();
    window.blog("boot: done, ticks=" + gb.cpu.ticks);
  }

  // ---------------------------------------------------------------- input: keyboard
  const KEYMAP = {
    ArrowUp: "Up", KeyW: "Up",
    ArrowDown: "Down", KeyS: "Down",
    ArrowLeft: "Left", KeyA: "Left",
    ArrowRight: "Right", KeyD: "Right",
    KeyZ: "A", KeyL: "A", KeyV: "A",
    KeyX: "B", KeyK: "B",
    Enter: "Start",
    ShiftLeft: "Select", ShiftRight: "Select", Backspace: "Select",
  };

  function isTypingTarget(t) {
    if (!t || !t.tagName) return false;
    const tag = t.tagName.toLowerCase();
    return tag === "input" || tag === "textarea" || tag === "select";
  }

  window.addEventListener("keydown", (e) => {
    resumeAudio();
    if (isTypingTarget(e.target)) return;
    const action = KEYMAP[e.code];
    if (!action || !gb.actions.is(action)) return;
    gb.actionDown(action);
    e.preventDefault();
  });
  window.addEventListener("keyup", (e) => {
    if (isTypingTarget(e.target)) return;
    const action = KEYMAP[e.code];
    if (!action || !gb.actions.is(action)) return;
    gb.actionUp(action);
  });

  // ---------------------------------------------------------------- input: on-screen buttons
  $$("#chassis [data-btn]").forEach((btn) => {
    const action = btn.getAttribute("data-btn");
    const down = (e) => {
      e.preventDefault();
      resumeAudio();
      btn.classList.add("pressed");
      if (gb.actions.is(action)) gb.actionDown(action);
    };
    const up = (e) => {
      if (e) e.preventDefault();
      btn.classList.remove("pressed");
      if (gb.actions.is(action)) gb.actionUp(action);
    };
    btn.addEventListener("pointerdown", down);
    btn.addEventListener("pointerup", up);
    btn.addEventListener("pointerleave", up);
    btn.addEventListener("pointercancel", up);
  });

  // ---------------------------------------------------------------- top bar buttons
  let speedIdx = 0;
  const SPEEDS = [1, 2, 4];
  $("#btn-speed").addEventListener("click", () => {
    speedIdx = (speedIdx + 1) % SPEEDS.length;
    gb.setSpeed(SPEEDS[speedIdx]);
    $("#btn-speed").textContent = "▶ ×" + SPEEDS[speedIdx];
  });

  let muted = false;
  $("#btn-sound").addEventListener("click", () => {
    muted = !muted;
    $("#btn-sound").textContent = muted ? "🔇" : "🔊";
    if (gb.audioDevice && gb.audioDevice.gainNode) {
      gb.audioDevice.setVolume(muted ? 0 : 1);
    }
  });

  $("#btn-save").addEventListener("click", () => {
    if (!gb.cartridge) return;
    util.saveAs(gb.getBatteryFileArrayBuffer(), (gb.cartridge.name || "CRYSTAL").trim() + ".sav");
  });

  $("#btn-load-save").addEventListener("click", () => $("#input-save").click());
  $("#input-save").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const buf = await util.readBlob(file);
    await gb.loadBatteryFileArrayBuffer(buf);
    toast("存档已载入");
    e.target.value = "";
  });

  $("#btn-reset").addEventListener("click", async () => {
    if (!confirm("重置为内嵌初始存档？（浏览器自动存档将丢失）")) return;
    clearStorageSaves();
    await loadEmbeddedSave();
    toast("存档已重置");
  });

  $("#btn-rom").addEventListener("click", () => $("#input-rom").click());
  $("#input-rom").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const buf = await util.readFirstMatchingExtension(file, file.name, ["gbc", "gb"]);
    if (!buf) return;
    await insertRom(new Uint8Array(buf));
    toast("ROM 已载入：" + file.name);
    e.target.value = "";
  });

  $("#screen-wrap").addEventListener("click", resumeAudio);

  // ---------------------------------------------------------------- toast
  let toastTimer = 0;
  function toast(msg) {
    let el = $("#toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "toast";
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
  }

  // ---------------------------------------------------------------- cheat catalog state
  const CHEATS = window.CRYSTAL_CHEATS;
  const SPECIES = window.CRYSTAL_SPECIES;
  const ITEMS = window.CRYSTAL_ITEMS;
  const MOVES = window.CRYSTAL_MOVES;

  // Chinese names for the 251 Crystal species (index 1-251).
  const SPECIES_ZH = {
    "01":"妙蛙种子","02":"妙蛙草","03":"妙蛙花","04":"小火龙","05":"火恐龙","06":"喷火龙",
    "07":"杰尼龟","08":"卡咪龟","09":"水箭龟","0A":"绿毛虫","0B":"铁甲蛹","0C":"巴大蝶",
    "0D":"独角虫","0E":"铁壳蛹","0F":"大针蜂","10":"波波","11":"比比鸟","12":"大比鸟",
    "13":"小拉达","14":"拉达","15":"烈雀","16":"大嘴雀","17":"阿柏蛇","18":"阿柏怪",
    "19":"皮卡丘","1A":"雷丘","1B":"穿山鼠","1C":"穿山王","1D":"尼多兰(♀)","1E":"尼多丽娜",
    "1F":"尼多后","20":"尼多朗(♂)","21":"尼多力诺","22":"尼多王","23":"皮皮","24":"皮可西",
    "25":"六尾","26":"九尾","27":"胖丁","28":"胖可丁","29":"超音蝠","2A":"大嘴蝠",
    "2B":"走路草","2C":"臭臭花","2D":"霸王花","2E":"派拉斯","2F":"派拉斯特","30":"毛球",
    "31":"摩鲁蛾","32":"地鼠","33":"三地鼠","34":"喵喵","35":"猫老大","36":"可达鸭",
    "37":"哥达鸭","38":"猴怪","39":"火爆猴","3A":"卡蒂狗","3B":"风速狗","3C":"蚊香蝌蚪",
    "3D":"蚊香君","3E":"蚊香泳士","3F":"凯西","40":"勇基拉","41":"胡地","42":"腕力",
    "43":"豪力","44":"怪力","45":"喇叭芽","46":"口呆花","47":"大食花","48":"玛瑙水母",
    "49":"毒刺水母","4A":"小拳石","4B":"隆隆石","4C":"隆隆岩","4D":"小火马","4E":"烈焰马",
    "4F":"呆呆兽","50":"呆壳兽","51":"小磁怪","52":"三合一磁怪","53":"大葱鸭","54":"嘟嘟",
    "55":"嘟嘟利","56":"小海狮","57":"白海狮","58":"臭泥","59":"臭臭泥","5A":"大舌贝",
    "5B":"刺甲贝","5C":"鬼斯","5D":"鬼斯通","5E":"耿鬼","5F":"大岩蛇","60":"素利普",
    "61":"素利拍","62":"大钳蟹","63":"巨钳蟹","64":"霹雳电球","65":"顽皮雷弹","66":"蛋蛋",
    "67":"椰蛋树","68":"卡拉卡拉","69":"嘎啦嘎啦","6A":"飞腿郎","6B":"快拳郎","6C":"大舌头",
    "6D":"瓦斯弹","6E":"双弹瓦斯","6F":"独角犀牛","70":"钻角犀兽","71":"吉利蛋","72":"蔓藤怪",
    "73":"袋龙","74":"墨海马","75":"海刺龙","76":"角金鱼","77":"金鱼王","78":"海星星",
    "79":"宝石海星","7A":"魔墙人偶","7B":"飞天螳螂","7C":"迷唇姐","7D":"电击兽","7E":"鸭嘴火兽",
    "7F":"凯罗斯","80":"肯泰罗","81":"鲤鱼王","82":"暴鲤龙","83":"拉普拉斯","84":"百变怪",
    "85":"伊布","86":"水伊布","87":"雷伊布","88":"火伊布","89":"多边兽","8A":"菊石兽",
    "8B":"多刺菊石兽","8C":"化石盔","8D":"镰刀盔","8E":"化石翼龙","8F":"卡比兽","90":"急冻鸟",
    "91":"闪电鸟","92":"火焰鸟","93":"迷你龙","94":"哈克龙","95":"快龙","96":"超梦","97":"梦幻",
    "98":"菊草叶","99":"月桂叶","9A":"大竺葵","9B":"火球鼠","9C":"火岩鼠","9D":"火暴兽",
    "9E":"小锯鳄","9F":"蓝鳄","A0":"大力鳄","A1":"尾立","A2":"大尾立","A3":"猫头夜鹰",
    "A4":"大猫头夜鹰","A5":"虫宝包","A6":"安瓢虫","A7":"圆蜘蛛","A8":"阿利多斯","A9":"叉字蝠",
    "AA":"灯笼鱼","AB":"电灯怪","AC":"皮丘","AD":"皮宝宝","AE":"宝宝丁","AF":"波克比",
    "B0":"波克基古","B1":"天然雀","B2":"天然鸟","B3":"咩利羊","B4":"茸茸羊","B5":"电龙",
    "B6":"美丽花","B7":"玛力露","B8":"玛力露丽","B9":"胡说树","BA":"牛蛙君","BB":"毽子草",
    "BC":"毽子花","BD":"毽子棉","BE":"长尾怪手","BF":"向日种子","C0":"向日花怪","C1":"蜻蜻蜓",
    "C2":"乌波","C3":"沼王","C4":"太阳伊布","C5":"月亮伊布","C6":"黑暗鸦","C7":"河马王",
    "C8":"梦妖","C9":"未知图腾","CA":"果然翁","CB":"麒麟奇","CC":"榛果球","CD":"佛烈托斯",
    "CE":"土龙弟弟","CF":"天蝎","D0":"大钢蛇","D1":"布鲁","D2":"布鲁皇","D3":"千针鱼",
    "D4":"巨钳螳螂","D5":"壶壶","D6":"赫拉克罗斯","D7":"玛纽拉","D8":"熊宝宝","D9":"圈圈熊",
    "DA":"熔岩虫","DB":"熔岩蜗牛","DC":"小山猪","DD":"长毛猪","DE":"太阳珊瑚","DF":"铁炮鱼",
    "E0":"章鱼桶","E1":"信使鸟","E2":"巨翅飞鱼","E3":"盔甲鸟","E4":"戴鲁比","E5":"黑鲁加",
    "E6":"刺龙王","E7":"小小象","E8":"顿甲","E9":"多边兽II","EA":"惊角鹿","EB":"图图犬",
    "EC":"巴尔郎","ED":"柯波朗","EE":"迷唇娃","EF":"电击怪","F0":"鸭嘴宝宝","F1":"大奶罐",
    "F2":"幸福蛋","F3":"雷公","F4":"炎帝","F5":"水君","F6":"幼基拉斯","F7":"基拉祈拉丝",
    "F8":"班基拉斯","F9":"洛奇亚","FA":"凤王","FB":"雪拉比",
  };

  const CAT_META = {
    global: { title: "全局", icon: "🌍" },
    battle: { title: "战斗", icon: "⚔️" },
    bag: { title: "背包", icon: "🎒" },
    party: { title: "队伍", icon: "👥" },
  };

  // per-cheat runtime state: { on: bool, vals: string[] }
  const cheatState = {};
  for (const cheat of CHEATS) {
    const vals = [];
    if (cheat.param) {
      if (cheat.param.type === "moves") {
        for (let i = 0; i < 4; i++) vals.push(cheat.param.def[i] || "01");
      } else {
        vals.push(String(cheat.param.def));
      }
    }
    cheatState[cheat.id] = { on: false, vals };
  }

  function saveCheatState() {
    const out = {};
    for (const cheat of CHEATS) {
      const st = cheatState[cheat.id];
      if (st.on || st.vals.some((v) => v !== defaultVal(cheat, 0))) {
        out[cheat.id] = { on: st.on, vals: st.vals };
      }
    }
    localStorage.setItem(CHEAT_STORAGE_KEY, JSON.stringify(out));
  }

  function defaultVal(cheat, i) {
    if (!cheat.param) return "0";
    if (cheat.param.type === "moves") return cheat.param.def[i] || "01";
    return String(cheat.param.def);
  }

  function restoreCheatState() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(CHEAT_STORAGE_KEY) || "null"); } catch (e) {}
    if (saved) {
      for (const cheat of CHEATS) {
        const s = saved[cheat.id];
        if (s) {
          cheatState[cheat.id].on = !!s.on;
          if (Array.isArray(s.vals)) {
            s.vals.forEach((v, i) => { if (i < cheatState[cheat.id].vals.length) cheatState[cheat.id].vals[i] = String(v); });
          }
        }
      }
    }
    // sync UI
    for (const cheat of CHEATS) {
      const st = cheatState[cheat.id];
      const row = $('.cheat-row[data-id="' + cheat.id + '"]');
      if (!row) continue;
      const box = $(".switch input", row);
      if (box) box.checked = st.on;
      $$("[data-param]", row).forEach((ctl, i) => {
        if (ctl.value !== undefined) ctl.value = st.vals[i];
      });
      if (st.on) applyCheat(cheat);
    }
    updateCounts();
  }

  // ---------------------------------------------------------------- cheat application
  const entryIds = {}; // cheatId -> [{id, addr}]

  function cheatValues(cheat) {
    const st = cheatState[cheat.id];
    if (!cheat.param) return cheat.codes.map((c) => c[1]);
    return st.vals.map((v) => parseInt(v, 16));
  }

  function applyCheat(cheat) {
    const st = cheatState[cheat.id];
    // drop existing entries
    for (const e of entryIds[cheat.id] || []) gb.removeCheat(e.id);
    entryIds[cheat.id] = [];
    if (st.on) {
      const vals = cheatValues(cheat);
      cheat.codes.forEach((code, i) => {
        const value = vals[i] !== undefined ? vals[i] : code[1];
        const id = gb.addCheat(cheat.id + ":" + i, code[0], value & 0xff);
        entryIds[cheat.id].push({ id, addr: code[0] });
      });
    }
    gb.applyCheats();
    saveCheatState();
  }

  // ---------------------------------------------------------------- cheat panel UI
  function speciesOptions(selected) {
    let html = "";
    for (const s of SPECIES) {
      const zh = SPECIES_ZH[s.id] || "";
      html += '<option value="' + s.id + '"' + (s.id === selected ? " selected" : "") + ">" +
        s.id + " " + (zh ? zh + " · " : "") + s.name + "</option>";
    }
    return html;
  }
  function itemOptions(selected) {
    let html = "";
    for (const it of ITEMS) {
      html += '<option value="' + it.id + '"' + (it.id === selected ? " selected" : "") + ">" +
        it.id + " " + it.name + "</option>";
    }
    return html;
  }
  function moveOptions(selected) {
    let html = "";
    for (const m of MOVES) {
      html += '<option value="' + m.id + '"' + (m.id === selected ? " selected" : "") + ">" +
        m.id + " " + m.name + "</option>";
    }
    return html;
  }

  function paramControls(cheat) {
    const st = cheatState[cheat.id];
    if (!cheat.param) return "";
    const p = cheat.param;
    if (p.type === "species") {
      return '<select class="param" data-param="0">' + speciesOptions(st.vals[0]) + "</select>";
    }
    if (p.type === "item") {
      return '<select class="param" data-param="0">' + itemOptions(st.vals[0]) + "</select>";
    }
    if (p.type === "number") {
      return '<input class="param param-num" type="number" data-param="0" min="' + p.min + '" max="' + p.max +
        '" value="' + st.vals[0] + '"/>';
    }
    if (p.type === "moves") {
      let html = '<div class="moves-grid">';
      for (let i = 0; i < 4; i++) {
        html += '<select class="param" data-param="' + i + '">' + moveOptions(st.vals[i]) + "</select>";
      }
      html += "</div>";
      return html;
    }
    return "";
  }

  function cheatRow(cheat) {
    const st = cheatState[cheat.id];
    return '<div class="cheat-row" data-id="' + cheat.id + '" data-cat="' + cheat.cat +
      '" data-name="' + cheat.name + " " + cheat.src + '">' +
      '<label class="switch" title="实时开关"><input type="checkbox"' + (st.on ? " checked" : "") +
      ' aria-label="启用"/><span class="slider"></span></label>' +
      '<div class="cheat-info">' +
      '<div class="cheat-name">' + cheat.name + "</div>" +
      '<div class="cheat-src" title="' + (cheat.note || "") + '">' + cheat.src + "</div>" +
      "</div>" +
      '<div class="cheat-params">' + paramControls(cheat) + "</div>" +
      "</div>";
  }

  function buildPanel() {
    const list = $("#cheat-list");
    const cats = ["global", "battle", "bag", "party"];
    let html = "";
    for (const cat of cats) {
      const meta = CAT_META[cat];
      const rows = CHEATS.filter((c) => c.cat === cat);
      html += '<section class="cheat-section" data-cat="' + cat + '">' +
        '<button class="cheat-section__head" type="button">' +
        '<span class="cheat-section__title">' + meta.icon + " " + meta.title + "</span>" +
        '<span class="cheat-section__count"></span><span class="cheat-section__chev">▾</span></button>' +
        '<div class="cheat-section__body">';
      if (cat === "party") {
        // group by slot
        for (let s = 1; s <= 6; s++) {
          html += '<div class="party-slot" data-slot="' + s + '">' +
            '<div class="party-slot__head">队伍 ' + s + " 号</div>";
          for (const c of rows.filter((r) => r.slot === s)) html += cheatRow(c);
          html += "</div>";
        }
      } else {
        for (const c of rows) html += cheatRow(c);
      }
      html += "</div></section>";
    }
    list.innerHTML = html;

    // section collapse
    $$(".cheat-section__head").forEach((head) => {
      head.addEventListener("click", () => {
        head.parentElement.classList.toggle("collapsed");
      });
    });

    // toggles
    $$(".cheat-row").forEach((row) => {
      const id = row.getAttribute("data-id");
      const cheat = CHEATS.find((c) => c.id === id);
      const box = $(".switch input", row);
      box.addEventListener("change", () => {
        cheatState[id].on = box.checked;
        applyCheat(cheat);
        updateCounts();
      });
      // params
      $$("[data-param]", row).forEach((ctl) => {
        const idx = parseInt(ctl.getAttribute("data-param"), 10);
        const handler = () => {
          let v = ctl.value;
          if (ctl.type === "number") {
            v = Math.max(cheat.param.min, Math.min(cheat.param.max, parseInt(v, 10) || cheat.param.def));
            ctl.value = v;
            v = v.toString(16).toUpperCase().padStart(2, "0");
          }
          cheatState[id].vals[idx] = v;
          applyCheat(cheat);
        };
        ctl.addEventListener("change", handler);
        if (ctl.type === "number") ctl.addEventListener("input", handler);
      });
    });

    // search
    $("#cheat-search").addEventListener("input", (e) => {
      const q = e.target.value.trim().toLowerCase();
      $$(".cheat-row").forEach((row) => {
        const hay = row.getAttribute("data-name").toLowerCase();
        row.classList.toggle("hidden", q !== "" && !hay.includes(q));
      });
      $$(".cheat-section").forEach((sec) => {
        const visible = $$(".cheat-row", sec).some((r) => !r.classList.contains("hidden"));
        sec.classList.toggle("hidden", q !== "" && !visible);
      });
    });

    $("#btn-all-on").addEventListener("click", () => setAll(true));
    $("#btn-all-off").addEventListener("click", () => setAll(false));
    updateCounts();
  }

  function setAll(on) {
    for (const cheat of CHEATS) {
      if (cheat.param && cheat.param.type === "moves") continue; // moves need explicit choice
      cheatState[cheat.id].on = on;
      const row = $('.cheat-row[data-id="' + cheat.id + '"]');
      if (row) $(".switch input", row).checked = on;
      applyCheat(cheat);
    }
    updateCounts();
  }

  function updateCounts() {
    for (const cat of Object.keys(CAT_META)) {
      const sec = $('.cheat-section[data-cat="' + cat + '"]');
      if (!sec) continue;
      const rows = $$(".cheat-row", sec);
      const on = rows.filter((r) => $(".switch input", r).checked).length;
      $(".cheat-section__count", sec).textContent = on + " / " + rows.length;
    }
  }

  // ---------------------------------------------------------------- memory tools
  function bindMemTools() {
    const addrInput = $("#mem-addr");
    const valInput = $("#mem-val");
    const out = $("#mem-out");
    $("#mem-read").addEventListener("click", () => {
      const a = parseInt(addrInput.value.replace(/^0x/i, ""), 16);
      if (isNaN(a)) { out.textContent = "无效地址"; return; }
      out.textContent = hex4(a) + " = 0x" + hex2(gb.readByte(a));
    });
    $("#mem-write").addEventListener("click", () => {
      const a = parseInt(addrInput.value.replace(/^0x/i, ""), 16);
      const v = parseInt(valInput.value.replace(/^0x/i, ""), 16);
      if (isNaN(a) || isNaN(v)) { out.textContent = "无效输入"; return; }
      gb.writeByte(a, v);
      out.textContent = "已写 0x" + hex2(v) + " → " + hex4(a) + "（读回 0x" + hex2(gb.readByte(a)) + "）";
    });
  }

  // ---------------------------------------------------------------- go
  window.blog("app: cheats=" + CHEATS.length + " species=" + SPECIES.length + " items=" + ITEMS.length + " moves=" + MOVES.length);
  buildPanel();
  window.blog("app: panel built");
  bindMemTools();
  boot().catch((e) => {
    window.blog("BOOT FAIL: " + (e && e.stack || e));
    console.error(e);
    $("#screen-overlay").innerHTML = "<h1>启动失败</h1><pre>" + (e && e.message) + "</pre>";
    $("#screen-overlay").classList.remove("hidden");
  });
})();