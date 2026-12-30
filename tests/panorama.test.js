const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const defaults = fs.readFileSync("panorama/scripts/presets.json", "utf8");
const script = fs.readFileSync("panorama/scripts/dl_rosters.js", "utf8")
    .replace("/*DLRP_DEFAULTS*/null", defaults);
const xml = fs.readFileSync("panorama/layout/rosters.xml", "utf8");
class Panel {
    children = [];
    classes = new Set();
    attrs = {};
    text = "";
    constructor(parent, id, cls) {
        this.parent = parent;
        this.id = id;
        if (parent) parent.children.push(this);
        if (cls) this.classes.add(cls);
    }
    GetParent() { return this.parent; }
    IsValid() { return true; }
    FindChildTraverse(id) {
        return this.children.find(x => x.id === id) ||
            this.children.map(p => p.FindChildTraverse(id)).find(Boolean);
    }
    FindChildrenWithClassTraverse(c) {
        return this.children.flatMap(p => [...(p.BHasClass(c) ? [p] : []), ...p.FindChildrenWithClassTraverse(c)]);
    }
    AddClass(c) { this.classes.add(c); }
    RemoveClass(c) { this.classes.delete(c); }
    SetHasClass(c, b) { if (b) this.AddClass(c); else this.RemoveClass(c); }
    BHasClass(c) { return this.classes.has(c); }
    SetPanelEvent(name, fn) { this[name] = fn; }
    SetAttributeString(k, v) { this.attrs[k] = v; }
    GetAttributeString(k, fallback) { return this.attrs[k] ?? fallback; }
}
function popup(host = new Panel(null, "host"), title = "Deadlock") {
    const commands = [], copied = [], logs = [];
    const events = [], callbacks = [];
    const root = new Panel(host, "popup");
    for (const [, id] of xml.matchAll(/id="(\w+)"/g)) new Panel(root, id);
    const grid = new Panel(root, "HeroRowContainer");
    new Panel(grid, "", "ModeTitle").text = title;
    const cards = new Panel(grid, "RosterHeroes");
    for (const name of ["Инфернус", "Haze", "Wraith", "Abrams", "Lash", "Mo &amp; Krill", "Ivy", "Kelvin", "Dynamo"]) {
        const card = new Panel(cards, name, "HeroCard");
        new Panel(card, "HeroName").text = name;
        new Panel(card, "HeroBadgeIcon", "HeroCard").paneltype = "CitadelHeroBadgeIcon";
    }
    const names = { "#hero_inferno": "Инфернус", "#Citadel_RosterMode_Matchmaking": "Deadlock",
        "#Citadel_RosterMode_RankedMatchmaking": "Рейтинг", "#Citadel_RosterMode_StreetBrawl": "Драка" };
    const $ = {
        GetContextPanel: () => root, Msg: m => logs.push(m), Localize: token => names[token] || token,
        Schedule: (delay, callback) => callbacks.push(callback),
        CreatePanel: (kind, parent, id) => new Panel(parent, id),
        DispatchEvent(name, value) {
            if (name === "CitadelConCommand") commands.push(value);
            else if (name === "CopyStringToClipboard") copied.push(value);
            else if (name === "HeroCardActivated" || name === "HeroCardContextMenu") {
                events.push([name, value.id]);
                $.respond(name, value);
            }
            else throw Error("unexpected event " + name);
        },
        respond(name, card) {
            const old = card.BHasClass("isHighPriority") ? 3 : card.BHasClass("isPriority") ? 2 :
                card.BHasClass("inRoster") ? 1 : 0;
            const level = name === "HeroCardActivated" ? Number(!old) : old % 3 + 1;
            card.SetHasClass("inRoster", level > 0);
            card.SetHasClass("isPriority", level === 2);
            card.SetHasClass("isHighPriority", level === 3);
        }
    };
    const ctx = { $ };
    vm.runInNewContext(script, ctx);
    ctx.DLRPToggleMenu();
    const get = id => root.FindChildTraverse(id);
    function flush() {
        let count = 0;
        while (callbacks.length) {
            assert.ok(++count <= 100, "unbounded events");
            callbacks.shift()();
        }
    }
    return {get, root, logs, commands, copied, host, events, flush, $, toggle: ctx.DLRPToggleMenu,
        click: id => get("RP" + id).onactivate(),
        message: () => get("RPStatus").text};
}

test("all three modes and presets, read-only check, no extra actions", () => {
    for (const [title, prefix] of [["Deadlock",""], ["Рейтинг","ranked_"], ["Драка","brawl_"]]) {
        const {commands, click, copied, flush, events, message} = popup(undefined, title);
        const base = "citadel_" + prefix + "hero_roster";
        click("Check");
        assert.deepEqual(commands.splice(0), ["","_preferred","_high_priority","_random","_banned"].map(s => base + s));
        for (let i=0;i<3;i++) {
            click("Slot" + i);
            const expected = fs.readFileSync("dist/cfg/dl_std" + (i+1) + ".cfg", "utf8")
                .trim().replaceAll("citadel_hero_roster",base).split(/\r?\n/);
            click("Commands");
            assert.equal(copied.pop(), expected.join("; "));
            assert.deepEqual(commands, []);
            click("Apply");
            flush();
            assert.match(message(), /совпадают/);
            const previous = events.length;
            assert.ok(previous > 0);
            click("Apply");
            assert.equal(events.length, previous);
            assert.deepEqual(commands, []);
        }
    }
});

test("capture the UI, preserve empty groups, keep session across popup recreation", () => {
    const {get, click, commands, host, copied, message} = popup();
    for (const id of ["Инфернус", "Haze", "Abrams", "Dynamo"]) get(id).AddClass("inRoster");
    get("Abrams").AddClass("isHighPriority");
    click("Slot3");
    get("RPName").text = "Мой набор";
    click("Save");
    click("Compare");
    assert.match(message(), /совпадают/);
    get("Dynamo").AddClass("isPriority");
    click("Compare");
    assert.match(message(), /отличия/);
    click("Export");
    assert.deepEqual(JSON.parse(copied[0]).std[3], ["Мой набор","1,13,11","","6"]);
    assert.deepEqual(commands, []);
    const next = popup(host);
    assert.equal(next.get("RPSlot3").BHasClass("Active"), true);
    assert.equal(next.get("RPName").text, "Мой набор");
    next.click("Apply");
    next.flush();
    assert.match(next.message(), /совпадают/);
    assert.deepEqual(next.commands, []);
    const ranked = popup(host, "Рейтинг");
    ranked.click("Slot3");
    ranked.click("Apply");
    assert.deepEqual(ranked.commands, []);
});

test("reject exclusions, locked cards, tokens, missing heroes and unknown selections", () => {
    for (const cls of ["isBanned","rankedLocked","disabled","isPriorityToken"]) {
        const {click, get, commands, copied, events} = popup();
        get("Haze").AddClass(cls);
        click("Apply");
        click("Commands");
        assert.deepEqual([commands,copied],[[],[]]);
        assert.deepEqual(events, []);
    }
    const {click, get, commands, message} = popup();
    get("Haze").FindChildTraverse("HeroName").text = "unknown";
    click("Apply");
    assert.match(message(), /Нет карточки/);
    get("Haze").AddClass("inRoster");
    click("Save");
    assert.match(message(), /распознать/);
    assert.deepEqual(commands, []);
});
test("manual mode, mismatched mode, single hero, random and invalid name", () => {
    const p = popup(undefined, "???");
    p.click("Apply");
    assert.deepEqual(p.commands, []);
    p.click("Mode_brawl");
    p.click("Apply");
    assert.match(p.message(), /не распознан/);
    assert.deepEqual(p.events, []);
    const {click, get, commands, root, message, events} = popup();
    click("Mode_rank");
    click("Apply");
    assert.match(message(), /другой режим/);
    click("Mode_std");
    root.AddClass("SelectingSingleHero");
    click("Apply");
    root.RemoveClass("SelectingSingleHero");
    root.AddClass("RandomActive");
    click("Apply");
    click("Save");
    assert.match(message(), /случайный/);
    get("RPName").text = "bad;quit";
    click("Save");
    assert.match(message(), /Название/);
    assert.deepEqual(commands, []);
    assert.deepEqual(events, []);
});

test("one step adds a hero, full switch removes old picks last", () => {
    const p = popup();
    p.click("Apply");
    p.flush();
    p.events.length = 0;
    p.click("Slot1");
    p.click("Step");
    p.click("Apply"); // still awaiting the observation from Step
    p.flush();
    assert.deepEqual(p.events, [["HeroCardActivated", "Lash"]]);
    assert.match(p.message(), /Один шаг/);
    p.click("Apply");
    p.flush();
    assert.match(p.message(), /совпадают/);
    assert.deepEqual(p.events.slice(-3).map(e => e[1]), ["Инфернус", "Haze", "Wraith"]);
    assert.ok(p.get("Abrams").BHasClass("isHighPriority"));
    assert.ok(p.get("Mo &amp; Krill").BHasClass("isPriority"));
    assert.deepEqual(p.commands, []);
});

test("unsupported event, error, another card change, closing UI stop the transaction", () => {
    for (const situation of ["ignored","exception","other","hidden","toggle","invalid"]) {
        const p = popup();
        if (situation === "ignored") p.$.respond = () => {};
        if (situation === "exception") p.$.respond = () => { throw Error("unsupported"); };
        p.click("Apply");
        if (situation === "other") p.get("Haze").AddClass("inRoster");
        if (situation === "hidden") p.root.AddClass("Hidden");
        if (situation === "toggle") p.toggle();
        if (situation === "invalid") p.root.IsValid = () => false;
        p.flush();
        assert.equal(p.events.length, 1, situation);
        assert.deepEqual(p.commands, []);
        if (situation === "ignored") assert.match(p.message(), /без изменений/);
        if (situation === "exception") assert.match(p.message(), /unsupported/);
    }
});

test("wait for a delayed acknowledgement without sending a second request", () => {
    const p = popup();
    const respond = p.$.respond;
    p.$.respond = (event, card) => p.$.Schedule(0, () => p.$.Schedule(0, () => respond(event,card)));
    p.click("Step");
    p.flush();
    assert.equal(p.events.length, 1);
    assert.match(p.message(), /Один шаг/);
});

test("do not remove old heroes if a priority change is rejected", () => {
    const p = popup();
    p.click("Apply");
    p.flush();
    const respond = p.$.respond;
    p.$.respond = (event, card) => {
        if (event === "HeroCardActivated") respond(event, card);
    };
    p.click("Slot1");
    p.click("Apply");
    p.flush();
    assert.match(p.message(), /без изменений после HeroCardContextMenu/);
    for (const id of ["Инфернус", "Haze", "Wraith"]) assert.ok(p.get(id).BHasClass("inRoster"));
    assert.deepEqual(p.commands, []);
});

test("incomplete Panorama API and changed mode cannot dispatch further events", () => {
    const p = popup();
    p.$.Schedule = undefined;
    p.click("Apply");
    assert.deepEqual(p.events, []);
    const q = popup();
    q.click("Apply");
    q.root.FindChildrenWithClassTraverse("ModeTitle")[0].text = "Ranked";
    q.flush();
    assert.equal(q.events.length, 1);
    assert.match(q.message(), /другой режим/);
});
