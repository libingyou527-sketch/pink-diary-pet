import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

/**
 * The pet client is a hand-bundled browser module. Load the real
 * `sidebar-chat-core` region so route, memory and timeline helpers are the
 * exact code the page executes.
 */
const clientSource = await readFile(
    new URL("../packages/core/lib/client.js", import.meta.url),
    "utf8"
);
const start = clientSource.indexOf("//#region sidebar-chat-core");
const end = clientSource.indexOf("//#endregion", start);
assert.notEqual(start, -1, "client.js must keep the sidebar-chat-core region");
assert.notEqual(end, -1, "client.js must close the sidebar-chat-core region");
const core = new Function(
    clientSource.slice(start, end) + "\nreturn { SIDEBAR_MEMORY_ROUTE, SIDEBAR_CHAT_VISIBLE_INITIAL, SIDEBAR_CHAT_VISIBLE_STEP, sidebarChatSendUrl, sidebarChatImageUrl, sidebarChatImagesOf, sidebarChatMemoryMessages, sidebarChatVisibleSlice, sidebarChatBuildTimeline, sidebarChatContentParts, sidebarChatAudioSource, chatImageMediaType, chatImageFilesFromFileList, chatImageFilesFromClipboard, readChatImageFile, registerSidebarChatTab, sidebarChatRefreshEvents };"
)();
const uiStart = clientSource.indexOf("//#region sidebar-chat-ui");
const uiEnd = clientSource.indexOf("//#endregion", uiStart);
assert.notEqual(uiStart, -1, "client.js must keep the sidebar-chat-ui region");
assert.notEqual(uiEnd, -1, "client.js must close the sidebar-chat-ui region");
const buildSidebarChatPanel = new Function(
    "flattenConfigPets",
    "sendChat",
    "playReplyVoice",
    clientSource.slice(start, uiEnd) + "\nreturn makeSidebarChatPanel;"
);

function walk(node, visit) {
    if (node === null || node === undefined || typeof node === "boolean") return;
    if (Array.isArray(node)) {
        for (const item of node) walk(item, visit);
        return;
    }
    if (typeof node === "object") {
        visit(node);
        if (node.props?.children !== undefined) walk(node.props.children, visit);
    }
}

function textOf(node) {
    if (node === null || node === undefined || typeof node === "boolean") return "";
    if (typeof node === "string" || typeof node === "number") return String(node);
    if (Array.isArray(node)) return node.map(textOf).join(" ");
    if (typeof node === "object") return textOf(node.props?.children);
    return "";
}

function panelStates(overrides = {}) {
    // Order must match makeSidebarChatPanel's useState calls.
    return [
        overrides.pets ?? [],
        overrides.petId ?? "",
        overrides.memory ?? null,
        overrides.loading ?? false,
        overrides.sending ?? false,
        overrides.error ?? "",
        overrides.loadError ?? "",
        overrides.visibleCount ?? 10,
        overrides.draft ?? "",
        overrides.pendingImages ?? [],
        overrides.capturing ?? false,
        overrides.dragOver ?? false
    ];
}

function renderPanel(states) {
    let stateIndex = 0;
    let refCount = 0;
    const makePanel = buildSidebarChatPanel(
        () => [],
        async () => ({ ok: false }),
        async () => {}
    );
    const Panel = makePanel({
        h: (type, props) => ({ type, props: props ?? {} }),
        useState(initial) {
            const value = states[stateIndex];
            stateIndex += 1;
            return [value === undefined ? initial : value, () => {}];
        },
        useEffect() {},
        useRef(initial) {
            refCount += 1;
            return { current: initial };
        },
        memeImageUrl: (name, base, root) => base + "/pic/memes/" + encodeURIComponent(root) + "/" + encodeURIComponent(name) + ".png",
        t: (key) => key
    });
    return { tree: Panel(), stateIndex, refCount };
}

function makeMessages(prefix, count, startTs) {
    return Array.from({ length: count }, (_, index) => ({
        role: index % 2 === 0 ? "user" : "assistant",
        content: prefix + "-" + index,
        ts: startTs + index * 60_000,
        source: "local"
    }));
}

function memoryFixture() {
    const mainMessages = makeMessages("main", 15, 1_760_000_000_000);
    mainMessages[11].source = "qq";
    mainMessages[12].images = [{ file: "picture-old.webp", description: "旧图" }];
    mainMessages[13].meme = "cat";
    const sideMessages = makeMessages("side", 4, 1_760_000_000_000);
    return {
        ok: true,
        path: "C:/tmp/memory.json",
        mtime: 1,
        data: {
            main: { main: { messages: mainMessages } },
            kind: { side: { messages: sideMessages } }
        }
    };
}

const petsFixture = [
    { id: "main", name: "絮", assetRoot: "main" },
    { id: "side", name: "小蓝", assetRoot: "kind" }
];

test("sidebar tab registration uses the DSH tab contract and disposes both registrations", () => {
    let definition;
    let slotRegistration;
    let slotComponent;
    let injectName;
    let injectCallback;
    let disposeTypeCalls = 0;
    let disposeSlotCalls = 0;
    const component = () => null;
    const guide = [{ id: "pet-chat", order: 400, title: () => "Pet chat", description: () => "Chat" }];
    const ctx = {
        get(name) {
            assert.equal(name, "sidebarRightTabs");
            return {
                register(input) {
                    definition = input;
                    return () => { disposeTypeCalls += 1; };
                }
            };
        },
        slots: {
            inject(name, callback) {
                injectName = name;
                injectCallback = callback;
                return () => { disposeSlotCalls += 1; };
            },
            register(input, comp) {
                slotRegistration = input;
                slotComponent = comp;
                return () => {};
            }
        }
    };

    const dispose = core.registerSidebarChatTab(ctx, {
        id: "dsh-xilian-core/pet-chat",
        kind: "xilian-pet-chat",
        title: () => "Pet chat",
        guide,
        component
    });
    assert.equal(definition.id, "dsh-xilian-core/pet-chat");
    assert.equal(definition.kind, "xilian-pet-chat");
    assert.equal(definition.guide, guide);
    assert.equal(typeof definition.title(), "string");
    assert.equal(injectName, "sidebar.right.pane.tab");
    assert.equal(typeof injectCallback, "function");

    const generator = injectCallback();
    assert.notEqual(generator.next().done, true);
    assert.equal(slotRegistration.name, "sidebar.right.pane.tab");
    assert.equal(slotRegistration.key, "dsh-xilian-core/pet-chat");
    assert.equal(slotRegistration.order, 100);
    assert.equal(slotComponent, component);

    dispose();
    assert.equal(disposeTypeCalls, 1);
    assert.equal(disposeSlotCalls, 1);
});

test("sidebar tab registration is optional when sidebarRightTabs is absent", () => {
    const originalWarn = console.warn;
    let warned = "";
    let injected = false;
    console.warn = (...args) => { warned += args.map(String).join(" "); };
    try {
        const dispose = core.registerSidebarChatTab({
            get: () => undefined,
            slots: {
                inject() {
                    injected = true;
                    return () => {};
                }
            }
        }, {
            id: "tab",
            kind: "kind",
            title: () => "title",
            guide: [],
            component: () => null
        });
        assert.equal(typeof dispose, "function");
        assert.equal(injected, false);
        assert.match(warned, /sidebarRightTabs/);
        dispose();
    } finally {
        console.warn = originalWarn;
    }
});

test("sidebar chat sends through /chat and reads the memory snapshot directly", () => {
    const petId = "a b/主";
    assert.equal(core.SIDEBAR_MEMORY_ROUTE, "/dsh-pet-memory");
    assert.equal(core.sidebarChatSendUrl(petId), "/dsh-pet-7340/chat?pet=" + encodeURIComponent(petId) + "&surface=any");
    assert.equal(core.sidebarChatSendUrl("main").includes("rounds="), false);
    assert.equal(core.sidebarChatImageUrl("picture-a b.webp"), "/dsh-pet-7340/chat-image?file=picture-a%20b.webp");
    assert.equal(core.SIDEBAR_CHAT_VISIBLE_INITIAL, 10);
    assert.equal(core.SIDEBAR_CHAT_VISIBLE_STEP, 20);
});

test("sidebar chat refresh events notify only current subscribers", () => {
    const seen = [];
    const unsubscribe = core.sidebarChatRefreshEvents.subscribe((petId) => seen.push(petId));
    core.sidebarChatRefreshEvents.publish("main");
    unsubscribe();
    core.sidebarChatRefreshEvents.publish("main");
    assert.deepEqual(seen, ["main"]);
});

test("memory snapshot extraction is scoped to the selected pet and entry", () => {
    const payload = memoryFixture();
    const main = core.sidebarChatMemoryMessages(payload, "main", "main");
    const side = core.sidebarChatMemoryMessages(payload, "side", "kind");
    assert.equal(main.length, 15);
    assert.equal(main[0].content, "main-0");
    assert.equal(side.length, 4);
    assert.equal(side[0].content, "side-0");
    assert.equal(main.some((message) => String(message.content).startsWith("side")), false);
    assert.equal(core.sidebarChatMemoryMessages(payload, "side", "missing-root").length, 4);
    assert.deepEqual(core.sidebarChatMemoryMessages(payload, "ghost", "main"), []);
    assert.deepEqual(core.sidebarChatMemoryMessages({ ok: false, error: "missing" }, "main", "main"), []);
});

test("visible slice starts at ten latest messages and exposes older messages in steps of twenty", () => {
    const messages = Array.from({ length: 45 }, (_, index) => index);
    const first = core.sidebarChatVisibleSlice(messages, 10);
    assert.deepEqual(first.visible, messages.slice(-10));
    assert.equal(first.hasOlder, true);
    const afterClick = core.sidebarChatVisibleSlice(messages, 10 + 20);
    assert.equal(afterClick.visible.length, 30);
    assert.equal(afterClick.visible[0], 15);
    assert.equal(afterClick.hasOlder, true);
    const afterSecondClick = core.sidebarChatVisibleSlice(messages, 10 + 20 + 20);
    assert.equal(afterSecondClick.visible.length, 45);
    assert.equal(afterSecondClick.hasOlder, false);
    assert.equal(core.sidebarChatVisibleSlice(messages, 0).hasOlder, true);
});

test("message timeline keeps day separators, time gaps, emoji parts and audio sources", () => {
    const dayStart = new Date(2026, 0, 1, 10, 0, 0).getTime();
    const messages = [
        { role: "user", content: "a", ts: dayStart },
        { role: "assistant", content: "b", ts: dayStart + 30 * 60_000 },
        { role: "user", content: "c", ts: dayStart + 3 * 60 * 60_000 },
        { role: "assistant", content: "d", ts: dayStart + 24 * 60 * 60_000 }
    ];
    const items = core.sidebarChatBuildTimeline(messages);
    assert.deepEqual(items.map((item) => item.type), ["day", "message", "message", "time", "message", "day", "message"]);
    assert.equal(items[0].ts, dayStart);
    assert.equal(items[3].ts, messages[2].ts);

    const { text, parts } = core.sidebarChatContentParts("[01-02 03:04:05] 你好[表情:开心]！");
    assert.equal(text, "你好[表情:开心]！");
    assert.deepEqual(parts.map((part) => part.type), ["text", "emoji", "text"]);
    assert.equal(parts[1].name, "开心");
    assert.equal(core.sidebarChatAudioSource({ audioUrl: "voice.wav" }), "voice.wav");
    assert.equal(core.sidebarChatAudioSource({}), "");
});

test("chat image helpers restrict file types and read clipboard files/items", () => {
    assert.equal(core.chatImageMediaType({ name: "A.PNG", type: "" }), "image/png");
    assert.equal(core.chatImageMediaType({ name: "b.jpeg", type: "image/jpg" }), "image/jpeg");
    assert.equal(core.chatImageMediaType({ name: "c.webp", type: "image/webp" }), "image/webp");
    assert.equal(core.chatImageMediaType({ name: "d.gif", type: "" }), "image/gif");
    assert.equal(core.chatImageMediaType({ name: "e.svg", type: "image/svg+xml" }), undefined);
    assert.equal(core.chatImageMediaType({ name: "notes.txt", type: "text/plain" }), undefined);
    const png = { name: "a.png", type: "image/png" };
    const txt = { name: "a.txt", type: "text/plain" };
    assert.deepEqual(core.chatImageFilesFromFileList([png, txt]), [png]);
    const itemPng = { name: "b.png", type: "" };
    const fromItems = core.chatImageFilesFromClipboard({
        files: [],
        items: [
            { kind: "string", getAsFile: () => null },
            { kind: "file", getAsFile: () => itemPng }
        ]
    });
    assert.deepEqual(fromItems, [itemPng]);
    assert.deepEqual(core.chatImageFilesFromClipboard({ files: [png], items: [] }), [png]);
    assert.deepEqual(core.chatImageFilesFromClipboard({ files: [], items: [{ kind: "file", getAsFile: () => txt }] }), []);
    assert.deepEqual(core.chatImageFilesFromClipboard(null), []);
});

test("readChatImageFile rejects unsupported and oversized files before reading", async () => {
    await assert.rejects(
        core.readChatImageFile({ name: "notes.txt", type: "text/plain" }),
        (error) => error.code === "type"
    );
    await assert.rejects(
        core.readChatImageFile({ name: "huge.png", type: "image/png", size: 12 * 1024 * 1024 + 1 }),
        (error) => error.code === "size"
    );
});

test("sidebar memory UI copy exists in both languages and no old deletion/history-note copy remains", () => {
    const keys = [...new Set([...clientSource.matchAll(/\b(sidebarChat[A-Za-z0-9]+)\s*:/g)].map((match) => match[1]))];
    assert.ok(keys.length >= 20, "expected the sidebar chat locale key set");
    for (const key of keys) {
        const count = (clientSource.match(new RegExp("\\b" + key + "\\s*:", "g")) ?? []).length;
        assert.equal(count, 2, key + " must be defined in both zh and en");
    }
    assert.match(clientSource, /sidebarChatLoadOlder: "加载更早的记录"/);
    assert.match(clientSource, /sidebarChatLoadOlder: "Load older messages"/);
    assert.match(clientSource, /SIDEBAR_CHAT_VISIBLE_INITIAL = 10/);
    assert.match(clientSource, /SIDEBAR_CHAT_VISIBLE_STEP = 20/);
    assert.doesNotMatch(clientSource, /chatMemoryRounds|chatMemory: "历史查看条数"|sidebarChatHistoryNote/);
    assert.doesNotMatch(clientSource, /sidebarChatDeleteSelected|sidebarChatClearHistory|sidebarChatConfirm|sidebarChatSelectRound/);
    assert.doesNotMatch(clientSource, /删除桌宠的本地对话历史|View or delete your pet/);
    assert.match(clientSource, /registerSidebarChatTab\(ctx, \{/);
});

test("sidebar panel renders the selected pet memory, images, memes and load-older control", () => {
    const memory = memoryFixture();
    const { tree, stateIndex, refCount } = renderPanel(panelStates({
        pets: petsFixture,
        petId: "main",
        memory,
        visibleCount: 10
    }));
    assert.equal(stateIndex, 12);
    assert.ok(refCount >= 10);
    const nodes = [];
    walk(tree, (node) => nodes.push(node));
    const content = textOf(tree);
    assert.equal(content.includes("main-14"), true);
    assert.equal(content.includes("main-5"), true);
    assert.equal(content.includes("main-4"), false);
    assert.equal(content.includes("side-0"), false);
    assert.equal(content.includes("side-3"), false);
    assert.equal(nodes.filter((node) => typeof node.props?.["data-role"] === "string").length, 10);
    assert.equal(nodes.some((node) => node.type === "button" && node.props.children === "sidebarChatLoadOlder"), true);
    assert.equal(nodes.some((node) => node.type === "input" && node.props.type === "checkbox"), false);
    assert.equal(nodes.some((node) => node.type === "button" && /^(sidebarChatDelete|sidebarChatClear|sidebarChatConfirm)/.test(String(node.props.children))), false);

    const imageSrcs = nodes.filter((node) => node.type === "img").map((node) => node.props.src);
    assert.ok(imageSrcs.includes("/dsh-pet-7340/chat-image?file=picture-old.webp"));
    assert.ok(imageSrcs.includes("/dsh-pet-7340/pic/memes/main/cat.png"));
    assert.equal(nodes.some((node) => node.type === "a" && node.props.href === "/dsh-pet-7340/chat-image?file=picture-old.webp"), true);
    assert.equal(nodes.some((node) => node.type === "input" && node.props.type === "file" && node.props.accept === "image/png,image/jpeg,image/webp,image/gif" && node.props.multiple === true), true);
    assert.equal(nodes.some((node) => node.type === "button" && node.props.children === "sidebarChatUploadImage"), true);
    assert.equal(nodes.some((node) => node.type === "button" && node.props.children === "sidebarChatScreenshot"), true);
    assert.equal(typeof tree.props.onDragOver, "function");
    assert.equal(typeof tree.props.onDrop, "function");
    assert.equal(typeof tree.props.onPaste, "function");

    const rootChildren = tree.props.children;
    const toolsIndex = rootChildren.findIndex((node) => node?.props?.className === "dsh-xilian-chat-tools");
    const composerIndex = rootChildren.findIndex((node) => node?.props?.className === "dsh-xilian-chat-composer");
    assert.ok(toolsIndex > -1 && composerIndex > -1 && toolsIndex < composerIndex, "upload/screenshot tools must sit above the input");
});

test("loading more reveals older messages and hides the load-older control at the end", () => {
    const memory = memoryFixture();
    const loaded = renderPanel(panelStates({
        pets: petsFixture,
        petId: "main",
        memory,
        visibleCount: 15
    }));
    const loadedNodes = [];
    walk(loaded.tree, (node) => loadedNodes.push(node));
    assert.equal(loadedNodes.filter((node) => typeof node.props?.["data-role"] === "string").length, 15);
    assert.equal(loadedNodes.some((node) => node.type === "button" && node.props.children === "sidebarChatLoadOlder"), false);
    assert.match(textOf(loaded.tree), /main-0/);
});

test("sidebar panel can render the second pet memory without leaking main pet history", () => {
    const { tree } = renderPanel(panelStates({
        pets: petsFixture,
        petId: "side",
        memory: memoryFixture(),
        visibleCount: 10
    }));
    const content = textOf(tree);
    assert.equal(content.includes("side-0"), true);
    assert.equal(content.includes("side-3"), true);
    assert.equal(content.includes("main-14"), false);
    const nodes = [];
    walk(tree, (node) => nodes.push(node));
    assert.equal(nodes.filter((node) => typeof node.props?.["data-role"] === "string").length, 4);
});
