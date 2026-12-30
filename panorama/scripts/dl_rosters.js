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
        std: ["Обычный", "Matchmaking", "Party_Matchmaking"],
        rank: ["Рейтинг", "RankedMatchmaking", "Party_RankedMatchmaking"],
        brawl: ["Уличная драка", "StreetBrawl"]
    };
    let key = "dlrp_slots_v1";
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
        return Object.keys(modes).find(m => english[m].includes(text) || modes[m].slice(1).some(token =>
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

    function available(card) {
        return card && card.enabled !== false && !["isBanned", "rankedLocked", "disabled", "prereleaseOnly", "isAssigned"].some(c => card.BHasClass(c));
    }
    function checkAvailable(card, id) {
        if (!card) throw Error("Нет карточки: " + display(id));
        if (!available(card))
            throw Error("Исключён или недоступен: " + display(id));
    }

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
    const pageSize = 4;
    let mode, index, slots, host, pending, initialized = false, confirming = false;
    const entries = () => mode ? slots[mode] : [];
    const current = () => entries()[index];
    const split = slot => slot.slice(1).map(s => s ? s.split(",") : []);
    const stats = () => mode && slots.stats && slots.stats[mode] || {};
    const pageStart = () => Math.floor(index / pageSize) * pageSize;
    function status(text) {
        get("RPStatus").text = text;
        $.Msg("[DLRP] " + text);
    }
    function confirmDelete(value) {
        confirming = value;
        get("RPDelete").SetHasClass("Confirm", value);
        get("RPDeleteText").text = value ? "Точно удалить?" : "Удалить";
    }
    function safe(fn) {
        return function () {
            if (pending) return;
            if (opening && fn !== openPanel) return status("Дождись чтения сохранённых наборов.");
            if (fn !== remove) confirmDelete(false);
            try { fn(); } catch (e) { status(e.message || String(e)); }
        };
    }
    function selectMode(m) {
        mode = m;
        const last = Number(host.GetAttributeString(key + "_" + m, "0"));
        index = Number.isInteger(last) && last >= 0 && last < entries().length ? last : 0;
    }
    function select(i) {
        if (!entries()[i]) return;
        index = i;
        host.SetAttributeString(key + "_" + mode, String(i));
        render();
    }
    function summaryName(id) {
        if (!heroes[id]) return "ID " + id;
        const row = stats()[id];
        if (!row || !get("RPStatsBody").BHasClass("Expanded")) return display(id);
        const [wins, games] = row;
        return display(id) + " (" + wins + "/" + games + ", " + (100 * wins / games).toFixed(1) + "%)";
    }
    function showGroups(groups) {
        ["Normal", "Preferred", "High"].forEach((tag, n) => {
            get("RP" + tag).text = ["Обычный", "Повышенный", "Максимальный"][n] + "   ·   " +
                (groups[n].map(summaryName).join(", ") || "—");
        });
    }
    function render() {
        const list = entries(), start = pageStart();
        for (const m of Object.keys(modes)) get("RPMode_" + m).SetHasClass("Active", m === mode);
        for (let i = 0; i < pageSize; i++) {
            const item = list[start + i], btn = get("RPSlot" + i);
            btn.visible = !!item;
            btn.SetHasClass("Active", !!item && index === start + i);
            get("RPSlotName" + i).text = item ? item[0] : "";
        }
        get("RPPage").text = list.length ? (index + 1) + " из " + list.length : "";
        get("RPPrev").enabled = start > 0;
        get("RPNext").enabled = start + pageSize < list.length;
        get("RPAdd").enabled = !!mode;
        for (const id of ["RPDelete", "RPName", "RPSave", "RPRename"]) get(id).enabled = !!current();
        get("RPName").text = current() ? current()[0] : "";
        const groups = current() ? split(current()) : [[], [], []];
        const ready = groups.flat().length >= 3;
        get("RPApply").enabled = ready && mode === detectMode();
        showGroups(groups);
        showData();
        showBuilder();
        if (!mode || mode !== detectMode()) status("Для применения открой в игре соответствующий режим.");
        else if (!current()) status("Нажми «+ Набор», чтобы добавить первый набор.");
        else if (!ready) status("Введи название и нажми «Сохранить текущий», чтобы записать выбранных в игре героев.");
        else status("Показан набор «" + current()[0] + "». Для смены героев нажми «Применить».");
    }
    // Keep the export format independent of the private, per-installation metadata.
    let scope, online, opening = false, writing = false, loadingStats = false;
    let revision = null, dirty = false, info = {account:0,times:{},rules:{}};
    const storageStatus = text => { get("RPStorage").text = text; };
    const recipes = () => info.rules[mode] || (info.rules[mode] = []);
    function showData() {
        const updated = info.times[mode];
        const stamp = updated ? new Date(updated) : null;
        const pad = n => ("0" + n).slice(-2);
        const date = stamp ? pad(stamp.getDate()) + "." + pad(stamp.getMonth()+1) + " " +
            pad(stamp.getHours()) + ":" + pad(stamp.getMinutes()) : "";
        get("RPDataInfo").text = loadingStats ? "Загрузка данных из Deadlock API…" :
            (date ? "Обновлено " + date + " · " : "") + "При обновлении Deadlock API получит код друга и режим.";
        get("RPRefresh").enabled = !!mode && !!online && !opening && !loadingStats && !writing;
        get("RPAccount").enabled = !loadingStats && !opening;
        get("RPForget").enabled = !loadingStats && !opening && !!Object.keys(stats()).length;
        get("RPRebuild").visible = !!(current() && recipes()[index]);
    }
    function checkRows(rows) {
        if (!rows || typeof rows !== "object" || Array.isArray(rows)) throw Error("Неверный формат статистики.");
        const known = {};
        for (const id of Object.keys(rows)) {
            if (!Object.prototype.hasOwnProperty.call(heroes,id)) continue;
            if (!builder.valid(rows[id])) throw Error("Неверные показатели героя.");
            known[id] = rows[id];
        }
        return known;
    }
    function verifyRecord(record) {
        if (!record || record.v !== 1 || !record.slots || !record.info) return false;
        const data = record.slots, meta = record.info;
        if (typeof meta.rules !== "object" || !meta.rules || typeof meta.times !== "object" || !meta.times ||
            (data.stats !== undefined && (!data.stats || typeof data.stats !== "object" || Array.isArray(data.stats))) ||
            (meta.account !== 0 && DLRPOnline.accountID(meta.account) !== meta.account)) return false;
        for (const m of Object.keys(modes)) {
            if (!Array.isArray(data[m])) return false;
            for (const item of data[m]) {
                if (!Array.isArray(item) || item.length !== 4 || !item.every(v => typeof v === "string") ||
                    !/^[a-zA-Zа-яА-ЯёЁ0-9 ._+&-]{1,20}$/.test(item[0]) || !item[0].trim()) return false;
                const ids = split(item).flat();
                if (ids.length > 64 || new Set(ids).size !== ids.length ||
                    ids.some(id => !/^[1-9]\d{0,4}$/.test(id)) || (ids.length && ids.length < 3)) return false;
            }
            if (data.stats && data.stats[m]) data.stats[m] = checkRows(data.stats[m]);
            if (meta.times[m] && !Number.isSafeInteger(meta.times[m])) return false;
            if (meta.rules[m] && (!Array.isArray(meta.rules[m]) || meta.rules[m].some(r =>
                r && (!Number.isInteger(r.id) || !builder.rules[r.id] || !r.options || !Array.isArray(r.source))))) return false;
        }
        return true;
    }
    function rememberSession() {
        host.SetAttributeString(key,JSON.stringify(slots));
        host.SetAttributeString(key + "_info",JSON.stringify(info));
        host.SetAttributeString(key + "_dirty",dirty ? "1" : "0");
        host.SetAttributeString(key + "_revision",revision || "");
    }
    function storeChanges() {
        if (!dirty || opening || writing || loadingStats) return;
        if (!online || revision === null) return storageStatus("Только в этой сессии · хранилище недоступно");
        dirty = false;
        writing = true;
        storageStatus("Сохраняю на этом компьютере…");
        showData();
        online.write({v:1,slots,info},revision,(error,rev) => {
            writing = false;
            if (error) {
                dirty = true;
                revision = null;
                storageStatus(error === "conflict" ? "Сохранение изменилось в другом окне. Данные не перезаписаны." :
                    error === "size" ? "Превышен размер хранилища. Сохрани копию через экспорт." :
                    "Сохранение не подтверждено. Изменения остались в сессии.");
            } else {
                revision = rev;
                rememberSession();
                storageStatus("Сохранено на этом компьютере");
                storeChanges();
            }
            showData();
        });
    }
    function openStorage() {
        if (!online) return storageStatus("Только в этой сессии · встроенный браузер недоступен");
        const oldRev = host.GetAttributeString(key + "_revision","");
        opening = true;
        storageStatus("Читаю сохранённые наборы…");
        showData();
        online.open(scope,(error,saved) => {
            opening = false;
            try {
                if (error || !saved || typeof saved.rev !== "string") throw Error("Хранилище недоступно. Наборы только в сессии.");
                if (dirty && saved.rev !== oldRev) throw Error("Конфликт сохранений. Изменения остались в сессии.");
                if (saved.record && !dirty) {
                    if (!verifyRecord(saved.record)) throw Error("Не удалось прочитать наборы. Сохранение не изменено.");
                    slots = saved.record.slots;
                    info = saved.record.info;
                    get("RPAccount").text = String(info.account || (scope !== "device" ? scope : ""));
                    selectMode(mode);
                }
                revision = saved.rev;
                rememberSession();
                storageStatus("Автосохранение на этом компьютере");
                storeChanges();
            } catch (e) {
                revision = null;
                storageStatus(e.message);
            }
            render();
        });
    }
    function refresh() {
        requireMode();
        if (!online || writing || loadingStats) return;
        const account = DLRPOnline.accountID(get("RPAccount").text);
        if (!account) throw Error("Введи свой код друга из профиля Deadlock или SteamID64.");
        const requestedMode = mode;
        loadingStats = true;
        showData();
        online.refresh(account,requestedMode,(error,reply) => {
            loadingStats = false;
            showData();
            try {
                if (mode !== requestedMode) return status("Режим изменился. Ответ для другого режима пропущен.");
                if (error === "empty") throw Error("Не найдено матчей. Проверь код друга и режим.");
                if (error === "http") throw Error("Deadlock API вернул HTTP " + Number(reply.status) + ".");
                if (error || !reply || reply.account !== account || reply.mode !== requestedMode)
                    throw Error("Нет ответа для этого игрока. Проверь соединение и повтори.");
                const rows = checkRows(reply.rows);
                if (!Object.keys(rows).length) throw Error("Нет данных по известным героям.");
                if (info.account !== account && slots.stats) {
                    slots.stats = {};
                    info.times = {};
                }
                if (!slots.stats) slots.stats = {};
                slots.stats[mode] = rows;
                info.account = account;
                info.times[mode] = Date.now();
                get("RPAccount").text = String(account);
                dirty = true;
                rememberSession();
                showData();
                showGroups(current() ? split(current()) : [[],[],[]]);
                showBuilder();
                if (!pending) status("Статистика обновлена. Героев — " + Object.keys(rows).length + ". Состав не изменён.");
            } catch (e) {
                status("Статистика не изменена. " + e.message);
            } finally { storeChanges(); }
        });
    }
    function forget() {
        if (loadingStats || !slots.stats) return;
        delete slots.stats[mode];
        delete info.times[mode];
        if (!Object.keys(slots.stats).length) {
            delete slots.stats;
            info.account = 0;
            get("RPAccount").text = scope === "device" ? "" : scope;
        }
        persist("Статистика режима удалена. Наборы сохранены.");
    }
    function persist(message) {
        dirty = true;
        rememberSession();
        host.SetAttributeString(key + "_" + mode, String(index));
        render();
        status(message);
        storeChanges();
    }
    function append(name, ids, recipe = null) {
        if (!mode) throw Error("Выбери режим.");
        let title = name;
        const taken = new Set(entries().map(s => s[0]));
        for (let i = 2; taken.has(title); i++) title = name.slice(0, 19 - String(i).length) + " " + i;
        index = entries().push([title, ids.join(","), "", ""]) - 1;
        recipes()[index] = recipe;
        persist(ids.length ? "Создан набор «" + title + "». Для смены нажми «Применить»." :
            "Введи название и нажми «Сохранить текущий».");
    }
    function readName() {
        if (!current()) throw Error("Сначала добавь набор.");
        const name = get("RPName").text.trim();
        if (!/^[a-zA-Zа-яА-ЯёЁ0-9 ._+&-]{1,20}$/.test(name)) throw Error("Название: до 20 букв, цифр или знаков . _ + & -");
        return name;
    }
    function remove() {
        if (!current()) return;
        const name = current()[0];
        if (!confirming) {
            confirmDelete(true);
            status("Повтори нажатие, чтобы удалить «" + name + "». Состав в игре останется прежним.");
            return;
        }
        confirmDelete(false);
        entries().splice(index, 1);
        recipes().splice(index, 1);
        index = Math.max(0, Math.min(index, entries().length - 1));
        persist("Удалён набор «" + name + "».");
    }
    const builder = DLRPSelection;
    const fieldID = field => "RP" + field[0].toUpperCase() + field.slice(1);
    const choices = {role:builder.roles, level:builder.levels};
    const options = {}, ruleButtons = {};
    let category = 0, ruleID = 1;
    function showBuilder() {
        const rule = builder.rules[ruleID], rows = stats();
        get("RPRuleName").text = rule.label + "  ▾";
        get("RPStatsInfo").text = rule.inputs.includes("min") && !Object.keys(rows).length ?
            "Нажми «Обновить статистику». Без неё доступны «Герои», «Наборы» и часть случайных правил." :
            builder.hint(ruleID, rows, current() && current()[0]).replace("в Presets.html", "кнопкой выше");
        get("RPGenerate").enabled = !!mode && builder.hasData(ruleID, rows) &&
            (!rule.inputs.includes("source") || !!current());
        for (const field of Object.keys(builder.params)) {
            const id = fieldID(field);
            get(id + "Field").visible = rule.inputs.includes(field);
            get(id + "Label").text = builder.caption(ruleID, field);
        }
        for (const field of Object.keys(choices)) {
            get(fieldID(field)).visible = rule.inputs.includes(field);
            get(fieldID(field) + "Name").text = choices[field][options[field]] + "  ›";
        }
        builder.categories.forEach((group,i) => get("RPCat" + i).SetHasClass("Active", i === category));
        const active = builder.categories[category].ids;
        for (const id of Object.keys(builder.rules)) {
            const option = ruleButtons[id];
            option.visible = active.includes(Number(id));
            option.SetHasClass("Active", Number(id) === ruleID);
        }
    }
    function initBuilder(bind) {
        for (const field of Object.keys(builder.params)) get(fieldID(field)).text = String(builder.params[field][1]);
        for (const field of Object.keys(choices)) {
            const values = Object.keys(choices[field]);
            options[field] = values[0];
            bind(fieldID(field), () => {
                options[field] = values[(values.indexOf(options[field]) + 1) % values.length];
                showBuilder();
            });
        }
        const list = get("RPChoices");
        list.visible = false;
        builder.categories.forEach((group,i) => {
            button("RPCategories", "RPCat" + i, "", group.title, () => {
                if (category !== i) ruleID = group.ids[0];
                category = i;
                list.visible = true;
                showBuilder();
            });
            for (const id of group.ids) {
                ruleButtons[id] = button("RPChoices", "RPOption" + id, "", builder.rules[id].label, () => {
                    ruleID = id;
                    list.visible = false;
                    showBuilder();
                });
            }
        });
        bind("RPRule", () => { list.visible = !list.visible; });
        bind("RPGenerate", generate);
    }
    function generate() {
        requireMode();
        if (ruleID === 95) return append("Набор " + (entries().length + 1), []);
        for (const field of Object.keys(builder.params)) options[field] = get(fieldID(field)).text;
        const source = builder.rules[ruleID].inputs.includes("source") && current() ? split(current()).flat() : [];
        const recipe = {id:ruleID, options:{...options}, source};
        const result = calculate(recipe,false);
        append(result.name,result.ids,recipe);
    }
    function calculate(recipe,rebuilding) {
        const cards = scan().byId;
        const pool = Object.keys(cards).filter(id => available(cards[id]));
        const used = recipe.id === 93 ? entries().filter((_,i) => !rebuilding || i !== index).map(split).flat(2) : [];
        return builder.pick(recipe.id,recipe.options,pool,stats(),recipe.source,used);
    }
    function rebuild() {
        requireMode();
        const recipe = recipes()[index];
        if (!recipe || !current()) return;
        const result = calculate(recipe,true);
        entries()[index] = [current()[0],result.ids.join(","),"",""];
        persist("Набор пересчитан. Проверь состав и нажми «Применить».");
    }
    function button(container, id, labelID, text, click) {
        const panel = $.CreatePanel("Panel", get(container), id);
        panel.AddClass("RPButton");
        const label = $.CreatePanel("Label", panel, labelID);
        label.text = text;
        label.hittest = false;
        panel.SetPanelEvent("onactivate", safe(click));
        return panel;
    }
    function requireMode() {
        if (!mode) throw Error("Сначала выбери режим в верхнем ряду.");
        const actual = detectMode();
        if (actual && actual !== mode) throw Error("В игре открыт другой режим: " + modes[actual][0]);
        if (popup.BHasClass("SelectingSingleHero")) throw Error("Открой выбор набора до матча.");
    }
    function save() {
        requireMode();
        const name = readName();
        const state = scan();
        if (state.random) throw Error("Сначала отключи случайный выбор.");
        validate(state.groups, state.byId);
        slots[mode][index] = [name].concat(state.groups.map(g => g.join(",")));
        recipes()[index] = null;
        persist("«" + name + "» сохранён.");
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
        get("RPStatus").text = "Меняю состав… " + display(id) + ". Сверни панель для остановки.";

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
                    throw Error("Карточка " + display(id) + " не изменилась. Проверь состав вручную.");
                }
                if ((to === 0 && after !== 0) || (to !== 0 && after === 0))
                    throw Error(display(id) + ": неожиданный результат. Проверь карточку.");
                step(job, next);
            } catch (e) { stop("Остановлено. " + (e.message || String(e))); }
        }
        $.Schedule(0.12, verify);
    }

    function apply() {
        requireMode();
        if (!current()) throw Error("Сначала добавь набор.");
        const job = { target: split(current()), visited: Object.create(null) };
        const state = liveState(job);
        if (typeof $.Schedule !== "function" || typeof $.DispatchEvent !== "function")
            throw Error("События Panorama или отложенная проверка недоступны.");
        pending = job;
        try { step(job, state); }
        catch (e) { stop("Остановлено. " + (e.message || String(e))); }
    }
    function init() {
        host = popup;
        while (host.GetParent()) host = host.GetParent();
        scope = String(DLRPOnline.detect(get("RPLocalUser")) || "device");
        if (scope !== "device") key += "_" + scope;
        const previous = host.GetAttributeString(key, "");
        const savedInfo = host.GetAttributeString(key + "_info","");
        if (savedInfo) info = JSON.parse(savedInfo);
        dirty = host.GetAttributeString(key + "_dirty","") === "1";
        get("RPAccount").text = String(info.account || (scope !== "device" ? scope : ""));
        try {
            if (typeof $.RegisterEventHandler === "function" && typeof $.Schedule === "function") {
                const panel = $.CreatePanel("CitadelHTMLPanel",get("DLRP"),"RPBridge");
                panel.hittest = false;
                if (panel.SetIgnoreCursor) panel.SetIgnoreCursor(true);
                if (panel.SetAcceptsFocus) panel.SetAcceptsFocus(false);
                if (typeof panel.SetURL === "function") online = DLRPOnline.connect(popup,panel);
            }
        } catch (_) { online = null; }
        slots = previous ? JSON.parse(previous) : JSON.parse(JSON.stringify(defaults));
        for (const m of Object.keys(modes)) {
            button("RPModes", "RPMode_" + m, "", modes[m][0], () => { selectMode(m); render(); });
        }
        for (let i = 0; i < pageSize; i++) {
            button("RPSlots", "RPSlot" + i, "RPSlotName" + i, "", () => select(pageStart() + i));
        }
        const bind = (id, fn) => get(id).SetPanelEvent("onactivate", safe(fn));
        bind("RPPrev", () => select(pageStart() - pageSize));
        bind("RPNext", () => select(pageStart() + pageSize));
        bind("RPAdd", () => append("Набор " + (entries().length + 1), []));
        bind("RPDelete", remove);
        bind("RPRename", () => {
            const name = readName();
            current()[0] = name;
            persist("Новое название «" + name + "».");
        });
        bind("RPSave", save);
        bind("RPApply", apply);
        bind("RPRefresh", refresh);
        bind("RPRebuild", rebuild);
        bind("RPForget", forget);
        bind("RPExport", () => {
            $.DispatchEvent("CopyStringToClipboard", JSON.stringify(slots));
            status("Проверь буфер обмена. Сохрани JSON в presets.json рядом с BuildRoster.exe и пересобери VPK.");
        });
        initBuilder(bind);
        bind("RPStats", () => {
            const body = get("RPStatsBody");
            body.SetHasClass("Expanded", !body.BHasClass("Expanded"));
            showGroups(current() ? split(current()) : [[], [], []]);
        });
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
        safe(openPanel)();
    };
    function openPanel() {
        const fresh = !initialized;
        if (fresh) init();
        const actual = detectMode();
        if (!actual) selectMode("");
        if (actual && actual !== mode) selectMode(actual);
        if (index === undefined) index = 0;
        if (fresh && !Object.keys(stats()).length) {
            ruleID = 46;
            category = builder.categories.findIndex(g => g.ids.includes(ruleID));
        }
        render();
        if (fresh || (revision === null && !opening && !loadingStats && !writing)) openStorage();
    }
})();
