// Only the pre-match roster popup. No input simulation or queue events.
var DLRPToggleMenu = (function () {
    "use strict";
    const defaults = /*DLRP_DEFAULTS*/null;
    const heroes = {
        1: ["hero_inferno", "Infernus"],
        2: ["hero_gigawatt", "Seven"],
        3: ["hero_hornet", "Vindicta"],
        4: ["hero_ghost", "Lady Geist"],
        6: ["hero_atlas", "Abrams"],
        7: ["hero_wraith", "Wraith"],
        8: ["hero_forge", "McGinnis"],
        10: ["hero_chrono", "Paradox"],
        11: ["hero_dynamo", "Dynamo"],
        12: ["hero_kelvin", "Kelvin"],
        13: ["hero_haze", "Haze"],
        14: ["hero_astro", "Holliday"],
        15: ["hero_bebop", "Bebop"],
        16: ["hero_nano", "Calico"],
        17: ["hero_orion", "Grey Talon"],
        18: ["hero_krill", "Mo & Krill"],
        19: ["hero_shiv", "Shiv"],
        20: ["hero_tengu", "Ivy"],
        25: ["hero_warden", "Warden"],
        27: ["hero_yamato", "Yamato"],
        31: ["hero_lash", "Lash"],
        35: ["hero_viscous", "Viscous"],
        50: ["hero_synth", "Pocket"],
        52: ["hero_mirage", "Mirage"],
        58: ["hero_viper", "Vyper"],
        60: ["hero_magician", "Sinclair"],
        63: ["hero_vampirebat", "Mina"],
        64: ["hero_drifter", "Drifter"],
        65: ["hero_priest", "Venator"],
        66: ["hero_frank", "Victor"],
        67: ["hero_bookworm", "Paige"],
        69: ["hero_doorman", "The Doorman"],
        72: ["hero_punkgoat", "Billy"],
        76: ["hero_necro", "Graves"],
        77: ["hero_fencer", "Apollo"],
        78: ["hero_deadpack", "Deadman Danny"],
        79: ["hero_familiar", "Rem"],
        80: ["hero_werewolf", "Silver"],
        81: ["hero_unicorn", "Celeste"],
        84: ["hero_ratking", "Rat King"],
        85: ["hero_chessmaster", "Solomon"],
        86: ["hero_artist", "Violet"],
        87: ["hero_nurse", "Nurse Harrow"],
        88: ["hero_baba", "Baba"],
    };
    const modes = {
        std: ["Обычный", "citadel_hero_roster", "Matchmaking", "Party_Matchmaking"],
        rank: ["Рейтинг", "citadel_ranked_hero_roster", "RankedMatchmaking", "Party_RankedMatchmaking"],
        brawl: ["Уличная драка", "citadel_brawl_hero_roster", "StreetBrawl"]
    };
    const key = "dlrp_slots_v1";
    const popup = $.GetContextPanel();
    const get = id => popup.FindChildTraverse(id);
    const normalize = s => String(s || "").toLowerCase().replace(/&amp;/g, "&").replace(/[\s.\-']/g, "");
    function local(token) {
        try {
            const value = $.Localize("#" + token);
            return value && value.indexOf("#") !== 0 ? value : "";
        } catch (_) { return ""; }
    }
    const display = id => local(heroes[id][0]) || heroes[id][1];

    function detectMode() {
        const label = get("HeroRowContainer").FindChildrenWithClassTraverse("ModeTitle")[0];
        const text = normalize(label && label.text);
        if (!text) return "";
        const english = { std: ["deadlock", "playdeadlock"], rank: ["ranked", "playranked"], brawl: ["streetbrawl"] };
        return Object.keys(modes).find(m => english[m].includes(text) || modes[m].slice(2).some(token =>
            normalize(local("Citadel_RosterMode_" + token)) === text)) || "";
    }

    // ID comes from a known localization key, never from card order.
    function scan() {
        const grid = get("RosterHeroes");
        // The badge inside each hero also carries the HeroCard class.
        const cards = grid.FindChildrenWithClassTraverse("HeroCard").filter(c => c.paneltype !== "CitadelHeroBadgeIcon");
        if (!cards.length) throw Error("Нет карточек. Дождись загрузки и повтори.");
        const names = Object.create(null);
        for (const id of Object.keys(heroes)) {
            const [token, name] = heroes[id];
            for (const alias of [name, token, "#" + token, local(token), local(token + ":n")]) {
                if (alias) names[normalize(alias)] = id;
            }
        }
        const byId = Object.create(null);
        const groups = [[], [], []];
        let random = false;
        for (let p = grid; p; p = p.GetParent()) {
            if (p.BHasClass("RandomActive")) random = true;
            if (p === popup) break;
        }
        for (const card of cards) {
            const label = card.FindChildTraverse("HeroName");
            const id = names[normalize(label && label.text)];
            const selected = card.BHasClass("inRoster");
            const high = card.BHasClass("isHighPriority");
            const preferred = card.BHasClass("isPriority");
            if (card.BHasClass("isPriorityToken")) throw Error("Сначала сними жетон приоритета. Наборы его не меняют.");
            if (!id) {
                if (selected || high || preferred) throw Error("Не удалось распознать героя: " + (label && label.text || card.id));
                continue;
            }
            if (byId[id]) throw Error("Повтор карточки: " + display(id));
            byId[id] = card;
            if (selected || high || preferred) groups[high ? 2 : preferred ? 1 : 0].push(id);
        }
        if (!Object.keys(byId).length) throw Error("Нет распознанных имён HeroName. Карточек: " + cards.length);
        const banned = Object.keys(byId).filter(id => byId[id].BHasClass("isBanned"));
        return { byId, groups, random, banned };
    }

    function checkAvailable(card, id) {
        if (!card) throw Error("Нет карточки: " + display(id));
        if (card.enabled === false || ["isBanned", "rankedLocked", "disabled", "prereleaseOnly", "isAssigned"].some(c => card.BHasClass(c)))
            throw Error("Исключён или недоступен: " + display(id));
    }

    // Headers, mode names and any text entered by the player never enter a command.
    function validate(groups, cards) {
        const seen = Object.create(null);
        for (const ids of groups) {
            for (const id of ids) {
                if (!/^[1-9][0-9]*$/.test(id) || !heroes[id] || seen[id]) throw Error("Проверь ID в наборе: " + id);
                seen[id] = true;
                checkAvailable(cards[id], id);
            }
        }
        if (Object.keys(seen).length < 3) throw Error("Нужно хотя бы три героя.");
    }
    function commands(mode, groups) {
        const base = modes[mode][1];
        return [base + "_random 0"].concat(["", "_preferred", "_high_priority"].map(
            (suffix, n) => base + suffix + ' "' + groups[n].join(",") + '"'));
    }

    let mode, index, slots, host, pending, initialized = false;
    const current = () => slots[mode][index];
    const split = slot => slot.slice(1).map(s => s ? s.split(",") : []);
    function status(text) {
        get("RPStatus").text = text;
        $.Msg("[DLRP] " + text);
    }
    function safe(fn) {
        return function () {
            if (pending) return;
            try { fn(); } catch (e) { status(e.message || String(e)); }
        };
    }
    function selectMode(m) {
        mode = m;
        const last = Number(host.GetAttributeString(key + "_" + m, "0"));
        index = Number.isInteger(last) && last >= 0 && last < 6 ? last : 0;
    }
    function render() {
        for (const m of Object.keys(modes)) get("RPMode_" + m).SetHasClass("Active", m === mode);
        for (let i = 0; i < 6; i++) {
            get("RPSlot" + i).SetHasClass("Active", index === i);
            get("RPSlotName" + i).text = mode ? slots[mode][i][0] : String(i + 1);
        }
        get("RPName").text = mode ? current()[0] : "";
        const groups = mode ? split(current()) : [[], [], []];
        ["Normal", "Preferred", "High"].forEach((tag, n) => {
            get("RP" + tag).text = ["Обычный", "Повышенный", "Максимальный"][n] + "   ·   " +
                (groups[n].map(id => heroes[id] ? display(id) : "ID " + id).join(", ") || "—");
        });
        status(!mode ? "Выбери режим, открытый в игре. Вкладки меняют только наборы." :
            "Режим «" + modes[mode][0] + "». Для проверки одной карточки нажми «Один шаг». Сверни панель для остановки.");
    }
    function button(container, id, labelID, text, click) {
        const panel = $.CreatePanel("Panel", get(container), id);
        panel.AddClass("RPButton");
        const label = $.CreatePanel("Label", panel, labelID);
        label.text = text;
        label.hittest = false;
        panel.SetPanelEvent("onactivate", safe(click));
    }
    function requireMode() {
        if (!mode) throw Error("Сначала выбери режим в верхнем ряду.");
        const actual = detectMode();
        if (actual && actual !== mode) throw Error("В игре открыт другой режим: " + modes[actual][0]);
        if (popup.BHasClass("SelectingSingleHero")) throw Error("Открой выбор набора до матча.");
    }
    function save() {
        requireMode();
        const name = get("RPName").text.trim();
        if (!/^[a-zA-Zа-яА-ЯёЁ0-9 ._+&-]{1,20}$/.test(name)) throw Error("Название: до 20 букв, цифр или знаков . _ + & -");
        const state = scan();
        if (state.random) throw Error("Сначала отключи случайный выбор.");
        validate(state.groups, state.byId);
        slots[mode][index] = [name].concat(state.groups.map(g => g.join(",")));
        const data = JSON.stringify(slots);
        host.SetAttributeString(key, data);
        render();
        status(host.GetAttributeString(key, "") === data ?
            "«" + name + "» сохранён до перезагрузки интерфейса. Для переноса скопируй JSON." :
            "Слот доступен только в этом окне. Скопируй JSON.");
    }
    function compare() {
        requireMode();
        const state = scan(), target = split(current());
        validate(target, state.byId);
        const match = !state.random && target.every((g, i) => g.slice().sort().join() === state.groups[i].slice().sort().join());
        status(match ? "Карточки и приоритеты совпадают с набором." :
            "Есть отличия. На экране (обычный / повышенный / максимальный): " +
            state.groups.map(g => g.map(display).join(", ") || "—").join(" / ") + (state.random ? " · случайный выбор" : ""));
    }

    // Choose only one transition from the observed state. Keep the existing
    // roster until all requested heroes are present with the right priorities.
    const tier = (groups, id) => groups.findIndex(g => g.includes(id)) + 1;
    function difference(groups, target) {
        const wanted = target.flat();
        return wanted.find(id => !tier(groups, id)) ||
            wanted.find(id => tier(groups, id) !== tier(target, id)) ||
            groups.flat().find(id => !wanted.includes(id));
    }

    function liveState(job) {
        requireMode();
        if (popup.visible === false || popup.BHasClass("Hidden") || !get("DLRP").BHasClass("Open"))
            throw Error("Окно выбора закрыто.");
        if (!detectMode()) throw Error("Режим не распознан. Изменение карточек отключено.");
        const state = scan();
        if (state.random) throw Error("Сначала отключи случайный выбор.");
        validate(job.target, state.byId);
        for (const id of state.groups.flat()) checkAvailable(state.byId[id], id);
        return state;
    }

    function stop(text) {
        pending = null;
        status(text);
    }

    function step(job, state) {
        const id = difference(state.groups, job.target);
        if (!id) return stop("Карточки и приоритеты совпадают с набором. Проверь выбор в игре.");
        const from = tier(state.groups, id), to = tier(job.target, id);
        const event = from && to ? "HeroCardContextMenu" : "HeroCardActivated";
        const mark = id + "/" + from;
        if (job.visited[mark]) throw Error("Повтор состояния " + display(id) + ". Проверь приоритет вручную.");
        job.visited[mark] = true;
        status(display(id) + " · " + event + " · " + from + " → " + to);

        // The native panel owns the state. Never set its CSS classes ourselves.
        // Never repeat an unacknowledged event, even when DispatchEvent returns undefined.
        $.DispatchEvent(event, state.byId[id]);
        let checks = 0;
        function verify() {
            if (pending !== job) return;
            if (!popup.IsValid()) { pending = null; return; }
            try {
                const next = liveState(job);
                const after = tier(next.groups, id);
                const other = g => g.map(ids => ids.filter(x => x !== id).sort().join(",")).join("/");
                if (other(next.groups) !== other(state.groups) || next.banned.join() !== state.banned.join())
                    throw Error("Изменились другие карточки или исключения. Проверь выбор вручную.");
                if (after === from) {
                    if (++checks < 5) return $.Schedule(0.12, verify);
                    throw Error(display(id) + " без изменений после " + event + ". Проверь F7.");
                }
                if ((to === 0 && after !== 0) || (to !== 0 && after === 0))
                    throw Error(display(id) + ": неожиданный результат. Проверь карточку.");
                if (job.single) return stop("Один шаг: " + display(id) + " · " + from + " → " + after + ". Сверь карточку.");
                step(job, next);
            } catch (e) { stop("Остановлено. " + (e.message || String(e))); }
        }
        $.Schedule(0.12, verify);
    }

    function apply(single) {
        requireMode();
        const job = { single, target: split(current()), visited: Object.create(null) };
        const state = liveState(job);
        if (typeof $.Schedule !== "function" || typeof $.DispatchEvent !== "function")
            throw Error("События Panorama или отложенная проверка недоступны.");
        pending = job;
        try { step(job, state); }
        catch (e) { stop("Остановлено. " + (e.message || String(e))); }
    }
    function presetCommands() {
        requireMode();
        const target = split(current());
        validate(target, scan().byId);
        return commands(mode, target);
    }
    function copy(text) {
        $.Msg("[DLRP] " + text);
        $.DispatchEvent("CopyStringToClipboard", text);
        status("Проверь буфер обмена. Копия также выведена в консоль F7.");
    }
    function init() {
        host = popup;
        while (host.GetParent()) host = host.GetParent();
        const previous = host.GetAttributeString(key, "");
        slots = previous ? JSON.parse(previous) : JSON.parse(JSON.stringify(defaults));
        for (const m of Object.keys(modes)) {
            button("RPModes", "RPMode_" + m, "", modes[m][0], () => { selectMode(m); render(); });
        }
        for (let i = 0; i < 6; i++) {
            button("RPSlots", "RPSlot" + i, "RPSlotName" + i, "", () => {
                if (!mode) throw Error("Сначала выбери режим в верхнем ряду.");
                index = i;
                host.SetAttributeString(key + "_" + mode, String(i));
                render();
            });
        }
        const bind = (id, fn) => get(id).SetPanelEvent("onactivate", safe(fn));
        bind("RPSave", save);
        bind("RPCompare", compare);
        bind("RPStep", () => apply(true));
        bind("RPApply", () => apply(false));
        bind("RPCommands", () => copy(presetCommands().join("; ")));
        bind("RPExport", () => copy(JSON.stringify(slots)));
        bind("RPCheck", () => {
            if (!mode) throw Error("Выбери режим для проверки.");
            for (const suffix of ["", "_preferred", "_high_priority", "_random", "_banned"])
                $.DispatchEvent("CitadelConCommand", modes[mode][1] + suffix);
            status("Значения «" + modes[mode][0] + "» запрошены в консоли F7.");
        });
        get("RPStorage").text = "Слоты хранятся в интерфейсе. Чтобы оставить их после перезапуска, сохрани JSON в presets.json и пересобери VPK.";
        initialized = true;
    }
    return function () {
        const panel = get("DLRP");
        if (panel.BHasClass("Open")) {
            pending = null;
            panel.RemoveClass("Open");
            return;
        }
        panel.AddClass("Open");
        safe(() => {
            if (!initialized) init();
            const actual = detectMode();
            if (!actual) mode = "";
            if (actual && actual !== mode) selectMode(actual);
            if (index === undefined) index = 0;
            render();
        })();
    };
})();
