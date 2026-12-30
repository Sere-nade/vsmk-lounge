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
  const MAX_TEAMS = 6;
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
      const humans = Number(data.humans) || 0;
      return {
        label: String(data.label ?? ""),
        event: String(data.event ?? ""),
        gp: Number.isInteger(gp) ? gp : null,
        players: Array.isArray(players) ? players.map(String) : [],
        humans,
        picks,
        teams: readTeams(data.teams, humans, picks.length),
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

  /** The tags of the teams and the team of each racer, or null for a game without teams. */
  function readTeams(teams, humans, cpus) {
    if (!Array.isArray(teams)) return null;
    const [tags, ofHumans, ofPicks] = teams;
    const valid = (list, length) =>
      Array.isArray(list) &&
      list.length === length &&
      list.every((team) => Number.isInteger(team) && team >= 0 && team < tags.length);
    if (!Array.isArray(tags) || tags.length < 2 || tags.length > MAX_TEAMS) return null;
    if (!valid(ofHumans, humans) || !valid(ofPicks, cpus)) return null;
    return { tags: tags.map((tag) => String(tag).slice(0, 8)), humans: ofHumans, picks: ofPicks };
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
    const names = new Map(renamed.map((pick) => [regularName(pick.character), withTag(pick)]));
    // With teams, the player's own character shows their name and tag too
    if (teams && ownTagged?.character) names.set(regularName(ownTagged.character), ownTagged.shown);
    if (names.size === 0) return;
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

  // A team game uses MKPC's own team mode: colors, team points, and items that can hit teammates.
  // MKPC would ask for the teams on its own screen, so they are set once that is over.
  let teams = null;
  let ownTagged = null;
  let beforeTeams = null;
  const taggedSkins = new Map();

  const withTag = (pick) => {
    const team = teams?.picks[named.indexOf(pick)];
    return team === undefined ? pick.name : `${teams.tags[team]} ${pick.name}`;
  };

  // The game writes the names of skins as HTML
  const asHtml = (text) =>
    text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

  function tagSkin(id, shown) {
    const key = Object.keys(window.customPersos).find((skin) => skin.endsWith(`-${id}`));
    if (!key) return;
    if (!taggedSkins.has(key)) taggedSkins.set(key, window.customPersos[key]);
    window.customPersos[key] = { ...taggedSkins.get(key), name: asHtml(shown) };
  }

  /** Kept up to date until the race starts, in case the player goes through MKPC's own screen. */
  function applyTeams() {
    if (!teams) return;
    const { tags, humans, picks } = teams;
    window.selectedTeams = 1;
    window.selectedNbTeams = tags.length;
    window.selectedFriendlyFire = true;
    window.selectedTeamOpts = tags.map((name, color) => ({ name, color }));
    // The game lists the humans, then the CPUs from last to first
    window.aTeams = [...humans, ...[...picks].reverse()];
  }

  function startTeams(next, players) {
    beforeTeams = {
      selectedTeams: 0,
      selectedNbTeams: window.selectedNbTeams,
      selectedFriendlyFire: window.selectedFriendlyFire,
      selectedTeamOpts: window.selectedTeamOpts,
    };
    teams = next;
    for (const pick of named) if (pick.id) tagSkin(pick.id, withTag(pick));
    // A CPU may be using the same skin
    if (own && players.length === 1 && !named.some((pick) => pick.id && pick.id === own.id)) {
      ownTagged = { character: own.character, shown: `${teams.tags[teams.humans[0]]} ${players[0]}` };
      if (own.id) tagSkin(own.id, ownTagged.shown);
    }
    applyTeams();
  }

  function stopTeams() {
    if (!teams) return;
    teams = ownTagged = null;
    Object.assign(window, beforeTeams);
    for (const [key, skin] of taggedSkins) window.customPersos[key] = skin;
    taggedSkins.clear();
  }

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
    const { races, raceCount, players, gp, event, label } = playing;
    if (races.length >= raceCount || (!window.isOnline && !inNamedRace())) return;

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
    if (races.length % GP_RACES > 0) return;

    const totals = new Map();
    for (const [name, points] of races.slice(-GP_RACES).flat()) {
      totals.set(name, (totals.get(name) ?? 0) + points);
    }
    const latest = gp + races.length / GP_RACES - 1;
    if (saved?.event !== event) saved = { event, gps: {} };
    saved.gps[latest] = [...totals].sort((a, b) => b[1] - a[1]);
    // Without "racesLeft", the points were saved by an older version of this helper
    const racesLeft = raceCount - races.length;
    Object.assign(saved, { latest, label, racesLeft, sent: false });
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
      : saved.racesLeft > 0
        ? `GP ${saved.latest + 1} is over. You can send its points now, or send everything after the last race.`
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

  // A CPU's good and bad luck even out over each GP, so none of them is lucky for a whole event
  const lucks = new Map();

  function raceLuck(id) {
    if (!lucks.get(id)?.length) {
      const rolls = Array.from(
        { length: GP_RACES },
        () => 2 * RACE_LUCK * (Math.random() + Math.random() + Math.random() - 1.5)
      );
      const average = rolls.reduce((sum, roll) => sum + roll, 0) / GP_RACES;
      // Taking the average away also makes each roll smaller, so make up for that
      const scale = Math.sqrt(GP_RACES / (GP_RACES - 1));
      lucks.set(id, rolls.map((roll) => (roll - average) * scale));
    }
    return lucks.get(id).pop();
  }

  // In team races the CPUs look before they use an item. MKPC lets them throw at random, teammates
  // included. Here they keep the item, which also protects them, while a teammate is in the way
  // or while there's no rival to hit. Items already on the track can still hit anyone.
  const karts = new Map();
  const LONGEST_WAIT = 60; // about 4 seconds with nobody to hit
  const LONGEST_MATE_WAIT = 225; // about 15 seconds with a teammate in the way
  const HOLDABLE = /^(carapace|carapacerouge|banane|fauxobjet|poison|bobomb)(X3)?$/;

  /** The closest kart in front of this one, or behind it. */
  function closest(kart, behind, reach, width, matesOnly = false) {
    let found = null;
    for (const other of karts.values()) {
      if (other === kart || other.loose || (matesOnly && other.team !== kart.team)) continue;
      const x = other.x - kart.x;
      const y = other.y - kart.y;
      const distance = Math.hypot(x, y);
      if (distance > reach) continue;
      const turn = (Math.atan2(x, y) * 180) / Math.PI - kart.rotation + (behind ? 180 : 0);
      if (Math.abs(((((turn + 180) % 360) + 360) % 360) - 180) > width) continue;
      reach = distance;
      found = other;
    }
    return found;
  }

  /** Whether the CPU should keep its item for now. */
  function keepsItem(kart, waited) {
    const isMate = (other) => Boolean(other) && other.team === kart.team;
    const byPlace = (place) => [...karts.values()].find((other) => other.place === place);
    const held = kart.using[0]?.type;
    if (waited > LONGEST_MATE_WAIT) return false;
    if (!held) {
      // Blue shells go for the first kart, and boomerangs hit on the way back too
      if (kart.arme === "carapacebleue") return isMate(byPlace(1));
      const near = kart.arme === "boomerang" ? 130 : /X3$/.test(kart.arme) ? 50 : 0;
      const mateNear = [...karts.values()].some(
        (other) =>
          other !== kart && isMate(other) && Math.hypot(other.x - kart.x, other.y - kart.y) < near
      );
      // A teammate right behind would drive into the item
      return mateNear || (HOLDABLE.test(kart.arme) && Boolean(closest(kart, true, 100, 50, true)));
    }
    const human = karts.get(0);
    let targets;
    switch (held) {
      case "carapace-rouge":
        // Follows the road to the next kart
        targets = [closest(kart, false, 220, 60)];
        if (isMate(byPlace(kart.place - 1)) || closest(kart, false, 70, 60, true)) return true;
        break;
      case "bobomb":
        // The blast is wide
        if (closest(kart, false, 120, 60, true) || closest(kart, true, 60, 60, true)) return true;
        targets = [closest(kart, false, 160, 20)];
        break;
      case "carapace":
        if (closest(kart, false, 90, 35, true)) return true;
        targets = [closest(kart, false, 160, 20)];
        break;
      case "banane":
      case "fauxobjet":
      case "poison":
        targets = [closest(kart, true, 160, 40)];
        // MKPC may also throw these in front when the player is ahead
        if (kart.place > human.place && isMate(closest(kart, false, 120, 25))) return true;
        break;
      default:
        return false;
    }
    // MKPC may also throw shells behind when the player is behind
    if (held.startsWith("carapace") && kart.place < human.place) {
      targets.push(closest(kart, true, 160, 20));
    }
    if (targets.some(isMate)) return true;
    return !targets.some(Boolean) && waited < LONGEST_WAIT;
  }

  function giveItemSense(kart) {
    let { roulette, roulette2, tourne } = kart;
    let step = 0;
    let waited = 0;
    let item = "";
    // Before a CPU uses an item, the game checks its roulette, its spin and its cannon in a row.
    // Saying it's in a cannon at that moment makes it wait.
    Object.defineProperties(kart, {
      roulette: {
        enumerable: true,
        configurable: true,
        get: () => ((step = 1), roulette),
        set: (value) => (roulette = value),
      },
      roulette2: {
        enumerable: true,
        configurable: true,
        get: () => ((step = 0), roulette2),
        set: (value) => (roulette2 = value),
      },
      tourne: {
        enumerable: true,
        configurable: true,
        get: () => ((step = step === 1 ? 2 : 0), tourne),
        set: (value) => (tourne = value),
      },
    });
    Object.setPrototypeOf(kart, {
      get cannon() {
        const asked = step === 2;
        step = 0;
        if (!asked) return undefined;
        try {
          const current = `${kart.arme} ${kart.using.length}`;
          waited = current === item ? waited + 1 : 0;
          item = current;
          return keepsItem(kart, waited) || undefined;
        } catch {
          return undefined;
        }
      },
      set cannon(value) {
        Object.defineProperty(kart, "cannon", {
          value,
          writable: true,
          enumerable: true,
          configurable: true,
        });
      },
    });
  }

  function giveSkill(kart) {
    const humans = window.aPlaces.length - named.length;
    // The game lists the humans, then the CPUs from last to first
    const skill = kart.cpu && named[named.length - 1 - (kart.id - humans)]?.skill;
    if (!skill || window.isOnline || !inNamedRace()) return;
    const speed = skill * (1 + raceLuck(kart.id));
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

  /** The game keeps its karts to itself, but it sets some properties on them when a race starts. */
  function onKart(property, found) {
    Object.defineProperty(Object.prototype, property, {
      configurable: true,
      get: () => undefined,
      set(value) {
        Object.defineProperty(this, property, {
          value,
          writable: true,
          enumerable: true,
          configurable: true,
        });
        try {
          found(this);
        } catch {
          // The race goes on with the game's own CPUs
        }
      },
    });
  }

  onKart("distToFirstCache", giveSkill);
  onKart("initialPlace", (kart) => {
    if (!teams || window.isOnline || !inNamedRace()) return;
    if (karts.has(kart.id)) karts.clear();
    karts.set(kart.id, kart);
    if (kart.cpu) giveItemSense(kart);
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
    const { picks, humans, difficulty, stats, players } = lineup;
    resetStats();
    stopTeams();
    // Online, the room decides the difficulty and the other players see your stats
    const offline = !window.isOnline;
    if (offline && difficulty !== null) window.selectedDifficulty = difficulty;
    // MKPC's own team choice doesn't know the lineup's teams
    if (offline) {
      window.selectedTeams = 0;
      if (window.fInfos) window.fInfos.teams = 0;
    }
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
    lucks.clear();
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
    if (offline && lineup.teams) startTeams(lineup.teams, players);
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
      stopTeams();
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
      if (guide.screen) host.hidden = $("track").hidden = $("points").hidden = true;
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
    applyTeams();

    // The game's own count starts again when a race is restarted
    const played = playing && !window.isOnline ? playing.races.length : window.iRaceCount;
    const race = played + guide.shift;
    const track = guide.tracks[race];
    const place = track?.name && track.name !== VOTE ? trackPlace(track) : -1;
    for (const cup of cups) outline(cup, place >= 0 && Number(cup.alt) === Math.floor(place / 4));
    for (const map of maps) outline(map, map.ref === place + 1);

    let next = `Race ${guide.first + race + 1}: ${track?.name ?? "no track yet"}`;
    let hint =
      window.page === "MK"
        ? 'Pick it on the Lineup page, then click "Open in MKPC" again.'
        : "Pick it on the Lineup page, copy the picks there and paste them here.";
    if (race >= guide.tracks.length) {
      next = `${guide.label} is over`;
      hint = "Send the points to the Lineup page.";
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
          ...(teams ? [`Teams: ${teams.tags.join(", ")}`] : []),
          ...renamed.map((pick) => `${pick.name} is ${capitalize(regularName(pick.character))}`),
        ].join("\n")
      );
      const { label, tracks, event, gp, players } = lineup;
      // Alone, all the races are played in a row. Online, one GP at a time.
      const raceCount = Math.max(GP_RACES, tracks.length);
      if (gp !== null) playing = { label, event, gp, players, raceCount, races: [] };
      const first = window.isOnline ? 0 : (gp ?? 0) * GP_RACES;
      if (tracks.length > 0) guide = { label, tracks, first, shift: 0, screen: null };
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
