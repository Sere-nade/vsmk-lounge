// Picks the CPUs of a VSMK lineup in Mario Kart PC. Loaded by the bookmark from the Lounge's
// Lineup page, and only does something when "Pick the CPUs" is clicked.
(() => {
  if (window.vsmkPicker) {
    window.vsmkPicker.show();
    return;
  }

  const HASH = "#vsmk=";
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
      #info { white-space: pre-line; margin-bottom: 8px; color: #d4d4d8; }
      button { font: inherit; font-weight: 600; color: #fff; background: #1b6ec2; border: 0; border-radius: 4px; padding: 6px 10px; margin: 0 4px 4px 0; cursor: pointer; }
      button.plain { background: #343a40; }
      button[hidden], div[hidden] { display: none; }
    </style>
    <div id="box">
      <div id="title">VSMK CPUs</div>
      <div id="info" role="status"></div>
      <button id="pick">Pick the CPUs</button><button id="stop" hidden>Stop</button><button id="paste" class="plain">Paste picks</button><button id="hide" class="plain">Hide</button>
    </div>`;
  document.body.appendChild(host);
  const $ = (id) => root.getElementById(id);
  // The game reads the keyboard, so the buttons must never keep the focus
  root.addEventListener("mousedown", (event) => event.preventDefault());
  root.addEventListener("click", () => root.activeElement?.blur());

  let lineup = null;
  let running = false;
  const say = (text) => ($("info").textContent = text);

  function read(code) {
    try {
      const base64 = code.trim().replace(/^.*#vsmk=/, "").replace(/-/g, "+").replace(/_/g, "/");
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const data = JSON.parse(new TextDecoder().decode(bytes));
      if (!Array.isArray(data.picks) || data.picks.length === 0) return null;
      const picks = data.picks.map(([name, id]) => ({
        name: String(name),
        id: Number.isInteger(id) && id > 0 ? id : null,
      }));
      const { difficulty, stats } = data;
      return {
        label: String(data.label ?? ""),
        humans: Number(data.humans) || 0,
        picks,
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
    const missing = next.picks.filter((pick) => !pick.id).length;
    say(
      `${next.label}: ${next.picks.length} CPUs ready.` +
        (missing ? `\n${missing} without a skin: regular characters with their names.` : "")
    );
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
    if (!now) say("Now pick your own character.\nThe CPUs will follow.");
    while (!now) {
      await wait(80);
      if (!running) throw new Error("Stopped.");
      now = screen();
    }
    if (now.total !== picks.length) {
      throw new Error(
        `The game wants ${now.total} CPUs, but this lineup has ${picks.length}. Go back to the VS menu and click "Pick the CPUs" again.`
      );
    }

    named = picks;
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
            [...document.querySelectorAll("input[type=button]")]
              .find((input) => input.value === "\u25C4")
              .click();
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

  $("pick").onclick = async () => {
    if (!lineup) {
      say('Click "Open in MKPC" on the Lineup page, or copy the picks there and paste them here.');
      return;
    }
    running = true;
    $("pick").hidden = $("paste").hidden = true;
    $("stop").hidden = false;
    try {
      const settings = await pickAll();
      const renamed = lineup.picks.filter((pick) => pick.character);
      say(
        [
          `Done! ${lineup.picks.length} CPUs picked.`,
          ...(settings ? [settings] : []),
          ...renamed.map((pick) => `${pick.name} is ${capitalize(regularName(pick.character))}`),
        ].join("\n")
      );
      setTimeout(() => !running && (host.hidden = true), renamed.length > 0 ? 8000 : 4000);
    } catch (error) {
      say(error.message);
    }
    running = false;
    $("pick").hidden = $("paste").hidden = false;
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
  window.vsmkPicker = { show: () => (host.hidden = false) };
  say('No picks yet. Click "Open in MKPC" on the Lineup page, or paste them.');
  loadFromAddress();
})();
