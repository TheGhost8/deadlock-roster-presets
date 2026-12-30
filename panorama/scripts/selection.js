// Shared by Panorama and the offline editor. No network or UI access.
var DLRPSelection = (function () {
    "use strict";
    // heroes.vdata: class, complexity, speed, sprint bonus, stamina, health, regen.
    const heroes = {
        1: ["Mystic", 1, 6.7, 1.6, 3, 785.0, 2.0], // Infernus
        2: ["Mystic", 1, 6.7, 1.8, 3, 695.0, 1.0], // Seven
        3: ["Marksman", 1, 7.9, 1.6, 2, 715.0, 2.0], // Vindicta
        4: ["Mystic", 2, 6.3, 2.4, 3, 830.0, 1.0], // Lady Geist
        6: ["Brawler", 1, 6.4, 1.6, 3, 760.0, 1.5], // Abrams
        7: ["Marksman", 1, 6.8, 1.2, 3, 695.0, 1.0], // Wraith
        8: ["Mystic", 1, 6.7, 1.6, 2, 740.0, 2], // McGinnis
        10: ["Marksman", 3, 6.7, 1.6, 3, 695.0, 1.0], // Paradox
        11: ["Healer", 2, 6.7, 1.6, 3, 830.0, 1.75], // Dynamo
        12: ["Healer", 2, 6.5, 1.1, 3, 830.0, 1.0], // Kelvin
        13: ["Assassin", 1, 8.2, 1.6, 3, 695.0, 2.0], // Haze
        14: ["Marksman", 3, 8.2, 1.6, 2, 740.0, 2.0], // Holliday
        15: ["Brawler", 2, 6.45, 4.0, 3, 830.0, 2.5], // Bebop
        16: ["Assassin", 2, 6.8, 1.6, 3, 695.0, 2.0], // Calico
        17: ["Mystic", 2, 6.3, 1.6, 4, 740.0, 1.5], // Grey Talon
        18: ["Brawler", 3, 8.0, 1.6, 3, 880.0, 1.0], // Mo & Krill
        19: ["Brawler", 3, 6.5, 1.6, 3, 785.0, 2.0], // Shiv
        20: ["Healer", 3, 7.2, 1.6, 4, 715.0, 2.0], // Ivy
        25: ["Brawler", 2, 6.3, 1.6, 3, 765.0, 2.0], // Warden
        27: ["Assassin", 3, 8.2, 1.6, 3, 695.0, 1.0], // Yamato
        31: ["Assassin", 3, 7.2, 2.1, 3, 740.0, 2.0], // Lash
        35: ["Brawler", 2, 7.2, 1.6, 3, 740.0, 2.0], // Viscous
        50: ["Assassin", 2, 7.2, 1.6, 3, 740.0, 1.0], // Pocket
        52: ["Assassin", 2, 7.0, 1.6, 3, 695.0, 1.5], // Mirage
        58: ["Assassin", 1, 6.9, 1.6, 4, 740.0, 2.0], // Vyper
        60: ["Mystic", 4, 7.2, 1.6, 3, 695.0, 1.0], // Sinclair
        63: ["Mystic", 3, 6.5, 1.6, 2.0, 630.0, 1.5], // Mina
        64: ["Assassin", 3, 6.9, 1.6, 3, 715.0, 3.5], // Drifter
        65: ["Marksman", 2, 6.4, 1.0, 3, 775.0, 2.0], // Venator
        66: ["Brawler", 2, 6.3, 1.1, 3, 760.0, 1.5], // Victor
        67: ["Healer", 1, 6.9, 3.5, 3, 650.0, 2.0], // Paige
        69: ["Mystic", 1, 7.9, 1.6, 3, 715.0, 1.0], // The Doorman
        72: ["Brawler", 3, 7.0, 1.6, 3, 775.0, 2.0], // Billy
        76: ["Mystic", 2, 6.5, 2.2, 2.0, 695.0, 1.0], // Graves
        77: ["Assassin", 2, 7.2, 1.6, 3, 730.0, 1.0], // Apollo
        78: ["Marksman", 2, 6.4, 1.6, 3.0, 695.0, 3.25], // Deadman Danny
        79: ["Healer", 3, 7.2, 4.0, 3.0, 650.0, 2.0], // Rem
        80: ["Brawler", 1, 6.7, 2.5, 2, 785.0, 3], // Silver
        81: ["Mystic", 2, 6.2, 1.6, 4, 655.0, 1], // Celeste
        84: ["Brawler", 3, 6.8, 1.6, 3, 760, 2.0], // Rat King
        85: ["Mystic", 1, 6.7, 3.25, 2, 740.0, 2.0], // Solomon
        86: ["Mystic", 1, 6.9, 2.5, 3.0, 675.0, 2.0], // Violet
        87: ["Healer", 1, 6.8, 2.5, 3, 695, 0], // Nurse Harrow
        88: ["Mystic", 1, 6.4, 1.6, 2, 740.0, 2.5], // Baba
    };
    const roles = {Marksman:"Стрелок", Brawler:"Боец", Mystic:"Мистик", Healer:"Целитель", Assassin:"Убийца"};
    const levels = {1:"Легко", 2:"Средне", 3:"Сложно (3–4)"};
    // Newest first. Earlier heroes share the first playtest date.
    const releases = [87,86,78,85,88,84,77,81,65,80,76,79,66,64,67,69,72,63,14,16,58,60,52,19,35];
    // Curated play styles, not class membership or live build recommendations.
    const styles = {
        77:[3,7,13,58,52,14,65,78,1,20,25,10],
        78:[2,4,17,50,31,15,1,60,63,69,76,81,85,86,88],
        79:[6,72,77,18,19,27,64,80,16,84],
        82:[11,18,15,12,31,35,6,25,10,14,69,20],
        83:[11,12,8,79,87,35,20,67]
    };
    // Stable JSON order. The original two-element snapshot is still valid.
    const metrics = ["wins","matches_played","last_played","time_played","kills","deaths","assists",
        "damage_per_min","networth_per_min","accuracy","obj_damage_per_min","total_player_damage_taken","mvp"];
    function valid(row) {
        return Array.isArray(row) && (row.length === 2 || row.length === metrics.length) &&
            Number.isInteger(row[0]) && Number.isInteger(row[1]) && row[1] >= 1 && row[1] <= 10000000 &&
            row[0] <= row[1] && row.every(v => v === null || (Number.isFinite(v) && v >= 0));
    }
    function snapshot(raw) {
        const row = metrics.map(key => {
            const value = key === "mvp" ? (raw.mvp_rated_matches > 0 && Array.isArray(raw.mvp_rank_counts)
                ? raw.mvp_rank_counts[0] : null) : raw[key];
            if (key === "last_played" && !value) return null;
            return Number.isFinite(value) && value >= 0 ? value : null;
        });
        return row.slice(2).every(v => v === null) ? row.slice(0, 2) : row;
    }
    const categories = [], rules = {};
    function group(title) {
        categories.push({title, ids:[]});
    }
    // Smaller scores come first. A null score excludes the hero.
    function rule(id, label, score, fields = "", needs = "", name = label) {
        const inputs = fields ? fields.split(" ") : [];
        if (!inputs.includes("all")) inputs.unshift("count");
        categories[categories.length - 1].ids.push(id);
        rules[id] = {id, label, score, inputs, needs:needs ? needs.split(" ") : [], name};
    }
    function stat(id, label, score, fields = "", needs = "", name = label) {
        rule(id, label, score, fields ? "min " + fields : "min", needs, name);
    }
    group("Результаты");
    stat(1, "Меньше побед", h => h.wins);
    stat(2, "Больше побед", h => -h.wins);
    stat(3, "Меньше поражений", h => h.losses);
    stat(4, "Больше поражений", h => -h.losses);
    stat(5, "Меньше матчей", h => h.games);
    stat(6, "Больше матчей", h => -h.games);
    stat(7, "Топ по винрейту", h => -h.rate, "", "", "Топ винрейта");
    stat(8, "Низкий винрейт", h => h.rate);
    stat(9, "Без побед", h => h.wins === 0 ? 0 : null);
    stat(10, "Без поражений", h => h.losses === 0 ? 0 : null);
    stat(12, "Давно не играл", h => h.last_played, "", "last_played");
    stat(13, "Недавно играл", h => -h.last_played, "", "last_played");
    stat(14, "Меньше времени в игре", h => h.time_played, "", "time_played", "Меньше времени");
    stat(15, "Больше времени в игре", h => -h.time_played, "", "time_played", "Больше времени");

    group("Бой");
    stat(16, "Лучший KDA", h => -h.kda, "", "kills deaths assists");
    stat(17, "Худший KDA", h => h.kda, "", "kills deaths assists");
    stat(18, "Больше убийств за матч", h => -h.kills / h.games, "", "kills", "Больше убийств");
    stat(19, "Меньше смертей за матч", h => h.deaths / h.games, "", "deaths", "Меньше смертей");
    stat(20, "Больше ассистов за матч", h => -h.assists / h.games, "", "assists", "Больше ассистов");
    stat(21, "Урон в минуту", h => -h.damage_per_min, "", "damage_per_min");
    stat(22, "Души в минуту", h => -h.networth_per_min, "", "networth_per_min");
    stat(23, "Выше точность", h => -h.accuracy, "", "accuracy");
    stat(24, "Ниже точность", h => h.accuracy, "", "accuracy");
    stat(25, "Урон по объектам в минуту", h => -h.obj_damage_per_min, "", "obj_damage_per_min", "Урон по объектам");
    stat(26, "Больше полученного урона за всё время", h => -h.total_player_damage_taken, "", "total_player_damage_taken", "Полученный урон");
    stat(27, "Больше MVP", h => -h.mvp, "", "mvp");

    group("Цели");
    stat(38, "Побед меньше цели — самые частые", (h,p) => h.wins < p.target ? -h.games : null, "target", "", "Побед меньше цели");
    stat(39, "Матчей меньше цели", (h,p) => h.games < p.target ? h.games : null, "target", "", "Мало матчей");
    stat(40, "Ближе к цели по победам", (h,p) => h.wins < p.target ? -h.wins : null, "target", "", "Почти у цели");
    stat(41, "Дальше от цели по победам", (h,p) => h.wins < p.target ? h.wins : null, "target", "", "Далеко от цели");
    stat(42, "Ближе к цели по матчам", (h,p) => h.games < p.target ? -h.games : null, "target", "", "Почти по матчам");
    stat(43, "Винрейт ниже цели", (h,p) => h.rate < p.rate ? h.rate : null, "rate");
    stat(44, "Винрейт выше цели", (h,p) => h.rate > p.rate ? -h.rate : null, "rate");
    stat(45, "До цели по винрейту осталось меньше всего", (h,p) => h.rate < p.rate ? -h.rate : null, "rate", "", "Почти по винрейту");
    stat(85, "Выше винрейт, меньше матчей", (h,p) => h.rate > p.rate && h.games < p.target ? -h.rate : null, "rate target", "", "Перспективные");
    stat(86, "Ниже винрейт, больше матчей", (h,p) => h.rate < p.rate && h.games > p.target ? h.rate : null, "rate target", "", "На тренировку");
    stat(87, "Высокий винрейт, давно не играл", (h,p) => h.rate > p.rate && h.last_played <= p.cutoff ? -h.rate : null, "rate days", "last_played", "Вернуть в игру");
    stat(88, "Часто играл, но давно", (h,p) => h.last_played <= p.cutoff ? -h.games : null, "days", "last_played", "Старые любимцы");

    group("Случайно");
    rule(46, "Из всех героев", () => Math.random(), "", "", "Случайные");
    rule(47, "Из открытого набора", (h,p) => p.source.has(h.id) ? Math.random() : null, "source", "", "Из набора");
    stat(48, "Давно не играл", (h,p) => h.last_played <= p.cutoff ? Math.random() : null, "days", "last_played", "Забытые");
    // Exponential sampling without replacement, weight = 1 / games.
    stat(50, "Чаще выбирать редких", h => -Math.log(1 - Math.random()) * h.games, "", "", "Редкие");
    stat(51, "Винрейт выше цели", (h,p) => h.rate > p.rate ? Math.random() : null, "rate", "", "Случайные выше");
    stat(52, "Винрейт ниже цели", (h,p) => h.rate < p.rate ? Math.random() : null, "rate", "", "Случайные ниже");
    stat(53, "Без побед", h => h.wins === 0 ? Math.random() : null, "", "", "Первые победы");
    rule(54, "Из выбранной роли", (h,p) => h.info[0] === p.role ? Math.random() : null, "role", "", "Случайная роль");

    group("Герои");
    rule(75, "По роли", (h,p) => h.info[0] === p.role ? 0 : null, "role");
    rule(76, "По сложности", (h,p) => Math.min(h.info[1],3) === Number(p.level) ? 0 : null, "level");
    function style(id, name) {
        rule(id, name, h => styles[id].includes(h.id) ? styles[id].indexOf(h.id) : null);
    }
    style(77, "Оружейный урон");
    style(78, "Духовный урон");
    style(79, "Ближний бой");
    rule(80, "Мобильность", h => -(h.info[2] + h.info[3] + h.info[4]));
    rule(81, "Живучесть", h => -(h.info[5] + 30 * h.info[6]));
    style(82, "Контроль");
    style(83, "Лечение команды");
    rule(84, "Новые герои", h => releases.includes(h.id) ? releases.indexOf(h.id) : releases.length);

    group("Наборы");
    rule(93, "Все вне наборов режима", (h,p) => p.used.has(h.id) ? null : 0, "all", "", "Вне наборов");
    rule(94, "Все кроме открытого набора", (h,p) => p.source.has(h.id) ? null : 0, "all source", "", "Остальные");
    rule(95, "Собрать вручную", () => null, "all", "", "Набор");

    const params = {
        count:["Героев",5,3,Object.keys(heroes).length], min:["Мин. игр",1,1,10000000],
        target:["Цель",15,1,10000000], rate:["Винрейт %",50,0,100], days:["Дней",30,1,99999]
    };
    function caption(id, field) {
        if (field !== "target") return params[field][0];
        return [38,40,41].includes(id) ? "Побед" : "Матчей";
    }
    function hasData(id, rows) {
        const rule = rules[id];
        return !rule.inputs.includes("min") || Object.values(rows).some(row =>
            rule.needs.every(k => row[metrics.indexOf(k)] != null));
    }
    function hint(id, rows, title) {
        const r = rules[id];
        if (r.inputs.includes("min")) {
            const values = Object.values(rows);
            if (!values.length) return "Нужна статистика режима. Без неё доступны «Герои», «Наборы» и часть случайных правил.";
            const known = values.filter(row => r.needs.every(k => row[metrics.indexOf(k)] != null)).length;
            if (!known) return "Нет нужных показателей. Обнови статистику в Presets.html.";
            const note = r.inputs.includes("days") ? "Дней с последней игры — не меньше указанного числа." :
                [40,41,42,45].includes(id) ? "Учитываются только герои, которые ещё не достигли цели." :
                "Учитываются только известные матчи.";
            return "Есть данные для " + known + " из " + values.length + " героев. " + note;
        }
        if (r.inputs.includes("source")) return title ? "Открытый набор — «" + title + "»." : "Сначала открой набор.";
        if (styles[id]) return "Авторская подборка по стилю игры. Порядок задан в моде.";
        if (id === 80) return "Оценка по скорости, спринту и выносливости без способностей.";
        if (id === 81) return "Оценка по стартовому здоровью и регенерации за 30 секунд.";
        if (id === 95) return "Создай пустой набор и сохрани в него свой состав.";
        return "Будет создан отдельный набор с обычным приоритетом.";
    }
    function pick(id, options, pool, rows, source, used) {
        const r = rules[id];
        if (id === 95) return {name:r.name, ids:[]};
        const p = {role:options.role, level:options.level, source:new Set(source.map(Number)), used:new Set(used.map(Number))};
        for (const field of r.inputs) {
            if (!params[field]) continue;
            const [, , low, high] = params[field], value = Number(options[field]);
            if (String(options[field]).trim() === "" || !Number.isInteger(value) || value < low || value > high)
                throw Error(caption(id,field) + " — целое число от " + low + " до " + high + ".");
            p[field] = value;
        }
        if (r.inputs.includes("source") && !p.source.size) throw Error("Сначала открой непустой набор.");
        if (p.days) p.cutoff = Math.floor(Date.now()/1000) - 86400*p.days;
        const candidates = [];
        let known = 0;
        for (const key of pool) {
            if (!heroes[key]) continue;
            const h = {id:Number(key), info:heroes[key], games:0};
            if (p.min) {
                const row = rows[key];
                if (!row) continue;
                row.forEach((v,i) => h[metrics[i]] = v);
                if (r.needs.some(k => h[k] == null)) continue;
                known++;
                h.games = h.matches_played;
                if (h.games < p.min) continue;
                h.losses = h.games - h.wins;
                h.rate = 100 * h.wins / h.games;
                h.kda = (h.kills + h.assists) / Math.max(1,h.deaths);
            }
            const score = r.score(h,p);
            if (Number.isFinite(score)) candidates.push({key,score,games:h.games});
        }
        if (p.min && !known) throw Error("Нет нужных данных для доступных героев. Проверь статистику в Presets.html.");
        if (candidates.length < (p.count || 3))
            throw Error("Подходит героев: " + candidates.length + ". Нужно хотя бы " + (p.count || 3) + ". Измени условия.");
        candidates.sort((a,b) => a.score - b.score || b.games - a.games || Number(a.key) - Number(b.key));
        const ids = candidates.slice(0,p.count || candidates.length).map(c => String(c.key));
        const name = id === 75 ? roles[p.role] : id === 76 ? ["","Лёгкие","Средние","Сложные"][p.level] : r.name;
        return {name:name.slice(0,17).trim() + " " + ids.length, ids};
    }
    return {categories, rules, params, roles, levels, caption, valid, snapshot, pick, hint, hasData};
})();
