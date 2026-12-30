// The fragment never goes to the static host. Only an explicit stats action calls the API.
(function () {
    "use strict";
    const filters = {
        std: "game_mode=normal&match_mode=unranked",
        rank: "game_mode=normal&match_mode=ranked",
        brawl: "game_mode=street_brawl"
    };
    const limit = 1024 * 1024;
    let opened, upload, download, lastID;
    function answer(id, value) {
        const text = "DLRP1:" + JSON.stringify({id, ...value});
        document.title = text;
        // Some client builds coalesce title changes. This second event is local too.
        try { history.replaceState(null,"","#" + encodeURIComponent(text)); } catch (_) {}
    }
    function sendPart(id, offset) {
        const part = download.data.slice(offset, offset + 1900);
        answer(id, {part, total:download.data.length, offset});
    }
    function result(id, data) {
        const encoded = encodeURIComponent(JSON.stringify(data));
        if (encoded.length > limit) return answer(id,{error:"size"});
        download = {id, data:encoded};
        sendPart(id,0);
    }
    function read(key) {
        const value = localStorage.getItem(key);
        if (value === null) return {rev:"", record:null};
        const item = JSON.parse(value);
        if (!item || !item.record || typeof item.rev !== "string" || !item.rev) throw Error("invalid");
        return item;
    }
    function save(q) {
        if (!opened || q.rev !== opened.rev) return {error:"conflict"};
        if (q.offset === 0) upload = {id:q.transfer, data:""};
        if (!upload || q.transfer !== upload.id || q.offset !== upload.data.length ||
            typeof q.part !== "string" || q.total > limit || q.offset + q.part.length > q.total)
            return {error:"protocol"};
        upload.data += q.part;
        if (upload.data.length < q.total) return {received:upload.data.length};
        const record = JSON.parse(decodeURIComponent(upload.data));
        upload = null;
        if (!record || record.v !== 1 || !record.slots) return {error:"protocol"};
        if (read(opened.key).rev !== q.rev) return {error:"conflict"};
        const raw = JSON.stringify({rev:q.transfer,record});
        localStorage.setItem(opened.key,raw);
        if (localStorage.getItem(opened.key) !== raw) return {error:"storage"};
        opened.rev = q.transfer;
        return {rev:q.transfer};
    }
    async function stats(q) {
        if (!Object.prototype.hasOwnProperty.call(filters,q.mode) ||
            !Number.isInteger(q.account) || q.account < 1 || q.account > 4294967295) return {error:"input"};
        const url = "https://api.deadlock-api.com/v1/players/hero-stats?account_ids=" + q.account + "&" + filters[q.mode];
        const control = new AbortController();
        const timer = setTimeout(() => control.abort(), 24000);
        try {
            const response = await fetch(url, {credentials:"omit", cache:"no-store", redirect:"error",
                referrerPolicy:"no-referrer", signal:control.signal});
            if (!response.ok) return {error:"http", status:response.status};
            const list = await response.json();
            if (!Array.isArray(list)) return {error:"format"};
            const rows = {};
            for (const item of list) {
                if (!item || item.account_id !== q.account || !Number.isInteger(item.hero_id) ||
                    item.hero_id < 1 || item.matches_played === 0) continue;
                const row = DLRPMetrics.snapshot(item);
                if (rows[item.hero_id] || !DLRPMetrics.valid(row)) return {error:"format"};
                rows[item.hero_id] = row;
            }
            if (!Object.keys(rows).length) return {error:"empty"};
            return {account:q.account,mode:q.mode,rows};
        } finally { clearTimeout(timer); }
    }
    async function receive() {
        let q;
        try { q = JSON.parse(decodeURIComponent(location.hash.slice(1))); } catch (_) { return; }
        if (!q || !/^[a-z0-9-]{1,80}$/.test(q.id) || lastID === q.id) return;
        lastID = q.id;
        try {
            if (q.op === "next") {
                if (!download || q.transfer !== download.id || !Number.isInteger(q.offset) ||
                    q.offset <= 0 || q.offset >= download.data.length) return answer(q.id,{error:"protocol"});
                return sendPart(q.id,q.offset);
            }
            if (q.op === "open" && /^(device|[1-9]\d{0,9})$/.test(q.scope)) {
                const key = "deadlock-roster-presets.v1." + q.scope;
                const saved = read(key);
                opened = {key,rev:saved.rev};
                return result(q.id,saved);
            }
            if (q.op === "put") return answer(q.id,save(q));
            if (q.op === "stats") {
                const data = await stats(q);
                if (q.id !== lastID) return;
                return data.error ? answer(q.id,data) : result(q.id,data);
            }
            answer(q.id,{error:"protocol"});
        } catch (_) { answer(q.id,{error:q.op === "stats" ? "network" : "storage"}); }
    }
    window.addEventListener("hashchange",receive);
    receive();
})();
