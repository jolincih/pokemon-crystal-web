// Generate rom-data.js + cheats.js for the web app.
const fs = require("fs");

const ROM = "D:/ai/gb/Pokemon_Crystal[T+Chi](V1.2)_Cheat_CatchAny.gbc";
const SAV = "D:/ai/gb/Pokemon_Crystal[T+Chi](V1.2)_Cheat_CatchAny.sav";
const DATA = "D:/test/tools/cheat-data.json";
const OUT = "D:/test/pokemon-crystal-web";
fs.mkdirSync(OUT, { recursive: true });

const romB64 = fs.readFileSync(ROM).toString("base64");
const savB64 = fs.readFileSync(SAV).toString("base64");
fs.writeFileSync(OUT + "/rom-data.js",
  "// Pokémon Crystal [T+Chi] (V1.2) CatchAny — ROM + embedded save (base64)\n" +
  "window.CRYSTAL_ROM_B64 = \"" + romB64 + "\";\n" +
  "window.CRYSTAL_SAVE_B64 = \"" + savB64 + "\";\n");
console.log("rom-data.js:", (fs.statSync(OUT + "/rom-data.js").length / 1024 / 1024).toFixed(2), "MB");

// --- cheats catalog ---
const { species, items, moves } = JSON.parse(fs.readFileSync(DATA, "utf8"));

// helper: build the 8-digit GameShark display code from addr/value
function gsCode(addr, val) {
  const a = typeof addr === "number" ? addr : parseInt(addr, 16);
  const v = typeof val === "number" ? val : parseInt(val, 16);
  return "91" + v.toString(16).toUpperCase().padStart(2, "0") +
    (a & 0xff).toString(16).toUpperCase().padStart(2, "0") +
    (a >> 8).toString(16).toUpperCase().padStart(2, "0");
}

const MON1 = 0xDCDF; // party mon 1 struct base
const slotBase = (s) => MON1 + (s - 1) * 0x30;

const cheats = [];

// ---- 全局 ----
cheats.push({
  id: "money", cat: "global", name: "无限金钱 ¥999,999",
  codes: [[0xD84E, 0x0F], [0xD84F, 0x42], [0xD850, 0x3F]],
  note: "Dinero infinito",
});
cheats.push({
  id: "badges", cat: "global", name: "全部徽章（城都 8 + 关都 8）",
  codes: [[0xD857, 0xFF], [0xD858, 0xFF]],
  note: "Todas las medallas",
});
cheats.push({
  id: "onehit", cat: "global", name: "一击必杀",
  codes: [[0xD217, 0x00]],
  note: "Matar enemigos de un solo golpe",
});
cheats.push({
  id: "encounter", cat: "global", name: "特殊 / 闪光 / 稀有遭遇",
  codes: [[0xD230, 0x07]],
  note: "Batalla con pokémones especiales/shinys/raros",
});
cheats.push({
  id: "slowtime", cat: "global", name: "慢速游戏时间",
  codes: [[0xD4C5, 0x00], [0xD4C6, 0x00]],
  note: "Tiempo de juego lento",
});
{
  const codes = [[0xDE99, 0x0F]];
  for (let a = 0xDE9A; a <= 0xDED7; a++) codes.push([a, 0xFF]);
  codes.push([0xDED8, 0x0F]);
  cheats.push({
    id: "pokedex", cat: "global", name: "全国图鉴开启",
    codes, note: "Todos los Pokémon en una Pokédex",
  });
}

// ---- 战斗 ----
cheats.push({
  id: "catchany", cat: "battle", name: "捕获任意宝可梦",
  codes: [[0xD204, 0x01]],
  param: { type: "species", def: "01" },
  note: "Atrapar cualquier Pokemon · 战斗中选择图鉴后出招捕获",
});
cheats.push({
  id: "wildlevel", cat: "battle", name: "野生宝可梦等级",
  codes: [[0xD213, 0x64]],
  param: { type: "number", min: 1, max: 100, def: 100 },
  note: "Modificar nivel del enemigo",
});

// ---- 背包 ----
for (let s = 1; s <= 12; s++) {
  cheats.push({
    id: "bag" + s, cat: "bag", name: "背包第 " + s + " 格道具",
    codes: [[0xD8D8 + (s - 1) * 2, 0x01]],
    param: { type: "item", def: "01" },
    note: "Modificador de Pokeballs del Slot " + s,
  });
}
cheats.push({
  id: "shop", cat: "bag", name: "商店购买任意道具",
  codes: [[0xD0F1, 0x01]],
  param: { type: "item", def: "01" },
  note: "Comprar cualquier item（商店光标处）",
});

// ---- 队伍 ----
const partyNames = ["一号", "二号", "三号", "四号", "五号", "六号"];
for (let s = 1; s <= 6; s++) {
  const base = slotBase(s);
  const p = partyNames[s - 1];
  // species list modifier
  cheats.push({
    id: "pspecies" + s, cat: "party", name: p + " · 图鉴物种修改",
    codes: [[0xDCD8 + (s - 1), 0x01]],
    param: { type: "species", def: "01" },
    note: "Modificador de Pokémon (wPartySpecies)",
    slot: s,
  });
  // level
  cheats.push({
    id: "plevel" + s, cat: "party", name: p + " · 满等级 (Lv100)",
    codes: [[base + 0x1F, 0x64]],
    note: "Máximo Nivel",
    slot: s,
  });
  // hp
  cheats.push({
    id: "php" + s, cat: "party", name: p + " · 无限HP (999/999)",
    codes: [[base + 0x22, 0x03], [base + 0x23, 0xE7], [base + 0x24, 0x03], [base + 0x25, 0xE7]],
    note: "Energía infinita",
    slot: s,
  });
  // stats
  {
    const codes = [];
    for (let i = 0; i < 5; i++) {
      codes.push([base + 0x26 + i * 2, 0x03]);
      codes.push([base + 0x27 + i * 2, 0xE7]);
    }
    cheats.push({
      id: "pstats" + s, cat: "party", name: p + " · 满能力值 (999×5)",
      codes, note: "Estadísticas Máximas", slot: s,
    });
  }
  // pp
  cheats.push({
    id: "ppp" + s, cat: "party", name: p + " · 满PP (99×4)",
    codes: [[base + 0x17, 0x63], [base + 0x18, 0x63], [base + 0x19, 0x63], [base + 0x1A, 0x63]],
    note: "Max PP",
    slot: s,
  });
  // moves
  cheats.push({
    id: "pmoves" + s, cat: "party", name: p + " · 配招修改",
    codes: [[base + 0x02, 0x01], [base + 0x03, 0x01], [base + 0x04, 0x01], [base + 0x05, 0x01]],
    param: { type: "moves", def: ["01", "01", "01", "01"] },
    note: "Movimiento 1-4",
    slot: s,
  });
}

// attach display codes
for (const c of cheats) {
  c.src = c.codes.map(([a, v]) => gsCode(a, typeof v === "number" ? v : v)).join(" ");
}

fs.writeFileSync(OUT + "/cheats.js",
  "// Cheat catalog for Pokémon Crystal [T+Chi] web version\n" +
  "// code format: 91 [value] [addrLo] [addrHi]\n" +
  "window.CRYSTAL_CHEATS = " + JSON.stringify(cheats, null, 1) + ";\n" +
  "window.CRYSTAL_SPECIES = " + JSON.stringify(species) + ";\n" +
  "window.CRYSTAL_ITEMS = " + JSON.stringify(items) + ";\n" +
  "window.CRYSTAL_MOVES = " + JSON.stringify(moves) + ";\n");
console.log("cheats.js:", (fs.statSync(OUT + "/cheats.js").length / 1024).toFixed(1), "KB |", cheats.length, "cheats");

// copy core
fs.copyFileSync("D:/test/tools/crystal-repo/crystal-main/jsGBC-web/docs/jsgbc-core.js", OUT + "/jsgbc-core.js");
console.log("jsgbc-core.js copied");