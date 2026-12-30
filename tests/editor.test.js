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
    els.tabs.children[4].onclick();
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
