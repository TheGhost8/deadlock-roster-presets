const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const defaults = fs.readFileSync("panorama/scripts/presets.json", "utf8");
const script = fs.readFileSync("panorama/scripts/selection.js", "utf8") +
    fs.readFileSync("panorama/scripts/online.js","utf8") +
    fs.readFileSync("panorama/scripts/dl_rosters.js", "utf8")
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
function popup(host = new Panel(null, "host"), title = "Deadlock", fixture = null) {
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
    if (fixture) fixture($,root);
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

test("selecting a preset previews it until Apply in each mode", () => {
    assert.doesNotMatch(xml, /RP(Check|Step|Commands|Compare)|тест 2/);
    for (const title of ["Deadlock","Рейтинг","Драка"]) {
        const {commands, click, flush, events, message} = popup(undefined, title);
        for (let i=0;i<3;i++) {
            const before = events.length;
            click("Slot" + i);
            assert.equal(events.length, before);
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
    click("Add");
    get("RPName").text = "Мой набор";
    click("Save");
    assert.match(message(), /сохранён/);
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
    assert.equal(ranked.get("RPSlot3").visible, false);
    assert.deepEqual(ranked.commands, []);
});

test("reject exclusions, locked cards, tokens, missing heroes and unknown selections", () => {
    for (const cls of ["isBanned","rankedLocked","disabled","isPriorityToken"]) {
        const {click, get, commands, copied, events} = popup();
        get("Haze").AddClass(cls);
        click("Apply");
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

test("switch removes old picks last and ignores additional presses in flight", () => {
    const p = popup();
    p.click("Apply");
    p.flush();
    p.events.length = 0;
    p.click("Slot1");
    p.click("Apply");
    p.click("Apply");
    p.click("Add");
    p.flush();
    assert.match(p.message(), /совпадают/);
    assert.equal(p.get("RPName").text, "Танки");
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
        if (situation === "ignored") assert.match(p.message(), /не изменилась/);
        if (situation === "exception") assert.match(p.message(), /unsupported/);
    }
});

test("wait for a delayed acknowledgement without sending a second request", () => {
    const p = popup();
    const respond = p.$.respond;
    p.$.respond = (event, card) => p.$.Schedule(0, () => p.$.Schedule(0, () => respond(event,card)));
    p.click("Apply");
    p.flush();
    assert.equal(p.events.length, 6);
    assert.match(p.message(), /совпадают/);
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
    assert.match(p.message(), /не изменилась/);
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

test("dynamic pages, renaming, confirmed delete, last slot and recreation", () => {
    const p = popup();
    for(let i=0;i<30;i++) p.click("Add");
    assert.equal(p.get("RPPage").text,"33 из 33");
    p.get("RPName").text="Последний";
    p.click("Rename");
    p.click("Prev");
    assert.equal(p.get("RPName").text,"Набор 29");
    p.click("Next");
    const q=popup(p.host);
    assert.equal(q.get("RPName").text,"Последний");
    q.click("Delete");
    q.click("Slot0");
    q.click("Delete");
    assert.equal(q.get("RPPage").text,"33 из 33");
    for(let i=0;i<33;i++){
        if(!q.get("RPDelete").BHasClass("Confirm")) q.click("Delete");
        q.click("Delete");
    }
    assert.equal(q.get("RPApply").enabled,false);
    q.click("Export");
    assert.equal(JSON.parse(q.copied[0]).std.length,0);
    q.click("Add");
    assert.equal(q.get("RPName").text,"Набор 1");
    assert.deepEqual([...p.events,...q.events],[]);
});

test("hero stats create new previews, skip banned cards and respect minimum games",()=>{
    const host=new Panel(null,"host");
    const data=JSON.parse(defaults);
    data.stats={std:{1:[9,10],7:[1,1],13:[0,7],31:[2,4],18:[1,20],6:[6,10],20:[8,10]}};
    host.SetAttributeString("dlrp_slots_v1",JSON.stringify(data));
    const p=popup(host);
    p.get("Ivy").AddClass("isBanned");
    p.click("Stats");
    assert.match(p.get("RPHigh").text,/1\/1, 100.0%/);
    p.get("RPMin").text="2";
    p.click("Option7"); p.click("Generate");
    p.get("RPCount").text="3";
    p.click("Option1"); p.click("Generate");
    p.get("RPCount").text="9";
    p.click("Option7"); p.click("Generate");
    assert.match(p.message(),/Подходит героев: 5/);
    p.click("Export");
    const out=JSON.parse(p.copied[0]);
    assert.deepEqual(out.std.slice(3),[["Топ винрейта 5","1,6,31,18,13","",""],["Меньше побед 3","13,18,31","",""]]);
    assert.deepEqual(out.stats,data.stats);
    assert.deepEqual(p.events,[]);
    p.click("Mode_rank");
    assert.equal(p.get("RPGenerate").enabled,false);
});

test("offline builder offers categories, respects availability and only previews",()=>{
    const p=popup();
    p.get("Haze").AddClass("isBanned");
    p.get("Lash").AddClass("rankedLocked");
    p.click("Stats");p.click("Cat3");
    assert.equal(p.get("RPChoices").visible,true);
    assert.equal(p.get("RPOption46").visible,true);
    assert.equal(p.get("RPOption1").visible,false);
    p.click("Option46");
    assert.equal(p.get("RPChoices").visible,false);
    assert.equal(p.get("RPMinField").visible,false);
    assert.equal(p.get("RPGenerate").enabled,true);
    p.get("RPCount").text="7";p.click("Generate");
    p.click("Cat4");p.click("Option75");
    assert.equal(p.get("RPRole").visible,true);
    for(let i=0;i<3;i++)p.click("Role");
    p.get("RPCount").text="3";p.click("Generate");
    p.click("Cat5");p.click("Option94");
    assert.equal(p.get("RPCountField").visible,false);
    p.click("Generate");p.click("Export");
    const out=JSON.parse(p.copied[0]).std;
    assert.deepEqual(out[3][1].split(",").map(Number).sort((a,b)=>a-b),[1,6,7,11,12,18,20]);
    assert.equal(out[4][1],"11,12,20");
    assert.equal(out[5][1],"1,6,7,18");
    assert.deepEqual(p.events,[]);
});

// Exercise both JS contexts together, including actual fragment and title encoding.
function webFixture(store, player, fetchImpl) {
    const calls = [], outgoing = [], timers = new Map();
    let tick = 0, onHashChange, onTitle, onURL, location = {hash:""};
    const ctx = {
        location, AbortController, setTimeout, clearTimeout,
        history:{replaceState(a,b,hash){
            const url="https://theghost8.github.io/deadlock-roster-presets/bridge.html"+hash;
            assert.ok(url.length<4096);
            queueMicrotask(()=>onURL(null,url));
        }},
        window:{addEventListener(name,fn){assert.equal(name,"hashchange");onHashChange=fn;}},
        localStorage:{getItem:key=>store[key]??null,setItem:(key,v)=>store[key]=v},
        fetch:async(url,params)=>{calls.push({url,params});return fetchImpl(url);},
        document:{set title(value){
            assert.ok(value.length<4096);
            if (!ctx.dropTitle) queueMicrotask(()=>{onTitle(null,value);onTitle(null,value);});
        }}
    };
    vm.runInNewContext(fs.readFileSync("docs/metrics.js","utf8")+fs.readFileSync("docs/bridge.js","utf8"),ctx);
    function fixture($,root){
        root.FindChildTraverse("RPLocalUser").accountid=player;
        $.RegisterEventHandler=(event,panel,fn)=>{
            if(event==="HTMLURLChanged"){onURL=fn;return;}
            assert.equal(event,"HTMLTitle");
            onTitle=fn;
        };
        const create = $.CreatePanel;
        $.CreatePanel=(kind,parent,id)=>{
            const panel=create(kind,parent,id);
            if(kind!=="CitadelHTMLPanel")return panel;
            panel.SetURL=url=>{
                const target=new URL(url);
                assert.equal(target.origin+target.pathname,"https://theghost8.github.io/deadlock-roster-presets/bridge.html");
                assert.equal(target.search,"");
                assert.ok(url.length<4096);
                outgoing.push(JSON.parse(decodeURIComponent(target.hash.slice(1))));
                location.hash=target.hash;
                queueMicrotask(onHashChange);
            };
            return panel;
        };
        $.Schedule=(_,fn)=>{timers.set(++tick,fn);return tick;};
        $.CancelScheduled=handle=>timers.delete(handle);
    }
    return {calls,outgoing,fixture,timers,ctx};
}
const drain=()=>new Promise(resolve=>setImmediate(resolve));
function response(id,reverse=false){
    const heroes=[...script.matchAll(/^\s*(\d+): \["hero_/gm)].map(x=>Number(x[1]));
    return {ok:true,json:async()=>heroes.map(hero_id=>({
        hero_id,account_id:id,wins:reverse?100-hero_id:hero_id,matches_played:100,matches:[987654321],
        last_played:1700000000,time_played:34020,kills:241,deaths:21,assists:96,damage_per_min:235.5143685,
        networth_per_min:632.105,accuracy:0.54387,obj_damage_per_min:30.4,total_player_damage_taken:251000,
        mvp_rated_matches:10,mvp_rank_counts:[3,2,1]
    }))};
}
test("in-game online refresh uses a single request; rebuild and restart preserve recipes",async()=>{
    const store={};
    let reverse=false;
    const web=webFixture(store,42,()=>response(42,reverse));
    const p=popup(undefined,"Deadlock",web.fixture);
    await drain();
    assert.equal(p.get("RPAccount").text,"42");
    assert.equal(web.calls.length,0);
    p.click("Stats");p.click("Refresh");
    assert.equal(p.get("RPRefresh").enabled,false);
    await drain();
    assert.equal(web.calls.length,1);
    assert.equal(web.calls[0].params.credentials,"omit");
    assert.match(web.calls[0].url,/account_ids=42&game_mode=normal&match_mode=unranked$/);
    assert.ok(web.outgoing.some(q=>q.op==="next"));
    assert.ok(web.outgoing.filter(q=>q.op==="put").length>1);
    assert.doesNotMatch(JSON.stringify(store),/987654321|account_id/);
    p.click("Cat0");p.click("Option7");p.get("RPCount").text="3";p.click("Generate");
    p.get("RPName").text="Топ команды";p.click("Rename");
    await drain();
    assert.equal(p.get("RPRebuild").visible,true);
    p.click("Export");
    assert.deepEqual(JSON.parse(p.copied[0]).std[3],["Топ команды","31,20,18","",""]);
    assert.equal(JSON.parse(p.copied[0]).info,undefined);
    assert.equal(p.events.length,0);
    assert.equal(web.timers.size,0);
    const fresh=webFixture(store,42,()=>response(42,true));
    fresh.ctx.dropTitle=true;
    const q=popup(undefined,"Deadlock",fresh.fixture);
    await drain();
    assert.equal(fresh.calls.length,0);
    assert.equal(q.get("RPPage").text,"1 из 4");
    q.click("Slot3");q.click("Stats");q.click("Refresh");await drain();
    q.click("Export");
    assert.equal(JSON.parse(q.copied[0]).std[3][1],"31,20,18");
    q.click("Rebuild");await drain();q.click("Export");
    assert.deepEqual(JSON.parse(q.copied[1]).std[3],["Топ команды","1,6,7","",""]);
    assert.equal(q.events.length,0);
    assert.equal(fresh.calls.length,1);
    q.click("Forget");await drain();
    q.click("Export");assert.equal(JSON.parse(q.copied[2]).stats,undefined);
    assert.equal(q.get("RPPage").text,"4 из 4");
});
test("manual identification, HTTP failure, wrong account, mode change and data ownership",async()=>{
    const store={};
    let handler=()=>response(42);
    const web=webFixture(store,"local",()=>handler());
    const p=popup(undefined,"Рейтинг",web.fixture);
    await drain();
    p.click("Stats");p.click("Refresh");assert.equal(web.calls.length,0);
    p.get("RPAccount").text="76561197960265770";p.click("Refresh");await drain();
    assert.match(web.calls[0].url,/account_ids=42&game_mode=normal&match_mode=ranked$/);
    p.click("Export");const before=JSON.parse(p.copied[0]);
    assert.ok(before.stats.rank);
    handler=()=>({ok:false,status:429});
    p.click("Refresh");await drain();assert.match(p.message(),/429/);
    handler=()=>response(99);
    p.click("Refresh");await drain();assert.match(p.message(),/Не найдено матчей/);
    handler=()=>response(42,true);
    p.click("Refresh");p.click("Mode_std");await drain();
    p.click("Export");assert.deepEqual(JSON.parse(p.copied[1]),before);
    const next=webFixture(store,null,()=>response(111));
    const q=popup(undefined,"Драка",next.fixture);
    await drain();
    assert.equal(q.get("RPAccount").text,"42");
    q.get("RPAccount").text="111";q.click("Refresh");await drain();
    assert.match(next.calls[0].url,/account_ids=111&game_mode=street_brawl$/);
    q.click("Export");assert.deepEqual(Object.keys(JSON.parse(q.copied[0]).stats),["brawl"]);
    const other=webFixture(store,111,()=>response(111));
    const t=popup(undefined,"Драка",other.fixture);
    await drain(); t.click("Export");
    assert.equal(JSON.parse(t.copied[0]).stats,undefined);
});
test("storage rejects malformed data and stale writes; network timeout leaves manual slots usable",async()=>{
    const store={};
    const a=webFixture(store,42), b=webFixture(store,42);
    const p=popup(undefined,"Deadlock",a.fixture), q=popup(undefined,"Deadlock",b.fixture);
    await drain();
    p.click("Add");await drain();
    const saved=JSON.stringify(store);
    q.get("RPName").text="Второе окно";q.click("Rename");await drain();
    assert.equal(JSON.stringify(store),saved);
    assert.match(q.get("RPStorage").text,/не перезаписаны/);
    store["deadlock-roster-presets.v1.42"]='{"rev":"abc","record":{"v":1,"slots":{},"info":{}}}';
    const broken=webFixture(store,42);
    const t=popup(undefined,"Deadlock",broken.fixture);await drain();
    assert.match(t.get("RPStorage").text,/не изменено/);
    t.click("Add");await drain();
    assert.equal(broken.outgoing.length,1);
    const timeout=webFixture({},42);
    const slow=popup(undefined,"Deadlock",timeout.fixture);
    [...timeout.timers.values()][0]();await drain();
    slow.click("Add");assert.equal(slow.get("RPPage").text,"4 из 4");
    assert.match(slow.get("RPStorage").text,/сессии/);
});

test("SteamID64 conversion does not round and recalculation excludes its own slot",async()=>{
    const api=vm.runInNewContext(fs.readFileSync("panorama/scripts/online.js","utf8")+";DLRPOnline");
    for(const id of [1,42,4294967295]){
        assert.equal(api.accountID(String(76561197960265728n+BigInt(id))),id);
    }
    for(const bad of ["0","-1","1e5","76561197960265728","76561202255233024","4294967296",76561197960265770]){
        assert.equal(api.accountID(bad),0);
    }
    const p=popup();
    p.click("Slot2");p.click("Delete");p.click("Delete");
    p.click("Stats");p.click("Cat5");p.click("Option93");p.click("Generate");
    p.click("Rebuild");p.click("Export");
    assert.equal(JSON.parse(p.copied[0]).std[2][1],"11,12,20");
    assert.equal(p.events.length,0);
    p.click("Apply");p.flush();p.click("Save");
    assert.equal(p.get("RPRebuild").visible,false);
});
