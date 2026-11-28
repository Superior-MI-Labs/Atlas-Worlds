import test from "node:test";import assert from "node:assert/strict";import {createHash} from "node:crypto";import {readFileSync} from "node:fs";
test("vendored Atlas resolver bytes are the pinned upstream Git blobs",()=>{
 const pin=JSON.parse(readFileSync("public/atlas-sdk/UPSTREAM.json","utf8"));
 for(const f of pin.files){const bytes=readFileSync(f.target),hash=createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");assert.equal(hash,f.git_blob,f.source);}
});
