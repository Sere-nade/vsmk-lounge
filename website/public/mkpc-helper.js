// Picks the CPUs of a VSMK lineup in Mario Kart PC. Loaded by the bookmark from the Lounge's
// Lineup page, and only does something when "Pick the CPUs" is clicked.
(() => {
  if (window.vsmkPicker) {
    window.vsmkPicker.show();
    return;
  }

  const HASH = "#vsmk=";
  // The Lounge site this helper was loaded from
  const SITE = document.currentScript?.src
    ? new URL(document.currentScript.src).origin
    : "https://vsmk.up.railway.app";
  const DIFFICULTIES = ["Easy", "Medium", "Difficult", "Extreme", "Impossible"];
  const MAX_STAT = 24;
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const host = document.createElement("div");
  host.style.cssText = "position:fixed;top:8px;right:8px;z-index:2147483647";
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `
    <style>
      div { font: 14px/1.4 system-ui, sans-serif; color: #fff; }
      #box { width: 250px; padding: 12px; background: #1f1f1f; border: 1px solid #454d55; border-radius: 6px; }
      #title { font-weight: 700; margin-bottom: 4px; }
      #track, #points { margin-bottom: 8px; padding: 8px; border: 1px solid #b0f442; border-radius: 4px; }
      #next { font-weight: 700; color: #b0f442; margin-bottom: 4px; }
      #hint, #over { margin-bottom: 6px; }
      #info { white-space: pre-line; margin-bottom: 8px; color: #d4d4d8; }
      button { font: inherit; font-weight: 600; color: #fff; background: #1b6ec2; border: 0; border-radius: 4px; padding: 6px 10px; margin: 0 4px 4px 0; cursor: pointer; }
      button.plain { background: #343a40; }
      button:disabled { opacity: 0.4; cursor: default; }
      button[hidden], div[hidden] { display: none; }
    </style>
    <div id="box">
      <div id="title">VSMK CPUs</div>
      <div id="track" hidden>
        <div id="next"></div>
        <div id="hint"></div>
        <button id="before" class="plain" title="Previous race">\u25C4</button><button id="after" class="plain" title="Next race">\u25BA</button>
      </div>
      <div id="points" hidden>
        <div id="over"></div>
        <button id="send">Send points</button>
      </div>
      <div id="info" role="status"></div>
      <button id="pick">Pick the CPUs</button><button id="stop" hidden>Stop</button><button id="paste" class="plain">Paste picks</button><button id="forget" class="plain" hidden>Change my character</button><button id="hide" class="plain">Hide</button>
    </div>`;
  document.body.appendChild(host);
  const $ = (id) => root.getElementById(id);
  // The game reads the keyboard, so the buttons must never keep the focus
  root.addEventListener("mousedown", (event) => event.preventDefault());
  root.addEventListener("click", () => root.activeElement?.blur());

  let lineup = null;
  let running = false;
  let guide = null;
  const say = (text) => ($("info").textContent = text);

  function read(code) {
    try {
      const base64 = code.trim().replace(/^.*#vsmk=/, "").replace(/-/g, "+").replace(/_/g, "/");
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const data = JSON.parse(new TextDecoder().decode(bytes));
      if (!Array.isArray(data.picks) || data.picks.length === 0) return null;
      const picks = data.picks.map(([name, id, skill]) => ({
        name: String(name),
        id: Number.isInteger(id) && id > 0 ? id : null,
        skill: skill >= 0.5 && skill <= 1.5 ? skill : null,
      }));
      const { difficulty, stats, tracks, players, gp } = data;
      return {
        label: String(data.label ?? ""),
        event: String(data.event ?? ""),
        gp: Number.isInteger(gp) ? gp : null,
        players: Array.isArray(players) ? players.map(String) : [],
        humans: Number(data.humans) || 0,
        picks,
        tracks: Array.isArray(tracks)
          ? tracks.map((track) => ({
              name: track ? String(track[0]) : null,
              number: Number.isInteger(track?.[1]) ? track[1] : null,
            }))
          : [],
        difficulty: DIFFICULTIES[difficulty] ? difficulty : null,
        stats:
          Array.isArray(stats) &&
          stats.length === 4 &&
          stats.every((stat) => Number.isInteger(stat) && stat >= 0 && stat <= MAX_STAT)
            ? stats
            : null,
      };
    } catch {
      return null;
    }
  }

  function tierSettings({ difficulty, stats }) {
    return [
      difficulty !== null && `${DIFFICULTIES[difficulty]} CPUs.`,
      stats && `Your stats: ${stats.join(" ")}.`,
    ]
      .filter(Boolean)
      .join(" ");
  }

  function load(code) {
    const next = read(code);
    if (!next) return false;
    lineup = next;
    // Tracks can be picked one by one during the GP
    if (guide?.label === next.label) guide.tracks = next.tracks;
    const missing = next.picks.filter((pick) => !pick.id).length;
    say(
      `${next.label}: ${next.picks.length} CPUs ready.` +
        (missing ? `\n${missing} without a skin: regular characters with their names.` : "")
    );
    // The page may have been reloaded before the points were sent
    if (saved && !saved.sent && saved.event === next.event) showPoints();
    return true;
  }

  function loadFromAddress() {
    if (!location.hash.startsWith(HASH) || running) return;
    if (load(location.hash)) host.hidden = false;
  }

  /** Which CPU the game is asking for, or null on any other screen. */
  function screen() {
    const text = document.body.innerText;
    const cpu = text.match(/(?:Choose CPU|Choisissez ordi)\s+(\d+)/);
    const progress = text.match(/(?:Character|Perso)\s+(\d+)\/(\d+)/);
    if (!cpu || !progress) return null;
    return { cpu: Number(cpu[1]), total: Number(cpu[1]) + Number(progress[2]) - Number(progress[1]) };
  }

  const choosingOwnCharacter = () =>
    /Choose player|Choisissez joueur/.test(document.body.innerText);

  /**
   * Choosing a skin closes the character screen, but the game forgets its stats box. The box then
   * stays visible if the mouse was over a character. An open screen still needs its own box.
   */
  function removeLeftoverStats() {
    if (document.querySelector('[id^="perso-selector-"]')) return;
    for (const table of document.querySelectorAll("body > table")) {
      const bars = [...table.querySelectorAll("td > div")].filter(
        (bar) => bar.style.backgroundColor === "rgb(131, 128, 87)"
      );
      if (bars.length === 4) table.remove();
    }
  }

  // For each pick, the game tells MKPC, asks which skins were picked last, takes the first one,
  // and tells MKPC again. A new pick made before all that is over could be replaced by the old
  // one, so follow these requests.
  let sending = 0;
  let latestSkin = null;
  const loadedSkins = new Map();
  const gameXhr = window.xhr;
  window.xhr = (page, data, done, ...rest) => {
    if (page !== "selectPerso.php" && page !== "myPersos.php") {
      return gameXhr(page, data, done, ...rest);
    }
    if (page === "selectPerso.php") removeLeftoverStats();
    if (choosingOwn && page === "selectPerso.php") {
      ownChoice = { id: Number(String(data).replace("id=", "")) };
    }
    sending++;
    const answered = (response) => {
      if (page === "myPersos.php") {
        try {
          const skins = JSON.parse(response);
          latestSkin = skins[0]?.sprites ?? "";
          for (const skin of skins) loadedSkins.set(skin.sprites, skin);
        } catch {
          latestSkin = "";
        }
      }
      // The game's own code can fail here if the player has left the screen in the meantime
      let finished = true;
      try {
        finished = done(response);
      } finally {
        if (finished) sending--;
      }
      return finished;
    };
    return gameXhr(page, data, answered, ...rest);
  };

  /** Waits until the game is done with the previous pick. */
  async function gameReady() {
    const start = Date.now();
    while (sending > 0) {
      await wait(20);
      if (!running) throw new Error("Stopped.");
      if (Date.now() - start > 15000) {
        throw new Error("MKPC is not answering. Go back to the menu and try again.");
      }
    }
  }

  /** Lets the game pick a saved skin. It isn't found if it no longer exists on MKPC. */
  async function pickSkin(id, cpu, last) {
    await gameReady();
    const start = Date.now();
    const pause = async (ms) => {
      await wait(ms);
      if (!running) throw new Error("Stopped.");
      if (Date.now() - start > 15000) {
        throw new Error("MKPC is not answering. Go back to the menu and try again.");
      }
    };
    latestSkin = null;
    window.selectPerso(id);
    while (true) {
      await pause(20);
      if (latestSkin === null) continue;
      const now = screen();
      if (latestSkin === "") return { now, found: false };
      if (last ? now : now?.cpu !== cpu + 1) continue;
      const found = latestSkin.endsWith(`-${id}`);
      // Stepping back is only safe once the game is done with this screen
      while (!found && sending > 0) await pause(20);
      return { now, found };
    }
  }

  // CPUs without a skin are regular characters shown under the CPU's name. The game has no
  // setting for that, so their names are replaced where the game writes them.
  let named = [];

  /** Whether the game is using the picks these names belong to. */
  function inNamedRace() {
    // The game keeps the CPUs in reverse order
    const cpus = [...window.aPlayers].reverse();
    return (
      !document.querySelector('[id^="perso-selector-"]') &&
      cpus.length === named.length &&
      named.every(({ id, character }, i) =>
        id ? cpus[i].endsWith(`-${id}`) : !character || cpus[i] === character
      )
    );
  }

  const ENGLISH_NAMES = {
    maskass: "shy guy",
    skelerex: "dry bones",
    harmonie: "rosalina",
    roi_boo: "king boo",
    frere_marto: "hammer bro",
    bowser_skelet: "dry bowser",
    flora_piranha: "petey piranha",
  };

  /** The name the game shows for a regular character, in lower case. */
  function regularName(character) {
    if (window.language) return (ENGLISH_NAMES[character] ?? character).replace(/_/g, " ");
    return character === "frere_marto" ? "fr\u00e8re marto" : character.replace(/_/g, " ");
  }

  const capitalize = (text) => text.replace(/(^| )\S/g, (letter) => letter.toUpperCase());

  new MutationObserver((changes) => {
    const renamed = named.filter((pick) => pick.character);
    if (renamed.length === 0) return;
    const names = new Map(renamed.map((pick) => [regularName(pick.character), pick.name]));
    const texts = [];
    for (const { addedNodes } of changes) {
      for (const node of addedNodes) {
        if (node.nodeType === Node.TEXT_NODE) texts.push(node);
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) texts.push(walker.currentNode);
      }
    }
    const found = texts.filter((text) => names.has(text.data.trim().toLowerCase()));
    if (found.length === 0 || !inNamedRace()) return;
    for (const text of found) {
      text.data = names.get(text.data.trim().toLowerCase());
      if (text.parentElement) text.parentElement.style.textTransform = "none";
    }
  }).observe(document.body, { childList: true, subtree: true });

  // The points of each GP, added up from the game's results after every race. Finished GPs are
  // kept in this browser until the next event.
  const GP_RACES = 4;
  const POINTS_KEY = "vsmk-points";
  let playing = null;
  let resultsRead = null;
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(POINTS_KEY));
  } catch {
    // Private browsing: the points only last as long as this page
  }

  function savePoints() {
    try {
      localStorage.setItem(POINTS_KEY, JSON.stringify(saved));
    } catch {
      // Same as above
    }
  }

  /** The lineup's name for a racer of an online game, where only the shown names are known. */
  function lineupName(shown) {
    const same = (name) => String(name ?? "").trim().toLowerCase() === shown.toLowerCase();
    const skinName = (id) =>
      [...loadedSkins].find(([key]) => key.endsWith(`-${id}`))?.[1].name;
    const pick = named.find(
      ({ name, id, character }) =>
        same(name) || (id && same(skinName(id))) || (character && same(regularName(character)))
    );
    return pick?.name ?? shown;
  }

  function readResults() {
    const first = document.getElementById("j0");
    // The points of the race are only shown until "Continue" adds them to the totals
    if (!playing || !first || first === resultsRead) return;
    if (!first.nextElementSibling?.querySelector("small")) return;
    resultsRead = first;
    const { races, players, gp, event, label } = playing;
    if (races.length >= GP_RACES || (!window.isOnline && !inNamedRace())) return;

    const rows = [];
    for (let cell = first; cell; cell = document.getElementById(`j${rows.length}`)) {
      const points = Number(cell.nextElementSibling.querySelector("small")?.textContent);
      rows.push({ shown: cell.textContent.trim(), points });
    }
    const humans = rows.length - named.length;
    if (humans < 0 || rows.some((row) => !Number.isInteger(row.points))) return;
    races.push(
      window.isOnline
        ? rows.map((row) => [lineupName(row.shown), row.points])
        : // The game lists the humans, then the CPUs from last to first
          rows.map((_, kart) => [
            kart >= humans
              ? named[rows.length - 1 - kart].name
              : humans === 1 && players[0]
                ? players[0]
                : `Player ${kart + 1}`,
            rows[window.aPlaces[kart] - 1].points,
          ])
    );
    if (races.length < GP_RACES) return;

    const totals = new Map();
    for (const [name, points] of races.flat()) totals.set(name, (totals.get(name) ?? 0) + points);
    if (saved?.event !== event) saved = { event, gps: {} };
    saved.gps[gp] = [...totals].sort((a, b) => b[1] - a[1]);
    Object.assign(saved, { latest: gp, label, sent: false });
    savePoints();
    showPoints();
    $("track").hidden = true;
    host.hidden = false;
    say("");
  }
  new MutationObserver(readResults).observe(document.body, { childList: true, subtree: true });

  function showPoints() {
    $("over").textContent = saved.sent
      ? "Points sent to the Lineup page."
      : `${saved.label} is over. Send its points to the Lineup page.`;
    $("send").textContent = saved.sent ? "Send again" : "Send points";
    $("points").hidden = false;
  }

  $("send").onclick = () => {
    const { event, latest } = saved;
    const gps = Object.entries(saved.gps).map(([gp, points]) => ({ gp: Number(gp), points }));
    const bytes = new TextEncoder().encode(JSON.stringify({ event, latest, gps }));
    const base64 = btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
    const code = base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    // The name of the Lineup tab: it's used again if it's still open
    if (!window.open(`${SITE}/lineup#points=${code}`, "vsmk-lineup")) {
      say("Your browser blocked the Lineup page. Allow pop-ups for MKPC, then click again.");
      return;
    }
    saved.sent = true;
    savePoints();
    showPoints();
  };

  // The player's stats for the tier, on whichever character they chose. The game loads the
  // characters again before every race, so this keeps running until it shows the character menu.
  let statsTimer = null;
  const originals = new WeakMap();

  function tierStats(key, before, stats) {
    const tier = [];
    stats.forEach((stat, i) =>
      Object.defineProperty(tier, i, {
        enumerable: true,
        // The game only uses the weight of a CPU's character
        get: () => (i === 3 && window.aPlayers.includes(key) ? before[3] : stat / MAX_STAT),
        set: (value) => (before[i] = value),
      })
    );
    originals.set(tier, before);
    return tier;
  }

  function resetStats() {
    clearInterval(statsTimer);
    for (const characters of [window.cp, window.baseCp]) {
      for (const key of Object.keys(characters)) {
        characters[key] = originals.get(characters[key]) ?? characters[key];
      }
    }
  }

  function setStats(stats) {
    const apply = () => {
      if (document.querySelector('[id^="perso-selector-"]')) return resetStats();
      for (const [key, own] of Object.entries(window.cp)) {
        if (!originals.has(own)) window.cp[key] = tierStats(key, own, stats);
      }
    };
    resetStats();
    statsTimer = setInterval(apply, 50);
    apply();
  }

  // MKPC makes a CPU faster the later it was picked. In VSMK its speed comes from its rank on
  // the Lounge, with some luck in every race.
  const RACE_LUCK = 0.06;
  let skillsUsed = false;
  let difficultyReads = 0;

  // The tiers were set up with MKPC's own speeds, where the CPUs caught up with the first one.
  // Here they catch up too, but the first CPU gets nothing, so it can't run away. The boost
  // grows from the 2nd to the 4th CPU, and there's none while a human is in front.
  const CATCH_UP = 0.05;
  const IMPOSSIBLE = 6;
  const IMPOSSIBLE_CATCH_UP = 0.065;
  const cpuKarts = new Map();

  function catchUp(kart, most) {
    let ahead = 0;
    let cpuFirst = false;
    for (const { place } of cpuKarts.values()) {
      if (place === 1) cpuFirst = true;
      if (place < kart.place) ahead++;
    }
    return cpuFirst ? most * Math.min(1, ahead / 3) : 0;
  }

  function giveSkill(kart) {
    const humans = window.aPlaces.length - named.length;
    // The game lists the humans, then the CPUs from last to first
    const skill = kart.cpu && named[named.length - 1 - (kart.id - humans)]?.skill;
    if (!skill || window.isOnline || !inNamedRace()) return;
    const luck = 2 * RACE_LUCK * (Math.random() + Math.random() + Math.random() - 1.5);
    const speed = skill * (1 + luck);
    let { maxspeed, difficulty } = kart;
    const most = difficulty === IMPOSSIBLE ? IMPOSSIBLE_CATCH_UP : CATCH_UP;
    cpuKarts.set(kart.id, kart);
    Object.defineProperties(kart, {
      // The game copies its own speed for the CPU here. Mushrooms and rails set other values.
      maxspeed: {
        enumerable: true,
        configurable: true,
        get: () => maxspeed,
        set: (value) => {
          maxspeed = value === kart.maxspeed0 ? value * speed * (1 + catchUp(kart, most)) : value;
        },
      },
      // The picking order only counts between CPUs of exactly the same difficulty
      difficulty: {
        enumerable: true,
        configurable: true,
        get: () => difficulty - ((difficultyReads = (difficultyReads + 1) % 1000) + 1) * 1e-12,
        set: (value) => (difficulty = value),
      },
    });
    skillsUsed = true;
  }

  // The game keeps its karts to itself, but it sets this property on every CPU when a race starts
  const KART_PROPERTY = "distToFirstCache";
  Object.defineProperty(Object.prototype, KART_PROPERTY, {
    configurable: true,
    get: () => undefined,
    set(value) {
      Object.defineProperty(this, KART_PROPERTY, {
        value,
        writable: true,
        enumerable: true,
        configurable: true,
      });
      try {
        giveSkill(this);
      } catch {
        // The race goes on with the game's own skill
      }
    },
  });

  /** An unlocked regular character nobody has taken yet, the same one for a name if possible. */
  function freeCharacter(name) {
    const all = [...document.querySelectorAll('[id^="perso-selector-"]')].filter(
      (selector) => !selector.id.startsWith("perso-selector-cp-")
    );
    // Two racers must not end up with the same name on screen
    const used = new Set(
      [...lineup.picks, ...loadedSkins.values(), ...Object.values(window.customPersos)].map(
        ({ name }) => String(name).trim().toLowerCase()
      )
    );
    const isFree = (selector) =>
      selector.onclick &&
      !selector.querySelector("img").src.includes("/star/") &&
      !used.has(regularName(selector.id.replace("perso-selector-", "")));
    const first = [...name].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)) % 9973, 7);
    for (let i = 0; i < all.length; i++) {
      const selector = all[(first + i) % all.length];
      if (isFree(selector)) return selector;
    }
    return null;
  }

  // The player's own character, remembered in this browser
  const OWN_KEY = "vsmk-character";
  let own = null;
  let choosingOwn = false;
  let ownChoice = null;
  try {
    own = JSON.parse(localStorage.getItem(OWN_KEY));
  } catch {
    // Private browsing: the player picks their character every time
  }

  function saveOwn(character) {
    own = character;
    $("forget").hidden = !own;
    try {
      if (own) localStorage.setItem(OWN_KEY, JSON.stringify(own));
      else localStorage.removeItem(OWN_KEY);
    } catch {
      // It still works until the page is closed
    }
  }

  document.addEventListener(
    "click",
    (event) => {
      const selector = event.target.closest?.('[id^="perso-selector-"]');
      if (!choosingOwn || !selector?.onclick) return;
      const character = selector.id.replace("perso-selector-", "");
      const skin = character.match(/^cp-\w+-(\d+)$/);
      ownChoice = skin ? { id: Number(skin[1]) } : { character };
    },
    true
  );

  /** Gives the first CPU screen, or null if the player has to pick their character. */
  async function pickOwn() {
    if (!own) return null;
    say(`You: ${own.name}`);
    if (own.id) {
      const { now, found } = await pickSkin(own.id, 0, false);
      if (found) return now;
      // The game took another skin instead
      if (now) stepBack();
    } else {
      const selector = document.getElementById(`perso-selector-${own.character}`);
      if (selector?.onclick) {
        selector.click();
        return screen();
      }
    }
    say(`${own.name} isn't available anymore.\nPick your own character.\nThe CPUs will follow.`);
    return null;
  }

  function rememberOwn() {
    if (!ownChoice) return;
    const { id, character } = ownChoice;
    const skins = [...loadedSkins.entries(), ...Object.entries(window.customPersos)];
    const name = id
      ? skins.find(([key]) => key.endsWith(`-${id}`))?.[1].name
      : capitalize(regularName(character));
    saveOwn({ id, character, name: name ?? "your character" });
  }

  function stepBack() {
    [...document.querySelectorAll("input[type=button]")]
      .find((input) => input.value === "\u25C4")
      .click();
  }

  /** Waits until the player has picked a CPU. Gives the next screen, or null once it's over. */
  async function pickedByHand(cpu, last) {
    let gone = 0;
    while (running) {
      const now = screen();
      if (now && now.cpu !== cpu) return now;
      // The screen is also empty while the game loads a skin
      gone = now ? 0 : gone || Date.now();
      if (gone && Date.now() - gone > (last ? 800 : 6000)) return null;
      await wait(60);
    }
    throw new Error("Stopped.");
  }

  /** From the VS menu, opens the character choice with the right number of racers. */
  function openChoice(racers) {
    const count = document.querySelector('select[name="nbj"]');
    const link = [...document.querySelectorAll("a")].find((a) =>
      /Choose characters|Choix des persos/.test(a.textContent)
    );
    if (!count || !link) return false;
    if (![...count.options].some((option) => option.value === String(racers))) {
      count.insertBefore(new Option(String(racers), String(racers)), count.lastElementChild);
    }
    count.value = String(racers);
    count.dispatchEvent(new Event("change"));
    link.click();
    return true;
  }

  async function pickAll() {
    const { picks, humans, difficulty, stats } = lineup;
    resetStats();
    // Online, the room decides the difficulty and the other players see your stats
    const offline = !window.isOnline;
    if (offline && difficulty !== null) window.selectedDifficulty = difficulty;
    if (!screen() && !choosingOwnCharacter() && !openChoice(picks.length + Math.max(1, humans))) {
      throw new Error("Open VS and choose the number of players first, then click again.");
    }
    let now = screen();
    // The first player's character is the only one to remember
    if (!now && humans <= 1) now = await pickOwn();
    if (!now) {
      if (!own || humans > 1) say("Now pick your own character.\nThe CPUs will follow.");
      ownChoice = null;
      choosingOwn = humans <= 1;
      while (!now) {
        await wait(80);
        if (!running) throw new Error("Stopped.");
        now = screen();
      }
      choosingOwn = false;
      await gameReady();
      rememberOwn();
    }
    if (now.total !== picks.length) {
      throw new Error(
        `The game wants ${now.total} CPUs, but this lineup has ${picks.length}. Go back to the VS menu and click "Pick the CPUs" again.`
      );
    }

    named = picks;
    skillsUsed = false;
    cpuKarts.clear();
    for (const pick of picks) pick.character = null;
    while (now) {
      const { cpu } = now;
      const pick = picks[cpu - 1];
      const last = cpu === picks.length;
      if (pick.id) {
        say(`${cpu}/${picks.length}: ${pick.name}`);
        const result = await pickSkin(pick.id, cpu, last);
        now = result.now;
        // The game took the previous skin again, so go back and use a regular character
        if (!result.found) {
          pick.id = null;
          if (last && !now) {
            throw new Error(
              `${pick.name}'s skin no longer exists on MKPC. Go back to the VS menu and click "Pick the CPUs" again to use a regular character.`
            );
          }
          if (now?.cpu !== cpu) {
            stepBack();
            now = screen();
          }
        }
      } else {
        await gameReady();
        const selector = freeCharacter(pick.name);
        if (selector) {
          say(`${cpu}/${picks.length}: ${pick.name}`);
          pick.character = selector.id.replace("perso-selector-", "");
          selector.click();
        } else {
          say(`${cpu}/${picks.length}: pick ${pick.name} yourself, I'll do the rest.`);
        }
        now = await pickedByHand(cpu, last);
      }
      if (!now && !last) throw new Error("Stopped before the last CPU.");
    }
    // The game only keeps the last two skins, and calls the others "Deleted character" until it
    // has loaded them again
    for (const key of window.aPlayers) {
      if (loadedSkins.has(key)) window.customPersos[key] ??= loadedSkins.get(key);
    }
    if (offline && stats) setStats(stats);
    return offline ? tierSettings(lineup) : "";
  }

  // Tells which track to pick on the game's cup and track screens
  const VOTE = "[Vote]";
  const plain = (name) => name.replace(/<[^>]*>/g, "").replace(/[^a-z0-9]/gi, "").toLowerCase();

  /** Place of a track in the game, from 0. Custom cups are searched by name. */
  function trackPlace({ name, number }) {
    if (number !== null && window.page === "MK") return number;
    const names = window.lCircuits.slice(0, window.NBCIRCUITS).map(plain);
    return names.indexOf(plain(name.replace(/^(SNES|GBA|DS) /, "")));
  }

  const outline = (element, wanted) => {
    element.style.outline = wanted ? "4px solid #b0f442" : "";
    element.style.outlineOffset = wanted ? "3px" : "";
  };

  /** Picking only works from the VS menu, not from the cup and track screens. */
  function showPickButtons(shown) {
    $("pick").hidden = !shown;
    $("forget").hidden = !shown || !own;
  }

  function showTrack() {
    if (!guide || running) return;
    if (document.querySelector('[id^="perso-selector-"]')) {
      guide = null;
      $("track").hidden = true;
      showPickButtons(true);
      return;
    }
    const cups = [...document.querySelectorAll("img.pixelated")].filter(
      (image) => image.onclick && /^\d+$/.test(image.alt)
    );
    const maps = [...document.querySelectorAll("div")].filter((map) => map.onclick && map.ref);
    const now = cups.length > 0 ? "cup" : maps.length > 0 ? "track" : null;
    if (!now) {
      // The race is starting
      if (guide.screen) host.hidden = $("track").hidden = true;
      guide.screen = null;
      return;
    }
    if (!guide.screen) {
      host.hidden = $("track").hidden = false;
      showPickButtons(false);
      // What was picked is only worth reading before the first race
      if (window.iRaceCount > 0) {
        const failed = !window.isOnline && !skillsUsed && named.some((pick) => pick.skill);
        say(failed ? "MKPC has changed, so the picking order decides the CPUs' skill for now." : "");
      }
    }
    guide.screen = now;

    // The game's own count starts again when a race is restarted
    const played = playing && !window.isOnline ? playing.races.length : window.iRaceCount;
    const race = played + guide.shift;
    const track = guide.tracks[race];
    const place = track?.name && track.name !== VOTE ? trackPlace(track) : -1;
    for (const cup of cups) outline(cup, place >= 0 && Number(cup.alt) === Math.floor(place / 4));
    for (const map of maps) outline(map, map.ref === place + 1);

    let next = `Race ${race + 1}: ${track?.name ?? "no track yet"}`;
    let hint =
      window.page === "MK"
        ? 'Pick it on the Lineup page, then click "Open in MKPC" again.'
        : "Pick it on the Lineup page, copy the picks there and paste them here.";
    if (race >= guide.tracks.length) {
      next = "This GP is over";
      hint = "Send the points, then open the next GP from the Lineup page.";
    } else if (track.name === VOTE) {
      hint = "Pick the track you voted for.";
    } else if (track.name && place < 0) {
      hint = "I can't find it on this page, so look for it yourself.";
    } else if (track.name && now === "cup") {
      hint = "It's in the cup with the green frame.";
    } else if (track.name) {
      hint = maps.some((map) => map.ref === place + 1)
        ? "It has the green frame."
        : "It's in another cup, so go back.";
    }
    $("next").textContent = next;
    $("hint").textContent = hint;
    $("before").disabled = race <= 0;
    $("after").disabled = race >= guide.tracks.length;
  }
  setInterval(showTrack, 200);
  $("before").onclick = () => guide && (guide.shift--, showTrack());
  $("after").onclick = () => guide && (guide.shift++, showTrack());

  $("forget").onclick = () => {
    saveOwn(null);
    say("Next time, pick your own character and I'll remember it.");
  };

  $("pick").onclick = async () => {
    if (!lineup) {
      say('Click "Open in MKPC" on the Lineup page, or copy the picks there and paste them here.');
      return;
    }
    running = true;
    guide = null;
    playing = null;
    $("pick").hidden = $("paste").hidden = $("forget").hidden = $("track").hidden = true;
    $("points").hidden = true;
    $("stop").hidden = false;
    try {
      const settings = await pickAll();
      const renamed = lineup.picks.filter((pick) => pick.character);
      say(
        [
          `Done! ${lineup.picks.length} CPUs picked.`,
          ...(own && lineup.humans <= 1 ? [`You: ${own.name}`] : []),
          ...(settings ? [settings] : []),
          ...renamed.map((pick) => `${pick.name} is ${capitalize(regularName(pick.character))}`),
        ].join("\n")
      );
      const { label, tracks, event, gp, players } = lineup;
      if (gp !== null) playing = { label, event, gp, players, races: [] };
      if (tracks.length > 0) guide = { label, tracks, shift: 0, screen: null };
      setTimeout(() => !running && !guide?.screen && (host.hidden = true), renamed.length > 0 ? 8000 : 4000);
    } catch (error) {
      say(error.message);
    }
    running = choosingOwn = false;
    $("pick").hidden = $("paste").hidden = false;
    $("forget").hidden = !own;
    $("stop").hidden = true;
  };
  $("stop").onclick = () => (running = false);
  $("hide").onclick = () => (host.hidden = true);
  $("paste").onclick = async () => {
    let text = null;
    try {
      text = await navigator.clipboard.readText();
    } catch {
      // Not allowed by the browser: ask instead
    }
    if (!text || !read(text)) text = window.prompt("Paste the picks copied on the Lineup page:");
    if (text && !load(text)) say("That isn't a list of picks from the Lineup page.");
  };

  window.addEventListener("hashchange", loadFromAddress);
  $("forget").hidden = !own;
  window.vsmkPicker = { show: () => (host.hidden = false) };
  say('No picks yet. Click "Open in MKPC" on the Lineup page, or paste them.');
  loadFromAddress();
})();
