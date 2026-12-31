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
      [hidden] { display: none !important; }
      #vote { position: fixed; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16px; padding: 16px; background: rgba(0, 0, 0, 0.88); cursor: pointer; }
      #result { font-size: 24px; font-weight: 700; text-align: center; }
      #votes { display: grid; grid-template-columns: repeat(4, minmax(0, 200px)); gap: 10px; }
      .vote { padding: 6px; background: #1f1f1f; border: 3px solid #454d55; border-radius: 6px; text-align: center; overflow: hidden; }
      .vote img { display: block; width: 100%; aspect-ratio: 5 / 2; object-fit: cover; border-radius: 3px; image-rendering: pixelated; }
      .vote div { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .vote .voter { color: #d4d4d8; }
      .vote.mine .voter { color: #b0f442; font-weight: 700; }
      .vote.on { border-color: #fff; }
      .vote.drawn { border-color: #b0f442; background: #2f3d17; }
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
    </div>
    <div id="vote" hidden>
      <div id="result" role="status"></div>
      <div id="votes"></div>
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
        // The tracks the CPUs can vote for, or null when the tracks were picked in advance
        pool: Array.isArray(data.pool)
          ? data.pool.map(([name, number, weight]) => ({
              name: String(name),
              number: Number.isInteger(number) ? number : null,
              weight: weight >= 0 ? Number(weight) : 1,
            }))
          : null,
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
    if (guide?.label === next.label) Object.assign(guide, { tracks: next.tracks, pool: next.pool });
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
    const tracks = votedTracks(event).slice(0, (latest + 1) * GP_RACES);
    const bytes = new TextEncoder().encode(JSON.stringify({ event, latest, gps, tracks }));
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
    let { roulette, roulette2, tourne, lastAItime } = kart;
    let step = 0;
    let deciding = false;
    let waited = 0;
    let item = "";
    // Before a CPU uses an item, the game checks its roulette, its spin and its cannon in a row.
    // Saying it's in a cannon at that moment makes it wait. At any other moment, the CPU would stop
    // steering and drive straight on. So this only answers once per frame, after the game has
    // chosen the CPU's way (it counts lastAItime there), and only if the CPU can use an item.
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
      lastAItime: {
        enumerable: true,
        configurable: true,
        get: () => lastAItime,
        set: (value) => {
          lastAItime = value;
          deciding = true;
          step = 0;
        },
      },
    });
    Object.setPrototypeOf(kart, {
      get cannon() {
        const asked = deciding && step === 2 && (roulette === 25 || Boolean(kart.using[0]));
        step = 0;
        deciding = false;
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

  // MKPC's CPUs all follow the one or two lines drawn on the track, so the first one takes the
  // item box and the others drive through nothing. Here each CPU gets its own place on the road,
  // aims for a free box when it has no item, and drives around the boxes when it has one. The
  // shortcuts of the track are left alone. A human's Bullet Bill follows the same lines, and
  // steers around the karts.
  const LANE_WIDTH = 22; // The furthest from the line, on each side
  const LANE_STEP = 2;
  const WALL_GAP = 5;
  const GRASS_GAP = 9;
  const DECOR_GAP = 14;
  const CORNER_ROOM = 25;
  const CPU_SPEED = 5.5; // About the distance of a CPU in one frame
  const BILL_SPEED = 13;
  const BOX_BACK = 24; // Frames until a box can be taken again, and a bit more
  const LOST_AFTER = 15; // Frames without getting closer to the next point
  const GRASS_SPEED = 2.4;
  const BOOST_SPEED = 11;
  const BOOST_LENGTH = 220; // How far one mushroom goes
  const BOOSTS = { champi: 1, champiX2: 2, champiX3: 3, champior: 9, etoile: 9, megachampi: 9 };
  const MOST_TURN = 9; // Degrees in one frame
  const LOOK_AHEAD = 8; // Frames
  const CORNER_SPEED = 3.5; // The least, when a CPU slows down for a corner
  const tracks = [];
  const roads = new WeakMap();
  let frame = 0;

  const between = (value, low, high) => Math.max(low, Math.min(high, value));

  /** All the rectangles and polygons of a part of the track, whatever way the game stores them. */
  function shapesOf(part) {
    const shapes = [];
    const add = (shape) => {
      if (!Array.isArray(shape) || shape.length === 0) return;
      if (typeof shape[0] === "number") {
        const [x, y, w, h] = shape;
        if (shape.length >= 4) shapes.push({ left: x, top: y, right: x + w, bottom: y + h });
      } else if (typeof shape[0]?.[0] === "number" && shape[0].length === 2 && shape.length > 2) {
        const xs = shape.map((point) => point[0]);
        const ys = shape.map((point) => point[1]);
        shapes.push({
          points: shape,
          left: Math.min(...xs),
          top: Math.min(...ys),
          right: Math.max(...xs),
          bottom: Math.max(...ys),
        });
      } else add(shape[0]);
    };
    const walk = (value) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) return;
      if (value.rectangle || value.polygon) {
        for (const shape of [...(value.rectangle ?? []), ...(value.polygon ?? [])]) add(shape);
      } else Object.values(value).forEach(walk);
    };
    walk(part);
    return shapes;
  }

  function inPolygon(x, y, points) {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [xi, yi] = points[i];
      const [xj, yj] = points[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  const isIn = (shapes, x, y, gap) =>
    shapes.some(
      ({ left, top, right, bottom, points }) =>
        x > left - gap &&
        x < right + gap &&
        y > top - gap &&
        y < bottom + gap &&
        (!points ||
          inPolygon(x, y, points) ||
          (gap > 0 &&
            (inPolygon(x + gap, y, points) ||
              inPolygon(x - gap, y, points) ||
              inPolygon(x, y + gap, points) ||
              inPolygon(x, y - gap, points))))
    );

  function roadOf(track) {
    if (roads.has(track)) return roads.get(track);
    const grass = shapesOf(track.horspistes);
    const walls = [...shapesOf(track.collision), ...shapesOf(track.trous)];
    // Jumps, boosts and the like: a CPU must not miss the ones on its line
    const zones = ["sauts", "accelerateurs", "cannons", "teleports", "rails", "flows", "spinners"]
      .map((part) => shapesOf(track[part]))
      .filter((shapes) => shapes.length > 0);
    const decor = Object.values(track.decor ?? {})
      .flat()
      .filter((item) => typeof item?.[0] === "number");
    const nearDecor = (x, y, gap) =>
      decor.some((item) => Math.abs(item[0] - x) < gap && Math.abs(item[1] - y) < gap);
    const checked = new Map();
    const isBlocked = (x, y) => {
      const column = Math.round(x / 3);
      const row = Math.round(y / 3);
      const key = column * 4096 + row;
      if (!checked.has(key)) {
        const [cx, cy] = [column * 3, row * 3];
        checked.set(key, isIn(walls, cx, cy, 4) || isIn(grass, cx, cy, 6) || nearDecor(cx, cy, 9));
      }
      return checked.get(key);
    };
    const grassAt = new Map();
    const road = {
      grass,
      walls,
      isGrass(x, y) {
        const key = Math.round(x) * 4096 + Math.round(y);
        if (!grassAt.has(key)) grassAt.set(key, isIn(grass, Math.round(x), Math.round(y), 0));
        return grassAt.get(key);
      },
      nearDecor,
      zonesAt: (x, y) =>
        zones.reduce((found, shapes, i) => (isIn(shapes, x, y, 0) ? found | (1 << i) : found), 0),
      isClear(x, y, toX, toY) {
        const steps = Math.ceil(Math.hypot(toX - x, toY - y) / 4);
        for (let i = 2; i <= steps; i++) {
          if (isBlocked(x + ((toX - x) * i) / steps, y + ((toY - y) * i) / steps)) return false;
        }
        return true;
      },
      isOpen(x, y, toX, toY) {
        const steps = Math.ceil(Math.hypot(toX - x, toY - y) / 4);
        for (let i = 2; i <= steps; i++) {
          if (isIn(walls, x + ((toX - x) * i) / steps, y + ((toY - y) * i) / steps, 3)) return false;
        }
        return true;
      },
      boxes: track.arme ?? [],
      claims: new Map(),
      lines: new Map(),
    };
    roads.set(track, road);
    return road;
  }

  /** One of the track's lines, how far a CPU can drive from it, and the boxes along it. */
  function lineOf(track, points) {
    const road = roadOf(track);
    if (road.lines.has(points)) return road.lines.get(points);
    const count = points.length;
    const parts = points.map(([x, y], i) => {
      const [nextX, nextY] = points[(i + 1) % count];
      const length = Math.hypot(nextX - x, nextY - y) || 1;
      return { x, y, dx: (nextX - x) / length, dy: (nextY - y) / length, length };
    });
    const sides = parts.map((part, i) => {
      const before = parts[(i + count - 1) % count];
      const x = before.dy + part.dy;
      const y = -before.dx - part.dx;
      const size = x * x + y * y;
      const scale = size > 0.9 ? 2 / size : 1;
      return [x * scale, y * scale];
    });
    const at = (i, offset) => [
      points[i][0] + offset * sides[i][0],
      points[i][1] + offset * sides[i][1],
    ];

    const partLimits = parts.map((part, i) => {
      const next = (i + 1) % count;
      const steps = Math.max(1, Math.ceil(part.length / 6));
      const along = (offset, step) => {
        const [x, y] = at(i, offset);
        const [toX, toY] = at(next, offset);
        return [x + ((toX - x) * step) / steps, y + ((toY - y) * step) / steps];
      };
      const zones = [];
      let inGrass = false;
      for (let step = 0; step <= steps; step++) {
        const [x, y] = along(0, step);
        if (isIn(road.walls, x, y, 0)) return [0, 0];
        zones.push(road.zonesAt(x, y));
        if (!zones[step] && isIn(road.grass, x, y, 0)) inGrass = true;
      }
      const isFree = (offset) => {
        for (let step = 0; step <= steps; step++) {
          const [x, y] = along(offset, step);
          if (road.zonesAt(x, y) !== zones[step] || isIn(road.walls, x, y, WALL_GAP)) return false;
          if (!zones[step] && isIn(road.grass, x, y, GRASS_GAP)) return false;
          if (road.nearDecor(x, y, DECOR_GAP)) return false;
        }
        return true;
      };
      let middle = 0;
      part.inGrass = inGrass;
      if (inGrass) {
        // The line itself touches the grass here. Without a way around it, it's part of the track.
        for (let offset = LANE_STEP; offset <= LANE_WIDTH && !middle; offset += LANE_STEP) {
          if (isFree(offset)) middle = offset;
          else if (isFree(-offset)) middle = -offset;
        }
        if (!middle) return [0, 0];
      }
      let low = middle;
      let high = middle;
      while (high + LANE_STEP <= LANE_WIDTH && isFree(high + LANE_STEP)) high += LANE_STEP;
      while (low - LANE_STEP >= -LANE_WIDTH && isFree(low - LANE_STEP)) low -= LANE_STEP;
      return [low, high];
    });
    const limits = partLimits.map(([low, high], i) => {
      const [lowBefore, highBefore] = partLimits[(i + count - 1) % count];
      const both = [Math.max(low, lowBefore), Math.min(high, highBefore)];
      if (both[0] > both[1]) return [0, 0];
      const before = parts[(i + count - 1) % count];
      if (before.dx * parts[i].dx + before.dy * parts[i].dy > 0.85) return both;
      // In a sharp corner, a CPU needs some road after the point to finish its turn
      const hasRoom = (offset) => {
        const [x, y] = at(i, offset);
        const end = [x + before.dx * CORNER_ROOM, y + before.dy * CORNER_ROOM];
        return !isIn(road.walls, ...end, 0) && !isIn(road.grass, ...end, 0);
      };
      while (both[1] > Math.max(0, both[0]) && !hasRoom(both[1])) both[1] -= LANE_STEP;
      while (both[0] < Math.min(0, both[1]) && !hasRoom(both[0])) both[0] += LANE_STEP;
      return both;
    });

    const boxes = parts.map(() => []);
    for (const box of road.boxes) {
      let best = null;
      parts.forEach((part, i) => {
        const x = box[0] - part.x;
        const y = box[1] - part.y;
        const done = (x * part.dx + y * part.dy) / part.length;
        const side = x * part.dy - y * part.dx;
        if (done < 0 || done > 1 || Math.abs(side) > 40) return;
        if (!best || Math.abs(side) < Math.abs(best.side)) {
          best = { box, part: i, side, left: (1 - done) * part.length };
        }
      });
      if (best) boxes[best.part].push(best);
    }
    const line = { count, parts, limits, at, boxes };
    road.lines.set(points, line);
    return line;
  }

  /** Changes the way of a kart. Gives what to do in every frame. */
  function giveLane(kart, isBill, allKarts) {
    let points = kart.aipoints;
    let shift = kart.randShift;
    let way = null;
    let last = null;
    let lane = 0;
    let laneLeft = 0;
    let detour = null;
    let claimed = null;
    let aim = null;
    let ticks = 0;

    const put = (i, offset) => {
      const [low, high] = way.line.limits[i];
      way.offsets[i] = between(offset, low, high);
      way.points[i] = way.line.at(i, way.offsets[i]);
    };
    const laneAt = (i) => {
      const [low, high] = way.line.limits[i];
      const offset =
        lane > 0
          ? lane * Math.max(0, high) + Math.max(0, low)
          : -lane * Math.min(0, low) + Math.min(0, high);
      if (kart.arme) return offset;
      // Without an item, not wider than the boxes just before or after this point
      const { boxes, count } = way.line;
      const sides = [...boxes[(i + count - 1) % count], ...boxes[i]].map(({ side }) => side);
      return sides.length > 0 ? between(offset, Math.min(...sides), Math.max(...sides)) : offset;
    };

    function follow(next) {
      points = next;
      way = detour = last = null;
      if (!Array.isArray(next) || next.length < 3) return;
      const track = tracks.findLast((one) => one.arme && one.aipoints?.includes(next));
      if (!track || track.sections) return;
      const line = lineOf(track, next);
      way = {
        road: roadOf(track),
        line,
        points: next.map((point) => [...point]),
        offsets: next.map(() => 0),
      };
      if (isBill) return;
      lane = Math.random() * 2 - 1;
      laneLeft = 2;
      for (let i = 0; i < line.count; i++) put(i, laneAt(i));
    }

    function claim(box, arrival) {
      const { claims } = way.road;
      if (claimed && claimed !== box) claims.get(claimed)?.delete(kart.id);
      claimed = box;
      if (!claims.has(box)) claims.set(box, new Map());
      claims.get(box).set(kart.id, arrival);
    }

    const isTaken = (box, arrival) =>
      (!box[2].active && arrival - frame < 14) ||
      [...(way.road.claims.get(box) ?? [])].some(
        ([id, other]) =>
          id !== kart.id &&
          other > frame - BOX_BACK &&
          other > arrival - BOX_BACK &&
          other < arrival + 3
      );

    const skipsShortcut = (from, to) => {
      if (!kart.aishortcuts) return false;
      for (let i = from; i !== to; i = (i + 1) % way.line.count) {
        if (kart.aishortcuts[i]) return true;
      }
      return false;
    };

    /** The point of the line to head for after a box. */
    const pointAfter = ({ part, left }) => (part + (left < 30 ? 2 : 1)) % way.line.count;

    /** Whether the kart can drive through this place and on to a point without leaving the road. */
    function isGoodWay(x, y, to) {
      const { road } = way;
      const [toX, toY] = way.points[to];
      const [dx, dy] = [x - kart.x, y - kart.y];
      const [nextX, nextY] = [toX - x, toY - y];
      const distance = Math.hypot(dx, dy) || 1;
      const turn = (dx * nextX + dy * nextY) / distance / (Math.hypot(nextX, nextY) || 1);
      return (
        turn >= 0.77 &&
        road.isClear(kart.x, kart.y, x, y) &&
        road.isClear(x, y, toX, toY) &&
        // Room for the turn
        road.isClear(x, y, x + (dx / distance) * 30, y + (dy / distance) * 30)
      );
    }

    function driveThrough(x, y, to, box) {
      const distance = Math.hypot(x - kart.x, y - kart.y) || 1;
      const dx = (x - kart.x) / distance;
      const dy = (y - kart.y) / distance;
      detour = { x, y, dx, dy, to, box, ticks: 0 };
      way.points[(to + way.line.count - 1) % way.line.count] = [kart.x, kart.y];
      // Further than the box, as the game heads for the next point a bit before each one
      way.points[to] = [x + dx * 60, y + dy * 60];
      kart.aipoint = last = to;
      kart.nextAiStop = undefined;
      kart.lastAItime = 0;
    }

    function endDetour(there) {
      const { to } = detour;
      const before = (to + way.line.count - 1) % way.line.count;
      if (there) way.points[before] = [kart.x, kart.y];
      put(to, way.offsets[to]);
      kart.nextAiStop = undefined;
      detour = null;
      way.changed?.();
      way.changed = () => put(before, way.offsets[before]);
    }

    function inDetour() {
      const { x, y, dx, dy, to, box } = detour;
      detour.ticks++;
      if (kart.aipoint !== to || kart.billball || detour.ticks > 60) return endDetour(false);
      const left = (x - kart.x) * dx + (y - kart.y) * dy;
      if (left < 4 || (box && kart.arme)) return endDetour(true);
      if (box && !box[2].active && left > 25 && left < 60 && detour.ticks % 4 === 0) {
        endDetour(true);
        aimForBox();
      }
    }

    function aimForBox() {
      const { line } = way;
      const heading = (kart.rotation * Math.PI) / 180;
      const [headX, headY] = [Math.sin(heading), Math.cos(heading)];
      let best = null;
      let far = 0;
      for (let ahead = -1; ahead < 4 && far < 190; ahead++) {
        const part = (kart.aipoint + ahead + line.count) % line.count;
        for (const found of line.boxes[part]) {
          const { box, side } = found;
          const [dx, dy] = [box[0] - kart.x, box[1] - kart.y];
          const distance = Math.hypot(dx, dy);
          if (distance < 22 || distance > 170 || (dx * headX + dy * headY) / distance < 0.8) continue;
          const arrival = frame + distance / CPU_SPEED;
          const cost =
            (isTaken(box, arrival) ? 70 : 0) +
            distance * 0.4 +
            Math.abs(dx * headY - dy * headX) +
            Math.abs(side - way.offsets[(part + 1) % line.count]) * 0.3;
          const to = pointAfter(found);
          if (best && cost >= best.cost) continue;
          if (skipsShortcut(kart.aipoint, to) || !isGoodWay(box[0], box[1], to)) continue;
          best = { cost, box, to, arrival };
        }
        if (ahead >= 0) far += line.parts[part].length;
      }
      if (!best) return;
      claim(best.box, best.arrival);
      driveThrough(best.box[0], best.box[1], best.to, best.box);
    }

    /** A CPU with an item leaves the boxes to the others. */
    function avoidBoxes() {
      const { line } = way;
      const to = kart.aipoint;
      const heading = (kart.rotation * Math.PI) / 180;
      const near = [(to + line.count - 1) % line.count, to]
        .flatMap((part) => line.boxes[part])
        .map((found) => {
          const [dx, dy] = [found.box[0] - kart.x, found.box[1] - kart.y];
          const distance = Math.hypot(dx, dy);
          const front = (dx * Math.sin(heading) + dy * Math.cos(heading)) / distance;
          return { ...found, distance, front };
        })
        .filter(({ distance, front }) => distance > 24 && distance < 120 && front > 0.8)
        .sort((a, b) => a.distance - b.distance);
      const gap = (x, y, box) => {
        const [dx, dy] = [x - kart.x, y - kart.y];
        const cross = (box[0] - kart.x) * dy - (box[1] - kart.y) * dx;
        return Math.abs(cross) / (Math.hypot(dx, dy) || 1);
      };
      const [toX, toY] = way.points[to];
      const reach = Math.hypot(toX - kart.x, toY - kart.y) + 10;
      const inTheWay = near.find((one) => one.distance < reach && gap(toX, toY, one.box) < 9);
      if (!inTheWay) return;
      const after = pointAfter(inTheWay);
      if (kart.aishortcuts && after !== to) return;
      const { dx, dy } = line.parts[inTheWay.part];
      for (const offset of [12, -12, 16, -16, 20, -20, 24, -24, 28, -28, 32, -32, 36, -36, 40, -40]) {
        const x = inTheWay.box[0] + offset * dy;
        const y = inTheWay.box[1] - offset * dx;
        if (near.some((one) => gap(x, y, one.box) < 10) || !isGoodWay(x, y, after)) continue;
        return driveThrough(x, y, after, null);
      }
    }

    /**
     * After a hit, there can be a wall between a CPU and its next point. The game then lets it
     * drive along the wall for up to 17 seconds, then picks the closest point. This sends it back
     * to the closest part of its line much sooner. Only a CPU without any way back can get a
     * point further along, like the game would do.
     */
    function findWayBack() {
      const { aipoint } = kart;
      if (kart.cannon || kart.tourne || kart.tombe || kart.billball || kart.aishortcut != null) {
        aim = null;
        return;
      }
      const [x, y] = way.points[aipoint];
      const distance = Math.hypot(x - kart.x, y - kart.y);
      // The point also moves when a detour starts or ends
      if (aim?.x !== x || aim.y !== y || distance < aim.distance - 2) {
        aim = { x, y, distance, ticks: 0 };
        return;
      }
      if (++aim.ticks % LOST_AFTER !== 0) return;
      const { count, parts } = way.line;
      const closest = (from, to, reach) => {
        let best = null;
        for (let i = from; i <= to; i++) {
          const point = (aipoint + count + i) % count;
          const part = parts[(point + count - 1) % count];
          const [dx, dy] = [kart.x - part.x, kart.y - part.y];
          const done = between(dx * part.dx + dy * part.dy, 0, part.length);
          const away = Math.hypot(dx - done * part.dx, dy - done * part.dy);
          if (away > reach || (best && away >= best.away)) continue;
          const [toX, toY] = way.points[point];
          if (way.road.isOpen(kart.x, kart.y, toX, toY)) best = { to: point, away };
        }
        return best;
      };
      const half = Math.floor(count / 2);
      const best = closest(-Math.min(12, half), 0, Infinity) ?? closest(1, half, 40);
      if (!best || best.to === aipoint) return;
      if (detour) endDetour(false);
      kart.aipoint = best.to;
      kart.nextAiStop = undefined;
      kart.lastAItime = 0;
      aim = null;
    }

    /** How far the kart can still go through the grass at full speed. */
    function boostLeft() {
      if (kart.protect) return Infinity;
      const size = kart.size < 1 ? 0.6 : 1;
      const items = kart.roulette === 25 ? (BOOSTS[kart.arme] ?? 0) : 0;
      return (items * BOOST_LENGTH + (kart.champi || 0) * BOOST_SPEED) * size;
    }

    /** About how many frames the kart needs for a way that starts where it is. */
    function timeFor(stops, boost) {
      let time = 0;
      let [x, y] = [kart.x, kart.y];
      for (const [toX, toY] of stops) {
        const steps = Math.ceil(Math.hypot(toX - x, toY - y) / 4);
        const step = Math.hypot(toX - x, toY - y) / (steps || 1);
        for (let i = 1; i <= steps; i++) {
          const inGrass = way.road.isGrass(x + ((toX - x) * i) / steps, y + ((toY - y) * i) / steps);
          if (inGrass) time += step / (boost > 0 ? BOOST_SPEED : GRASS_SPEED);
          else time += step / CPU_SPEED;
          boost -= step;
        }
        [x, y] = [toX, toY];
      }
      return time;
    }

    /**
     * A CPU that gets hit in a shortcut, or that is too small for it, has no boost left for the
     * grass. The game lets it crawl to the end. This sends it back to the road when that's faster.
     */
    function leaveShortcut() {
      const shortcut = kart.aishortcuts?.[kart.aipoint];
      if (!shortcut || kart.tourne || kart.cannon || kart.tombe || kart.z) return;
      const boost = boostLeft();
      if (boost === Infinity) return;
      const { count } = way.line;
      const [route, end] = shortcut;
      const onward = timeFor([...route.slice(kart.aishortcut), way.points[end]], boost);
      let best = null;
      const length = (end - kart.aipoint + count) % count;
      for (let i = 1; i <= length; i++) {
        const to = (kart.aipoint + i) % count;
        const from = way.points[(to + count - 1) % count];
        const rest = [];
        for (let j = i; j <= length; j++) rest.push(way.points[(kart.aipoint + j) % count]);
        for (const done of [0.1, 0.3, 0.5, 0.7, 0.9]) {
          const x = from[0] + (way.points[to][0] - from[0]) * done;
          const y = from[1] + (way.points[to][1] - from[1]) * done;
          if (way.road.isGrass(x, y) || !way.road.isOpen(kart.x, kart.y, x, y)) continue;
          const time = timeFor([[x, y], ...rest], 0);
          if (!best || time < best.time) best = { x, y, to, time };
        }
      }
      // A mushroom that is about to be used is worth more on the shortcut
      if (!best || best.time > onward) return;
      kart.aishortcut = undefined;
      kart.randShift = undefined;
      driveThrough(best.x, best.y, best.to, null);
    }

    /** A CPU that is already past its next point must not turn around for it. */
    function skipPassed() {
      const { count, parts } = way.line;
      const to = kart.aipoint;
      const part = parts[to];
      const next = (to + 1) % count;
      if (kart.aishortcuts?.[to] || way.points[to] === undefined) return;
      const [dx, dy] = [kart.x - part.x, kart.y - part.y];
      const done = dx * part.dx + dy * part.dy;
      if (done < 4 || done > part.length || Math.abs(dx * part.dy - dy * part.dx) > 35) return;
      const heading = (kart.rotation * Math.PI) / 180;
      const [headX, headY] = [Math.sin(heading), Math.cos(heading)];
      const [aimX, aimY] = [way.points[to][0] - kart.x, way.points[to][1] - kart.y];
      if (aimX * headX + aimY * headY > 0) return;
      if (!way.road.isOpen(kart.x, kart.y, ...way.points[next])) return;
      kart.aipoint = next;
      kart.nextAiStop = undefined;
      kart.lastAItime = 0;
    }

    /** Slows a CPU down when it would run wide into the grass, like a player before a corner. */
    function slowForCorner() {
      const { count, parts } = way.line;
      if (kart.z || kart.champi || kart.protect || !(kart.speed > CORNER_SPEED)) return;
      let to = kart.aipoint;
      const isPartOfTrack = (i) => parts[(i + count - 1) % count].inGrass;
      if (isPartOfTrack(to) || way.road.isGrass(kart.x, kart.y)) return;
      let { x, y, rotation } = kart;
      const speed = Math.min(kart.speed, kart.maxspeed);
      for (let i = 0; i < LOOK_AHEAD; i++) {
        let [dx, dy] = [way.points[to][0] - x, way.points[to][1] - y];
        if (Math.hypot(dx, dy) < speed * 2) {
          to = (to + 1) % count;
          if (isPartOfTrack(to)) return;
          [dx, dy] = [way.points[to][0] - x, way.points[to][1] - y];
        }
        const turn = (((Math.atan2(dx, dy) * 180) / Math.PI - rotation) % 360 + 540) % 360 - 180;
        rotation += between(turn, -MOST_TURN, MOST_TURN);
        x += speed * Math.sin((rotation * Math.PI) / 180);
        y += speed * Math.cos((rotation * Math.PI) / 180);
        if (!way.road.isGrass(x, y)) continue;
        kart.speed = Math.max(CORNER_SPEED, kart.speed - 2);
        return;
      }
    }

    function drive() {
      if (!way || kart.aipoint == null || kart.aipoint >= way.line.count) return;
      ticks++;
      if (kart.aishortcut != null) leaveShortcut();
      else if (!detour && !kart.cannon && !kart.tourne && !kart.tombe && !kart.billball) {
        skipPassed();
        slowForCorner();
      }
      findWayBack();
      if (kart.cannon || kart.tourne) {
        if (detour) endDetour(false);
        return;
      }
      if (detour) return inDetour();
      const isNew = kart.aipoint !== last;
      if (kart.aishortcut != null || kart.billball || (!isNew && ticks % 4 !== 0)) return;
      if (isNew) {
        last = kart.aipoint;
        if (--laneLeft <= 0) {
          lane = Math.random() * 2 - 1;
          laneLeft = 2 + Math.floor(Math.random() * 3);
        }
        for (const ahead of [1, 2]) {
          const i = (last + ahead) % way.line.count;
          put(i, laneAt(i));
        }
      }
      if (kart.arme) avoidBoxes();
      else aimForBox();
    }

    /** Takes the side of the road with the fewest karts. */
    function steerBill() {
      if (!way || kart.aipoint == null || kart.aipoint >= way.line.count) return;
      let { x: fromX, y: fromY } = kart;
      const others = allKarts()
        .filter((other) => other !== kart && !other.loose)
        .map((other) => ({ other, distance: Math.hypot(other.x - kart.x, other.y - kart.y) }))
        .filter(({ distance }) => distance < 320)
        .map(({ other, distance }) => {
          const speed = other.speed || 0;
          const later = (speed * distance) / Math.max(4, BILL_SPEED - speed);
          const heading = (other.rotation * Math.PI) / 180;
          const weight = 1 + 60 / (distance + 20);
          return [
            { x: other.x, y: other.y, weight: weight * 0.3 },
            {
              x: other.x + Math.sin(heading) * later,
              y: other.y + Math.cos(heading) * later,
              weight,
            },
          ];
        })
        .flat();
      for (const ahead of [0, 1]) {
        const i = (kart.aipoint + ahead) % way.line.count;
        const [low, high] = way.line.limits[i];
        let best = null;
        for (let offset = low; offset <= high; offset += LANE_STEP) {
          const [x, y] = way.line.at(i, offset);
          const [dx, dy] = [x - fromX, y - fromY];
          const length = Math.hypot(dx, dy) || 1;
          let cost = Math.abs(offset - way.offsets[i]) * 0.05;
          for (const other of others) {
            const [otherX, otherY] = [other.x - fromX, other.y - fromY];
            const done = (otherX * dx + otherY * dy) / length;
            if (done < -5 || done > length + 20) continue;
            const gap = Math.abs(otherX * dy - otherY * dx) / length;
            if (gap < 15) cost += (15 - gap) * other.weight;
          }
          if (!best || cost < best.cost) best = { cost, offset };
        }
        put(i, best.offset);
        [fromX, fromY] = way.points[i];
      }
    }

    /** Without its own way, the kart follows the game's line. */
    const safely = (action) => {
      try {
        action();
      } catch {
        way = detour = null;
      }
    };

    let billLeft = 0;
    Object.defineProperties(kart, {
      aipoints: {
        enumerable: true,
        configurable: true,
        get() {
          // The Bill of a human asks for its line in every frame
          if (isBill && kart.billball && kart.billball !== billLeft) {
            billLeft = kart.billball;
            safely(steerBill);
          }
          return way ? way.points : points;
        },
        set: (value) => safely(() => follow(value)),
      },
      // The game moves each CPU a bit to the side at random. Their own lanes do that already,
      // except where the road is too narrow for them.
      randShift: {
        enumerable: true,
        configurable: true,
        get: () => {
          if (!way || !shift) return shift;
          const [low, high] = way.line.limits[kart.aipoint] ?? [0, 0];
          return detour || high - low >= 10 ? shift * 0.3 : shift;
        },
        set: (value) => (shift = value),
      },
    });
    safely(() => follow(points));
    return () => safely(drive);
  }

  function giveSkill(kart) {
    const humans = window.aPlaces.length - named.length;
    // The game lists the humans, then the CPUs from last to first
    const skill = kart.cpu && named[named.length - 1 - (kart.id - humans)]?.skill;
    if (!skill || window.isOnline || !inNamedRace()) return;
    if (cpuKarts.has(kart.id)) cpuKarts.clear();
    const drive = giveLane(kart, false);
    const isFirst = cpuKarts.size === 0;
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
          // Once per frame
          if (value === kart.maxspeed0) {
            if (isFirst) frame++;
            drive();
          }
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

  /** The game keeps its karts and tracks to itself, but it sets some properties when a race starts. */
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
  // The game sets this on a track each time it loads it
  onKart("checkpointCoords", (track) => {
    roads.delete(track);
    tracks.push(track);
    if (tracks.length > 8) tracks.shift();
  });
  onKart("initialPlace", (kart) => {
    if (window.isOnline || !inNamedRace()) return;
    if (!kart.cpu) giveLane(kart, true, () => [...cpuKarts.values()]);
    if (!teams) return;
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
  /** The name of a track as it's shown. The game keeps it as HTML. */
  function shownName(html) {
    const decoder = document.createElement("textarea");
    decoder.innerHTML = html.replace(/<[^>]*>/g, "");
    return decoder.value.trim();
  }
  const plain = (name) => shownName(name).replace(/[^a-z0-9]/gi, "").toLowerCase();

  /** Place of a track in the game, from 0. Custom cups are searched by name. */
  function trackPlace({ name, number }) {
    if (number !== null && window.page === "MK") return number;
    const names = window.lCircuits.slice(0, window.NBCIRCUITS).map(plain);
    return names.indexOf(plain(name.replace(/^(SNES|GBA|DS) /, "")));
  }

  // Before each race, the player's pick on the track screen is a vote. The CPUs vote too, and one
  // of the votes is drawn, like in Lounge. Only alone: online, the game has its own vote.
  const TRACKS_KEY = "vsmk-tracks";
  const FAVORITES = 5;
  const FAVORITE_CHANCE = 0.5;
  let voted = null;
  let voting = false;
  let refused = "";
  try {
    voted = JSON.parse(localStorage.getItem(TRACKS_KEY));
  } catch {
    // Private browsing: the tracks only last as long as this page
  }

  /** The names of the tracks already drawn in an event, by race. */
  const votedTracks = (event) => (voted?.event === event ? voted.names : []);

  function saveTrack(event, race, name) {
    const names = votedTracks(event).slice(0, race);
    // The races before may have been played in another browser
    while (names.length < race) names.push(null);
    voted = { event, names: [...names, name] };
    try {
      localStorage.setItem(TRACKS_KEY, JSON.stringify(voted));
    } catch {
      // Same as above
    }
  }

  const votes = () => Boolean(guide?.pool) && !window.isOnline;
  /** The race about to start. The game's own count starts again when a race is restarted. */
  const currentRace = () =>
    (playing && !window.isOnline ? playing.races.length : window.iRaceCount) + guide.shift;
  const cupTiles = () =>
    [...document.querySelectorAll("img.pixelated")].filter(
      (image) => image.onclick && /^\d+$/.test(image.alt)
    );
  const trackTiles = () =>
    [...document.querySelectorAll("div")].filter((map) => map.onclick && map.ref);

  /** The tracks of this page, with their place in the game. Weight 0: banned. */
  function pageTracks() {
    const listed = new Map();
    for (const track of guide.pool) {
      const place = trackPlace(track);
      if (place >= 0 && !listed.has(place)) listed.set(place, { ...track, place });
    }
    return window.lCircuits.slice(0, window.NBCIRCUITS).map(
      (name, place) => listed.get(place) ?? { name: shownName(name), weight: 1, place }
    );
  }

  /** The tracks that can still be voted for in this event. */
  function openTracks() {
    const played = votedTracks(playing?.event).slice(0, guide.first + currentRace());
    const allowed = pageTracks().filter((track) => track.weight > 0);
    const left = allowed.filter((track) => !played.includes(track.name));
    // A small custom cup can run out of tracks
    return left.length > 0 ? left : allowed;
  }

  function randomTrack(tracks) {
    let roll = Math.random() * tracks.reduce((sum, { weight }) => sum + weight, 0);
    return tracks.find(({ weight }) => (roll -= weight) < 0) ?? tracks[tracks.length - 1];
  }

  /** The same number for the same text every time, so a CPU keeps its favorite tracks. */
  function textNumber(text) {
    let hash = 2166136261;
    for (const char of text) hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
    hash = Math.imul(hash ^ (hash >>> 15), 2246822507);
    return (hash ^ (hash >>> 13)) >>> 0;
  }

  function cpuVote(cpu, tracks) {
    const favorites = pageTracks()
      .filter((track) => track.weight > 0)
      .map((track) => [textNumber(`${cpu}/${track.name}`), track.place])
      .sort((a, b) => a[0] - b[0])
      .slice(0, FAVORITES)
      .map(([, place]) => place);
    const left = tracks.filter((track) => favorites.includes(track.place));
    return randomTrack(left.length > 0 && Math.random() < FAVORITE_CHANCE ? left : tracks);
  }

  // How long the votes can be read before the draw, and the drawn track after it
  const READ_VOTES = 6000;
  const READ_DRAWN = 3000;

  /** Shows the votes, then stops on the one that was drawn. A click skips to the next part. */
  async function showVotes(ballots, drawn) {
    let skipped = false;
    const cards = ballots.map(({ voter, track, mine }) => {
      const card = document.createElement("div");
      card.className = mine ? "vote mine" : "vote";
      if (window.page === "MK") {
        const image = document.createElement("img");
        image.src = `images/selectors/select_map${track.place + 1}.png`;
        image.alt = "";
        card.append(image);
      }
      for (const [name, text] of [["track", track.name], ["voter", voter]]) {
        const line = document.createElement("div");
        line.className = name;
        line.textContent = text;
        card.append(line);
      }
      return card;
    });
    $("votes").replaceChildren(...cards);
    $("result").textContent = "Everyone has voted";
    // The second click of a double click on the track must not skip anything
    const shownAt = Date.now();
    $("vote").onclick = () => (skipped = Date.now() - shownAt > 600);
    $("vote").hidden = host.hidden = false;
    const pause = async (ms) => {
      for (let left = ms; left > 0 && !skipped; left -= 50) await wait(Math.min(left, 50));
    };
    await pause(READ_VOTES);
    skipped = false;
    $("result").textContent = "Drawing a track...";
    let last = -1;
    for (let step = 0; step < 14 && !skipped; step++) {
      let next = Math.floor(Math.random() * (cards.length - 1));
      if (next >= last && last >= 0) next++;
      cards[last]?.classList.remove("on");
      cards[next].classList.add("on");
      last = next;
      await pause(60 + step * step * 1.5);
    }
    cards[last]?.classList.remove("on");
    cards[drawn].classList.add("drawn");
    $("result").textContent = ballots[drawn].track.name;
    skipped = false;
    await pause(READ_DRAWN);
    $("vote").hidden = true;
  }

  // What the game does itself when a track is clicked
  const starters = new WeakMap();

  /** Counts the player's vote, null for a random one, then starts the track that is drawn. */
  async function castVote(place) {
    if (voting) return;
    const tracks = openTracks();
    const own = place === null ? randomTrack(tracks) : tracks.find((track) => track.place === place);
    if (!own) {
      const track = pageTracks()[place];
      refused = `${track.name} ${track.weight > 0 ? "was already played" : "is banned"}. Vote for another track.`;
      showTrack();
      return;
    }
    refused = "";
    voting = true;
    try {
      const { event, players } = playing;
      const tagged = (name, team) => (teams ? `${teams.tags[team]} ${name}` : name);
      const ballots = [
        { voter: tagged(players[0] ?? "You", teams?.humans[0]), track: own, mine: true },
        ...named.map((pick, i) => ({
          voter: tagged(pick.name, teams?.picks[i]),
          track: cpuVote(pick.name, tracks),
        })),
      ];
      const drawn = Math.floor(Math.random() * ballots.length);
      const { track } = ballots[drawn];
      await showVotes(ballots, drawn);
      if (trackTiles().length === 0) cupTiles()[0].onclick();
      const [tile] = trackTiles();
      saveTrack(event, guide.first + currentRace(), track.name);
      // The game starts whichever track the clicked picture stands for
      tile.map = `map${track.place + 1}`;
      (starters.get(tile) ?? tile.onclick).call(tile);
    } finally {
      $("vote").hidden = true;
      voting = false;
    }
  }

  /** Makes a click on a track, or on the game's "Random" button, a vote. */
  function holdTracks() {
    if (!votes() || !playing || running) return;
    const maps = trackTiles();
    for (const map of maps) {
      if (starters.has(map)) continue;
      const start = map.onclick;
      starters.set(map, start);
      map.onclick = () => (votes() && playing ? castVote(map.ref - 1) : start.call(map));
    }
    if (maps.length === 0 && cupTiles().length === 0) return;
    for (const button of document.querySelectorAll('input[type="button"]')) {
      if (!/^(Random|Al\u00E9atoire)$/.test(button.value) || !button.onclick) continue;
      if (starters.has(button)) continue;
      const start = button.onclick;
      starters.set(button, start);
      button.onclick = () => (votes() && playing ? castVote(null) : start.call(button));
    }
  }
  // Right when the screen appears: a double click on a cup also clicks a track
  new MutationObserver(holdTracks).observe(document.body, { childList: true, subtree: true });
  // The game also reads the keyboard on this screen
  for (const type of ["keydown", "keyup"]) {
    window.addEventListener(type, (event) => voting && event.stopImmediatePropagation(), true);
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
    const cups = cupTiles();
    const maps = trackTiles();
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
    if (guide.screen !== now) refused = "";
    guide.screen = now;
    applyTeams();

    const race = currentRace();
    $("before").hidden = $("after").hidden = votes();
    if (votes() && race < guide.tracks.length) {
      holdTracks();
      const open = openTracks();
      for (const map of maps) {
        map.style.opacity = open.some((track) => track.place === map.ref - 1) ? "" : "0.35";
      }
      $("next").textContent = `Race ${guide.first + race + 1}: vote for a track`;
      $("hint").textContent =
        refused || `The ${named.length} CPUs vote too, then one of the votes is drawn.`;
      return;
    }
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
      const { label, tracks, pool, event, gp, players } = lineup;
      // Alone, all the races are played in a row. Online, one GP at a time.
      const raceCount = Math.max(GP_RACES, tracks.length);
      if (gp !== null) playing = { label, event, gp, players, raceCount, races: [] };
      const first = window.isOnline ? 0 : (gp ?? 0) * GP_RACES;
      if (tracks.length > 0) guide = { label, tracks, pool, first, shift: 0, screen: null };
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
