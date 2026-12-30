const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const html = fs.readFileSync("dist/Presets.html", "utf8");
const script = html.split("<script>")[1].split("</script>")[0];
class Element {
    children = [];
    dataset = {};
    classList = {toggle() {}};
    setAttribute() {}
    append(...items) {this.children.push(...items);this.lastChild = items.at(-1);}
    replaceChildren() {this.children = [];}
}
function editor(storage) {
    const els = Object.fromEntries([...html.matchAll(/id="(\w+)"/g)].map(m=>[m[1],new Element()]));
    const context = vm.createContext({document: {
        getElementById: id => els[id], createElement: () => new class extends Element { set id(name) {els[name]=this;} }()
    },localStorage: {getItem: k=>storage[k],setItem:(k,v)=>storage[k]=v},confirm:()=>true});
    vm.runInContext(script,context);
    return {els, run: s=>vm.runInContext(s,context)};
}
test("offline editor exports exactly the presets used by the VPK builder", () => {
    const storage = {};
    const {els, run}=editor(storage);
    const defaults=JSON.parse(fs.readFileSync("panorama/scripts/presets.json"));
    assert.deepEqual(JSON.parse(run("serialize(true)")),defaults);
    els.add.onclick();
    els.add.onclick();
    els.title.onchange({target:{value:"Пятый"}});
    els.hero1.onclick();
    assert.throws(()=>run("serialize(true)"),/Пятый/);
    els.hero13.onclick();
    els.hero7.oncontextmenu({preventDefault(){}});
    const restored=editor(storage);
    const data=JSON.parse(restored.run("serialize(true)"));
    assert.deepEqual(data.std[4],["Пятый","13,1","","7"]);
    assert.deepEqual(data.rank,defaults.rank);
    data.std[4][3]="1;quit";
    assert.throws(()=>restored.run("parseFile("+JSON.stringify(data)+")"),/ID/);
});

test("arbitrary presets, legacy import, removal and empty modes",()=>{
    const {els,run}=editor({});
    for(let i=0;i<9;i++) els.add.onclick();
    assert.equal(els.tabs.children.length,12);
    for(let i=0;i<12;i++) els.remove.onclick();
    assert.equal(JSON.parse(run("serialize()")).std.length,0);
    els.add.onclick();
    assert.equal(els.tabs.children.length,1);
    assert.equal(run("parseFile({std:Array(6).fill(['test','','','']),rank:[],brawl:[]}).std.length"),6);
});

test("stats are scoped, validated, stripped of personal data and sorted by both criteria",()=>{
    const {els,run}=editor({});
    assert.equal(run("accountID('76561197960265770')"),42);
    assert.throws(()=>run("accountID('0')"));
    run(`slots.stats={std:reduceStats([[1,7,10],[13,1,1],[7,0,9],[31,2,4],[6,1,2],[20,5,8],[18,1,7]]
      .map(([hero_id,wins,matches_played])=>({hero_id,wins,matches_played,account_id:42,matches:[123]}))
      .concat({hero_id:11,account_id:55,wins:4,matches_played:4}),42)}`);
    els.countHeroes.value='5';els.minGames.value='2';
    els.rule.value='7';els.rule.onchange();els.generate.onclick();
    assert.deepEqual(Object.keys(run("picks")),["1","6","18","20","31"]);
    els.countHeroes.value='3';els.rule.value='1';els.rule.onchange();els.generate.onclick();
    assert.deepEqual(Object.keys(run("picks")),["6","7","18"]);
    const data=run("serialize(true)");
    assert.doesNotMatch(data,/account_id|matches|123/);
    assert.deepEqual(JSON.parse(data).stats.std[1],[7,10]);
    assert.throws(()=>run('parseFile({std:[],rank:[],brawl:[],stats:{std:{1:[3,2]}}})'));
    els.forgetStats.onclick();
    assert.equal(JSON.parse(run("serialize()")).stats,undefined);
});

test("opt-in requests use mode filters and discard results after a mode switch",async()=>{
    const {els,run}=editor({});
    run(`globalThis.AbortSignal={timeout:()=>null}; globalThis.calls=[];
        globalThis.fetch=async (url,options)=>{
            calls.push([url,options]);
            return {ok:true,json:async()=>[{account_id:42,hero_id:1,wins:4,matches_played:8}]};
        };`);
    els.account.value="42";
    const pending=els.fetchStats.onclick();
    els.mode.onchange({target:{value:"rank"}});
    await pending;
    assert.equal(run("slots.stats"),undefined);
    await els.fetchStats.onclick();
    els.mode.onchange({target:{value:"brawl"}});
    await els.fetchStats.onclick();
    assert.match(run("calls[0][0]"),/account_ids=42&game_mode=normal&match_mode=unranked$/);
    assert.match(run("calls[1][0]"),/match_mode=ranked$/);
    assert.match(run("calls[2][0]"),/game_mode=street_brawl$/);
    assert.equal(run("calls[2][1].credentials"),"omit");
    assert.deepEqual(JSON.parse(run("serialize()")).stats,{rank:{1:[4,8]},brawl:{1:[4,8]}});
});

test("one explicit fetch powers multiple rules, extended JSON survives offline reload",async()=>{
    const storage={};
    const {els,run}=editor(storage);
    run("globalThis.AbortSignal={timeout:()=>null}; globalThis.requests=0;");
    run('globalThis.fetch=async()=>{requests++;return {ok:true,json:async()=>[1,2,3,4,6].map(hero_id=>({hero_id,account_id:42,matches:[987654321],wins:2,matches_played:6,kills:hero_id,deaths:2,assists:1,damage_per_min:100.5*hero_id,mvp_rank_counts:[hero_id,0,0],mvp_rated_matches:6}))}}');
    els.account.value="42";
    await els.fetchStats.onclick();
    els.category.value="1";els.category.onchange();
    assert.equal(els.rule.value,"16");
    els.countHeroes.value="3";els.generate.onclick();
    assert.deepEqual(Object.keys(run("picks")),["3","4","6"]);
    els.rule.value="27";els.rule.onchange();els.generate.onclick();
    assert.deepEqual(Object.keys(run("picks")),["3","4","6"]);
    assert.equal(run("requests"),1);
    const data=run("serialize(true)");
    assert.doesNotMatch(data,/account_id|987654321/);
    const restored=editor(storage);
    assert.deepEqual(JSON.parse(restored.run("serialize(true)")).stats.std[1],[2,6,null,null,1,2,1,100.5,null,null,null,null,1]);
    assert.throws(()=>restored.run('parseFile({std:[],rank:[],brawl:[],stats:{std:{1:[1,3,null,{},2,1,0,0,0,0,0,0,0]}}})'));
    restored.els.rule.value="21";restored.els.countHeroes.value="3";restored.els.generate.onclick();
    assert.equal(restored.els.tabs.children.length,6);
    restored.els.rule.value="25";restored.els.rule.onchange();restored.els.generate.onclick();
    assert.equal(restored.els.tabs.children.length,6);
    assert.match(restored.els.builderResult.textContent,/данных/);
});
test("editor works offline, hides irrelevant controls and derives from the open preset",()=>{
    const {els,run}=editor({});
    els.category.value='3';els.category.onchange();
    assert.equal(els.minField.hidden,true);
    assert.equal(els.generate.disabled,false);
    els.rule.value="47";els.rule.onchange();
    assert.match(els.builderInfo.textContent,/Стрелки/);
    els.countHeroes.value="3";els.generate.onclick();
    assert.deepEqual(Object.keys(run('picks')),['1','7','13']);
    els.category.value='5';els.category.onchange();
    assert.equal(els.countField.hidden,true);
    els.generate.onclick();
    assert.equal(Object.keys(run("picks")).length,35);
    els.category.value='2';els.category.onchange();
    assert.equal(els.targetField.hidden,false);
    assert.equal(els.generate.disabled,true);
});
