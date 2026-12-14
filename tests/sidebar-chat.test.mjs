import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

/**
 * The pet client is a hand-bundled browser module. Load the real
 * `sidebar-chat-core` region so the registration contract and the URL/round
 * helpers are the exact code the page executes.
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
    clientSource.slice(start, end) + "\nreturn { sidebarChatHistoryUrl, sidebarChatSendUrl, sidebarChatDeleteUrl, groupSidebarChatRounds, registerSidebarChatTab, sidebarChatRefreshEvents };"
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

test("sidebar chat routes stay owner-local and respect the configured history window", () => {
    const petId = "a b/主";
    const encoded = encodeURIComponent(petId);
    assert.equal(core.sidebarChatHistoryUrl(petId), "/dsh-pet-7340/chat?pet=" + encoded);
    assert.equal(core.sidebarChatHistoryUrl(petId).includes("rounds="), false);
    assert.equal(core.sidebarChatSendUrl("main"), "/dsh-pet-7340/chat?pet=main&surface=any");
    assert.equal(core.sidebarChatDeleteUrl("main", [41, 42]), "/dsh-pet-7340/chat?pet=main&ts=41&ts=42");
    assert.equal(core.sidebarChatDeleteUrl("main", []), "/dsh-pet-7340/chat?pet=main");
});

test("sidebar chat refresh events notify only current subscribers", () => {
    const seen = [];
    const unsubscribe = core.sidebarChatRefreshEvents.subscribe((petId) => seen.push(petId));
    core.sidebarChatRefreshEvents.publish("main");
    unsubscribe();
    core.sidebarChatRefreshEvents.publish("main");
    assert.deepEqual(seen, ["main"]);
});

test("sidebar chat groups stored messages into delete-sized rounds", () => {
    const rounds = core.groupSidebarChatRounds([
        { role: "user", content: "在吗", ts: 10 },
        { role: "assistant", content: "在的", ts: 10 },
        { role: "user", content: "今天累吗", ts: 20 },
        { role: "assistant", content: "有点", ts: 20 },
        { role: "user", content: "没有时间戳" },
        { role: "tool", content: "ignored", ts: 30 }
    ]);
    assert.equal(rounds.length, 3);
    assert.equal(rounds[0].ts, 10);
    assert.equal(rounds[0].user.text, "在吗");
    assert.equal(rounds[0].assistant.text, "在的");
    assert.equal(rounds[1].user.text, "今天累吗");
    assert.equal(rounds[1].assistant.text, "有点");
    assert.equal(rounds[2].ts, 0);
    assert.equal(rounds[2].user.text, "没有时间戳");
    assert.equal(rounds.some((round) => round.user?.text === "ignored"), false);
});

test("sidebar chat copy exists in both languages and keeps the history-view semantics", () => {
    const keys = [...new Set([...clientSource.matchAll(/\b(sidebarChat[A-Za-z0-9]+)\s*:/g)].map((match) => match[1]))];
    assert.ok(keys.length >= 20, "expected the sidebar chat locale key set");
    for (const key of keys) {
        const count = (clientSource.match(new RegExp("\\b" + key + "\\s*:", "g")) ?? []).length;
        assert.equal(count, 2, key + " must be defined in both zh and en");
    }
    assert.match(clientSource, /sidebarChatHistoryNote: "显示最近 \{n\} 轮；由设置页「历史查看条数」决定，不影响模型上下文。"/);
    assert.match(clientSource, /sidebarChatConfirmClear: "[^"]*QQ 对话不受影响/);
    assert.match(clientSource, /registerSidebarChatTab\(ctx, \{/);
});

test("sidebar chat component gets locale from its runtime and renders children through jsx-runtime props", () => {
    const states = [
        [{ id: "main", name: "絮" }],
        "main",
        [
            { role: "user", content: "在吗", ts: 10 },
            { role: "assistant", content: "在的", ts: 10 }
        ],
        5,
        false,
        false,
        false,
        "",
        [],
        null,
        ""
    ];
    let stateIndex = 0;
    let refCount = 0;
    const makePanel = buildSidebarChatPanel(
        () => [],
        async () => ({ ok: false }),
        async () => {}
    );
    const Panel = makePanel({
        // Real react/jsx-runtime's third argument is a key, never children.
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
        t: (key) => key
    });
    const tree = Panel();
    const textOf = (node) => {
        if (node === null || node === undefined || typeof node === "boolean") return "";
        if (typeof node === "string" || typeof node === "number") return String(node);
        if (Array.isArray(node)) return node.map(textOf).join(" ");
        if (typeof node === "object") return textOf(node.props?.children);
        return "";
    };
    const text = textOf(tree);
    assert.ok(stateIndex >= 10);
    assert.ok(refCount >= 4);
    assert.match(text, /在吗/);
    assert.match(text, /在的/);
    assert.match(text, /sidebarChatSend/);
    assert.notEqual(tree?.props?.children, undefined);
});
