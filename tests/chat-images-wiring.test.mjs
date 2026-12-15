import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const host = await readFile(new URL("../packages/core/lib/index.js", import.meta.url), "utf8");
const client = await readFile(new URL("../packages/core/lib/client.js", import.meta.url), "utf8");

test("host exposes stored-picture and screenshot endpoints with path-safe picture lookup", () => {
    assert.match(host, /ROUTE_PREFIX \+ "\/chat-image"/);
    assert.match(host, /ROUTE_PREFIX \+ "\/screen-shot"/);
    assert.match(host, /MEDIA_ID_RE\.test\(file\)/);
    assert.match(host, /const target = join\(PICTURE_DIR, file\)/);
    assert.match(host, /const captureScreenBytes = async \(\) =>/);
    assert.match(host, /kind: "file"[\s\S]{0,120}contentType:/);
    assert.match(host, /data: bytes\.toString\("base64"\)/);
});

test("user image references stay filename metadata instead of base64 in memory", () => {
    const drawer = host.slice(
        host.indexOf("const savePictureBuffer = async"),
        host.indexOf("const savePictureBase64 = async")
    );
    assert.ok(drawer.length > 0);
    assert.match(drawer, /return \{\s*file,/);
    assert.match(drawer, /description: pictureDescription/);
    assert.equal(drawer.includes("dataUrl"), false);
    assert.equal(drawer.includes("base64"), false);
    assert.match(host, /\.\.\.\(pictureMetas\.length > 0 \? \{ images: pictureMetas \} : \{\}\)/);
});

test("legacy chat popup wires picker, drag/drop, paste and screenshot", () => {
    assert.match(client, /fileInput\.type = "file";/);
    assert.match(client, /pickButton\.addEventListener\("click"/);
    assert.match(client, /root\.addEventListener\("drop"/);
    assert.match(client, /root\.addEventListener\("paste"/);
    assert.match(client, /const imageFiles = chatImageFilesFromClipboard\(event\.clipboardData\);/);
    assert.match(client, /shotButton\.addEventListener\("click"/);
    assert.match(client, /captureChatScreenshot\(\)\.then\(\(shot\) =>/);
});

test("screenshot helper posts to the host route and returns a previewable payload", async () => {
    const coreStart = client.indexOf("//#region sidebar-chat-core");
    const apiStart = client.indexOf("//#region sidebar-chat-api");
    const apiEnd = client.indexOf("//#endregion", apiStart);
    assert.notEqual(coreStart, -1);
    assert.notEqual(apiStart, -1);
    assert.notEqual(apiEnd, -1);
    const build = new Function(
        "flattenConfigPets",
        client.slice(coreStart, apiEnd) + "\nreturn captureChatScreenshot;"
    );
    const capture = build(() => []);
    const originalFetch = globalThis.fetch;
    const calls = [];
    try {
        globalThis.fetch = async (url, options) => {
            calls.push({ url, options });
            return {
                ok: true,
                json: async () => ({
                    ok: true,
                    image: { name: "screen.jpg", mime: "image/jpeg", data: "QUJD" }
                })
            };
        };
        const shot = await capture();
        assert.equal(calls[0].url, "/dsh-pet-7340/screen-shot");
        assert.equal(calls[0].options.method, "POST");
        assert.deepEqual(shot, {
            name: "screen.jpg",
            mime: "image/jpeg",
            data: "QUJD",
            dataUrl: "data:image/jpeg;base64,QUJD"
        });
        globalThis.fetch = async () => ({
            ok: true,
            json: async () => ({ ok: false, message: "unsupported" })
        });
        await assert.rejects(capture(), /unsupported/);
    } finally {
        globalThis.fetch = originalFetch;
    }
});
