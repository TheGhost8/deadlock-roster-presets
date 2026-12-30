const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const code = fs.readFileSync("panorama/scripts/selection.js","utf8");
const ctx = vm.createContext({});
const engine = vm.runInContext(code + "\nDLRPSelection",ctx);
const now = 1800000000;
vm.runInContext("Date.now=()=>1800000000000",ctx);
const pool = [...fs.readFileSync("panorama/scripts/dl_rosters.js","utf8").matchAll(/^\s+(\d+): \["hero_/gm)].map(m=>m[1]);
const options = {count:3,min:1,rate:50,target:15,days:30,role:"Healer",level:"3"};
const source = pool.slice(0,5), used = pool.slice(0,10);
function rich(i,wins,games) {
    return engine.snapshot({
        wins, matches_played:games, last_played:now-i*86400, time_played:100*i,
        kills:i*games, deaths:games, assists:i*games, accuracy:i/100,
        damage_per_min:100*i, networth_per_min:i, obj_damage_per_min:2*i,
        total_player_damage_taken:i*1000, mvp_rated_matches:games, mvp_rank_counts:[i%games,0,0]
    });
}
const rows = Object.fromEntries(pool.map((key,i)=>{
    const g=i%2 ? 10 : 30;
    return [key,rich(i+1,i<4 ? 0 : i<8 ? g : i%4<2 ? g-2 : 1,g)];
}));
function pick(id,extra={},stats=rows,available=pool) {
    return Array.from(engine.pick(id,{...options,...extra},available,stats,source,used).ids);
}
test("single-file editor embeds the same code as Panorama",()=>{
    assert.ok(fs.readFileSync("dist/Presets.html","utf8").includes(code));
    assert.equal(pool.length,44);
    assert.deepEqual(pick(46,{count:44},{}).sort(),pool.slice().sort());
});
test("all 59 choices generate valid unique results without mutating input",()=>{
    const expected=[[1,10],[12,27],[38,48],[50,54],[75,88],[93,95]]
        .flatMap(([a,b])=>Array.from({length:b-a+1},(_,i)=>a+i));
    const actual=Array.from(engine.categories.flatMap(c=>c.ids)).sort((a,b)=>a-b);
    assert.deepEqual(actual,expected);
    const before=JSON.stringify({pool,rows,source,used});
    for(const id of actual){
        const result=engine.pick(id,options,pool,rows,source,used);
        assert.match(result.name,/^[a-zA-Zа-яА-ЯёЁ0-9 ._+&-]{1,20}$/,String(id));
        assert.equal(new Set(result.ids).size,id===93?34:id===94?39:id===95?0:3,String(id));
        assert.ok(result.ids.every(key=>pool.includes(key)));
    }
    assert.equal(JSON.stringify({pool,rows,source,used}),before);
});
test("thresholds are strict, closest below excludes completed goals and rates use fractions",()=>{
    const data={1:[4,10],2:[5,10],3:[3,10],4:[1,10],6:[2,10],7:[9,10]};
    assert.deepEqual(pick(40,{target:5},data),["1","3","6"]);
    assert.deepEqual(pick(41,{target:5},data),["4","6","3"]);
    assert.deepEqual(pick(45,{},data),["1","3","6"]);
    assert.deepEqual(pick(43,{},data),["4","6","3"]);
    assert.throws(()=>pick(44,{},data),/героев: 1/);
    assert.throws(()=>pick(39,{target:10},data),/героев: 0/);
    assert.throws(()=>pick(85,{target:10},data),/героев: 0/);
    assert.throws(()=>pick(86,{target:10},data),/героев: 0/);
    assert.throws(()=>pick(40,{target:""}));
    assert.throws(()=>pick(45,{rate:101}));
    assert.throws(()=>pick(88,{days:-1}));
    assert.throws(()=>pick(1,{min:1.9}));
    assert.throws(()=>pick(46,{count:2}));
    assert.throws(()=>pick(46,{count:45}));
});
test("old snapshots, missing data, zero deaths and time boundaries",()=>{
    const data={1:rich(30,8,10),2:rich(31,8,10),3:rich(29,8,10),4:rich(32,8,10),6:[10,10]};
    assert.deepEqual(pick(7,{},data),["6","1","2"]);
    assert.deepEqual(pick(87,{},data),["1","2","4"]);
    assert.deepEqual(pick(48,{},data).sort(),["1","2","4"]);
    assert.deepEqual(pick(12,{},data),["4","2","1"]);
    assert.deepEqual(pick(13,{},data),["3","1","2"]);
    assert.deepEqual(pick(23,{},data),["4","2","1"]);
    assert.deepEqual(pick(24,{},data),["3","1","2"]);
    data[3][5]=0;
    assert.deepEqual(pick(16,{},data),["3","4","2"]);
    assert.deepEqual(pick(19,{},data),["3","1","2"]);
    assert.throws(()=>pick(16,{}, {1:[0,1]}),/данных/);
    assert.throws(()=>pick(9,{},{}),/данных/);
    assert.equal(engine.snapshot({wins:0,matches_played:1,mvp_rank_counts:[0],mvp_rated_matches:0}).length,2);
});
test("offline selections respect pools, roles, releases and complements",()=>{
    assert.ok(pick(47,{},{}).every(key=>source.includes(key)));
    assert.deepEqual(pick(93,{},{}),pool.slice(10));
    assert.deepEqual(pick(94,{},{}),pool.slice(5));
    assert.deepEqual(pick(84,{},{}),["87","86","78"]);
    assert.deepEqual(pick(84,{}, {},pool.filter(k=>k!=="86")),["87","78","85"]);
    const healers=pick(75,{count:6},{});
    assert.ok(pick(54,{},{}).every(k=>healers.includes(k)));
    assert.throws(()=>pick(75,{count:7},{}),/героев: 6/);
    assert.throws(()=>engine.pick(94,options,pool,{},[],[]),/непустой/);
    assert.throws(()=>pick(93,{}, {},pool.slice(0,12)),/хотя бы 3/);
});

test("the published helper uses the editor's exact numeric data projection",()=>{
    const part=code.slice(code.indexOf("    const metrics ="),code.indexOf("    const categories ="));
    assert.ok(part.includes("function snapshot("));
    assert.ok(fs.readFileSync("docs/metrics.js","utf8").includes(part));
});
