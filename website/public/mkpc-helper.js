// Picks the CPUs of a VSMK lineup in Mario Kart PC. Loaded by the bookmark from the Lounge's
// Lineup page, and only does something when "Pick the CPUs" is clicked.
(() => {
  if (window.vsmkPicker) {
    window.vsmkPicker.show();
    return;
  }

  const HASH = "#vsmk=";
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
      return { label: String(data.label ?? ""), humans: Number(data.humans) || 0, picks };
    } catch {
      return null;
    }
  }

  function load(code) {
    const next = read(code);
    if (!next) return false;
    lineup = next;
    const missing = next.picks.filter((pick) => !pick.id).length;
    say(
      `${next.label}: ${next.picks.length} CPUs ready.` +
        (missing ? `\n${missing} without a saved skin: you'll pick those yourself.` : "")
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
  const gameXhr = window.xhr;
  window.xhr = (page, data, done, ...rest) => {
    if (page !== "selectPerso.php" && page !== "myPersos.php") {
      return gameXhr(page, data, done, ...rest);
    }
    sending++;
    const answered = (response) => {
      if (page === "myPersos.php") {
        try {
          latestSkin = JSON.parse(response)[0]?.sprites ?? "";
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

  /** Lets the game pick a saved skin. It isn't found if it no longer exists on MKPC. */
  async function pickSkin(id, cpu, last) {
    const start = Date.now();
    const pause = async (ms) => {
      await wait(ms);
      if (!running) throw new Error("Stopped.");
      if (Date.now() - start > 15000) {
        throw new Error("MKPC is not answering. Go back to the menu and try again.");
      }
    };
    while (sending > 0) await pause(20);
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
    const { picks, humans } = lineup;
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

    while (now) {
      const { cpu } = now;
      const pick = picks[cpu - 1];
      const last = cpu === picks.length;
      if (pick.id) {
        say(`${cpu}/${picks.length}: ${pick.name}`);
        const result = await pickSkin(pick.id, cpu, last);
        now = result.now;
        // The game took the previous skin again, so go back and leave this one to the player
        if (!result.found) {
          pick.id = null;
          if (last && !now) {
            throw new Error(
              `${pick.name}'s skin no longer exists on MKPC. Go back to the VS menu and click "Pick the CPUs" again: you'll pick that one yourself.`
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
        say(`${cpu}/${picks.length}: pick ${pick.name} yourself, I'll do the rest.`);
        now = await pickedByHand(cpu, last);
      }
      if (!now && !last) throw new Error("Stopped before the last CPU.");
    }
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
      await pickAll();
      say(`Done! ${lineup.picks.length} CPUs picked.`);
      setTimeout(() => !running && (host.hidden = true), 2500);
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
