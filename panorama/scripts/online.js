// One HTTPS document, one in-flight request. Each message travels in the fragment.
var DLRPOnline = (function () {
    "use strict";
    const url = "https://theghost8.github.io/deadlock-roster-presets/bridge.html";
    const limit = 1024 * 1024;
    function accountID(value) {
        if (typeof value === "number" && !Number.isSafeInteger(value)) return 0;
        const s = String(value || "").trim();
        if (/^[1-9]\d{0,9}$/.test(s) && Number(s) <= 4294967295) return Number(s);
        if (!/^\d{17}$/.test(s)) return 0;
        // Don't round a 64-bit Steam ID in Panorama's Number type.
        const n = (Number(s.slice(0,7)) - 7656119) * 10000000000 + Number(s.slice(7)) - 7960265728;
        return n > 0 && n <= 4294967295 ? n : 0;
    }
    function detect(panel) {
        if (!panel) return 0;
        for (const field of ["accountid","steamid"]) {
            try {
                const value = accountID(panel[field]) || accountID(panel.GetAttributeString(field,""));
                if (value) return value;
            } catch (_) {}
        }
        return 0;
    }
    function connect(popup, panel) {
        const prefix = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2) + "-";
        let serial = 0, current;
        const nextID = () => prefix + (++serial);
        function done(job,error,value) {
            if (job !== current) return;
            current = null;
            if (job.timer !== undefined && typeof $.CancelScheduled === "function") $.CancelScheduled(job.timer);
            job.callback(error,value);
        }
        function receive(first,second) {
            const title = typeof second === "string" ? second : first;
            if (!current || typeof title !== "string" || !title.startsWith("DLRP1:") || title.length > 4096) return;
            let response;
            try { response = JSON.parse(title.slice(6)); } catch (_) { return; }
            if (!response || response.id !== current.id) return;
            done(current,response.error || "",response);
        }
        $.RegisterEventHandler("HTMLTitle",panel,receive);
        try {
            $.RegisterEventHandler("HTMLURLChanged",panel,(first,second) => {
                const addr = typeof second === "string" ? second : first;
                if (typeof addr !== "string" || !addr.startsWith(url + "#DLRP1") || addr.length > 4096) return;
                let title;
                try { title = decodeURIComponent(addr.slice(url.length + 1)); } catch (_) { return; }
                receive(title);
            });
        } catch (_) {}
        function request(body,callback) {
            if (current) return callback("busy");
            const job = current = {id:nextID(),callback};
            try {
                job.timer = $.Schedule(body.op === "stats" ? 30 : 9, () => {
                    if (popup.IsValid()) done(job,"timeout");
                });
                panel.SetURL(url + "#" + encodeURIComponent(JSON.stringify({id:job.id,...body})));
            } catch (_) { done(job,"panel"); }
        }
        function download(body,callback) {
            let buffer = "", transfer, size;
            function chunk(error,reply) {
                if (error) return callback(error,reply);
                if (!transfer) { transfer = reply.id; size = reply.total; }
                if (!Number.isInteger(size) || size > limit || size !== reply.total || reply.offset !== buffer.length ||
                    typeof reply.part !== "string" || !reply.part.length || buffer.length + reply.part.length > size)
                    return callback("protocol");
                buffer += reply.part;
                if (buffer.length < size) return request({op:"next",transfer,offset:buffer.length},chunk);
                let value;
                try { value = JSON.parse(decodeURIComponent(buffer)); } catch (_) { return callback("protocol"); }
                callback("",value);
            }
            request(body,chunk);
        }
        function write(record,rev,callback) {
            const data = encodeURIComponent(JSON.stringify(record)), transfer = nextID();
            if (data.length > limit) return callback("size");
            function send(offset) {
                const part = data.slice(offset,offset+1200);
                request({op:"put",rev,transfer,offset,total:data.length,part},(error,reply) => {
                    if (error) return callback(error);
                    const next = offset + part.length;
                    if (next === data.length) return callback(reply.rev === transfer ? "" : "protocol",transfer);
                    if (reply.received !== next) return callback("protocol");
                    send(next);
                });
            }
            send(0);
        }
        return {
            open:(scope,cb) => download({op:"open",scope},cb),
            refresh:(account,mode,cb) => download({op:"stats",account,mode},cb),
            write
        };
    }
    return {accountID,detect,connect};
})();
