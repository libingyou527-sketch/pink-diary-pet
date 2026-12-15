;(()=>{

//#region src/shared/pickers.ts
const pick = (pool, exclude) => {
	const entries = exclude ? pool.filter((n) => n !== exclude) : pool;
	const src = entries.length ? entries : pool;
	return src[Math.floor(Math.random() * src.length)];
};
const pickSlot = (slot, exclude) => {
	if (typeof slot === "string") return slot;
	const entries = exclude === void 0 ? slot : slot.filter((n) => n !== exclude);
	const src = entries.length ? entries : slot;
	return src[Math.floor(Math.random() * src.length)];
};
const slotIncludes = (slot, anim) => typeof slot === "string" ? slot === anim : slot.includes(anim);
const poolIncludes = (pool, anim) => pool.some((slot) => slotIncludes(slot, anim));
const isEventAnim = (events, anim) => events ? Object.values(events).some((pool) => poolIncludes(pool, anim)) : false;
const nextWorkStatusAnim = (pool, current) => {
	const idx = pool.findIndex((slot$1) => slotIncludes(slot$1, current));
	if (idx === -1) return null;
	const slot = pool[idx];
	if (!Array.isArray(slot) || slot.length <= 1) return null;
	return pickSlot(slot, current);
};
const randomBetween = (min, max) => Math.floor(min + Math.random() * (max - min));
const pickWeightedCategory = (categories, facing) => {
	const cats = categories.filter((c) => c.actions.length > 0);
	if (!cats.length) return null;
	const filtered = cats.filter((c) => !(c.noMirror && facing === "right"));
	const eligible = filtered.length ? filtered : cats;
	const totalW = eligible.reduce((s, c) => s + c.weight, 0) || 1;
	let t = Math.random() * totalW;
	for (const c of eligible) {
		t -= c.weight;
		if (t <= 0) return c;
	}
	return eligible[eligible.length - 1];
};
const rollKind = (roll, w, opts) => {
	const turn = opts?.fixed ? 0 : w.turn;
	const move = opts?.fixed ? 0 : w.move;
	const topEnd = (w.idle + turn + move) / 100;
	if (roll < w.idle / 100) return "idle";
	if (roll < (w.idle + turn) / 100) return "turn";
	if (roll < topEnd) return "move";
	return "action";
};
const pickCategoryAction = (categories, idlePool, facing, current) => {
	const cat = pickWeightedCategory(categories, facing);
	if (!cat) return {
		id: "FALLBACK",
		name: pick(idlePool, current)
	};
	return {
		id: cat.id,
		name: pick(cat.actions, current)
	};
};

//#endregion
//#region src/shared/displays.ts
const rectRight = (r) => r.x + r.width;
const rectBottom = (r) => r.y + r.height;
const pointInRect = (r, x, y) => x >= r.x && x < rectRight(r) && y >= r.y && y < rectBottom(r);
const rectAtPoint = (rects, x, y) => {
	for (const r of rects) if (pointInRect(r, x, y)) return r;
	return null;
};

//#endregion
//#region src/shared/motion.ts
const planMove = (o) => {
	const side = o.sideAllow ?? 0;
	const distance = randomBetween(o.minDist, o.maxDist);
	const target = o.cx + o.dir * distance;
	if (o.areas && o.areas.length > 0) {
		const bodyHalf = o.halfW - side;
		if (!rectAtPoint(o.areas, target - bodyHalf - o.margin, o.cy)) return null;
		if (!rectAtPoint(o.areas, target + bodyHalf + o.margin, o.cy)) return null;
	} else {
		const leftBound = o.margin + o.halfW - side;
		const rightBound = o.W - o.margin - o.halfW + side;
		if (target < leftBound || target > rightBound) return null;
	}
	return {
		startRatio: o.cx / o.W,
		startYRatio: o.cy / o.H,
		targetRatio: target / o.W,
		totalRatio: Math.abs(target - o.cx) / o.W
	};
};

//#endregion
//#region src/shared/config.ts
const PET_DISPLAYS = [
	"web",
	"desktop",
	"both",
	"none"
];
const isWebVisible = (display) => display === "web" || display === "both";
function flattenConfigPets(merged) {
	const out = [];
	for (const [entry, conf] of Object.entries(merged)) {
		const list = Array.isArray(conf?.pets) ? conf.pets : [];
		for (const p of list) out.push({
			...p,
			animations: conf.animations,
			animationWeights: conf.animationWeights,
			eventsRefreshSec: conf.eventsRefreshSec,
			physics: conf.physics,
			font: conf.font,
			confineToScreen: conf.confineToScreen,
			workStatusTexts: conf.workStatusTexts,
			whisperModel: conf.whisperModel,
			chatModel: conf.chatModel,
			assetRoot: entry,
			extra: entry !== "main"
		});
	}
	return out;
}

//#endregion
//#region src/shared/balance/tone.ts
const QUOTA_WARN_PERCENT = 70;
const QUOTA_CRIT_PERCENT = 90;
function quotaTone(percent) {
	if (percent >= QUOTA_CRIT_PERCENT) return "crit";
	if (percent >= QUOTA_WARN_PERCENT) return "warn";
	return "ok";
}

//#endregion
//#region src/shared/balance/parse.ts
/**
* 可选数字：缺省 → undefined；出现但非法 → null（调用方据此整拍跳过——不把 NaN/字符串送进展示层）。
*/
function optNum(value) {
	if (value === void 0 || value === null) return void 0;
	const n = Number(value);
	return Number.isFinite(n) ? n : null;
}
function toBalanceState(raw) {
	if (!raw || typeof raw !== "object") return null;
	const r = raw;
	const provider = String(r.provider ?? "unknown");
	if (r.ok !== true) {
		const reason = r.reason === "unsupported" || r.reason === "credential-missing" || r.reason === "fetch-error" ? r.reason : "fetch-error";
		return {
			provider,
			ok: false,
			reason,
			message: typeof r.message === "string" ? r.message : void 0
		};
	}
	const d = r.data;
	if (!d || typeof d !== "object") return null;
	if (r.shape === "windows") {
		const monthly = optNum(d.monthly);
		const rolling = optNum(d.rolling);
		const weekly = optNum(d.weekly);
		const rollingCapUsd = optNum(d.rollingCapUsd);
		const weeklyCapUsd = optNum(d.weeklyCapUsd);
		const monthlyCapUsd = optNum(d.monthlyCapUsd);
		if (monthly === void 0 || monthly === null) return null;
		if (rolling === null || weekly === null || rollingCapUsd === null || weeklyCapUsd === null || monthlyCapUsd === null) return null;
		return {
			provider,
			shape: "windows",
			ok: true,
			rolling,
			weekly,
			monthly,
			rollingCapUsd,
			weeklyCapUsd,
			monthlyCapUsd,
			rollingLabel: typeof d.rollingLabel === "string" && d.rollingLabel.length > 0 ? d.rollingLabel : void 0,
			rollingResetsAt: typeof d.rollingResetsAt === "string" ? d.rollingResetsAt : void 0,
			weeklyResetsAt: typeof d.weeklyResetsAt === "string" ? d.weeklyResetsAt : void 0,
			monthlyResetsAt: typeof d.monthlyResetsAt === "string" ? d.monthlyResetsAt : void 0
		};
	}
	if (r.shape === "money") {
		const raw$1 = Array.isArray(d.wallets) ? d.wallets : [];
		const wallets = [];
		for (const item of raw$1) {
			if (!item || typeof item !== "object") continue;
			const w = item;
			if (typeof w.currency !== "string" || w.currency.length === 0) continue;
			if (typeof w.total !== "string" || w.total.length === 0) continue;
			wallets.push({
				currency: w.currency,
				total: w.total,
				granted: typeof w.granted === "string" && w.granted.length > 0 ? w.granted : "0.00",
				toppedUp: typeof w.toppedUp === "string" && w.toppedUp.length > 0 ? w.toppedUp : "0.00",
				fullBalance: typeof w.fullBalance === "string" && w.fullBalance.length > 0 ? w.fullBalance : void 0
			});
		}
		if (wallets.length === 0) return null;
		return {
			provider,
			shape: "money",
			ok: true,
			wallets,
			tier: d.tier === "peak" || d.tier === "idle" ? d.tier : void 0
		};
	}
	if (r.shape === "points") {
		if (typeof d.unit !== "string" || d.unit.length === 0) return null;
		if (typeof d.total !== "string" || d.total.length === 0) return null;
		return {
			provider,
			shape: "points",
			ok: true,
			points: {
				unit: d.unit,
				total: d.total,
				full: typeof d.full === "string" && d.full.length > 0 ? d.full : void 0
			}
		};
	}
	return null;
}

//#endregion
//#region src/shared/balance/handlers/money.ts
/**
* money：各币种按**自己的基准**（`fullBalance`）算「剩余比例」，再相加折算成已用百分比。
* 没有基准的币种跳过（不参与折算，不替它猜一个）；一个带基准的都没有 → undefined（不播档位）。
*/
function moneyPercent(v) {
	let remaining = 0;
	let based = 0;
	for (const w of v.wallets ?? []) {
		const total = Number(w.total);
		const full = Number(w.fullBalance);
		if (!Number.isFinite(total) || !Number.isFinite(full) || full <= 0) continue;
		remaining += total / full;
		based++;
	}
	if (based === 0) return void 0;
	return Math.max(0, Math.min(100, 100 - remaining * 100));
}
/**
* money：一行「余额（峰/谷）¥x.xx」。
*
* 只显示 `total !== 0` 的币种（**负数要显示**——透支是真的欠钱；正好 0 的不占地方），
* CNY 优先，用符号拼、`/` 分隔；全都为 0 时兜底显示主币种 ¥0.00（否则气泡会空一行）。
* 档位装饰（峰/谷）只有提供该计价规则的服务商才有；没有就不加括号那一段。
*/
function moneyRows(v) {
	const visible = (v.wallets ?? []).filter((w) => Number(w.total) !== 0).sort((a, b) => (a.currency === "CNY" ? 0 : 1) - (b.currency === "CNY" ? 0 : 1));
	const amount = visible.length > 0 ? visible.map((w) => (w.currency === "USD" ? "$" : "¥") + w.total).join("/") : "¥0.00";
	if (!v.tier) return [{
		role: "label",
		text: "余额 " + amount
	}];
	return [
		{
			role: "label",
			text: "余额（"
		},
		{
			role: "tier",
			tier: v.tier,
			text: v.tier === "peak" ? "峰" : "谷"
		},
		{
			role: "label",
			text: "）" + amount
		}
	];
}
const moneyHandler = {
	percent: moneyPercent,
	rows: moneyRows
};

//#endregion
//#region src/shared/balance/handlers/points.ts
/**
* points：与 money 同一套「按基准折算」的数学，数据来自 `points` 而非 `wallets`。
* 没有基准 / 基准非法 → undefined（不播档位，不替服务商猜一个）。
*/
function pointsPercent(v) {
	const total = Number(v.points?.total);
	const full = Number(v.points?.full);
	if (!Number.isFinite(total) || !Number.isFinite(full) || full <= 0) return void 0;
	return Math.max(0, Math.min(100, 100 - total / full * 100));
}
/**
* points：一行「余额 800 积分」。
* 单位是数据带出的后缀，**绝不套货币符号**（`currency` 那套 $/¥ 判断只属于 money）。
* 0 也照常显示：0 积分是真实读数。
*/
function pointsRows(v) {
	const p = v.points;
	if (!p) return [{
		role: "label",
		text: "积分数据不可用"
	}];
	return [{
		role: "label",
		text: "余额 " + p.total + " " + p.unit
	}];
}
const pointsHandler = {
	percent: pointsPercent,
	rows: pointsRows
};

//#endregion
//#region src/shared/balance/handlers/windows.ts
const WINDOW_LABELS = {
	weekly: "周",
	monthly: "月"
};
const DEFAULT_ROLLING_LABEL = "5h";
/** 窗口展示名：滚动窗取服务商自报值（缺省 5h），周/月走固定表 */
function windowLabel(v, w) {
	if (w === "rolling") return v.rollingLabel ?? DEFAULT_ROLLING_LABEL;
	return WINDOW_LABELS[w];
}
/** 各窗口的满额度（USD）：全部来自数据（展示层不写死任何服务商的额度） */
function windowQuotas(v) {
	return {
		rolling: v.rollingCapUsd,
		weekly: v.weeklyCapUsd,
		monthly: v.monthlyCapUsd
	};
}
function urgentWindow(v) {
	if (v.shape !== "windows") return void 0;
	const quotas = windowQuotas(v);
	const resets = {
		rolling: v.rollingResetsAt,
		weekly: v.weeklyResetsAt,
		monthly: v.monthlyResetsAt
	};
	const present = [
		"rolling",
		"weekly",
		"monthly"
	].filter((w) => v[w] !== void 0);
	if (present.length === 0) return void 0;
	const allQuotas = present.every((w) => {
		const quota = quotas[w];
		return quota !== void 0 && quota > 0;
	});
	let best;
	for (const w of present) {
		const percent = v[w] ?? 0;
		const quota = quotas[w];
		const cand = {
			label: windowLabel(v, w),
			percent,
			quotaUsd: quota,
			remainingUsd: allQuotas && quota !== void 0 ? quota * (100 - percent) / 100 : void 0,
			resetsAt: resets[w]
		};
		if (best === void 0) {
			best = cand;
			continue;
		}
		const moreUrgent = allQuotas ? (cand.remainingUsd ?? 0) < (best.remainingUsd ?? 0) : cand.percent > best.percent;
		if (moreUrgent) best = cand;
	}
	return best;
}
function resetInText(iso) {
	if (!iso) return "";
	const t = new Date(iso).getTime();
	if (!Number.isFinite(t)) return "";
	const delta = t - Date.now();
	if (delta <= 0) return "已重置";
	const hoursF = delta / 36e5;
	if (hoursF >= 96) return (Math.round(hoursF / 24 * 10) / 10).toFixed(1) + " 天";
	return Math.max(.1, Math.round(hoursF * 10) / 10).toFixed(1) + " 小时";
}
/** windows：三窗口取最大（只有月窗口时就是它自己） */
function windowsPercent(v) {
	return Math.max(v.rolling ?? 0, v.weekly ?? 0, v.monthly ?? 0);
}
/** windows：两行 —— 最紧迫窗口的「已用 N%」+ 重置倒计时 */
function windowsRows(v) {
	const w = urgentWindow(v);
	if (!w) return [{
		role: "label",
		text: "额度数据不可用"
	}];
	const reset = resetInText(w.resetsAt);
	return [{
		role: "label",
		text: w.label + "额度已用 " + Math.round(w.percent) + "%"
	}, {
		role: "sub",
		text: reset ? reset + "重置" : "已重置"
	}];
}
/**
* windows：展开态每个存在窗口一行 —— 窗口名 + 进度条 + 已用百分比 + 重置倒计时。
* 只列**存在**的窗口：`rolling` / `weekly` 缺省 = 该服务商没有这个窗口，不补 0、不画空条。
*/
function windowsDetail(v) {
	const resets = {
		rolling: v.rollingResetsAt,
		weekly: v.weeklyResetsAt,
		monthly: v.monthlyResetsAt
	};
	const rows = [];
	for (const w of [
		"rolling",
		"weekly",
		"monthly"
	]) {
		const percent = v[w];
		if (percent === void 0) continue;
		const reset = resetInText(resets[w]);
		const usedText = Math.round(percent) + "%";
		const resetText = reset === "" ? "已重置" : reset + "重置";
		rows.push({
			role: "quota",
			text: windowLabel(v, w) + " " + usedText + " " + resetText,
			label: windowLabel(v, w),
			percent,
			tone: quotaTone(percent),
			usedText,
			resetText
		});
	}
	return rows.length > 0 ? rows : windowsRows(v);
}
const windowsHandler = {
	percent: windowsPercent,
	rows: windowsRows,
	detail: windowsDetail
};

//#endregion
//#region src/shared/balance/handlers/index.ts
const HANDLERS = {
	windows: windowsHandler,
	money: moneyHandler,
	points: pointsHandler
};

//#endregion
//#region src/shared/balance/percent.ts
function balancePercent(v) {
	return HANDLERS[v.shape].percent(v);
}
function balanceEventIndex(p) {
	if (p === 100) return 5;
	const i = Math.floor(p / 20);
	return i < 5 ? i : 4;
}

//#endregion
//#region src/shared/balance/view.ts
/** 不可用状态的气泡行（显式说明原因，绝不伪造数字）：
*  - unsupported：服务商未登记查询接口（配置事实，不是故障）→ 报出 provider id，便于自查"当前到底是谁"
*  - credential-missing：缺凭证 → 次要行放 host 报的凭证名（不含 message 时不留空行）
*  - fetch-error：抓取失败 → 次要行放底层错误
* 次要行为空的会被剔除：空 div 在气泡里会白占一行高度。 */
function unavailableRows(state) {
	const rows = state.reason === "unsupported" ? [{
		role: "error",
		text: "当前服务商暂不支持余额查询"
	}, {
		role: "sub",
		text: "当前服务商：" + state.provider
	}] : state.reason === "credential-missing" ? [{
		role: "error",
		text: "缺少余额查询凭证"
	}, {
		role: "sub",
		text: state.message ?? ""
	}] : [{
		role: "error",
		text: "余额查询失败"
	}, {
		role: "sub",
		text: state.message ?? ""
	}];
	return rows.filter((r) => r.role !== "quota" && r.text !== "");
}
function balanceBubbleView(state) {
	if (!state.ok) return unavailableRows(state);
	return HANDLERS[state.shape].rows(state);
}
function balanceDetailView(state) {
	if (!state.ok) return unavailableRows(state);
	const handler = HANDLERS[state.shape];
	return handler.detail ? handler.detail(state) : handler.rows(state);
}

//#endregion
//#region src/shared/balance/notice.ts
function decideBalanceNotice(state, lastKey, explicit) {
	if (state.ok) return {
		show: false,
		key: null
	};
	const key = state.reason + ":" + state.provider;
	return {
		show: explicit || key !== lastKey,
		key
	};
}

//#endregion
//#region src/shared/work-status.ts
const WORK_STATUS_STATES = [
	"thinking",
	"working",
	"result",
	"waiting",
	"success",
	"error"
];
const WORK_STATUS_INDEX = {
	thinking: 0,
	working: 1,
	result: 2,
	waiting: 3,
	success: 4,
	error: 5
};
function toWorkStatus(raw) {
	if (!raw || typeof raw !== "object") return null;
	const r = raw;
	const state = r.state === null || typeof r.state === "string" && WORK_STATUS_STATES.includes(r.state) ? r.state : null;
	return {
		state,
		task: typeof r.task === "string" ? r.task : null
	};
}

//#endregion
//#region src/shared/state.ts
/** 叶子规范化：形状不对（非对象 / counter 非数字）→ null（丢弃，不让脏数据进渲染层） */
function normLeaf(value) {
	if (!value || typeof value !== "object") return null;
	const leaf$1 = value;
	if (typeof leaf$1.counter !== "number" || !Number.isFinite(leaf$1.counter)) return null;
	return {
		counter: leaf$1.counter,
		data: leaf$1.data ?? null
	};
}
async function fetchState(baseUrl = "/dsh-pet-7340/state", wait) {
	try {
		const url = wait ? `${baseUrl}?since=${wait.since}&timeout=${wait.timeoutMs}` : baseUrl;
		const res = await fetch(url, { cache: "no-store" });
		if (!res.ok) return null;
		const raw = await res.json().catch(() => null);
		if (!raw || typeof raw !== "object") return null;
		const sections = {};
		const rawSections = raw.sections && typeof raw.sections === "object" ? raw.sections : {};
		for (const [name, value] of Object.entries(rawSections)) {
			const leaf$1 = normLeaf(value);
			if (leaf$1) sections[name] = leaf$1;
		}
		const pets = {};
		const rawPets = raw.pets && typeof raw.pets === "object" ? raw.pets : {};
		for (const [petId, entry] of Object.entries(rawPets)) {
			if (!entry || typeof entry !== "object") continue;
			const leaves = {};
			for (const [name, value] of Object.entries(entry)) {
				const leaf$1 = normLeaf(value);
				if (leaf$1) leaves[name] = leaf$1;
			}
			pets[petId] = leaves;
		}
		return {
			counter: typeof raw.counter === "number" && Number.isFinite(raw.counter) ? raw.counter : void 0,
			sections,
			pets
		};
	} catch {
		return null;
	}
}
/** 遍历 S 的所有叶子（顺序：sections 在前、pets 在后） */
function* walkLeaves(s) {
	for (const [name, leaf$1] of Object.entries(s.sections ?? {})) yield ["sections." + name, leaf$1];
	for (const [petId, leaves] of Object.entries(s.pets ?? {})) for (const [name, leaf$1] of Object.entries(leaves ?? {})) yield ["pets." + petId + "." + name, leaf$1];
}
function flattenCounters(s) {
	const out = {};
	for (const [path, leaf$1] of walkLeaves(s)) out[path] = leaf$1.counter;
	return out;
}
function takeChanged(s, baseline) {
	const out = [];
	for (const [path, leaf$1] of walkLeaves(s)) {
		if (baseline[path] === leaf$1.counter) continue;
		baseline[path] = leaf$1.counter;
		out.push({
			path,
			leaf: leaf$1
		});
	}
	return out;
}
function readBalance(leaf$1) {
	const state = toBalanceState(leaf$1.data);
	if (!state) return null;
	const manual = leaf$1.data.manual === true;
	return {
		state,
		manual
	};
}
function readSay(leaf$1) {
	if (!leaf$1.data || typeof leaf$1.data !== "object") return null;
	const d = leaf$1.data;
	if (d.clear === true) return { kind: "clear" };
	if (typeof d.text !== "string" || !d.text) return null;
	return {
		kind: "say",
		text: d.text,
		image: typeof d.image === "string" ? d.image : void 0,
		url: typeof d.url === "string" ? d.url : void 0,
		duration: typeof d.duration === "number" && Number.isFinite(d.duration) && d.duration >= 0 ? d.duration : void 0,
		anim: typeof d.anim === "boolean" ? d.anim : void 0,
		voice: d.voice === true
	};
}
function readWorkStatus(leaf$1) {
	return toWorkStatus(leaf$1.data);
}
function readAnim(leaf$1) {
	if (!leaf$1.data || typeof leaf$1.data !== "object") return null;
	const d = leaf$1.data;
	const name = typeof d.name === "string" && d.name ? d.name : void 0;
	const url = typeof d.url === "string" && d.url ? d.url : void 0;
	if (name === void 0 && url === void 0) return null;
	return {
		name,
		url,
		playbackId: typeof d.playbackId === "string" && d.playbackId ? d.playbackId : void 0,
		facing: d.facing === "left" || d.facing === "right" ? d.facing : void 0
	};
}
function readLock(leaf$1) {
	if (!leaf$1.data || typeof leaf$1.data !== "object") return null;
	const d = leaf$1.data;
	if (d.locked === false) return { locked: false };
	if (d.locked !== true) return null;
	if (typeof d.expiresAt !== "number" || !Number.isFinite(d.expiresAt)) return null;
	return {
		locked: true,
		expiresAt: d.expiresAt
	};
}
function readPosition(leaf$1) {
	if (!leaf$1.data || typeof leaf$1.data !== "object") return null;
	const d = leaf$1.data;
	if (typeof d.x !== "number" || !Number.isFinite(d.x)) return null;
	if (typeof d.y !== "number" || !Number.isFinite(d.y)) return null;
	if (d.mode !== "instant" && d.mode !== "spring" && d.mode !== "line") return null;
	if (d.mode === "line") {
		if (typeof d.duration !== "number" || !Number.isFinite(d.duration) || d.duration < 0) return null;
		return {
			x: d.x,
			y: d.y,
			mode: "line",
			duration: d.duration
		};
	}
	return {
		x: d.x,
		y: d.y,
		mode: d.mode,
		duration: 0
	};
}
function readThrow(leaf$1) {
	if (!leaf$1.data || typeof leaf$1.data !== "object") return null;
	const d = leaf$1.data;
	if (typeof d.angle !== "number" || !Number.isFinite(d.angle)) return null;
	if (typeof d.power !== "number" || !Number.isFinite(d.power) || d.power <= 0) return null;
	return {
		angle: d.angle,
		power: d.power
	};
}
async function postAction(baseUrl, body) {
	try {
		const res = await fetch(baseUrl, {
			method: "POST",
			...body === void 0 ? {} : {
				headers: { "content-type": "application/json" },
				body: JSON.stringify(body)
			}
		});
		if (!res.ok) return false;
		const data = await res.json().catch(() => null);
		return data?.ok === true;
	} catch {
		return false;
	}
}

//#endregion
//#region src/shared/whisper.ts
function whisperBubbleView(state) {
	if (state.ok) return [{
		role: "label",
		text: state.text
	}];
	const msg = state.reason === "provider-missing" ? "当前对话未配置模型，碎碎念不可用" : "碎碎念生成失败" + (state.message ? "：" + state.message : "");
	return [{
		role: "label",
		text: msg
	}];
}
function memeImageUrl(name, base = "/dsh-pet-7340", assetRoot = "") {
	const root = String(assetRoot ?? "").trim();
	const prefix = root ? "/pic/memes/" + encodeURIComponent(root) : "/pic/memes";
	return base + prefix + "/" + encodeURIComponent(name) + ".png";
}
const MEME_IMG_CLASS = "pet-bub-img";
const MEME_BUBBLE_CLASS = "has-img";
const MEME_BUBBLE_CSS = [".pet-bub-img{--m:var(--f,calc(var(--dsh-pet-size,var(--pet-size,462px))*0.0455));display:block;width:calc(var(--m)*7.4725);max-width:100%;height:auto;border-radius:calc(var(--m)*0.5714);margin:0 auto calc(var(--m)*0.3736);object-fit:cover;pointer-events:none;user-select:none}", ".pet-bubble.has-img,.dsh-pet-bubble.has-img{min-width:0}"].join("");
/** 只注入一次（两端共用；页面已有同一标记则跳过） */
let memeCssInjected = false;
function injectMemeBubbleCss() {
	if (memeCssInjected || typeof document === "undefined") return;
	memeCssInjected = true;
	if (document.querySelector("style[data-plugin-css=\"dsh-pet/meme-bubble\"]") !== null) return;
	const tag = document.createElement("style");
	tag.dataset.plugin = "dsh-pet";
	tag.dataset.pluginCss = "dsh-pet/meme-bubble";
	tag.textContent = MEME_BUBBLE_CSS;
	document.head.appendChild(tag);
}

//#endregion
//#region src/client/bubble.ts
/** 气泡内联样式：白色半透明圆润泡 + 底部小尾巴指向宠物；字体用上首软糖体（本地打包，稳定）。
* 尺寸分两类锚点：
*  - 气泡**盒子**（宽上下限/内边距/圆角/尾巴/阴影/行间距/角标）锚在字号 `--f` 上（em 语义）：
*    字号调大盒子同步变大，文字永远装得下——不再出现「字长大了、框没长」把文字顶出白底；
*  - 气泡**位置**（bottom 偏移）仍锚在 `--dsh-pet-size`，保证气泡始终贴在宠物头顶同一点。
* 系数 = 原系数 ÷ 0.0455（原字号系数），故默认 462px 宠物 / 21px 字号下与改造前逐像素一致：
* ×0.0455 → 1em、最小宽 0.26 → 5.7143、最大宽 0.5 → 10.989 等。
* 字号：正文取 --dsh-pet-font-bubble（两端按该宠物尺寸算好注入，见 shared/fonts.ts 的 resolveFontPx）；
* 气泡内其余层级按「相对正文的比例」派生——故统一先定义局部变量 --f = 正文最终字号，
* 子元素经自定义属性继承取用；变量未注入时 --f 回退到原表达式，行为与改造前逐像素一致。
* 换行：正文不锁 nowrap，折行只在内容真的超过宽度上限时才发生（见下一条）。
* 宽度为什么必须写 width:max-content：气泡是 left:50% 的绝对定位盒，它的「可用宽度」只有包含块的一半
* （= 宠物宽度的一半），shrink-to-fit 会先被这道墙卡死——max-width 调多大都不生效，字号一大就折行/顶出。
* 写 width:max-content 后盒子先按内容取宽，再由 max-width 收口（= min(字号口径上限, 包含块 100%)），
* 「字变大 → 框变宽」才真正生效，且永不超过宠物本身宽度（桌面窗口只比宠物大一圈，超了会被裁）。
* 断词用 break-word 而非 anywhere：只在整词放不下时才断，不会把 85% / ¥12.34 这类数字拆到两行。 */
const bubbleCss = [
	"@font-face{font-family:\"ShangshouSoftCandy\";src:url(\"/dsh-pet-7340/font/上首软糖体.ttf\") format(\"truetype\");font-display:swap;font-weight:400}",
	".dsh-pet-bubble{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(100% - var(--dsh-pet-size)*0.108);width:max-content;min-width:calc(var(--f)*5.7143);max-width:min(calc(var(--f)*16),100%);box-sizing:content-box;padding:calc(var(--f)*0.4835) calc(var(--f)*0.6593);border-radius:calc(var(--f)*0.7692);background:rgba(255,255,255,.92);--f0:var(--dsh-pet-font-bubble,calc(var(--dsh-pet-size)*0.0455));--f:var(--f0);color:#2b2b2b;font-family:var(--dsh-pet-font-family,\"ShangshouSoftCandy\",\"Yuanti SC\",\"YouYuan\",\"幼圆\",\"Comic Sans MS\",\"PingFang SC\",\"Microsoft YaHei\",sans-serif);font-size:var(--f);line-height:1.6;z-index:3;pointer-events:none;box-shadow:0 calc(var(--f)*0.1978) calc(var(--f)*0.7692) rgba(0,0,0,.14),0 1px 3px rgba(0,0,0,.08);backdrop-filter:blur(6px);opacity:0;transition:opacity .25s ease;white-space:normal;overflow-wrap:break-word}",
	".dsh-pet-bubble::after{content:\"\";position:absolute;left:50%;bottom:calc(var(--f)*-0.3736);transform:translateX(-50%);border:calc(var(--f)*0.3736) solid transparent;border-top-color:rgba(255,255,255,.92);border-bottom:none}",
	".dsh-pet-bubble.is-on{opacity:1}",
	".dsh-pet-bubble.dsh-pet-whisper{font-size:calc(var(--f)*0.7473);min-width:calc(var(--f)*2.1978);max-width:min(calc(var(--f)*10.989),100%)}",
	".dsh-pet-bubble .pet-bub-title{font-size:calc(var(--f)*0.7692);color:rgba(43,43,43,.6);margin-bottom:calc(var(--f)*0.1978)}",
	".dsh-pet-bubble .pet-bub-row{display:flex;justify-content:space-between;gap:calc(var(--f)*0.6593);flex-wrap:wrap}",
	".dsh-pet-bubble .pet-bub-row>span{white-space:nowrap}",
	".dsh-pet-bubble .pet-bub-sub{font-size:calc(var(--f)*0.7692);color:rgba(43,43,43,.6)}",
	".dsh-pet-bubble .pet-bub-val{font-variant-numeric:tabular-nums;font-weight:650;color:#1f1f1f}",
	".dsh-pet-bubble .pet-bub-err{color:#d94f3d;font-size:calc(var(--f)*0.7692)}",
	".dsh-pet-bubble .pet-bub-tag{margin-left:calc(var(--f)*0.2857);font-size:calc(var(--f)*0.4835);color:rgba(43,43,43,.55);border:1px solid rgba(43,43,43,.25);border-radius:calc(var(--f)*0.2857);padding:0 calc(var(--f)*0.1978);vertical-align:1px}",
	".dsh-pet-bubble .pet-bub-tier{font-weight:700}",
	".dsh-pet-bubble .pet-bub-tier-peak{color:#e53935}",
	".dsh-pet-bubble .pet-bub-tier-idle{color:#2e9e4f}",
	".dsh-pet-bubble.is-clickable{pointer-events:auto;cursor:pointer}",
	".dsh-pet-bubble.is-expanded{--f:calc(var(--f0)*0.6);width:min(calc(var(--f)*21),100%);max-width:100%}",
	".dsh-pet-bubble.is-on.is-fading{opacity:0}",
	".dsh-pet-bubble .pet-bub-quota{display:flex;align-items:center;gap:calc(var(--f)*0.4);margin:calc(var(--f)*0.13) 0}",
	".dsh-pet-bubble .pet-bub-quota-label{flex:none;min-width:calc(var(--f)*1.9);font-size:calc(var(--f)*0.7692);color:rgba(43,43,43,.6)}",
	".dsh-pet-bubble .pet-bub-quota-bar{flex:1 1 auto;height:calc(var(--f)*0.5);border-radius:calc(var(--f)*0.25);background:rgba(43,43,43,.12);overflow:hidden}",
	".dsh-pet-bubble .pet-bub-quota-fill{display:block;height:100%;border-radius:inherit;background:#2e9e4f}",
	".dsh-pet-bubble .pet-bub-quota-fill.pet-bub-quota-warn{background:#e8952f}",
	".dsh-pet-bubble .pet-bub-quota-fill.pet-bub-quota-crit{background:#e53935}",
	".dsh-pet-bubble .pet-bub-quota-used{flex:none;min-width:calc(var(--f)*2.2);text-align:right;font-variant-numeric:tabular-nums;font-weight:650;color:#1f1f1f}",
	".dsh-pet-bubble .pet-bub-quota-reset{flex:none;min-width:calc(var(--f)*2.6);text-align:right;font-size:calc(var(--f)*0.7692);color:rgba(43,43,43,.6)}"
].join("\n");
/** 只注入一次 */
function injectBubbleCss() {
	if (typeof document !== "undefined" && document.querySelector("style[data-plugin-css=\"dsh-pet/bubble\"]") === null) {
		const tag = document.createElement("style");
		tag.dataset.plugin = "dsh-pet";
		tag.dataset.pluginCss = "dsh-pet/bubble";
		tag.textContent = bubbleCss;
		document.head.appendChild(tag);
	}
}
/** 行数据 → React 节点（shared 视图的薄壳） */
function rowsToNodes(h, rows) {
	if (rows.some((r) => r.role === "tier")) return h("div", {
		className: "pet-bub-row",
		children: rows.map((r, i) => {
			if (r.role === "quota") return null;
			if (r.role === "tier") return h("span", {
				key: i,
				className: "pet-bub-tier pet-bub-tier-" + r.tier,
				children: r.text
			});
			return h("span", {
				key: i,
				children: r.text
			});
		})
	});
	return rows.map((r, i) => {
		if (r.role === "quota") return h("div", {
			key: i,
			className: "pet-bub-quota",
			children: [
				h("span", {
					key: "label",
					className: "pet-bub-quota-label",
					children: r.label
				}),
				h("span", {
					key: "bar",
					className: "pet-bub-quota-bar",
					children: h("i", {
						className: "pet-bub-quota-fill pet-bub-quota-" + r.tone,
						style: { width: Math.max(0, Math.min(100, r.percent)) + "%" }
					})
				}),
				h("span", {
					key: "used",
					className: "pet-bub-quota-used",
					children: r.usedText
				}),
				h("span", {
					key: "reset",
					className: "pet-bub-quota-reset",
					children: r.resetText
				})
			]
		});
		if (r.role === "error") return h("div", {
			key: i,
			className: "pet-bub-err",
			children: r.text
		});
		if (r.role === "sub") return h("div", {
			key: i,
			className: "pet-bub-row pet-bub-sub",
			children: r.text
		});
		return h("div", {
			key: i,
			className: "pet-bub-row",
			children: r.text
		});
	});
}
/** 展开/收起时换内容的等待时长（ms）：与 .dsh-pet-bubble 的 opacity 过渡同为 .25s，
*  淡出走完后才换内容，否则内容会在半透明时被替换 = 看得见的硬切 */
const BALANCE_FADE_MS = 250;
function makeBalanceBubble(rt) {
	const { h, useState, useEffect } = rt;
	injectBubbleCss();
	return function BalanceBubble({ state, on, expanded, onToggle }) {
		const [full, setFull] = useState(false);
		const [fading, setFading] = useState(false);
		useEffect(() => {
			if (expanded === full) return;
			setFading(true);
			const timer = window.setTimeout(() => {
				setFull(expanded);
				setFading(false);
			}, BALANCE_FADE_MS);
			return () => window.clearTimeout(timer);
		}, [expanded, full]);
		const rows = full ? balanceDetailView(state) : balanceBubbleView(state);
		const clickable = state.ok && state.shape === "windows";
		const wrap = state.ok ? "" : " dsh-pet-whisper";
		return h("div", {
			className: "dsh-pet-bubble" + wrap + (on ? " is-on" : "") + (clickable ? " is-clickable" : "") + (full ? " is-expanded" : "") + (fading ? " is-fading" : ""),
			onClick: clickable ? (e) => {
				e.stopPropagation();
				onToggle();
			} : void 0,
			children: rowsToNodes(h, rows)
		});
	};
}
function makeWhisperBubble(rt) {
	const { h } = rt;
	injectBubbleCss();
	injectMemeBubbleCss();
	return function WhisperBubble({ text, image, url, assetRoot, on }) {
		const rows = whisperBubbleView({
			ok: true,
			text,
			ts: 0
		});
		const key = String(image ?? "").trim();
		const href = String(url ?? "").trim();
		const src = href || (key ? memeImageUrl(key, "/dsh-pet-7340", assetRoot) : "");
		return h("div", {
			className: "dsh-pet-bubble dsh-pet-whisper" + (src ? " " + MEME_BUBBLE_CLASS : "") + (on ? " is-on" : ""),
			children: src ? [h("img", {
				key: "img",
				className: MEME_IMG_CLASS,
				src,
				alt: key || href
			}), rowsToNodes(h, rows)] : rowsToNodes(h, rows)
		});
	};
}

//#endregion
//#region src/shared/constants.ts
const CANVAS_H = 360;
const FEET_Y = 330;
const HIT_BOX = {
	x0: 200,
	y0: 50,
	x1: 440,
	y1: 335
};
const DRAG_THRESHOLD = 5;
const SLINGSHOT_DOUBLE_MS = 200;
const PET_REF_WIDTH = 462;
const ANIMATION_EXT = ".webm";

//#endregion
//#region src/shared/score.ts
const SCORE_MIN_SPEED = 400;
/** 每 100 px/s 记 1 分（基准尺寸 462px 下） */
const SCORE_SPEED_PER_POINT = 100;
const clickScore = (speed, size) => {
	if (speed <= 0 || size <= 0) return 0;
	return Math.max(1, Math.round(speed / SCORE_SPEED_PER_POINT * (PET_REF_WIDTH / size)));
};

//#endregion
//#region src/shared/score-popup.ts
const SCORE_POPUP_DURATION_MS = 2200;
const SCORE_POPUP_CSS = [
	".dsh-pet-score{position:fixed;z-index:2147483002;min-width:120px;text-align:center;",
	"background:rgba(255,255,255,.97);border:1px solid rgba(255,179,0,.35);border-radius:12px;",
	"box-shadow:0 10px 32px rgba(0,0,0,.22);padding:8px 16px 9px;user-select:none;pointer-events:auto;",
	"font-family:var(--dsh-pet-font-family,'ShangshouSoftCandy','Yuanti SC','YouYuan','幼圆','Comic Sans MS','PingFang SC','Microsoft YaHei',sans-serif);}",
	".dsh-pet-score.is-in{animation:dshPetScorePop .28s ease}",
	".dsh-pet-score-val{font-size:22px;line-height:1.25;font-weight:700;color:#ff8f00;font-variant-numeric:tabular-nums}",
	".dsh-pet-score-sub{font-size:11px;line-height:1.4;color:rgba(43,43,43,.6);margin-top:2px;white-space:nowrap}",
	".dsh-pet-score-burst{position:fixed;inset:0;pointer-events:none;z-index:2147483002}",
	".dsh-pet-score-particle{position:absolute;border-radius:50%;pointer-events:none}",
	"@keyframes dshPetScorePop{from{transform:scale(.6);opacity:0}to{transform:scale(1);opacity:1}}"
].join("");
/** 粒子只注入一次（同 CHAT_CSS 的 injectChatCss 模式） */
let scoreCssInjected = false;
function injectScoreCss() {
	if (scoreCssInjected || typeof document === "undefined") return;
	scoreCssInjected = true;
	const tag = document.createElement("style");
	tag.dataset.plugin = "dsh-pet";
	tag.dataset.pluginCss = "dsh-pet/score";
	tag.textContent = SCORE_POPUP_CSS;
	document.head.appendChild(tag);
}
/** 粒子数量 */
const BURST_COUNT = 20;
/** 初速范围（px/s） */
const BURST_SPEED_MIN = 120;
const BURST_SPEED_MAX = 460;
/** 重力（px/s²）：粒子向上喷出后回落 */
const BURST_GRAVITY = 700;
/** 单粒子寿命范围（ms） */
const BURST_LIFE_MIN = 500;
const BURST_LIFE_MAX = 900;
/** 粒子半径范围（px） */
const BURST_RADIUS_MIN = 3;
const BURST_RADIUS_MAX = 7;
/** 暖色盘（积分/庆祝感） */
const BURST_COLORS = [
	"#ffb300",
	"#ff8f00",
	"#ff7043",
	"#f4511e",
	"#ffc400",
	"#ffd54f",
	"#ef5350"
];
function spawnScoreBurst(x, y) {
	if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
	injectScoreCss();
	const root = document.createElement("div");
	root.className = "dsh-pet-score-burst";
	document.body.appendChild(root);
	const parts = [];
	for (let i = 0; i < BURST_COUNT; i++) {
		const angle = Math.random() * Math.PI * 2;
		const speed = BURST_SPEED_MIN + Math.random() * (BURST_SPEED_MAX - BURST_SPEED_MIN);
		const r = BURST_RADIUS_MIN + Math.random() * (BURST_RADIUS_MAX - BURST_RADIUS_MIN);
		const el = document.createElement("div");
		el.className = "dsh-pet-score-particle";
		el.style.left = x + "px";
		el.style.top = y + "px";
		el.style.width = r * 2 + "px";
		el.style.height = r * 2 + "px";
		el.style.background = BURST_COLORS[Math.floor(Math.random() * BURST_COLORS.length)];
		root.appendChild(el);
		parts.push({
			el,
			vx: Math.cos(angle) * speed,
			vy: Math.sin(angle) * speed - 80,
			t0: performance.now(),
			life: BURST_LIFE_MIN + Math.random() * (BURST_LIFE_MAX - BURST_LIFE_MIN)
		});
	}
	const step = () => {
		const now = performance.now();
		let alive = false;
		for (const p of parts) {
			const tSec = (now - p.t0) / 1e3;
			const lifeRatio = (now - p.t0) / p.life;
			if (lifeRatio >= 1) continue;
			alive = true;
			p.el.style.transform = "translate(" + p.vx * tSec + "px," + (p.vy * tSec + .5 * BURST_GRAVITY * tSec * tSec) + "px)";
			p.el.style.opacity = String(Math.max(0, 1 - lifeRatio));
		}
		if (alive) requestAnimationFrame(step);
		else root.remove();
	};
	requestAnimationFrame(step);
}
function mountScorePopup(opts) {
	injectScoreCss();
	const x = opts.x;
	const y = opts.y;
	const root = document.createElement("div");
	root.className = "dsh-pet-score";
	const val = document.createElement("div");
	val.className = "dsh-pet-score-val";
	val.textContent = "+" + opts.score;
	const sub = document.createElement("div");
	sub.className = "dsh-pet-score-sub";
	sub.textContent = "速度 " + Math.round(opts.speed) + " · 大小 " + Math.round(opts.size);
	root.appendChild(val);
	root.appendChild(sub);
	document.body.appendChild(root);
	const rr = root.getBoundingClientRect();
	root.style.left = Math.max(4, Math.min(x - rr.width / 2, window.innerWidth - rr.width - 4)) + "px";
	root.style.top = Math.max(4, y - rr.height - 14) + "px";
	root.offsetWidth;
	root.classList.add("is-in");
	let closed = false;
	let timer = null;
	const close = () => {
		if (closed) return;
		closed = true;
		if (timer !== null) window.clearTimeout(timer);
		timer = null;
		document.removeEventListener("mousedown", onDocPointerDown, true);
		document.removeEventListener("keydown", onDocKeyDown, true);
		root.remove();
		if (opts.onClose) opts.onClose();
	};
	const mountedAt = performance.now();
	let graceConsumed = false;
	const onDocPointerDown = (e) => {
		if (closed) return;
		if (!graceConsumed) {
			graceConsumed = true;
			if (e.timeStamp - mountedAt < 300) return;
		}
		if (root.contains(e.target)) return;
		close();
	};
	const onDocKeyDown = (e) => {
		if (closed) return;
		if (e.key === "Escape") close();
	};
	document.addEventListener("mousedown", onDocPointerDown, true);
	document.addEventListener("keydown", onDocKeyDown, true);
	timer = window.setTimeout(close, SCORE_POPUP_DURATION_MS);
	return {
		el: root,
		close
	};
}

//#endregion
//#region src/shared/menu.ts
const displayMenuBranch = () => ({
	label: "显示位置",
	children: [
		{
			label: "仅网页",
			action: "set-display",
			display: "web"
		},
		{
			label: "仅桌面",
			action: "set-display",
			display: "desktop"
		},
		{
			label: "两者",
			action: "set-display",
			display: "both"
		},
		{
			label: "都不",
			action: "set-display",
			display: "none"
		}
	]
});
const MORE_MENU_LABEL = "更多";
function readMenuItems(data) {
	if (!data || typeof data !== "object") return [];
	const items = data.items;
	if (!Array.isArray(items)) return [];
	const out = [];
	for (const item of items) {
		if (!item || typeof item !== "object") continue;
		const owner = item.owner;
		const label = item.label;
		if (typeof owner === "string" && owner !== "" && typeof label === "string" && label !== "") out.push({
			owner,
			label
		});
	}
	return out;
}
function buildMoreBranch(items) {
	const groups = new Map();
	for (const item of items) {
		const list = groups.get(item.owner);
		if (list) list.push(item.label);
		else groups.set(item.owner, [item.label]);
	}
	const children = [];
	for (const [owner, labels] of groups) if (labels.length === 1) children.push({
		label: labels[0],
		action: "third-party",
		owner
	});
	else children.push({
		label: owner,
		children: labels.map((label) => ({
			label,
			action: "third-party",
			owner
		}))
	});
	return children.length > 0 ? {
		label: MORE_MENU_LABEL,
		children
	} : null;
}
/** 事件名 → 分类标签（无映射时用事件名本身） */
const EVENT_LABELS = {
	balance: "余额档位",
	whisper: "碎碎念",
	workStatus: "工作状态"
};
const leaf = (anim) => ({
	label: anim,
	anim
});
function buildMenuTree(animations) {
	const groups = [];
	const pools = [
		["待机", animations.idle],
		["转向", animations.turn],
		["拖拽", animations.drag],
		["点击回应", animations.clicks],
		["移动", animations.moves.actions.map((m) => m.name)]
	];
	for (const [label, pool] of pools) if (pool.length) groups.push({
		label,
		children: pool.map(leaf)
	});
	const cats = (animations.categories ?? []).filter((c) => c.actions.length > 0);
	for (const c of cats) groups.push({
		label: c.id,
		children: c.actions.map(leaf)
	});
	const events = animations.events ?? {};
	for (const key of Object.keys(events)) {
		const pool = events[key] ?? [];
		const names = [];
		for (const slot of pool) if (typeof slot === "string") names.push(slot);
		else names.push(...slot);
		if (names.length) groups.push({
			label: EVENT_LABELS[key] ?? key,
			children: names.map(leaf)
		});
	}
	if (!groups.length) return [];
	return [{
		label: "动作",
		children: groups
	}];
}
function isNoMirrorAnimation(categories, anim) {
	return (categories ?? []).some((c) => c.noMirror === true && c.actions.includes(anim));
}
const MENU_CSS = [
	".dsh-pet-menu{position:fixed;left:0;top:0;z-index:2147483000;color:#2b2b2b;font-size:13px;line-height:1.5;",
	"font-family:'Microsoft YaHei UI','Segoe UI','PingFang SC',sans-serif;user-select:none;pointer-events:auto}",
	".dsh-pet-menu,.dsh-pet-menu *{box-sizing:border-box}",
	".dsh-pet-menu-column{position:absolute;min-width:150px;max-width:300px;padding:4px;",
	"background:rgba(255,255,255,.98);border:1px solid rgba(0,0,0,.12);border-radius:8px;",
	"box-shadow:0 8px 28px rgba(0,0,0,.2);max-height:min(62vh,460px);overflow-y:auto;",
	"scrollbar-width:thin;scrollbar-color:rgba(0,0,0,.22) transparent}",
	".dsh-pet-menu-column::-webkit-scrollbar{width:8px;height:8px}",
	".dsh-pet-menu-column::-webkit-scrollbar-track{background:transparent}",
	".dsh-pet-menu-column::-webkit-scrollbar-thumb{background:rgba(0,0,0,.16);border-radius:4px;",
	"border:2px solid transparent;background-clip:content-box}",
	".dsh-pet-menu-column::-webkit-scrollbar-thumb:hover{background:rgba(43,99,255,.4);",
	"border:2px solid transparent;background-clip:content-box}",
	".dsh-pet-menu-column::-webkit-scrollbar-corner{background:transparent}",
	".dsh-pet-menu-item{position:relative;display:flex;align-items:center;justify-content:space-between;",
	"gap:14px;padding:5px 12px;border-radius:6px;white-space:nowrap;cursor:default}",
	".dsh-pet-menu-item:hover{background:rgba(43,99,255,.14)}",
	".dsh-pet-menu-item>span:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis}",
	".dsh-pet-menu-hint{color:#9aa0a6;font-size:12px;flex:none;white-space:nowrap}",
	".dsh-pet-menu-arrow{color:#9aa0a6;font-size:12px;flex:none}"
].join("");
function isBranchNode(n) {
	return "children" in n && Array.isArray(n.children);
}
function mountContextMenu(opts) {
	const { tree, x, y, onAction, onClose, clamp } = opts;
	const c = clamp && Number.isFinite(clamp.x + clamp.y + clamp.w + clamp.h) ? clamp : {
		x: 0,
		y: 0,
		w: window.innerWidth,
		h: window.innerHeight
	};
	const root = document.createElement("div");
	root.className = "dsh-pet-menu";
	root.style.left = "0px";
	root.style.top = "0px";
	root.addEventListener("contextmenu", (e) => e.preventDefault());
	let closed = false;
	/** 每个面板当前展开的子面板（无 = 未展开）；hideChain 会沿链清除 */
	const openChild = new Map();
	/** 指针整体离开菜单树的兜底关闭定时器（root mouseover 重新进入即取消） */
	let leaveTimer = null;
	/** 关闭某面板及其后代面板整条链（display:none + 清 openChild 链） */
	const hideChain = (panel) => {
		panel.style.display = "none";
		const child = openChild.get(panel);
		if (child) {
			openChild.delete(panel);
			hideChain(child);
		}
	};
	/** 把面板显示在触发项旁边：右缘展开，贴右/下边缘自动翻转夹取（在 clamp 矩形内） */
	const showPanel = (panel, item) => {
		const rect = item.getBoundingClientRect();
		panel.style.left = "";
		panel.style.top = "";
		panel.style.display = "block";
		let left = rect.right + 4;
		if (left + panel.offsetWidth > c.x + c.w - 4) left = rect.left - panel.offsetWidth - 4;
		left = Math.max(c.x + 4, left);
		let top = rect.top;
		if (top + panel.offsetHeight > c.y + c.h - 4) top = Math.max(c.y + 4, c.y + c.h - 4 - panel.offsetHeight);
		panel.style.left = left + "px";
		panel.style.top = top + "px";
	};
	/** 构建一层面板（nodes 列表）；分支项的子面板**平级**挂到 root 下，不嵌套。
	*  面板自身先入 DOM、子面板随后入 → 层级越深绘制越靠上（子菜单盖在父菜单上层）。 */
	const buildPanel = (nodes) => {
		const panel = document.createElement("div");
		panel.className = "dsh-pet-menu-column";
		panel.style.display = "none";
		if (clamp) panel.style.maxHeight = Math.min(460, Math.max(120, c.h - 16)) + "px";
		root.appendChild(panel);
		for (const node of nodes) {
			const item = document.createElement("div");
			item.className = "dsh-pet-menu-item";
			if (isBranchNode(node)) {
				item.classList.add("dsh-pet-menu-branch");
				const label = document.createElement("span");
				label.textContent = node.label;
				const arrow = document.createElement("span");
				arrow.className = "dsh-pet-menu-arrow";
				arrow.textContent = "▸";
				item.appendChild(label);
				item.appendChild(arrow);
				const childPanel = buildPanel(node.children);
				item.addEventListener("mouseenter", () => {
					const prev = openChild.get(panel);
					if (prev && prev !== childPanel) hideChain(prev);
					openChild.set(panel, childPanel);
					showPanel(childPanel, item);
				});
			} else {
				const label = document.createElement("span");
				label.textContent = node.label;
				item.appendChild(label);
				if (node.hint) {
					const hint = document.createElement("span");
					hint.className = "dsh-pet-menu-hint";
					hint.textContent = node.hint;
					item.appendChild(hint);
				}
				item.addEventListener("click", (e) => {
					e.preventDefault();
					e.stopPropagation();
					close();
					onAction(node);
				});
			}
			panel.appendChild(item);
		}
		return panel;
	};
	const rootPanel = buildPanel(tree);
	rootPanel.style.display = "block";
	document.body.appendChild(root);
	rootPanel.style.left = "";
	rootPanel.style.top = "";
	const rw = rootPanel.offsetWidth;
	const rh = rootPanel.offsetHeight;
	rootPanel.style.left = Math.max(c.x + 4, Math.min(x, c.x + c.w - rw - 4)) + "px";
	rootPanel.style.top = Math.max(c.y + 4, Math.min(y, c.y + c.h - rh - 4)) + "px";
	root.addEventListener("mouseleave", () => {
		if (leaveTimer !== null) window.clearTimeout(leaveTimer);
		leaveTimer = window.setTimeout(() => {
			leaveTimer = null;
			close();
		}, 200);
	});
	root.addEventListener("mouseover", () => {
		if (leaveTimer !== null) {
			window.clearTimeout(leaveTimer);
			leaveTimer = null;
		}
	});
	const onDocPointerDown = (e) => {
		if (closed) return;
		if (root.contains(e.target)) return;
		close();
	};
	const onDocKeyDown = (e) => {
		if (closed) return;
		if (e.key === "Escape") close();
	};
	document.addEventListener("mousedown", onDocPointerDown, true);
	document.addEventListener("keydown", onDocKeyDown, true);
	const close = () => {
		if (closed) return;
		closed = true;
		if (leaveTimer !== null) window.clearTimeout(leaveTimer);
		leaveTimer = null;
		document.removeEventListener("mousedown", onDocPointerDown, true);
		document.removeEventListener("keydown", onDocKeyDown, true);
		root.remove();
		if (onClose) onClose();
	};
	return {
		el: root,
		close
	};
}

//#endregion
//#region src/shared/tooltip.ts
const TOOLTIP_CLASS = "pet-tooltip";
const TOOLTIP_GAP_RATIO = .022;
function tooltipPlacement(cursor, tip, bounds, gap) {
	const clamp = (v, lo, hi) => hi < lo ? lo : Math.min(Math.max(v, lo), hi);
	const rightMax = bounds.x + bounds.w;
	const bottomMax = bounds.y + bounds.h;
	let x = cursor.x + gap;
	if (x + tip.w > rightMax) x = cursor.x - gap - tip.w;
	x = clamp(x, bounds.x, rightMax - tip.w);
	let y = cursor.y + gap;
	if (y + tip.h > bottomMax) y = cursor.y - gap - tip.h;
	y = clamp(y, bounds.y, bottomMax - tip.h);
	return {
		x,
		y
	};
}
const TOOLTIP_CSS = [
	".pet-tooltip{",
	"position:fixed;left:0;top:0;",
	"max-width:calc(var(--dsh-pet-size,var(--pet-size,462px))*0.8);",
	"padding:calc(var(--dsh-pet-size,var(--pet-size,462px))*0.010) calc(var(--dsh-pet-size,var(--pet-size,462px))*0.021);",
	"border-radius:calc(var(--dsh-pet-size,var(--pet-size,462px))*0.016);",
	"background:rgba(255,255,255,.96);color:#1f1f1f;",
	"border:1px solid rgba(0,0,0,.12);",
	"font-family:var(--dsh-pet-font-family,\"ShangshouSoftCandy\",\"Yuanti SC\",\"YouYuan\",\"幼圆\",\"Comic Sans MS\",\"PingFang SC\",\"Microsoft YaHei\",sans-serif);",
	"font-size:var(--dsh-pet-font-tip,calc(var(--dsh-pet-size,var(--pet-size,462px))*0.026));line-height:1.4;",
	"white-space:nowrap;overflow:hidden;text-overflow:ellipsis;",
	"box-shadow:0 calc(var(--dsh-pet-size,var(--pet-size,462px))*0.004) calc(var(--dsh-pet-size,var(--pet-size,462px))*0.013) rgba(0,0,0,.18);",
	"opacity:0;transition:opacity .12s ease;pointer-events:none;z-index:2}",
	".pet-tooltip.is-on{opacity:1}"
].join("");

//#endregion
//#region src/shared/chat.ts
const SEND_TIMEOUT_MS = 6e4;
async function sendChat(baseUrl, text, images = [], videos = []) {
	const payload = { text };
	if (Array.isArray(images) && images.length > 0) payload.images = images;
	if (Array.isArray(videos) && videos.length > 0) payload.videos = videos;
	const res = await fetch(baseUrl, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(payload),
		signal: AbortSignal.timeout(SEND_TIMEOUT_MS)
	});
	const raw = await res.json().catch(() => null);
	if (!raw || typeof raw !== "object") throw new Error("dsh-pet: 对话响应非法");
	const o = raw;
	if (o.ok !== true) return {
		ok: false,
		reason: o.reason === "provider-missing" || o.reason === "generate-error" || o.reason === "config-error" ? o.reason : "bad-request",
		message: typeof o.message === "string" ? o.message : void 0
	};
	return { ok: true, text: typeof o.text === "string" ? o.text : "", voice: o.voice === true };
}
const VOICE_ENABLED_KEY = "dsh-pet-voice-enabled";
const NOTIFY_VOICE_ENABLED_KEY = "dsh-pet-voice-notify-enabled";
const GSV_VOICE = {
	apiUrl: "http://127.0.0.1:9880",
	refAudioPath: "D:\\tools\\GPT-SoVITS\\GPT-SoVITS-V2ProPlus-Windows-main\\refs\\cyrene_ref.wav",
	promptText: "好好的，睡了一觉，现在一定活力满满了吧，伙伴。",
	textLang: "zh",
	promptLang: "zh",
	textSplitMethod: "cut5",
	speedFactor: 1.0,
	topK: 20,
	topP: 0.95,
	temperature: 1.0,
	repetitionPenalty: 1.35
};
function isVoiceEnabled() {
	try { return localStorage.getItem(VOICE_ENABLED_KEY) !== "0"; } catch { return true; }
}
function isNotifyVoiceEnabled() {
	try { return localStorage.getItem(NOTIFY_VOICE_ENABLED_KEY) === "1"; } catch { return false; }
}
//#region voice-queue
/**
* Serialize reply and notification playback across every pet in this page.
* The queue is deliberately independent of the browser audio element so the
* server-visible behavior can be timing-tested with stub jobs.
*/
function createVoiceQueue(options = {}) {
	const gapMs = Number.isFinite(options.gapMs) && options.gapMs >= 0 ? options.gapMs : 250;
	const wait = typeof options.wait === "function" ? options.wait : (ms) => new Promise((resolve) => setTimeout(resolve, ms));
	const jobs = [];
	const waiters = [];
	let active = null;
	let nextId = 1;
	let pumping = false;
	const matches = (job, text, kind) => {
		if (!text || job.text !== text) return false;
		return kind === void 0 || job.kind === kind;
	};
	const hasMatching = (text, kind) => {
		if (!text) return false;
		return active !== null && matches(active, text, kind) || jobs.some((job) => matches(job, text, kind));
	};
	const settleWaiters = () => {
		for (let index = waiters.length - 1; index >= 0; index--) {
			const waiter = waiters[index];
			if (hasMatching(waiter.text, waiter.kind)) continue;
			waiters.splice(index, 1);
			waiter.resolve();
		}
	};
	const pump = async () => {
		if (pumping) return;
		pumping = true;
		try {
			while (jobs.length > 0) {
				const job = jobs.shift();
				active = job;
				try {
					await job.run();
					job.ok = true;
				} catch (error) {
					job.ok = false;
					job.error = error;
				}
				active = null;
				settleWaiters();
				job.resolve({
					ok: job.ok === true,
					...job.error === void 0 ? {} : { error: job.error }
				});
				if (jobs.length > 0) await wait(gapMs);
			}
		} finally {
			pumping = false;
		}
		settleWaiters();
	};
	const enqueue = (job) => {
		if (!job || typeof job.run !== "function") throw new TypeError("voice job requires run()");
		const text = typeof job.text === "string" ? job.text : "";
		const kind = typeof job.kind === "string" ? job.kind : "reply";
		let settle;
		const done = new Promise((resolve) => { settle = resolve; });
		jobs.push({
			id: nextId++,
			text,
			kind,
			run: job.run,
			resolve: settle
		});
		void pump();
		return done;
	};
	const isBusyForText = (text, kind) => hasMatching(typeof text === "string" ? text : "", kind);
	const whenIdle = (text, kind) => {
		const value = typeof text === "string" ? text : "";
		if (!hasMatching(value, kind)) return Promise.resolve();
		return new Promise((resolve) => { waiters.push({ text: value, kind, resolve }); });
	};
	return { enqueue, isBusyForText, whenIdle };
}
//#endregion
const voiceQueue = createVoiceQueue({ gapMs: 250 });
function showVoiceFallback(url) {
	try {
		const old = document.querySelector(".dsh-pet-voice-fallback");
		if (old) old.remove();
		const button = document.createElement("button");
		button.className = "dsh-pet-voice-fallback";
		button.textContent = "点击开启语音";
		button.style.cssText = "position:fixed;right:18px;bottom:18px;z-index:2147483002;border:1px solid rgba(52,81,178,.35);border-radius:999px;padding:8px 14px;background:#eef2ff;color:#3451b2;font:inherit;font-size:13px;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.18)";
		button.addEventListener("click", () => {
			button.remove();
			const audio = new Audio(url);
			void audio.play().catch((error) => console.warn("[dsh-pet-tts] play after click failed", error));
		});
		document.body.appendChild(button);
		setTimeout(() => button.remove(), 15000);
	} catch {}
}
async function synthesizeVoice(text) {
	const res = await fetch("/dsh-tts-api/speak", {
		method: "POST",
		headers: { "content-type": "application/json", accept: "application/json" },
		body: JSON.stringify({
			text,
			provider: "gptsovits",
			voice: "gsv",
			custom: GSV_VOICE
		}),
		signal: AbortSignal.timeout(120000)
	});
	console.log("[dsh-pet-tts] speak status=" + res.status);
	if (!res.ok) throw new Error("语音合成失败（HTTP " + res.status + "）");
	const data = await res.json().catch(() => null);
	const url = data && typeof data.url === "string" ? data.url : "";
	if (!url) {
		console.warn("[dsh-pet-tts] speak returned no url", data);
		throw new Error("语音合成响应缺少 url");
	}
	return url;
}
async function playVoiceUrl(url, withFallback) {
	const audio = new Audio(url);
	try {
		await audio.play();
		console.log("[dsh-pet-tts] playing " + url);
	} catch (error) {
		if (withFallback) {
			console.warn("[dsh-pet-tts] autoplay blocked; showing click fallback", error);
			showVoiceFallback(url);
		}
		throw error;
	}
	await new Promise((resolve) => {
		const finish = () => {
			audio.onended = null;
			audio.onerror = null;
			audio.onpause = null;
			resolve();
		};
		audio.onended = finish;
		audio.onerror = finish;
		audio.onpause = finish;
	});
}
function playReplyVoice(text) {
	if (!isVoiceEnabled() || !String(text || "").trim()) return Promise.resolve({ ok: false });
	return voiceQueue.enqueue({
		text: String(text),
		kind: "reply",
		run: async () => {
			const url = await synthesizeVoice(text);
			await playVoiceUrl(url, true);
		}
	});
}
function playNotificationVoice(text) {
	const value = String(text || "").trim();
	if (!value || !isVoiceEnabled() || !isNotifyVoiceEnabled()) return Promise.resolve({ ok: false });
	return voiceQueue.enqueue({
		text: value,
		kind: "notify",
		run: async () => {
			const url = await synthesizeVoice(value);
			await playVoiceUrl(url, false);
		}
	});
}
//#region speech-audio
/** Encode 16 kHz mono float samples as canonical PCM16 WAV. */
function encodePcm16Wav(samples) {
	const bytes = new Uint8Array(44 + samples.length * 2);
	const view = new DataView(bytes.buffer);
	const text = (at, value) => { for (let i = 0; i < value.length; i++) bytes[at + i] = value.charCodeAt(i); };
	text(0, "RIFF"); view.setUint32(4, bytes.length - 8, true); text(8, "WAVE"); text(12, "fmt ");
	view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
	view.setUint32(24, 16000, true); view.setUint32(28, 32000, true);
	view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, "data");
	view.setUint32(40, samples.length * 2, true);
	for (let i = 0; i < samples.length; i++) {
		const value = Math.max(-1, Math.min(1, samples[i]));
		view.setInt16(44 + i * 2, Math.round(value * (value < 0 ? 32768 : 32767)), true);
	}
	return bytes;
}
function bytesToBase64(bytes) {
	let text = "";
	for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
	return btoa(text);
}
//#endregion
function createSpeechRecording() {
	let stream = null;
	let recorder = null;
	let context = null;
	let chunks = [];
	const dispose = async () => {
		const currentRecorder = recorder;
		const currentStream = stream;
		const currentContext = context;
		recorder = null;
		stream = null;
		context = null;
		chunks = [];
		if (currentRecorder && currentRecorder.state === "recording") {
			try { currentRecorder.stop(); } catch {}
		}
		if (currentStream) for (const track of currentStream.getTracks()) track.stop();
		if (currentContext && currentContext.state !== "closed") {
			try { await currentContext.close(); } catch {}
		}
	};
	const start = async () => {
		const devices = navigator.mediaDevices;
		if (!devices || typeof devices.getUserMedia !== "function") throw new Error("当前环境不支持麦克风");
		if (typeof MediaRecorder === "undefined") throw new Error("当前环境不支持录音");
		const AudioCtor = window.AudioContext || window.webkitAudioContext;
		if (typeof AudioCtor !== "function") throw new Error("当前环境不支持录音");
		try {
			stream = await devices.getUserMedia({
				audio: { echoCancellation: true, noiseSuppression: true },
				video: false
			});
			context = new AudioCtor();
			chunks = [];
			recorder = new MediaRecorder(stream);
			recorder.ondataavailable = (event) => { if (event.data && event.data.size > 0) chunks.push(event.data); };
			recorder.onerror = () => {};
			recorder.start();
		} catch (error) {
			await dispose();
			throw error;
		}
	};
	const stop = async (maxDurationSeconds = 120) => {
		if (!recorder || !context || recorder.state !== "recording") {
			await dispose();
			throw new Error("没有正在录制");
		}
		try {
			await new Promise((resolve, reject) => {
				recorder.onstop = () => resolve();
				recorder.onerror = () => reject(new Error("录音失败"));
				recorder.stop();
			});
			const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
			if (blob.size === 0) throw new Error("没有录到声音");
			const decoded = await context.decodeAudioData(await blob.arrayBuffer());
			const effectiveSeconds = Math.min(decoded.duration, maxDurationSeconds);
			const OfflineCtor = window.OfflineAudioContext || window.webkitOfflineAudioContext;
			if (typeof OfflineCtor !== "function") throw new Error("当前环境不支持音频转换");
			const offline = new OfflineCtor(1, Math.max(1, Math.floor(effectiveSeconds * 16000)), 16000);
			const source = offline.createBufferSource();
			source.buffer = decoded;
			source.connect(offline.destination);
			source.start();
			const rendered = await offline.startRendering();
			return encodePcm16Wav(rendered.getChannelData(0));
		} finally {
			await dispose();
		}
	};
	return { start, stop, dispose };
}
const CHAT_CSS = [
	".dsh-pet-chat{position:fixed;z-index:2147483001;width:160px;max-width:80vw;",
	"background:rgba(255,255,255,.98);border:1px solid rgba(0,0,0,.12);border-radius:10px;",
	"box-shadow:0 10px 32px rgba(0,0,0,.22);color:#2b2b2b;font-size:14px;line-height:1.5;",
	"font-family:var(--dsh-pet-font-family,'ShangshouSoftCandy','Yuanti SC','YouYuan','幼圆','Comic Sans MS','PingFang SC','Microsoft YaHei',sans-serif);",
	"user-select:none}",
	".dsh-pet-chat *{box-sizing:border-box}",
	".dsh-pet-chat-input{display:block;width:100%;border:none;outline:none;background:transparent;",
	"padding:8px 11px 9px;font-size:14px;line-height:1.45;color:#2b2b2b;font-family:inherit;",
	"resize:none;overflow:hidden;white-space:pre-wrap;overflow-wrap:anywhere}",
	".dsh-pet-chat-input::placeholder{color:rgba(43,43,43,.45)}",
	".dsh-pet-chat-input:disabled{opacity:.55}",
	".dsh-pet-chat-err{color:#d94f3d;font-size:12px;padding:0 12px 8px;white-space:pre-wrap;overflow-wrap:anywhere}",
	".dsh-pet-chat-images{display:flex;gap:6px;padding:7px 9px 0;flex-wrap:wrap}",
	".dsh-pet-chat-thumb{position:relative;width:48px;height:48px;border-radius:8px;overflow:hidden;background:rgba(0,0,0,.06)}",
	".dsh-pet-chat-thumb img{width:100%;height:100%;object-fit:cover;display:block}",
	".dsh-pet-chat-thumb.is-video{display:flex;align-items:center;justify-content:center;background:#eef2ff;color:#3451b2;font-size:11px;font-weight:600;text-align:center;overflow-wrap:anywhere}",
	".dsh-pet-chat-video-status{display:none;padding:7px 10px 0;color:#3451b2;font-size:12px;line-height:1.4;white-space:normal;overflow-wrap:anywhere}",
	".dsh-pet-chat-thumb button{position:absolute;right:0;top:0;width:16px;height:16px;border:0;border-radius:0 0 0 6px;background:rgba(0,0,0,.55);color:#fff;font-size:12px;line-height:16px;padding:0;cursor:pointer}",
	".dsh-pet-chat-hear{display:flex;align-items:center;gap:8px;padding:0 9px 8px}",
	".dsh-pet-chat-hear-btn{border:1px solid rgba(52,81,178,.28);border-radius:999px;padding:3px 10px;background:#eef2ff;color:#3451b2;font:inherit;font-size:12px;line-height:1.5;cursor:pointer;white-space:nowrap}",
	".dsh-pet-chat-hear-btn.is-recording{background:#fee2e2;border-color:rgba(220,38,38,.35);color:#b91c1c}",
	".dsh-pet-chat-hear-status{font-size:11px;color:#6b7280;line-height:1.35;min-width:0;overflow-wrap:anywhere}",
	".dsh-pet-chat.is-drop{outline:2px dashed rgba(59,130,246,.6);outline-offset:-3px}",
	".dsh-pet-chat-tools{display:flex;align-items:center;gap:8px;padding:0 9px 8px}",
	".dsh-pet-chat-tool-btn{border:1px solid rgba(0,0,0,.12);border-radius:999px;padding:3px 10px;background:#f7f7f7;color:#2b2b2b;font:inherit;font-size:12px;line-height:1.5;cursor:pointer;white-space:nowrap}",
	".dsh-pet-chat-tool-btn:disabled{opacity:.55;cursor:default}"
].join("");
/** 输入框宽度自适应参数：初始小宽 → 随文本增宽 → 封顶后折行增高 */
const CHAT_MIN_W = 160;
const CHAT_MAX_W = 340;
const CHAT_H_PAD = 22;
let chatCssInjected = false;
function injectChatCss() {
	if (chatCssInjected || typeof document === "undefined") return;
	chatCssInjected = true;
	const tag = document.createElement("style");
	tag.dataset.plugin = "dsh-pet";
	tag.dataset.pluginCss = "dsh-pet/chat";
	tag.textContent = CHAT_CSS;
	document.head.appendChild(tag);
}
function mountChatDialog(opts) {
	injectChatCss();
	const { petId, surface, x, y, onSent, onClose, clamp, initialImages } = opts;
	const baseUrl = opts.baseUrl ?? "/dsh-pet-7340/chat";
	const withPet = baseUrl + "?pet=" + encodeURIComponent(petId) + "&surface=" + surface;
	const c = clamp && Number.isFinite(clamp.x + clamp.y + clamp.w + clamp.h) ? clamp : {
		x: 0,
		y: 0,
		w: window.innerWidth,
		h: window.innerHeight
	};
	const root = document.createElement("div");
	root.className = "dsh-pet-chat";
	const pendingImages = [];
	const pendingVideos = [];
	const preview = document.createElement("div");
	preview.className = "dsh-pet-chat-images";
	preview.style.display = "none";
	const videoStatus = document.createElement("div");
	videoStatus.className = "dsh-pet-chat-video-status";
	videoStatus.textContent = "[本地视频处理中...]";
	const input = document.createElement("textarea");
	input.className = "dsh-pet-chat-input";
	input.placeholder = "说点什么…";
	input.maxLength = 2e3;
	input.rows = 1;
	let measureCtx = null;
	const measureText = (text) => {
		const ctx = measureCtx ?? (measureCtx = document.createElement("canvas").getContext("2d"));
		ctx.font = getComputedStyle(input).font;
		return ctx.measureText(text).width;
	};
	const resizeInput = () => {
		const textW = measureText(input.value || " ");
		const w = Math.max(CHAT_MIN_W, Math.min(Math.ceil(textW + CHAT_H_PAD), CHAT_MAX_W));
		root.style.width = w + "px";
		input.style.height = "auto";
		input.style.height = Math.max(input.scrollHeight, 22) + "px";
	};
	input.addEventListener("input", resizeInput);
	resizeInput();
	const err = document.createElement("div");
	err.className = "dsh-pet-chat-err";
	err.style.display = "none";
	const hearBar = document.createElement("div");
	hearBar.className = "dsh-pet-chat-hear";
	const hearButton = document.createElement("button");
	hearButton.type = "button";
	hearButton.className = "dsh-pet-chat-hear-btn";
	hearButton.textContent = "按住说话";
	hearButton.title = "按住开始录音，松开后识别";
	hearButton.setAttribute("aria-label", "按住说话");
	const hearStatus = document.createElement("div");
	hearStatus.className = "dsh-pet-chat-hear-status";
	hearBar.appendChild(hearButton);
	hearBar.appendChild(hearStatus);
	const tools = document.createElement("div");
	tools.className = "dsh-pet-chat-tools";
	const pickButton = document.createElement("button");
	pickButton.type = "button";
	pickButton.className = "dsh-pet-chat-tool-btn";
	pickButton.textContent = "上传图片";
	pickButton.title = "选择图片文件";
	pickButton.setAttribute("aria-label", "上传图片");
	const shotButton = document.createElement("button");
	shotButton.type = "button";
	shotButton.className = "dsh-pet-chat-tool-btn";
	shotButton.textContent = "截屏";
	shotButton.title = "截取当前屏幕";
	shotButton.setAttribute("aria-label", "截屏");
	const fileInput = document.createElement("input");
	fileInput.type = "file";
	fileInput.accept = CHAT_IMAGE_ACCEPT;
	fileInput.multiple = true;
	fileInput.style.display = "none";
	tools.appendChild(pickButton);
	tools.appendChild(shotButton);
	tools.appendChild(fileInput);
	root.appendChild(videoStatus);
	root.appendChild(preview);
	root.appendChild(input);
	root.appendChild(tools);
	root.appendChild(hearBar);
	root.appendChild(err);
	document.body.appendChild(root);

	const readVideoFile = (file) => new Promise((resolve, reject) => {
		let path = String(file?.path ?? "");
		// Modern Electron removed File.path; DSH exposes the safe preload bridge.
		if (!path && typeof window.__DSH_HOST_PATHS__?.pathFor === "function") {
			try { path = String(window.__DSH_HOST_PATHS__.pathFor(file) || ""); } catch {}
		}
		if (!path) return reject(new Error("本地视频拖拽仅桌面版支持"));
		if (!/\.(mp4|mov|mkv|webm)$/i.test(String(file.name ?? ""))) return reject(new Error("仅支持本地视频文件"));
		resolve({ name: file.name || "video.mp4", path });
	});
	const renderImages = () => {
		preview.innerHTML = "";
		preview.style.display = (pendingImages.length || pendingVideos.length) ? "flex" : "none";
		videoStatus.style.display = pendingVideos.length ? "block" : "none";
		pendingImages.forEach((item, index) => {
			const box = document.createElement("div");
			box.className = "dsh-pet-chat-thumb";
			const img = document.createElement("img");
			img.src = item.dataUrl;
			img.alt = item.name;
			const rm = document.createElement("button");
			rm.type = "button";
			rm.textContent = "×";
			rm.title = "移除";
			rm.addEventListener("click", (event) => {
				event.preventDefault();
				event.stopPropagation();
				pendingImages.splice(index, 1);
				renderImages();
			});
			box.appendChild(img);
			box.appendChild(rm);
			preview.appendChild(box);
		});
		pendingVideos.forEach((item, index) => {
			const box = document.createElement("div");
			box.className = "dsh-pet-chat-thumb is-video";
			box.textContent = "MP4";
			box.title = item.name;
			const rm = document.createElement("button");
			rm.type = "button";
			rm.textContent = "×";
			rm.title = "移除";
			rm.addEventListener("click", (event) => {
				event.preventDefault();
				event.stopPropagation();
				pendingVideos.splice(index, 1);
				renderImages();
			});
			box.appendChild(rm);
			preview.appendChild(box);
		});
	};
	const addFiles = (list) => {
		const all = Array.from(list || []).filter(Boolean);
		const allImageFiles = chatImageFilesFromFileList(all);
		const imageFiles = allImageFiles.slice(0, Math.max(0, CHAT_IMAGE_MAX_COUNT - pendingImages.length));
		if (allImageFiles.length > imageFiles.length) {
			err.textContent = "一次最多发送 " + CHAT_IMAGE_MAX_COUNT + " 张图片";
			err.style.display = "block";
		}
		const videoFiles = all.filter((file) => String(file.type || "").startsWith("video/") || /\.(mp4|mov|mkv|webm)$/i.test(String(file.name || ""))).slice(0, Math.max(0, 1 - pendingVideos.length));
		if (imageFiles.length === 0 && videoFiles.length === 0) return;
		const jobs = [];
		if (imageFiles.length > 0) jobs.push(Promise.all(imageFiles.map(readChatImageFile)).then((items) => pendingImages.push(...items)));
		if (videoFiles.length > 0) jobs.push(Promise.all(videoFiles.map(readVideoFile)).then((items) => pendingVideos.push(...items)));
		Promise.all(jobs).then(renderImages).catch((error) => {
			err.textContent = "附件读取失败：" + (error?.message ?? error);
			err.style.display = "block";
		});
	};
	root.addEventListener("paste", (event) => {
		const imageFiles = chatImageFilesFromClipboard(event.clipboardData);
		if (imageFiles.length === 0) return;
		event.preventDefault();
		event.stopPropagation();
		void addFiles(imageFiles);
	});
	root.addEventListener("dragover", (event) => {
		if (event.dataTransfer?.types?.includes("Files")) {
			event.preventDefault();
			event.stopPropagation();
			root.classList.add("is-drop");
		}
	});
	root.addEventListener("dragleave", () => root.classList.remove("is-drop"));
	root.addEventListener("drop", (event) => {
		const files = event.dataTransfer?.files;
		if (files && files.length) {
			event.preventDefault();
			event.stopPropagation();
			root.classList.remove("is-drop");
			void addFiles(files);
		}
	});
	pickButton.addEventListener("click", () => fileInput.click());
	fileInput.addEventListener("change", () => {
		const files = Array.from(fileInput.files || []);
		fileInput.value = "";
		if (files.length > 0) void addFiles(files);
	});
	let capturingShot = false;
	shotButton.addEventListener("click", () => {
		if (closed || sending || capturingShot) return;
		if (pendingImages.length >= CHAT_IMAGE_MAX_COUNT) {
			err.textContent = "一次最多发送 " + CHAT_IMAGE_MAX_COUNT + " 张图片";
			err.style.display = "block";
			return;
		}
		capturingShot = true;
		shotButton.disabled = true;
		shotButton.textContent = "截屏中…";
		err.style.display = "none";
		captureChatScreenshot().then((shot) => {
			if (closed) return;
			if (pendingImages.length >= CHAT_IMAGE_MAX_COUNT) {
				err.textContent = "一次最多发送 " + CHAT_IMAGE_MAX_COUNT + " 张图片";
				err.style.display = "block";
				return;
			}
			pendingImages.push(shot);
			renderImages();
		}).catch((error) => {
			if (!closed) {
				err.textContent = "截屏失败：" + (error?.message ?? error);
				err.style.display = "block";
			}
		}).finally(() => {
			capturingShot = false;
			if (!closed) {
				shotButton.disabled = false;
				shotButton.textContent = "截屏";
			}
		});
	});
	if (Array.isArray(initialImages)) void addFiles(initialImages);
	resizeInput();
	const rr = root.getBoundingClientRect();
	root.style.left = Math.max(c.x + 4, Math.min(x, c.x + c.w - rr.width - 4)) + "px";
	root.style.top = Math.max(c.y + 4, Math.min(y, c.y + c.h - rr.height - 4)) + "px";
	let closed = false;
	let sending = false;
	const hearErrorMessage = (error) => {
		if (!error) return "未知错误";
		const name = error.name || "";
		if (name === "NotAllowedError" || name === "SecurityError") return "没有麦克风权限";
		if (name === "NotFoundError" || name === "OverconstrainedError") return "未找到麦克风";
		return String(error.message || error);
	};
	let hearing = null;
	const resetHearUi = () => {
		hearButton.classList.remove("is-recording");
		hearButton.textContent = "按住说话";
		hearButton.removeAttribute("aria-busy");
		hearStatus.textContent = "";
	};
	const showHearError = (message) => {
		if (closed) return;
		err.textContent = message;
		err.style.display = "block";
	};
	const cancelHear = async () => {
		const session = hearing;
		hearing = null;
		if (!session) return;
		session.cancelled = true;
		if (session.timer !== null) window.clearTimeout(session.timer);
		session.abort?.abort();
		try { await session.recorder.dispose(); } catch {}
		resetHearUi();
	};
	const finishHear = async (session) => {
		if (!session || session.finishing) return;
		session.finishing = true;
		if (session.timer !== null) {
			window.clearTimeout(session.timer);
			session.timer = null;
		}
		session.abort = new AbortController();
		hearButton.classList.remove("is-recording");
		hearButton.textContent = "识别中…";
		hearButton.setAttribute("aria-busy", "true");
		hearStatus.textContent = "正在识别…";
		try {
			const bytes = await session.recorder.stop(120);
			if (closed || session.cancelled) return;
			const response = await fetch("/dsh-pet-7340/voice/hear", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ audio: bytesToBase64(bytes) }),
				signal: session.abort.signal
			});
			const data = await response.json().catch(() => null);
			if (closed || session.cancelled) return;
			if (!response.ok || !data || data.ok !== true) {
				const prefix = data?.reason === "unsupported" ? "语音识别暂不可用：" : "语音识别失败：";
				showHearError(prefix + (data?.message || data?.reason || ("HTTP " + response.status)));
				return;
			}
			const text = typeof data.text === "string" ? data.text.trim() : "";
			if (!text) {
				showHearError("没有识别到语音");
				return;
			}
			err.style.display = "none";
			input.value = input.value ? input.value.replace(/\s*$/, " ") + text : text;
			input.dispatchEvent(new Event("input"));
			input.focus();
		} catch (error) {
			if (!closed && !session.cancelled) {
				showHearError("语音识别失败：" + (error?.name === "AbortError" ? "已取消" : (error?.message || error)));
			}
		} finally {
			if (hearing === session) hearing = null;
			if (!closed) resetHearUi();
		}
	};
	const beginHear = async (pointerId) => {
		if (closed || sending || hearing) return;
		err.style.display = "none";
		const session = {
			recorder: createSpeechRecording(),
			pointerId,
			started: false,
			released: false,
			cancelled: false,
			finishing: false,
			timer: null,
			abort: null
		};
		hearing = session;
		hearButton.classList.add("is-recording");
		hearButton.textContent = "松开结束";
		hearButton.setAttribute("aria-busy", "true");
		hearStatus.textContent = "正在请求麦克风…";
		try {
			await session.recorder.start();
			if (closed || session.cancelled || session.released) {
				session.cancelled = true;
				try { await session.recorder.dispose(); } catch {}
				if (hearing === session) hearing = null;
				if (!closed) resetHearUi();
				return;
			}
			session.started = true;
			hearStatus.textContent = "正在录音…松开结束";
			session.timer = window.setTimeout(() => { void finishHear(session); }, 120000);
		} catch (error) {
			if (hearing === session) hearing = null;
			if (!closed && !session.cancelled) {
				resetHearUi();
				showHearError("语音输入不可用：" + hearErrorMessage(error));
			}
		}
	};
	const onHearPointerDown = (event) => {
		if (closed || sending || hearing) return;
		if (event.pointerType === "mouse" && event.button !== 0) return;
		event.preventDefault();
		try { hearButton.setPointerCapture(event.pointerId); } catch {}
		void beginHear(event.pointerId);
	};
	const onHearPointerUp = (event) => {
		const session = hearing;
		if (!session || session.pointerId !== event.pointerId) return;
		if (!session.started) {
			session.released = true;
			return;
		}
		if (!session.finishing) void finishHear(session);
	};
	hearButton.addEventListener("pointerdown", onHearPointerDown);
	window.addEventListener("pointerup", onHearPointerUp);
	window.addEventListener("pointercancel", onHearPointerUp);
	const close = () => {
		if (closed) return;
		closed = true;
		void cancelHear();
		hearButton.removeEventListener("pointerdown", onHearPointerDown);
		window.removeEventListener("pointerup", onHearPointerUp);
		window.removeEventListener("pointercancel", onHearPointerUp);
		document.removeEventListener("mousedown", onDocPointerDown, true);
		document.removeEventListener("keydown", onDocKeyDown, true);
		root.remove();
		if (onClose) onClose();
	};
	const onDocPointerDown = (e) => {
		if (closed) return;
		if (root.contains(e.target)) return;
		close();
	};
	const onDocKeyDown = (e) => {
		if (closed) return;
		if (e.key === "Escape") close();
	};
	document.addEventListener("mousedown", onDocPointerDown, true);
	document.addEventListener("keydown", onDocKeyDown, true);
	const doSend = () => {
		if (closed || sending || hearing) return;
		const text = input.value.trim();
		if ((!text && pendingImages.length === 0 && pendingVideos.length === 0) || sending) return;
		sending = true;
		input.disabled = true;
		const images = pendingImages.map(({ name, mime, data }) => ({ name, mime, data }));
		const videos = pendingVideos.map(({ name, path }) => ({ name, path }));
		if (videos.length > 0) {
			videoStatus.textContent = "[本地视频处理中...]";
			videoStatus.style.display = "block";
		}
		sendChat(withPet, text, images, videos).then((state) => {
			if (state.ok) {
				if (state.voice === true) void playReplyVoice(state.text);
				close();
				if (onSent) onSent();
			} else {
				err.textContent = "对话失败：" + (state.message ?? state.reason);
				err.style.display = "block";
			}
		}).catch((e) => {
			err.textContent = "对话异常：" + String(e && e.message ? e.message : e);
			err.style.display = "block";
		}).finally(() => {
			sending = false;
			input.disabled = false;
			if (!closed) input.focus();
		});
	};
	input.addEventListener("keydown", (e) => {
		if (e.key === "Enter") {
			e.preventDefault();
			doSend();
		}
	});
	input.focus();
	return {
		el: root,
		close
	};
}

//#endregion
//#region src/client/pose.ts
/** petId → 取当前实况的函数（PetCard 挂载时注册、卸载时摘除） */
const readers$1 = new Map();
function registerPose(petId, read) {
	readers$1.set(petId, read);
	return () => {
		if (readers$1.get(petId) === read) readers$1.delete(petId);
	};
}
function readPose(petId) {
	if (typeof petId !== "string" || petId === "") return null;
	const read = readers$1.get(petId);
	return read === void 0 ? null : read();
}

//#endregion
//#region src/client/progress.ts
/** petId → 取当前进度的函数（PetCard 挂载时注册、卸载时摘除） */
const readers = new Map();
function registerProgress(petId, read) {
	readers.set(petId, read);
	return () => {
		if (readers.get(petId) === read) readers.delete(petId);
	};
}
function readProgress(petId) {
	if (typeof petId !== "string" || petId === "") return null;
	const read = readers.get(petId);
	return read === void 0 ? null : read();
}

//#endregion
//#region src/shared/fonts.ts
const FONT_PRESETS = [
	{
		id: "candy",
		stack: "\"ShangshouSoftCandy\",\"Yuanti SC\",\"YouYuan\",\"幼圆\",\"Comic Sans MS\",\"PingFang SC\",\"Microsoft YaHei\",sans-serif"
	},
	{
		id: "yahei",
		stack: "\"Microsoft YaHei\",\"PingFang SC\",sans-serif"
	},
	{
		id: "youyuan",
		stack: "\"YouYuan\",\"Yuanti SC\",sans-serif"
	},
	{
		id: "kaiti",
		stack: "\"KaiTi\",\"STKaiti\",serif"
	},
	{
		id: "simsun",
		stack: "\"SimSun\",\"Songti SC\",serif"
	},
	{
		id: "comic",
		stack: "\"Comic Sans MS\",\"Comic Sans\",cursive"
	},
	{
		id: "system",
		stack: "system-ui,sans-serif"
	}
];
const FONT_SIZE_MIN = 4;
const FONT_SIZE_MAX = 200;
const DEFAULT_FONT = {
	family: "candy",
	size: 21,
	followPet: true
};
function fontStackOf(id) {
	return (FONT_PRESETS.find((p) => p.id === id) ?? FONT_PRESETS[0]).stack;
}
const FONT_REF_SIZE = 462;
const BUBBLE_FONT_BASE_PX = .0455 * FONT_REF_SIZE;
const TIP_FONT_BASE_PX = .026 * FONT_REF_SIZE;
function resolveFontPx(font, size) {
	const own = Number(font?.size);
	const ratio = Number.isFinite(own) && own > 0 ? own / DEFAULT_FONT.size : 1;
	const w = Number(size);
	const follow = font?.followPet !== false;
	const scale = follow && Number.isFinite(w) && w > 0 ? w / FONT_REF_SIZE : 1;
	return {
		bubble: BUBBLE_FONT_BASE_PX * ratio * scale,
		tip: TIP_FONT_BASE_PX * ratio * scale
	};
}

//#endregion
//#region src/shared/physics.ts
const SPRING_K = 200;
const SPRING_C = 30;
const TRAIL_KEEP_MS = 200;
const RELEASE_WINDOW_MS = 150;
const RELEASE_STALE_MS = 150;
const MIN_SPAN_MS = 20;
const SEG_MIN_DT_MS = 8;
const DEAD_ZONE_SPEED = 500;
const MAX_THROW_SPEED = 3600;
const PEAK_WEIGHT = .5;
const ACCEL_REF = 8e3;
const ACCEL_GAIN_MAX = .6;
const GRAVITY = 1400;
const RESTITUTION = .78;
const GROUND_FRICTION = 2.5;
const DEFAULT_PHYSICS = {
	gravity: GRAVITY,
	restitution: RESTITUTION,
	groundFriction: GROUND_FRICTION,
	ceilingBounce: true,
	throwPower: 1,
	petCollision: false
};
const DEFAULT_THROW_POWER = 1;
const REST_VY = 40;
const REST_VX = 15;
const MAX_STEP_DT = .05;
const SQ_SQUASH = .55;
const SQ_DURATION_MS = 220;
const SQ_SOFT_SPEED = 300;
const SQ_HARD_SPEED = 1500;
const SQ_MAX_SQUASH = .55;
const landingSquash = (impactSpeed) => {
	const t = Math.min(Math.max((Math.abs(impactSpeed) - SQ_SOFT_SPEED) / (SQ_HARD_SPEED - SQ_SOFT_SPEED), 0), 1);
	return Math.min(.8, 1 - t * (1 - SQ_MAX_SQUASH));
};
const squashScale = (u, squash = SQ_SQUASH) => {
	if (u < .45) {
		const p$1 = u / .45;
		return 1 - (1 - squash) * p$1 * p$1;
	}
	const p = (u - .45) / .55;
	const c1 = 1.70158;
	const c3 = c1 + 1;
	const f = 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
	return Math.min(1.12, squash + (1 - squash) * Math.max(f, 0));
};
const throwBounds = (o) => {
	const h = o.size * 9 / 16;
	return {
		minX: -o.sideAllow,
		minY: 0,
		maxX: o.W - o.size + o.sideAllow,
		maxY: o.H - h
	};
};
const trimTrail = (trail, now) => {
	const cutoff = now - TRAIL_KEEP_MS;
	let i = 0;
	while (i < trail.length && trail[i].t < cutoff) i++;
	return i === 0 ? trail : trail.slice(i);
};
const springStep = (v, x, target, dt, power = DEFAULT_THROW_POWER) => v + ((target - x) * SPRING_K - v * SPRING_C) * power * dt;
const softClampSpeed = (speed) => {
	if (speed <= 0) return 0;
	return MAX_THROW_SPEED * (1 - Math.exp(-speed / MAX_THROW_SPEED));
};
const THROW_SPEED_ANCHOR = 1200;
const throwVelocity = (angleDeg, power) => {
	const speed = softClampSpeed(power * THROW_SPEED_ANCHOR);
	const rad = angleDeg * Math.PI / 180;
	return {
		vx: Math.cos(rad) * speed,
		vy: -Math.sin(rad) * speed
	};
};
const SLINGSHOT_REF_RATIO = .6;
const slingshotRefDist = (size) => size > 0 ? size * SLINGSHOT_REF_RATIO : 0;
const slingshotPower = (dist, size) => {
	const ref = slingshotRefDist(size);
	if (!(ref > 0) || !(dist > 0) || !Number.isFinite(dist)) return 0;
	return dist / ref;
};
const pullAngle = (pullX, pullY) => Math.atan2(pullY, -pullX) * 180 / Math.PI;
const slingshotVelocity = (angleDeg, power, throwPower = DEFAULT_THROW_POWER) => {
	const speed = THROW_SPEED_ANCHOR * Math.max(0, power) * Math.max(0, throwPower);
	if (speed === 0) return {
		vx: 0,
		vy: 0
	};
	const rad = angleDeg * Math.PI / 180;
	return {
		vx: Math.cos(rad) * speed,
		vy: -Math.sin(rad) * speed
	};
};
const estimateReleaseVelocity = (trail, now, physics = DEFAULT_PHYSICS) => {
	if (trail.length === 0) return null;
	const last = trail[trail.length - 1];
	if (now - last.t > RELEASE_STALE_MS) return null;
	const win = trail.filter((s) => now - s.t <= RELEASE_WINDOW_MS);
	if (win.length < 2) return null;
	const t0 = win[0].t;
	const x0 = win[0].x;
	const y0 = win[0].y;
	const t1 = win[win.length - 1].t;
	const x1 = win[win.length - 1].x;
	const y1 = win[win.length - 1].y;
	const spanMs = t1 - t0;
	if (spanMs < MIN_SPAN_MS) return null;
	const baseVx = (x1 - x0) / spanMs * 1e3;
	const baseVy = (y1 - y0) / spanMs * 1e3;
	const baseSpeed = Math.hypot(baseVx, baseVy);
	if (baseSpeed < 1e-6) return null;
	const segSpeeds = [];
	let px = x0;
	let py = y0;
	let pt = t0;
	for (const s of win.slice(1)) {
		const dt = s.t - pt;
		if (dt >= SEG_MIN_DT_MS) {
			segSpeeds.push({
				speed: Math.hypot(s.x - px, s.y - py) / dt * 1e3,
				tEnd: s.t
			});
			px = s.x;
			py = s.y;
			pt = s.t;
		}
	}
	const peakSpeed = segSpeeds.length ? Math.max(...segSpeeds.map((v) => v.speed)) : baseSpeed;
	let accel = 0;
	if (segSpeeds.length >= 2) {
		const lastSeg = segSpeeds[segSpeeds.length - 1];
		const firstSeg = segSpeeds[0];
		accel = (lastSeg.speed - firstSeg.speed) / Math.max((lastSeg.tEnd - firstSeg.tEnd) / 1e3, MIN_SPAN_MS / 1e3);
	}
	const speedBeforeClamp = ((1 - PEAK_WEIGHT) * baseSpeed + PEAK_WEIGHT * peakSpeed) * (1 + Math.min(Math.max(accel, 0) / ACCEL_REF, 1) * ACCEL_GAIN_MAX);
	const speed = softClampSpeed(speedBeforeClamp) * physics.throwPower;
	if (speed < DEAD_ZONE_SPEED) return null;
	return {
		vx: baseVx / baseSpeed * speed,
		vy: baseVy / baseSpeed * speed
	};
};
const throwStep = (s, dtRaw, b, physics = DEFAULT_PHYSICS) => {
	const dt = Math.min(Math.max(dtRaw, 0), MAX_STEP_DT);
	let { x, y, vx, vy } = s;
	vy += physics.gravity * dt;
	x += vx * dt;
	y += vy * dt;
	let bounced = false;
	if (x < b.minX) {
		x = b.minX;
		vx = Math.abs(vx) * physics.restitution;
		bounced = true;
	} else if (x > b.maxX) {
		x = b.maxX;
		vx = -Math.abs(vx) * physics.restitution;
		bounced = true;
	}
	if (y < b.minY) {
		if (physics.ceilingBounce) {
			y = b.minY;
			vy = Math.abs(vy) * physics.restitution;
			bounced = true;
		}
	} else if (y >= b.maxY) {
		y = b.maxY;
		vx *= Math.max(0, 1 - physics.groundFriction * dt);
		if (Math.abs(vy) < REST_VY) vy = 0;
		else vy = -Math.abs(vy) * physics.restitution;
		bounced = true;
	}
	const speed = Math.hypot(vx, vy);
	const atRest = y >= b.maxY - 1 && Math.abs(vy) < 1 && Math.abs(vx) < REST_VX || bounced && speed < REST_VY && Math.abs(vy) < 1;
	return {
		x,
		y,
		vx,
		vy,
		bounced,
		atRest
	};
};
const SUBSTEP_PX = 8;
const SUBSTEP_MAX = 64;
const throwSubsteps = (vx, vy, dt) => {
	const travel = Math.hypot(vx, vy) * Math.min(Math.max(dt, 0), MAX_STEP_DT);
	if (!(travel > SUBSTEP_PX)) return 1;
	return Math.min(SUBSTEP_MAX, Math.ceil(travel / SUBSTEP_PX));
};
const PET_BOUNCE_E = .995;
const bodyPixelBox = (o) => {
	const h = o.size * 9 / 16;
	return {
		left: o.x + HIT_BOX.x0 / 640 * o.size,
		top: o.y + o.bottomPad + HIT_BOX.y0 / 360 * h,
		right: o.x + HIT_BOX.x1 / 640 * o.size,
		bottom: o.y + o.bottomPad + HIT_BOX.y1 / 360 * h
	};
};
const rectsOverlap = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const collidePet = (fly, hit) => {
	const hf = fly.size * 9 / 16 / 2;
	const hh = hit.size * 9 / 16 / 2;
	const cx = hit.x + hit.size / 2 - (fly.x + fly.size / 2);
	const cy = hit.y + hh - (fly.y + hf);
	const dist = Math.hypot(cx, cy);
	if (dist < 1e-6) return null;
	const nx = cx / dist;
	const ny = cy / dist;
	const vrel = (fly.vx - hit.vx) * nx + (fly.vy - hit.vy) * ny;
	if (vrel <= 0) return null;
	const e = PET_BOUNCE_E;
	const m1 = fly.size * fly.size;
	const m2 = hit.size * hit.size;
	const v1n = fly.vx * nx + fly.vy * ny;
	const v2n = hit.vx * nx + hit.vy * ny;
	const v1n2 = ((m1 - e * m2) * v1n + (1 + e) * m2 * v2n) / (m1 + m2);
	const v2n2 = ((m2 - e * m1) * v2n + (1 + e) * m1 * v1n) / (m1 + m2);
	return {
		fvx: fly.vx - v1n * nx + v1n2 * nx,
		fvy: fly.vy - v1n * ny + v1n2 * ny,
		hvx: hit.vx - v2n * nx + v2n2 * nx,
		hvy: hit.vy - v2n * ny + v2n2 * ny
	};
};

//#endregion
//#region src/shared/notify.ts
const NOTIFY_ICONS$1 = {
	done: "notify-done",
	error: "notify-error",
	truncated: "notify-truncated",
	approval: "notify-approval",
	question: "notify-question",
	test: "notify-test"
};
const MAX_BODY = 80;
function truncate(text) {
	return text.length > MAX_BODY ? text.slice(0, MAX_BODY) + "…" : text;
}
function frameToToast(frame) {
	switch (frame.type) {
		case "session/event": {
			const ev = frame.event ?? {};
			if (ev.type !== "turn/end") return null;
			const kind = ev.data?.reason?.kind;
			if (kind === "completed") return {
				title: "对话完成",
				body: "",
				icon: NOTIFY_ICONS$1.done
			};
			if (kind === "error") return {
				title: "生成失败",
				body: ev.data?.reason?.error?.message ?? "",
				icon: NOTIFY_ICONS$1.error
			};
			if (kind === "max-tokens") return {
				title: "输出被截断",
				body: "已达到输出 token 上限",
				icon: NOTIFY_ICONS$1.truncated
			};
			return null;
		}
		case "approval/requested": {
			const toolName = typeof frame.toolName === "string" ? frame.toolName : "";
			const reason = typeof frame.reason === "string" && frame.reason ? frame.reason : "";
			return {
				title: "正在申请权限",
				body: (toolName ? "工具「" + toolName + "」" : "") + (reason ? "：" + reason : ""),
				icon: NOTIFY_ICONS$1.approval
			};
		}
		case "question/requested": {
			const q = Array.isArray(frame.questions) && frame.questions[0]?.question || "";
			return {
				title: "模型在等你回答",
				body: q,
				icon: NOTIFY_ICONS$1.question
			};
		}
		case "host/agent-error": return {
			title: "生成失败",
			body: typeof frame.message === "string" ? frame.message : "",
			icon: NOTIFY_ICONS$1.error
		};
		default: return null;
	}
}

//#endregion
//#region src/client/notify.ts
let pageVisible = typeof document !== "undefined" && !document.hidden;
let pageFocused = typeof document !== "undefined" && document.hasFocus();
function refreshVisible() {
	pageVisible = !document.hidden;
}
function refreshFocused() {
	pageFocused = document.hasFocus();
}
/** 注册聚焦/可见性监听，返回解绑函数 */
function initFocusTracking() {
	if (typeof document === "undefined") return () => {};
	document.addEventListener("visibilitychange", refreshVisible);
	window.addEventListener("focus", refreshFocused);
	window.addEventListener("blur", refreshFocused);
	return () => {
		document.removeEventListener("visibilitychange", refreshVisible);
		window.removeEventListener("focus", refreshFocused);
		window.removeEventListener("blur", refreshFocused);
	};
}
/** 用户是否在看本页（页面可见且持有焦点）——是则跳过通知 */
function isPageActive() {
	return pageVisible && pageFocused;
}
/** 图标 URL（pic 路由由宿主提供：assets/pic → /dsh-pet-7340/pic/<file>） */
const PIC = (name) => "/dsh-pet-7340/pic/" + name + ".png";
const NOTIFY_ICONS = {
	done: PIC(NOTIFY_ICONS$1.done),
	error: PIC(NOTIFY_ICONS$1.error),
	truncated: PIC(NOTIFY_ICONS$1.truncated),
	approval: PIC(NOTIFY_ICONS$1.approval),
	question: PIC(NOTIFY_ICONS$1.question),
	test: PIC(NOTIFY_ICONS$1.test)
};
/** 当前生效的总开关（运行中可被 reloadNotifications 更新——设置页保存后即时生效，无需刷新） */
let notifyEnabled = true;
/** 当前生效的会话跳转器（app.ts 注入；旧版 DSH 没有 uiWorkspace 时为 undefined） */
let sessionNavigator;
function wireNotificationClick(n, sessionId) {
	n.onclick = () => {
		n.close();
		if (sessionId !== void 0) try {
			sessionNavigator?.openSession(sessionId);
		} catch {}
		window.focus();
		if (!/electron/i.test(navigator.userAgent)) return;
		const frame = document.createElement("iframe");
		frame.style.display = "none";
		frame.src = "dsh://open";
		document.body.append(frame);
		setTimeout(() => frame.remove(), 1e3);
	};
}
/** 发一条系统通知；总开关关闭 / 环境不支持 / 未授权 / 聚焦本页 时静默跳过。
* 日志（【弹窗】类型：内容）在门之后记录——只有真正发出通知时才记，被门拦下的触发不产生日志。 */
function toast(title, body, icon, sessionId) {
	if (!notifyEnabled) return;
	if (isPageActive()) return;
	if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
	console.log("【弹窗】" + title + (body ? "：" + body : ""));
	try {
		const opts = {};
		if (body) opts.body = truncate(body);
		if (icon) opts.icon = icon;
		const n = new Notification(title, opts);
		wireNotificationClick(n, sessionId);
	} catch {}
	if (isNotifyVoiceEnabled()) {
		const spoken = String(title || "") + (body ? "。" + truncate(body) : "");
		void playNotificationVoice(spoken);
	}
}
/** 帧 → toast 并发出（映射来自 shared；未知帧静默跳过）。
* 帧里的 sessionId 一并透传：点击时据此跳到那条会话。 */
function toastFrame(frame) {
	const t = frameToToast(frame);
	if (!t) return;
	toast(t.title, t.body, PIC(t.icon), typeof frame.sessionId === "string" ? frame.sessionId : void 0);
}
async function requestNotificationPermission() {
	if (typeof Notification === "undefined") return {
		ok: false,
		reason: "unsupported"
	};
	if (Notification.permission === "granted") return { ok: true };
	if (Notification.permission === "denied") return {
		ok: false,
		reason: "denied"
	};
	try {
		const p = await Notification.requestPermission();
		if (p === "granted") return { ok: true };
		if (p === "denied") return {
			ok: false,
			reason: "rejected"
		};
		return {
			ok: false,
			reason: "error",
			message: "权限未授予（" + p + "）"
		};
	} catch (e) {
		return {
			ok: false,
			reason: "error",
			message: e instanceof Error ? e.message : String(e)
		};
	}
}
/** 读取系统通知总开关：读成品聚合 main 条目（用户层优先、缺省回落默认，host 已合并好）；
* 拉取/解析失败时不阻塞（默认开启）。 */
async function readNotificationsEnabled() {
	try {
		const r = await fetch("/dsh-pet-7340/config");
		if (!r.ok) return true;
		const d = await r.json().catch(() => null);
		return typeof d?.main?.notificationsEnabled === "boolean" ? d.main.notificationsEnabled : true;
	} catch {
		return true;
	}
}
async function reloadNotifications() {
	notifyEnabled = await readNotificationsEnabled();
}
function notifyFromFrame(frame) {
	toastFrame(frame);
}
function initNotify(navigator$1) {
	sessionNavigator = navigator$1;
	readNotificationsEnabled().then((enabled) => {
		notifyEnabled = enabled;
		if (typeof Notification !== "undefined" && enabled && Notification.permission === "default") requestNotificationPermission();
	});
	return initFocusTracking();
}

//#endregion
//#region src/client/settings.ts
const petBridge = {
	current: [],
	reload: () => {},
	template: void 0
};
const NS = "pet.config";
/** 一处「服务商 + 模型」是否合法：**要么都留空（= 跟随当前对话）要么都非空**。
*  与宿主 config.ts 的 modelSelectionValid 同一套规则（非法宿主回 400，这里先就地给红字提示）。 */
const modelPairValid = (m) => m.provider.trim() === "" === (m.model.trim() === "");
/**
* 设置页内联 CSS（只服务「AI 模型」单下拉选择器）。
*
* 为什么要有 CSS 而不是全用行内 style：hover / focus-visible / 箭头旋转这些**伪类与过渡**
* 行内样式表达不了，而这个选择器是照 DSH 对话框右下角的模型选择器做的——触发器要有 hover、
* 浮层要有阴影与滚动，只能落到样式表。注入方式与宠物页面同一套（data-plugin-css 去重，
* 官方插件标准做法）。
*
* 类名统一 dsh-pet-mp__ 前缀（mp = model picker），不会撞到 DSH 自己的类名。
*/
const SETTINGS_CSS = [
	".dsh-pet-mp{position:relative;min-width:0;display:flex;flex-direction:column;gap:4px}",
	".dsh-pet-mp__trigger{display:flex;align-items:center;gap:6px;width:100%;max-width:340px;height:28px;padding:0 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px;text-align:left;cursor:pointer;outline:none}",
	".dsh-pet-mp__trigger:hover:not(:disabled){border-color:var(--dsw-alias-state-business-primary)}",
	".dsh-pet-mp__trigger:focus-visible{border-color:var(--dsw-alias-state-business-primary);box-shadow:0 0 0 2px var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary))}",
	".dsh-pet-mp__trigger:disabled{color:var(--dsw-alias-label-dimmed);cursor:default}",
	".dsh-pet-mp__label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}",
	".dsh-pet-mp__sub{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;flex-shrink:1000;color:var(--dsw-alias-label-caption,var(--dsw-alias-label-tertiary))}",
	".dsh-pet-mp__chevron{flex:none;margin-left:auto;color:var(--dsw-alias-label-caption,var(--dsw-alias-label-tertiary));transition:transform .12s}",
	".dsh-pet-mp__chevron.is-open{transform:rotate(180deg)}",
	".dsh-pet-mp__panel{position:fixed;z-index:2147483000;display:flex;flex-direction:column;gap:4px;padding:4px;overflow:hidden;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md,10px);background:var(--dsw-alias-bg-layer-1);box-shadow:var(--dsw-elevation-prominent,0 8px 30px rgba(0,0,0,.35));color:var(--dsw-alias-label-primary)}",
	".dsh-pet-mp__search{box-sizing:border-box;width:100%;height:28px;padding:0 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:13px;outline:none}",
	".dsh-pet-mp__search:focus{border-color:var(--dsw-alias-state-business-primary)}",
	".dsh-pet-mp__list{display:flex;flex-direction:column;min-height:0;overflow-y:auto;scrollbar-width:thin}",
	".dsh-pet-mp__group{padding:6px 8px 2px;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary)}",
	".dsh-pet-mp__item{display:flex;align-items:center;gap:8px;width:100%;padding:6px 8px;border:none;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:inherit;font-size:13px;line-height:20px;text-align:left;cursor:pointer}",
	".dsh-pet-mp__item:hover:not(:disabled),.dsh-pet-mp__item.is-active{background:var(--dsw-alias-interactive-bg-hover)}",
	".dsh-pet-mp__item[aria-checked=\"true\"]{color:var(--dsw-alias-state-business-primary)}",
	".dsh-pet-mp__item:disabled{color:var(--dsw-alias-label-dimmed);cursor:default}",
	".dsh-pet-mp__name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}",
	".dsh-pet-mp__check{flex:none;margin-left:auto}",
	".dsh-pet-mp__status{padding:8px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}",
	".dsh-pet-cfg{container-type:inline-size;display:flex;flex-direction:column;gap:12px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px}",
	".dsh-pet-cfg__title{display:flex;align-items:center;gap:6px;margin:0;font-size:16px;font-weight:500;line-height:24px}",
	".dsh-pet-cfg__card{display:flex;flex-direction:column;gap:10px;padding:12px 14px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px}",
	".dsh-pet-cfg__cardHead{display:flex;align-items:center;gap:6px;min-height:20px}",
	".dsh-pet-cfg__cardTitle{font-size:13px;font-weight:500;color:var(--dsw-alias-label-primary)}",
	".dsh-pet-cfg__grid3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px 16px;align-items:end}",
	".dsh-pet-cfg__grid4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px 16px;align-items:end}",
	".dsh-pet-cfg__grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 16px;align-items:end}",
	"@container (max-width:600px){.dsh-pet-cfg__grid4{grid-template-columns:repeat(2,minmax(0,1fr))}}",
	"@container (max-width:400px){.dsh-pet-cfg__grid2,.dsh-pet-cfg__grid3,.dsh-pet-cfg__grid4{grid-template-columns:minmax(0,1fr)}}",
	".dsh-pet-cfg__field{display:flex;flex-direction:column;gap:4px;min-width:0}",
	".dsh-pet-cfg__flabel{display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--dsw-alias-label-secondary)}",
	".dsh-pet-cfg__inp{box-sizing:border-box;width:100%;min-height:28px;padding:4px 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;outline:none}",
	".dsh-pet-cfg__inp:focus{border-color:var(--dsw-alias-state-business-primary)}",
	".dsh-pet-cfg__inp:disabled{color:var(--dsw-alias-label-tertiary);cursor:default}",
	".dsh-pet-cfg__persona{display:flex;flex-direction:column;gap:2px;min-width:0}",
	".dsh-pet-cfg__area{min-height:66px;resize:vertical;line-height:18px}",
	".dsh-pet-cfg__count{font-size:11px;color:var(--dsw-alias-label-tertiary);text-align:right}",
	".dsh-pet-cfg__toggle{display:flex;align-items:center;gap:6px;min-width:0;font-size:13px;color:var(--dsw-alias-label-primary)}",
	".dsh-pet-cfg__toggle>label{display:inline-flex;align-items:center;gap:6px;cursor:pointer;min-width:0}",
	".dsh-pet-cfg__toggle>label>span{overflow-wrap:anywhere}",
	".dsh-pet-cfg__toggle input[type=checkbox]{flex:none;width:16px;height:16px;margin:0;accent-color:var(--dsw-alias-state-business-primary);cursor:pointer}",
	".dsh-pet-cfg [data-tip]{position:relative}",
	".dsh-pet-cfg [data-tip]::after{display:none;content:attr(data-tip);position:absolute;left:-4px;bottom:calc(100% + 8px);width:max-content;max-width:260px;padding:6px 10px;border-radius:8px;background:var(--dsw-alias-tooltip-bg);color:#fff;font-size:12px;font-style:normal;font-weight:400;line-height:18px;text-align:left;white-space:normal;opacity:0;visibility:hidden;pointer-events:none;transition:opacity .12s ease;box-shadow:0 6px 20px rgba(0,0,0,.22);z-index:2147483000}",
	".dsh-pet-cfg [data-tip]:hover::after{display:block;opacity:1;visibility:visible}",
	".dsh-pet-cfg [data-tip][data-tip-end]::after{left:auto;right:-4px}",
	".dsh-pet-cfg__q{display:inline-flex;align-items:center;justify-content:center;flex:none;width:14px;height:14px;border:1px solid var(--dsw-alias-label-tertiary);border-radius:50%;color:var(--dsw-alias-label-tertiary);font-size:10px;font-style:normal;line-height:1;cursor:help;user-select:none}",
	".dsh-pet-cfg__btn{border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);border-radius:8px;padding:4px 14px;font:inherit;font-size:12px;line-height:20px;cursor:pointer;white-space:nowrap}",
	".dsh-pet-cfg__btn:hover:not(:disabled):not(.is-primary){background:var(--dsw-alias-interactive-bg-hover)}",
	".dsh-pet-cfg__btn:disabled{opacity:.5;cursor:default}",
	".dsh-pet-cfg__btn.is-primary{border-color:var(--dsw-alias-button-info-fill);background:var(--dsw-alias-button-info-fill);color:#fff}",
	".dsh-pet-cfg__btn.is-primary:hover:not(:disabled){border-color:var(--dsw-alias-button-info-hover);background:var(--dsw-alias-button-info-hover)}",
	".dsh-pet-cfg__btn.is-danger{border-color:var(--dsw-alias-state-error-secondary);color:var(--dsw-alias-state-error-primary)}",
	".dsh-pet-cfg__btn.is-sm{padding:2px 10px}",
	".dsh-pet-cfg__btn.is-ghost{border-style:dashed;color:var(--dsw-alias-label-secondary)}",
	".dsh-pet-cfg__tabs{display:flex;gap:8px;flex-wrap:wrap;align-items:center}",
	".dsh-pet-cfg__tabsLabel{font-size:12px;color:var(--dsw-alias-label-secondary)}",
	".dsh-pet-cfg__tab{border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);border-radius:8px;padding:4px 12px;font:inherit;font-size:13px;cursor:pointer}",
	".dsh-pet-cfg__tab:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}",
	".dsh-pet-cfg__tab:disabled{opacity:.5;cursor:default}",
	".dsh-pet-cfg__tab.is-active{border-color:var(--dsw-alias-state-business-primary);background:var(--dsw-alias-interactive-bg-active)}",
	".dsh-pet-cfg__tab.is-ghost{border-style:dashed;color:var(--dsw-alias-label-secondary)}",
	".dsh-pet-cfg__actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:4px}",
	".dsh-pet-cfg__msg{margin-left:4px;font-size:12px;color:var(--dsw-alias-state-success-primary)}",
	".dsh-pet-cfg__msg.is-err{color:var(--dsw-alias-state-error-primary)}",
	".dsh-pet-cfg__note{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}",
	".dsh-pet-cfg__path{font-size:12px;line-height:18px;word-break:break-all;user-select:text;color:var(--dsw-alias-label-secondary)}",
	".dsh-pet-cfg__path b{color:var(--dsw-alias-label-primary);font-weight:400}",
	".dsh-pet-cfg__cmd{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,\"Courier New\",monospace;font-size:12px;line-height:18px;word-break:break-all;user-select:text;padding:6px 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-interactive-bg-active);color:var(--dsw-alias-label-primary)}"
].join("\n");
const settingsCssTag = "dsh-pet/settings.css";
/** 注入设置页 CSS（只注入一次；与宠物页面 injectCss 同一套 data-plugin-css 去重） */
function injectSettingsCss() {
	if (typeof document === "undefined") return;
	if (document.querySelector("style[data-plugin-css=\"" + settingsCssTag + "\"]") !== null) return;
	const tag = document.createElement("style");
	tag.dataset.plugin = "dsh-pet";
	tag.dataset.pluginCss = settingsCssTag;
	tag.textContent = SETTINGS_CSS;
	document.head.appendChild(tag);
}
const zh = {
	nav: "桌宠配置",
	intro: "管理多个桌宠：每个宠物可独立设置大小与位置（保存后即时生效）。",
	petCardTitle: "宠物配置",
	petCardHint: "每只宠物独立配置：名字 / 大小 / 显示位置 / 位置 / 偏移 / 四个功能开关。改完点最下面的「保存」即时生效。",
	globalTitle: "全局开关",
	globalHint: "所有宠物共用（pet pack 可在自己种类文件里单独覆盖）。这几个开关只改本地状态，随「保存」整包写入用户配置（不做即时写入）；系统通知在保存后即时重读，无需刷新页面。",
	cornerHint: "宠物贴着屏幕的哪个角（桌面端按各自显示器的工作区算）。",
	marginXHint: "距所选角落的水平距离（px），可为任意数字。",
	marginYHint: "距所选角落的垂直距离（px），可为任意数字。",
	"cmd.chat": "对话",
	"cmd.pet": "桌宠",
	"cmd.balance": "余额",
	petsLabel: "宠物列表",
	add: "添加宠物",
	remove: "删除",
	confirmRemove: "确定删除宠物「{id}」吗？",
	confirmTitle: "确认操作",
	cancel: "取消",
	ok: "知道了",
	atLeastOne: "至少保留一个宠物。",
	emptyPets: "暂无宠物，点击「添加宠物」创建。",
	sizeLabel: "大小（宽度 px）",
	sizeHint: "高度自动 = 宽度 × 9/16。",
	nameLabel: "名字",
	nameHint: "显示名：鼠标悬浮宠物时弹出，也会加进 AI 人设（你的名字是 X）。可重复，留空按宠物 id 处理。",
	personaLabel: "人设（可选）",
	personaHint: "只影响这只宠物。留空 = 跟随所属条目的人设——输入框里的灰色文字就是那份内容。实际发给模型的 system = 这段 + 自动追加的「你的名字是“<名字>”」+ 当前时间背景，所以别在这里再写名字和日期。",
	personaCount: "{n} 字",
	balanceEnabled: "余额功能",
	balanceEnabledHint: "启用后该宠物触发余额动画并显示余额气泡。",
	whisperEnabled: "碎碎念",
	whisperEnabledHint: "启用后该宠物按周期用 AI 生成一句话并播碎碎念动画（人设见下方「人设」框，留空跟随条目）。",
	workStatusEnabled: "工作状态联动",
	workStatusEnabledHint: "启用后该宠物跟随 DSH 工作状态：思考/工作中/等待确认/完成/出错时自动切对应动画并弹气泡（动画池在配置顶层，仅监听不调用模型）。",
	fixedEnabled: "宠物固定",
	fixedEnabledHint: "启用后随机动画不再让宠物自己转向或走开，只播原地待机与随机小动作；右键菜单点播、接口触发、余额/碎碎念/工作状态动画不受影响。",
	displayLabel: "显示位置",
	displayHint: "web=仅浏览器 / desktop=仅桌面 / both=两者都显示 / none=都不显示",
	"display.web": "仅浏览器",
	"display.desktop": "仅桌面",
	"display.both": "两者都显示",
	"display.none": "都不显示",
	cornerLabel: "位置",
	"corner.top-left": "左上角",
	"corner.top-right": "右上角",
	"corner.bottom-left": "左下角",
	"corner.bottom-right": "右下角",
	marginX: "水平偏移",
	marginY: "垂直偏移",
	save: "保存",
	saveHotkey: "Ctrl+S / Cmd+S",
	sync: "同步",
	confirmSync: "确定同步吗？将用项目内置的默认配置（完整字段 + 注释）覆盖用户配置，当前的自定义内容会丢失。",
	corruptTitle: "用户配置已损坏，未保存",
	corruptConfirm: "强行保存",
	corruptBody: "用户配置文件解析不了（内容已损坏，不是合法 JSON/JSONC）：{path}。继续保存会按白名单重建这个文件——它里面现有的内容（animations / physics / memes 等自定义字段）会全部丢失。取消 = 不动文件（先去把配置改回合法再保存）；确认 = 强行保存（丢弃文件里现有的内容）。",
	syncHint: "「同步」会把项目内置的默认配置（含注释与全部高级字段）写入用户配置文件，覆盖当前自定义内容；之后可直接编辑该文件。注意两点：① 文件一旦生成即为显式覆盖层——插件升级后内置默认的变化不会自动生效（除非再次同步或删除该文件）；② 在本页点「保存」会按白名单重写该文件（字段值保留，但注释会被去掉）。",
	configMeta: "高级配置（文件）",
	configMetaHint: "用户配置可覆盖宠物列表 / 动画池 / 播放权重，修改后刷新或重启生效：浏览器端刷新页面，桌面端右键宠物 →「重载配置」（重载全部桌面宠物窗口）；默认配置为完整参考。",
	defaultConfig: "默认配置（只读，完整参考）",
	userConfig: "用户配置（自定义覆盖）",
	animationDir: "动画素材目录（可自定义/扩充动画）",
	memesDir: "表情包目录（可自定义/扩充配图）",
	saved: "已保存，桌宠即时生效。",
	loadError: "加载配置失败",
	loading: "正在加载配置…",
	retry: "重试",
	invalid: "请检查输入：大小需为正数，边距可为任意数字。",
	busy: "保存中…",
	extraPetsHint: "另 {n} 只额外宠物由 pet/ 目录文件定义（<名>-config.json + <名>-animation/ + <名>-memes/），它们不在此列表——改文件后浏览器刷新页面、桌面端右键「重载配置」即可生效。",
	notifyToggle: "系统通知",
	notifyToggleHint: "对话完成 / 生成失败 / 权限申请 / 用户选择，在窗口失焦时弹出系统级通知（桌面右下角）。",
	voiceToggle: "语音朗读",
	voiceToggleHint: "开启后，桌宠回答会异步生成 GPT-SoVITS 语音并自动播放；文字仍然先显示。关闭后完全不请求语音。",
	voiceNotifyToggle: "通知播报",
	voiceNotifyToggleHint: "系统通知真正弹出时，用 GPT-SoVITS 朗读通知标题和内容（默认关闭）。需要同时开启「语音朗读」，并且只在窗口失焦、通知权限已授予时触发。",
	whisperImageToggle: "碎碎念配图",
	whisperImageToggleHint: "碎碎念时从表情包池随机抽一张，连同那句话一起显示（图片映射在配置文件顶层 memes）。token：碎碎念本来就每次生成都要调一次模型，配图只是把抽中那张的名称+描述（约 100 字符 / ≈60 token）加进同一次请求，增量可忽略。",
	chatImageToggle: "对话配图",
	chatImageToggleHint: "对话时由 AI 按当前语境从表情包池挑一张配图（可不挑；图片映射在配置文件顶层 memes）。token：每条消息都要把整张清单附进请求，当前约 1.1k 字符（≈650 token，约碎碎念配图的 11 倍），并随图片数量线性增长；关掉则一个字符都不附。",
	chatAnimationToggle: "对话动作联动",
	chatAnimationToggleHint: "开启后，本地对话会把可表演的动作清单（animations.categories 下全部动作）交给模型；模型认为这句话确实在演某个动作时，会在回复末尾附上 [动作:名称]，宠物当场表演，没有合适的就只回文字。token：每条消息都会附整张清单；关闭则完全不附。默认关闭，全局默认所有宠物共用（pet pack 可在种类文件顶层单独覆盖），QQ 通道不参与。",
	confineToggle: "锁定在当前屏幕",
	confineToggleHint: "多屏用户：开了之后宠物只在当前所在那块屏幕内活动——甩出去的宠物只在松手时所在那块屏内弹（屏缝当墙，不飞到隔壁屏），自主漫游也只在当前所在那块屏内走（越出屏缝的那一步直接取消）。关掉则照常跨屏飞行 / 跨屏行走。只影响桌面模式——浏览器 overlay 本来就只在视口内活动。",
	physicsTitle: "物理（拖拽抛掷手感）",
	physicsHint: "全局默认，所有宠物共用（pet pack 可在自己种类文件里单独覆盖）；随「保存」写入用户配置（不做即时写入）。浏览器保存后即时生效，桌面端由保存重载宠物窗口后生效。",
	"physics.gravity": "重力 gravity",
	"physics.gravityHint": "px/s²，越大落得越快；0 = 无重力（抛出去匀速直线飞）",
	"physics.restitution": "弹性 restitution",
	"physics.restitutionHint": "0~1，碰壁 / 落地反弹保留的速度比例（1 = 完全弹性，0 = 撞上即停）",
	"physics.groundFriction": "地面摩擦 groundFriction",
	"physics.groundFrictionHint": "/s，落地后水平速度的衰减率；0 = 冰面不减速",
	"physics.throwPower": "总力度 throwPower",
	"physics.throwPowerHint": "> 0，弹簧跟手与甩出初速的整体倍率（1 = 默认；越大越跟手、甩得越猛）",
	physicsCeilingBounce: "顶部反弹 ceilingBounce",
	physicsCeilingBounceHint: "关掉后抛掷可飞出屏幕顶部（重力仍会把它拉回来）",
	physicsPetCollision: "宠物互撞 petCollision",
	physicsPetCollisionHint: "飞行中的宠物撞到别的宠物按动量守恒弹开（质量 ∝ 尺寸²）",
	invalidPhysics: "请检查物理参数：重力 / 地面摩擦 ≥ 0，弹性 0~1，总力度 > 0。",
	fontTitle: "外观与字体",
	fontHint: "字体种类作用于现在用软糖体的全部文字：宠物气泡、悬浮提示、对话窗、得分弹窗；字号只作用于宠物气泡与悬浮提示（对话窗与得分弹窗的字号不变）。全局默认，所有宠物共用（pet pack 可在自己种类文件里单独覆盖）；随「保存」写入用户配置，浏览器保存后即时生效，桌面端由保存重载宠物窗口后生效。",
	fontFamilyLabel: "字体",
	fontFamilyHint: "「软糖体」不随包分发，需把 上首软糖体.ttf 放进本包 assets/fonts/；其余为系统字体，机器上没装时自动回退到字体栈里的下一个（不会空白或报错）。",
	fontSizeLabel: "字号（px）",
	fontSizeHint: "气泡正文字号；悬浮提示与气泡内的小字按既有比例派生。范围 4~200。",
	fontFollowToggle: "字号随宠物大小缩放",
	fontFollowToggleHint: "开启（默认）：宠物调大时字号等比放大，462 宽时正好是上面设定的字号；关闭：字号恒定，不随宠物大小变化。",
	invalidFont: "请检查字体设置：字体需在下拉列表内，字号需为 4~200 的数字。",
	"font.candy": "软糖体（需自备）",
	"font.yahei": "微软雅黑 / 苹方",
	"font.youyuan": "幼圆",
	"font.kaiti": "楷体",
	"font.simsun": "宋体",
	"font.comic": "漫画体",
	"font.system": "系统默认",
	modelTitle: "AI 模型与对话上下文",
	modelHint: "碎碎念与对话各自用哪个模型，以及对话每次带多少历史进上下文。选「跟随当前对话」= 用你当前对话正在用的那个模型（默认）。全局默认：对所有宠物生效，pet pack 可在自己种类文件里单独覆盖。选项与 DSH 的模型选择器同源，由宿主实时提供。",
	modelFollow: "跟随当前对话",
	modelSearch: "搜索模型…",
	modelEmpty: "没有匹配的模型。",
	modelNoModels: "没有可用的模型。",
	modelLoading: "正在刷新模型列表…",
	modelTriggerAria: "选择模型，当前 {model}",
	modelUnknown: "（当前配置，不在列表中）",
	modelNone: "该服务商没有可用模型",
	whisperModelLabel: "碎碎念模型",
	chatModelLabel: "对话模型",
	modelFieldHint: "选「跟随当前对话」= 用当前对话的模型；指定了但调用失败会自动回落到当前对话的模型重试一次。",
	invalidModel: "请检查模型设置：服务商与模型要么都选，要么都留空（跟随当前对话）。",
	modelCatalogFailed: "模型列表加载失败（刷新页面可重试）；当前配置值仍会原样保留。",
	chatImageLimit: "对话配图张数上限",
	chatImageLimitHint: "对话时发给模型的表情包清单最多几张（「前 N 张」= 配置里写在前面的那 N 条，想让哪几张优先被发出去就把顺序往前挪）。整张清单是每条消息都要附的，token 随张数线性增长——张数一多就是纯烧钱，限制成前 N 张，模型只从这几张里挑。0 = 不限制（全部发）。内置默认 10。全局默认，所有宠物共用（pet pack 可在自己种类文件里覆盖）。只影响对话选图：碎碎念只带抽中的那一张。",
	invalidChatImageLimit: "请检查对话配图张数上限：需为 ≥ 0 的数字（0 = 不限制）。",
	notifyTest: "测试弹窗",
	notifyTestOk: "测试通知已发送，请查看桌面右下角。",
	notifyDenyUnsupported: "当前环境不支持系统通知（浏览器无 Notification API）。",
	notifyDenyBlocked: "通知权限已被浏览器标记为「阻止」。",
	notifyDenyRejected: "你在权限询问弹窗中选择了「阻止」。",
	notifyDenyError: "申请权限时出错",
	notifyGuide: "引导：点击地址栏左侧 🔒/ⓘ →「网站设置」→「通知」→ 改为「允许」，刷新页面后重试。",
	storageTitle: "卸载与存储",
	storageHint: "插件在本机落下的全部位置。删缓存不影响使用（会自动重下/重建）；删「插件用户数据」会丢配置与对话记忆。",
	"storage.userData": "插件用户数据：自定义配置 main-config.jsonc、对话记忆 memory.json、自定义动画素材 main-animation/、文件宠物 pet/",
	"storage.electron": "桌面宠物用的 Electron 运行时（体积较大；删除后下次启用桌面模式会自动重新下载）",
	"storage.desktopCache": "桌面宠物窗口的缓存与主屏缩放缓存（可删，会自动重建）",
	"storage.electronCache": "Electron 安装包下载缓存（可删，需要时会重新下载）",
	"storage.package": "插件本体（由 DSH 管理，用下面的卸载命令移除，不要手删）",
	storageMissing: "（尚未创建）",
	uninstallTitle: "卸载方法",
	uninstallStep1: "1. 先退出 DSH（桌面宠物随之退出）；不要在桌宠运行时删除上面的文件。",
	uninstallStep2: "2. 卸载插件本体（终端执行，会同时从 profile 的 bundle 层移除）：",
	uninstallStep3: "3. 按需删除上面的位置：缓存类删了无影响；「插件用户数据」删了会丢配置与对话记忆（想保留就先备份其中的 main-config.jsonc）。",
	uninstallCmd: "dsh plugin --profile {profile} remove dsh-pet",
	sidebarChatTitle: "桌宠对话",
	sidebarChatGuide: "查看桌宠的本地对话记忆，或直接和桌宠聊天。",
	sidebarChatRefresh: "刷新",
	sidebarChatLoading: "加载中…",
	sidebarChatNoPets: "还没有可用的桌宠。",
	sidebarChatNoChat: "还没有对话记录。",
	sidebarChatPetGroup: "桌宠",
	sidebarChatYou: "你",
	sidebarChatPetFallback: "桌宠",
	sidebarChatToday: "今天",
	sidebarChatYesterday: "昨天",
	sidebarChatSystem: "系统",
	sidebarChatSourceLocal: "本地",
	sidebarChatLoadOlder: "加载更早的记录",
	sidebarChatEmptyMessage: "（空消息）",
	sidebarChatInputLabel: "输入消息",
	sidebarChatPlaceholder: "和桌宠说点什么…",
	sidebarChatSend: "发送",
	sidebarChatSending: "发送中…",
	sidebarChatUploadImage: "上传图片",
	sidebarChatScreenshot: "截屏",
	sidebarChatCapturing: "截屏中…",
	sidebarChatRemoveImage: "移除图片",
	sidebarChatImageAlt: "图片",
	sidebarChatImageType: "只支持 PNG / JPEG / WebP / GIF 图片",
	sidebarChatImageTooLarge: "单张图片不能超过 12MB",
	sidebarChatImageTooMany: "一次最多发送 4 张图片",
	sidebarChatImageReadFailed: "读取图片失败：{message}",
	sidebarChatImageCaptureFailed: "截屏失败：{message}",
	sidebarChatLoadFailed: "加载失败：{message}",
	sidebarChatSendFailed: "发送失败：{message}"
};
const en = {
	nav: "Pet Config",
	intro: "Manage multiple pets: each pet has its own size and position (applies instantly after saving).",
	petCardTitle: "Pet",
	petCardHint: "Per-pet settings: name / size / display / corner / offsets / the four feature switches. Click \"Save\" at the bottom to apply instantly.",
	globalTitle: "Global switches",
	globalHint: "Shared by every pet (a pet pack may override them in its own kind file). These switches only change local state and are written to the user config on \"Save\" (never written immediately); system notifications re-read right after saving, no page refresh needed.",
	cornerHint: "Which screen corner the pet sticks to (per-monitor work area in desktop mode).",
	marginXHint: "Horizontal distance from the chosen corner (px); any number.",
	marginYHint: "Vertical distance from the chosen corner (px); any number.",
	"cmd.chat": "Chat",
	"cmd.pet": "Pet",
	"cmd.balance": "Balance",
	petsLabel: "Pets",
	add: "Add pet",
	remove: "Remove",
	confirmRemove: "Delete pet \"{id}\"?",
	confirmTitle: "Confirm action",
	cancel: "Cancel",
	ok: "Got it",
	atLeastOne: "Keep at least one pet.",
	emptyPets: "No pets yet — click \"Add pet\" to create one.",
	sizeLabel: "Size (width px)",
	sizeHint: "Height is automatic = width × 9/16.",
	nameLabel: "Name",
	nameHint: "Shown on hover and added to AI personas (\"your name is X\"). Duplicates allowed; empty falls back to the pet id.",
	personaLabel: "Persona (optional)",
	personaHint: "Applies to this pet only. Leave empty to follow the entry persona — the grey text inside the box is exactly that. The system prompt actually sent = this text + an appended 「your name is \"<name>\"」 line + the current time context, so do not repeat the name or the date here.",
	personaCount: "{n} chars",
	balanceEnabled: "Balance",
	balanceEnabledHint: "When enabled, this pet plays balance animations and shows the balance bubble.",
	whisperEnabled: "Whisper",
	whisperEnabledHint: "When enabled, this pet periodically generates a line via AI and plays the whisper animation (persona = the field below; empty follows the entry).",
	workStatusEnabled: "Work status",
	workStatusEnabledHint: "When enabled, this pet follows DSH work state: thinking / working / waiting / done / error switch animations and show bubbles (pool in top-level config; listening only, no model calls).",
	fixedEnabled: "Pin in place",
	fixedEnabledHint: "When enabled, the random chain no longer turns this pet or walks it away — only idle and in-place actions play. Right-click picks, API triggers and balance / whisper / work-status animations are unaffected.",
	displayLabel: "Display",
	displayHint: "web = browser only / desktop = desktop only / both = both / none = neither",
	"display.web": "Browser only",
	"display.desktop": "Desktop only",
	"display.both": "Both",
	"display.none": "Neither",
	cornerLabel: "Position",
	"corner.top-left": "Top-left",
	"corner.top-right": "Top-right",
	"corner.bottom-left": "Bottom-left",
	"corner.bottom-right": "Bottom-right",
	marginX: "Horizontal offset",
	marginY: "Vertical offset",
	save: "Save",
	saveHotkey: "Ctrl+S / Cmd+S",
	sync: "Sync",
	confirmSync: "Sync? This overwrites the user config with the bundled default config (all fields + comments); current customizations are lost.",
	corruptTitle: "User config is corrupted — not saved",
	corruptConfirm: "Save anyway",
	corruptBody: "The user config file cannot be parsed (corrupted, not valid JSON/JSONC): {path}. Saving now rebuilds it from the whitelist — everything currently in that file (animations / physics / memes …) will be lost. Cancel = leave the file untouched (fix it and save again); Confirm = save anyway (discard what is in the file).",
	syncHint: "\"Sync\" writes the bundled default config (comments + every advanced field included) to the user config file, overwriting your current customizations; the file is then directly editable. Two caveats: (1) once created, that file is an explicit override layer — later changes to the bundled defaults will not take effect automatically (until you sync again or delete the file); (2) clicking \"Save\" on this page rewrites the file from a whitelist — field values are kept, comments are dropped.",
	configMeta: "Advanced (files)",
	configMetaHint: "User config may override pets / animation pools / weights — refresh or restart to apply: refresh the page in the browser, or right-click a desktop pet → \"Reload config\" (rebuilds every desktop pet window). The default config is the complete reference.",
	defaultConfig: "Default config (read-only, complete reference)",
	userConfig: "User config (custom overrides)",
	animationDir: "Animation assets dir (add/customize animations here)",
	memesDir: "Meme images dir (add/customize images here)",
	saved: "Saved — the pets updated instantly.",
	loadError: "Failed to load config",
	loading: "Loading config…",
	retry: "Retry",
	invalid: "Check your input: size must be positive; margins can be any number.",
	busy: "Saving…",
	extraPetsHint: "{n} extra pet(s) are file-defined in the pet/ directory (<name>-config.json + <name>-animation/ + <name>-memes/). They are not in this list — after editing the files, refresh the page (browser) or right-click a desktop pet → \"Reload config\".",
	notifyToggle: "System notifications",
	notifyToggleHint: "OS-level toasts (bottom-right of the desktop) for conversation completion, failures, permission requests, and questions — only while this window is unfocused.",
	voiceToggle: "Voice playback",
	voiceToggleHint: "After the reply text appears, generate GPT-SoVITS speech asynchronously and play it automatically. Off means no speech request at all.",
	voiceNotifyToggle: "Speak notifications",
	voiceNotifyToggleHint: "Read notification titles and bodies aloud with GPT-SoVITS when a system notification is shown (off by default). Requires Voice playback and only fires while the window is inactive with notification permission granted.",
	whisperImageToggle: "Whisper images",
	whisperImageToggleHint: "Attach one random meme from the pool to each whisper line (image mapping lives in the top-level `memes` config field). Tokens: a whisper already calls the model every cycle, so the image only appends the name + description of that one meme (~100 chars / ~60 tokens) to the same request — negligible.",
	chatImageToggle: "Chat images",
	chatImageToggleHint: "Let the AI pick one meme from the pool that fits the current context (optional; mapping lives in the top-level `memes` config field). Tokens: every message carries the whole catalog — currently ~1.1k chars (~650 tokens, about 11x the whisper case) and growing with the number of images; turning this off appends nothing at all.",
	chatAnimationToggle: "Chat actions",
	chatAnimationToggleHint: "When on, local chat sends the playable action list (all actions under animations.categories) to the model. If the reply genuinely performs one, the model appends an [动作:名称] marker and the pet performs it; otherwise it replies in text only. Tokens: every message carries the whole list; off appends nothing. Off by default, shared globally by all pets (a pet pack can override it in its own config file); QQ channels are not included.",
	confineToggle: "Lock to the current screen",
	confineToggleHint: "Multi-monitor: when on, the pet stays inside the screen it is currently on — a thrown pet bounces only inside the screen it was released on (screen seams act as walls, so it never flies to the neighbouring monitor), and autonomous wandering only walks within the screen it is currently on (a step that would cross the seam is simply cancelled). Turn this off to let it cross screens as usual. Desktop only — the browser overlay always stays inside the viewport anyway.",
	physicsTitle: "Physics (drag & throw feel)",
	physicsHint: "Global default, shared by every pet (a pet pack may override it in its own kind file); written to the user config on \"Save\" (never written immediately). Applies instantly in the browser; on the desktop it applies once Save reloads the pet windows.",
	"physics.gravity": "Gravity",
	"physics.gravityHint": "px/s² — the higher, the faster it falls; 0 = weightless (flies straight forever)",
	"physics.restitution": "Bounciness",
	"physics.restitutionHint": "0–1, speed kept when bouncing off a wall or the floor (1 = perfectly elastic, 0 = stops dead)",
	"physics.groundFriction": "Ground friction",
	"physics.groundFrictionHint": "per second, horizontal damping while on the ground; 0 = frictionless ice",
	"physics.throwPower": "Throw power",
	"physics.throwPowerHint": "> 0, overall multiplier for spring tracking and release speed (1 = default; higher = tighter tracking, harder throws)",
	physicsCeilingBounce: "Ceiling bounce",
	physicsCeilingBounceHint: "Turn this off to let a throw fly out through the top of the screen (gravity still pulls it back)",
	physicsPetCollision: "Pet collisions",
	physicsPetCollisionHint: "A flying pet bounces off the others with momentum conservation (mass ∝ size²)",
	invalidPhysics: "Check the physics values: gravity / ground friction ≥ 0, bounciness 0–1, throw power > 0.",
	fontTitle: "Appearance & font",
	fontHint: "The family applies to every place that currently uses the candy font: pet bubble, hover tooltip, chat popup, score popup. The size applies only to the pet bubble and the hover tooltip (chat and score popups keep their own size). Global default, shared by every pet (a pet pack may override it in its own kind file); written to the user config on \"Save\" — instant in the browser, and on the desktop it applies once Save reloads the pet windows.",
	fontFamilyLabel: "Font",
	fontFamilyHint: "\"Candy\" requires the user-supplied 上首软糖体.ttf in this package's assets/fonts/; the others are system fonts. If a font is missing on this machine, it falls back to the next one in the stack (never blank, never an error).",
	fontSizeLabel: "Font size (px)",
	fontSizeHint: "Bubble body text size; the tooltip and the smaller lines inside the bubble scale proportionally. Range 4–200.",
	fontFollowToggle: "Scale font with pet size",
	fontFollowToggleHint: "On (default): the font grows with the pet — at 462 px width it is exactly the size above. Off: the size stays fixed regardless of pet size.",
	invalidFont: "Check the font settings: the family must be in the list and the size must be a number between 4 and 200.",
	"font.candy": "Candy (user-supplied)",
	"font.yahei": "Microsoft YaHei / PingFang",
	"font.youyuan": "YouYuan",
	"font.kaiti": "KaiTi",
	"font.simsun": "SimSun",
	"font.comic": "Comic Sans MS",
	"font.system": "System default",
	modelTitle: "AI models & chat context",
	modelHint: "Which model each of whisper and chat uses, and how much history every chat request carries. \"Follow current conversation\" uses the model your current conversation is on (default). Global default: applies to every pet, and a pet pack may override it in its own kind file. The options come from the same source as the DSH model picker, served live by the host.",
	modelFollow: "Follow current conversation",
	modelSearch: "Search models…",
	modelEmpty: "No matching models.",
	modelNoModels: "No models available.",
	modelLoading: "Refreshing model list…",
	modelTriggerAria: "Select model, current {model}",
	modelUnknown: " (current config, not in the list)",
	modelNone: "No models available for this provider",
	whisperModelLabel: "Whisper model",
	chatModelLabel: "Chat model",
	modelFieldHint: "\"Follow current conversation\" uses the conversation model; if a chosen model fails, the plugin falls back to the conversation model and retries once.",
	invalidModel: "Check the model settings: pick both a provider and a model, or leave both empty (follow the current conversation).",
	modelCatalogFailed: "Failed to load the model list (refresh the page to retry); your current values are kept as they are.",
	chatImageLimit: "Chat image limit",
	chatImageLimitHint: "How many memes at most are listed to the model during chat (\"first N\" = the first N you wrote in the config, so move the ones you want sent to the front). That whole list is attached to every message and tokens grow linearly with the count, so a long list is pure burn; capping it to the first N makes the model pick only among those. 0 = no limit (send everything). Built-in default 10. Global default, shared by every pet (a pet pack may override it in its own kind file). Chat only — a whisper carries just the one meme it drew.",
	invalidChatImageLimit: "Check the chat image limit: it must be a number ≥ 0 (0 = no limit).",
	notifyTest: "Test notification",
	notifyTestOk: "Test notification sent — check the bottom-right of your desktop.",
	notifyDenyUnsupported: "System notifications are not supported in this environment (no Notification API).",
	notifyDenyBlocked: "Notification permission is blocked by the browser.",
	notifyDenyRejected: "You chose \"Block\" in the permission prompt.",
	notifyDenyError: "Failed to request permission",
	notifyGuide: "Guide: click the 🔒/ⓘ icon next to the address bar → Site settings → Notifications → set to \"Allow\", then refresh and retry.",
	storageTitle: "Uninstall & storage",
	storageHint: "Every location this plugin writes to. Deleting cache folders is harmless (they re-download / rebuild); deleting \"plugin user data\" loses your config and chat memory.",
	"storage.userData": "Plugin user data: custom config main-config.jsonc, chat memory memory.json, custom animation assets main-animation/, file pets pet/",
	"storage.electron": "Electron runtime used by the desktop pet (large; re-downloaded automatically the next time desktop mode starts)",
	"storage.desktopCache": "Desktop pet window cache and primary-monitor scale cache (safe to delete, rebuilt automatically)",
	"storage.electronCache": "Electron installer download cache (safe to delete, re-downloaded when needed)",
	"storage.package": "The plugin itself (managed by DSH — remove it with the command below instead of deleting it)",
	storageMissing: " (not created yet)",
	uninstallTitle: "How to uninstall",
	uninstallStep1: "1. Quit DSH first (the desktop pet exits with it); do not delete these files while the pet is running.",
	uninstallStep2: "2. Remove the plugin itself (run in a terminal; this also drops it from the profile bundle layer):",
	uninstallStep3: "3. Delete the locations above as needed: cache folders are harmless; deleting \"plugin user data\" loses your config and chat memory (back up main-config.jsonc first if you want to keep it).",
	uninstallCmd: "dsh plugin --profile {profile} remove dsh-pet",
	sidebarChatTitle: "Pet chat",
	sidebarChatGuide: "View your pet's local chat memory, or chat with your pet directly.",
	sidebarChatRefresh: "Refresh",
	sidebarChatLoading: "Loading…",
	sidebarChatNoPets: "No pets available yet.",
	sidebarChatNoChat: "No conversations yet.",
	sidebarChatPetGroup: "Pets",
	sidebarChatYou: "You",
	sidebarChatPetFallback: "Pet",
	sidebarChatToday: "Today",
	sidebarChatYesterday: "Yesterday",
	sidebarChatSystem: "System",
	sidebarChatSourceLocal: "Local",
	sidebarChatLoadOlder: "Load older messages",
	sidebarChatEmptyMessage: "(empty message)",
	sidebarChatInputLabel: "Message",
	sidebarChatPlaceholder: "Say something to your pet…",
	sidebarChatSend: "Send",
	sidebarChatSending: "Sending…",
	sidebarChatUploadImage: "Upload image",
	sidebarChatScreenshot: "Screenshot",
	sidebarChatCapturing: "Capturing…",
	sidebarChatRemoveImage: "Remove image",
	sidebarChatImageAlt: "Image",
	sidebarChatImageType: "Only PNG, JPEG, WebP or GIF images are supported",
	sidebarChatImageTooLarge: "Each image must be 12 MB or smaller",
	sidebarChatImageTooMany: "Up to 4 images per message",
	sidebarChatImageReadFailed: "Failed to read image: {message}",
	sidebarChatImageCaptureFailed: "Screenshot failed: {message}",
	sidebarChatLoadFailed: "Failed to load: {message}",
	sidebarChatSendFailed: "Failed to send: {message}"
};
function makePetConfigSection(rt) {
	const { h, useState, useEffect, useRef, useCallback, t } = rt;
	injectSettingsCss();
	const CORNERS = [
		"top-left",
		"top-right",
		"bottom-left",
		"bottom-right"
	];
	const cornerLabel = (c) => t("corner." + c);
	const inputClass = "dsh-pet-cfg__inp";
	/** 等宽字体栈（路径与命令展示用；不引外部字体，走系统栈，避免多拉一份资源） */
	const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, \"Courier New\", monospace";
	/** 生成一个未占用的宠物 id（pet-2、pet-3…） */
	const nextId = (list) => {
		let n = 2;
		for (;; n++) {
			const id = "pet-" + n;
			if (!list.some((p) => p.id === id)) return id;
		}
	};
	/**
	* 悬浮说明（通用件，本页所有解释小字的唯一去处）：返回**展开到任意元素上**的属性，
	* 带了它就悬浮出气泡（CSS 的 `[data-tip]::after`）。问号与保存按钮共用这一套。
	*
	* 为什么返回属性、而不是包一层 DOM 的组件：宿主常常在 flex 容器里（底部操作区、
	* 卡片头），包一层会把 gap / 对齐 / 拉伸全打乱。展开属性则对布局零影响。
	* 为什么走 data-tip + CSS 而不是行内样式：hover 与过渡只有 CSS 能表达。
	*
	* @param text 说明正文（已翻译）
	* @param end 气泡右对齐（给栅格最右一列 / 贴右缘的元素用，免得气泡顶出设置页）
	*/
	const tip = (text, end = false) => end ? {
		"data-tip": text,
		"data-tip-end": ""
	} : { "data-tip": text };
	/**
	* 问号说明入口：只是气泡的一个宿主外观（圆形 `?`），说明文字走 `tip()` 的同一套机制。
	*
	* 为什么用 `<i>` 而不是 `<button>`：它只是说明入口，点了不该有任何行为，也不该被
	* Tab 当成操作项；真正的可交互入口是它旁边的输入框 / 开关。
	*/
	const q = (text, end = false) => h("i", {
		className: "dsh-pet-cfg__q",
		...tip(text, end),
		"aria-label": text,
		role: "img",
		children: "?"
	});
	/** 卡片头：标题 + 问号说明（+ 可选右侧动作，由调用方自行 append） */
	const cardHead = (title, tip$1, end = false) => h("div", {
		className: "dsh-pet-cfg__cardHead",
		children: [h("span", {
			key: "t",
			className: "dsh-pet-cfg__cardTitle",
			children: title
		}), tip$1 ? q(tip$1, end) : null]
	});
	/** 一个字段：标签（+ 问号）在上、控件在下 */
	const field = (label, control, tip$1, end = false) => h("div", {
		className: "dsh-pet-cfg__field",
		children: [h("span", {
			key: "l",
			className: "dsh-pet-cfg__flabel",
			children: tip$1 ? [label, q(tip$1, end)] : label
		}), control]
	});
	/**
	* 开关的一格：勾选框 + 标题 + 问号。
	* label 为文案键：标题 = t(label)，说明 = t(label + 'Hint')（说明进问号，不再占一行小字）。
	* 说明挂在问号上而不是整格——点标题只切开关，看说明去点问号，两个动作不再抢同一次点击。
	*/
	const toggleCell = (label, value, disabled, onToggle, end = false) => h("div", {
		className: "dsh-pet-cfg__toggle",
		children: [h("label", {
			key: "l",
			children: [h("input", {
				key: "i",
				type: "checkbox",
				checked: value,
				disabled,
				onChange: (e) => onToggle(e.target.checked)
			}), h("span", {
				key: "t",
				children: t(label)
			})]
		}), q(t(label + "Hint"), end)]
	});
	/**
	* 「模型」单下拉选择器（碎碎念 / 对话各一个实例）——照 DSH 对话框右下角的模型选择器写：
	* 一个触发器按钮（当前模型 + 服务商小字 + 箭头）→ 点开一个浮层：搜索框 + 按服务商分组的
	* 模型清单（选中项打勾），最上面一项是「跟随当前对话」。
	*
	* 与 DSH 那份的对应关系：
	*  - 触发器 aria-haspopup/aria-expanded、浮层 role=menu、分组头 + role=menuitemradio[aria-checked]、
	*    搜索 role=searchbox —— 无障碍语义一致；
	*  - 浮层 position:fixed（脱离设置页滚动容器，不被 overflow 裁掉）+ 外部点击 / Esc 关闭 + 滚动跟随；
	*  - 搜索是**大小写不敏感的有序子序列**匹配（DSH 同款：输入 dsc 能命中 DeepSeek Chat）；
	*  - 数据来自 GET /models（宿主 llm 服务），与 DSH 模型选择器同一份来源。
	*
	* 为什么不用两个 <select>：DSH 自己就是"一个按钮 → 一个浮层里的分组清单"，两个下拉框既占地方，
	* 又容易留下"选了服务商没选模型"的非法组合。这里也**不再提供**"手填模型 id"的退路：
	* 列不出模型的服务商本来也没法调用，列出来只会诱人踩坑。
	*
	* 定义在工厂作用域（而非 PetConfigSection 内）：组件类型必须跨渲染稳定，否则每次渲染都会
	* 重新挂载，浮层状态（打开/搜索词/高亮）会当场丢失。
	*/
	const ModelPicker = (props) => {
		const [open, setOpen] = useState(false);
		const [query, setQuery] = useState("");
		const [active, setActive] = useState(0);
		const [pos, setPos] = useState(null);
		const rootRef = useRef(null);
		const panelRef = useRef(null);
		const groups = props.catalog ?? [];
		const group = groups.find((g) => g.id === props.value.provider);
		const picked = group?.models.find((m) => m.id === props.value.model);
		const isFollow = props.value.provider === "";
		const triggerLabel = isFollow ? t("modelFollow") : picked?.name ?? props.value.model;
		const triggerSub = isFollow ? "" : group?.name ?? props.value.provider + t("modelUnknown");
		const q$1 = query.trim().toLowerCase();
		const hit = (text) => {
			if (q$1 === "") return true;
			let i = 0;
			for (const ch of text.toLowerCase()) {
				if (ch === q$1[i]) i += 1;
				if (i >= q$1.length) return true;
			}
			return false;
		};
		const rows = [];
		if (q$1 === "") rows.push({
			kind: "follow",
			key: "__follow"
		});
		for (const g of groups) {
			const models = g.models.filter((m) => hit(m.name + " " + m.id));
			if (models.length === 0 && !(q$1 === "" && g.models.length === 0)) continue;
			rows.push({
				kind: "group",
				key: g.id,
				name: g.name
			});
			if (models.length === 0) {
				rows.push({
					kind: "none",
					key: g.id + "/__none"
				});
				continue;
			}
			for (const m of models) rows.push({
				kind: "model",
				key: g.id + "/" + m.id,
				provider: g.id,
				model: m
			});
		}
		const selectable = rows.map((r, i) => r.kind === "group" || r.kind === "none" ? -1 : i).filter((i) => i >= 0);
		const commit = (v) => {
			props.onChange(v);
			setOpen(false);
			setQuery("");
		};
		const pick$1 = (row) => {
			if (!row) return;
			if (row.kind === "follow") commit({
				provider: "",
				model: ""
			});
			else if (row.kind === "model") commit({
				provider: row.provider,
				model: row.model.id
			});
		};
		const step = (dir) => {
			if (selectable.length === 0) return;
			const at = selectable.indexOf(active);
			const next = selectable[at < 0 ? 0 : (at + dir + selectable.length) % selectable.length];
			setActive(next);
			panelRef.current?.querySelector("[data-row=\"" + next + "\"]")?.scrollIntoView({ block: "nearest" });
		};
		useEffect(() => {
			if (!open) return;
			const el = rootRef.current;
			const place = () => {
				if (!el) return;
				const r = el.getBoundingClientRect();
				const below = window.innerHeight - r.bottom - 12;
				const above = r.top - 12;
				const width = Math.min(Math.max(r.width, 240), Math.max(200, Math.min(420, window.innerWidth - 16)));
				const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
				const up = below < 240 && above > below;
				setPos(up ? {
					left,
					bottom: window.innerHeight - r.top + 4,
					width,
					maxHeight: Math.min(360, above)
				} : {
					left,
					top: r.bottom + 4,
					width,
					maxHeight: Math.min(360, below)
				});
			};
			place();
			panelRef.current?.querySelector("input")?.focus();
			const onDown = (e) => {
				const target = e.target;
				if (target && (rootRef.current?.contains(target) === true || panelRef.current?.contains(target) === true)) return;
				setOpen(false);
			};
			const onKey = (e) => {
				if (e.key === "Escape") setOpen(false);
			};
			document.addEventListener("mousedown", onDown, true);
			document.addEventListener("keydown", onKey, true);
			window.addEventListener("scroll", place, true);
			window.addEventListener("resize", place);
			return () => {
				document.removeEventListener("mousedown", onDown, true);
				document.removeEventListener("keydown", onKey, true);
				window.removeEventListener("scroll", place, true);
				window.removeEventListener("resize", place);
			};
		}, [open]);
		const toggle = () => {
			if (props.disabled) return;
			if (!open) {
				setQuery("");
				const at = rows.findIndex((r) => r.kind === "model" && r.provider === props.value.provider && r.model.id === props.value.model);
				setActive(at >= 0 ? at : 0);
			}
			setOpen(!open);
		};
		const searchRow = h("input", {
			key: "search",
			type: "text",
			className: "dsh-pet-mp__search",
			role: "searchbox",
			placeholder: t("modelSearch"),
			"aria-label": t("modelSearch"),
			value: query,
			disabled: props.disabled,
			onChange: (e) => {
				setQuery(e.target.value);
				setActive(selectable.length > 0 ? selectable[0] : 0);
			},
			onKeyDown: (e) => {
				if (e.key === "ArrowDown") {
					e.preventDefault();
					step(1);
				} else if (e.key === "ArrowUp") {
					e.preventDefault();
					step(-1);
				} else if (e.key === "Enter") {
					e.preventDefault();
					pick$1(rows[active]);
				}
			}
		});
		const rowNode = (row, index) => {
			if (row.kind === "group") return h("div", {
				key: row.key,
				className: "dsh-pet-mp__group",
				children: row.name
			});
			if (row.kind === "none") return h("div", {
				key: row.key,
				className: "dsh-pet-mp__status",
				children: t("modelNone")
			});
			const checked = row.kind === "follow" ? isFollow : props.value.provider === row.provider && props.value.model === row.model.id;
			return h("button", {
				key: row.key,
				type: "button",
				role: "menuitemradio",
				"aria-checked": checked,
				"data-row": index,
				className: "dsh-pet-mp__item" + (index === active ? " is-active" : ""),
				disabled: props.disabled,
				onClick: () => pick$1(row),
				onMouseMove: () => setActive(index),
				children: [h("span", {
					key: "n",
					className: "dsh-pet-mp__name",
					children: row.kind === "follow" ? t("modelFollow") : row.model.name
				}), h("span", {
					key: "c",
					className: "dsh-pet-mp__check",
					children: checked ? "✓" : ""
				})]
			});
		};
		return h("div", {
			ref: rootRef,
			className: "dsh-pet-mp",
			children: [h("button", {
				key: "trigger",
				type: "button",
				className: "dsh-pet-mp__trigger",
				disabled: props.disabled,
				"aria-haspopup": "menu",
				"aria-expanded": open,
				"aria-label": t("modelTriggerAria").replace("{model}", triggerLabel),
				onClick: toggle,
				children: [
					h("span", {
						key: "l",
						className: "dsh-pet-mp__label",
						children: triggerLabel
					}),
					triggerSub ? h("span", {
						key: "s",
						className: "dsh-pet-mp__sub",
						children: triggerSub
					}) : null,
					h("span", {
						key: "c",
						className: "dsh-pet-mp__chevron" + (open ? " is-open" : ""),
						children: "▾"
					})
				]
			}), open && pos ? h("div", {
				key: "panel",
				ref: panelRef,
				className: "dsh-pet-mp__panel",
				role: "menu",
				"aria-label": props.label,
				style: {
					left: pos.left + "px",
					top: pos.top === void 0 ? void 0 : pos.top + "px",
					bottom: pos.bottom === void 0 ? void 0 : pos.bottom + "px",
					width: pos.width + "px",
					maxHeight: pos.maxHeight + "px"
				},
				children: [searchRow, props.catalog === null ? h("div", {
					key: "loading",
					className: "dsh-pet-mp__status",
					children: props.failed ? t("modelCatalogFailed") : t("modelLoading")
				}) : rows.length === 0 ? h("div", {
					key: "empty",
					className: "dsh-pet-mp__status",
					role: "status",
					children: groups.length === 0 ? t("modelNoModels") : t("modelEmpty")
				}) : h("div", {
					key: "list",
					className: "dsh-pet-mp__list",
					role: "group",
					children: rows.map(rowNode)
				})]
			}) : null]
		});
	};
	return function PetConfigSection() {
		const initPets = petBridge.current.filter((p) => !p.extra);
		const extraCount = petBridge.current.filter((p) => p.extra).length;
		const [pets, setPets] = useState(initPets.map((p) => ({
			...p,
			position: { ...p.position }
		})));
		const [selId, setSelId] = useState(initPets[0]?.id ?? "");
		const [saving, setBusy] = useState(false);
		const [loadState, setLoadState] = useState("loading");
		const [loadAttempt, setLoadAttempt] = useState(0);
		const busy = saving || loadState !== "ready";
		const [msg, setMsg] = useState({
			kind: "",
			text: ""
		});
		const rootRef = useRef(null);
		const [dialog, setDialog] = useState(null);
		const [paths, setPaths] = useState(null);
		useEffect(() => {
			fetch("/dsh-pet-7340/config/meta").then((r) => r.ok ? r.json() : null).then((p) => setPaths(p)).catch(() => console.warn("[dsh-pet] 读取配置文件路径失败"));
		}, []);
		const [notifyEnabled$1, setNotifyEnabled] = useState(true);
		const [voiceEnabled, setVoiceEnabled] = useState(() => isVoiceEnabled());
		const [notifyVoiceEnabled, setNotifyVoiceEnabled] = useState(() => isNotifyVoiceEnabled());
		const [whisperImage, setWhisperImage] = useState(false);
		const [chatImage, setChatImage] = useState(false);
		const [chatAnimation, setChatAnimation] = useState(false);
		const [confineScreen, setConfineScreen] = useState(false);
		const [physics, setPhysics] = useState({ ...DEFAULT_PHYSICS });
		const [font, setFont] = useState({ ...DEFAULT_FONT });
		const [whisperModel, setWhisperModel] = useState({
			provider: "",
			model: ""
		});
		const [chatModel, setChatModel] = useState({
			provider: "",
			model: ""
		});
		const [chatImageLimit, setChatImageLimit] = useState(10);
		const [entryPrompt, setEntryPrompt] = useState("");
		const [catalog, setCatalog] = useState(null);
		const [catalogErr, setCatalogErr] = useState(false);
		const [permMsg, setPermMsg] = useState({
			kind: "",
			text: ""
		});
		const applyConfig = useCallback((merged) => {
			const m = merged.main;
			if (!m || !Array.isArray(m.pets)) throw new Error("Invalid config response");
			const loadedPets = m.pets;
			setPets(loadedPets.map((p) => ({
				...p,
				position: { ...p.position }
			})));
			setEntryPrompt(typeof m.whisperPrompt === "string" ? m.whisperPrompt : "");
			setSelId((id) => loadedPets.some((p) => p.id === id) ? id : loadedPets[0]?.id ?? "");
			if (typeof m.notificationsEnabled === "boolean") setNotifyEnabled(m.notificationsEnabled);
			if (typeof m.whisperImageEnabled === "boolean") setWhisperImage(m.whisperImageEnabled);
			if (typeof m.chatImageEnabled === "boolean") setChatImage(m.chatImageEnabled);
			if (typeof m.chatAnimationEnabled === "boolean") setChatAnimation(m.chatAnimationEnabled);
			if (typeof m.confineToScreen === "boolean") setConfineScreen(m.confineToScreen);
			if (m.physics && typeof m.physics === "object") setPhysics({
				...DEFAULT_PHYSICS,
				...m.physics
			});
			if (m.font && typeof m.font === "object") setFont({
				...DEFAULT_FONT,
				...m.font
			});
			const wm = m.whisperModel;
			if (wm && typeof wm.provider === "string" && typeof wm.model === "string") setWhisperModel({
				provider: wm.provider,
				model: wm.model
			});
			const cm = m.chatModel;
			if (cm && typeof cm.provider === "string" && typeof cm.model === "string") setChatModel({
				provider: cm.provider,
				model: cm.model
			});
			const cil = Number(m.chatImageLimit);
			if (Number.isFinite(cil) && cil >= 0) setChatImageLimit(cil);
		}, []);
		useEffect(() => {
			let alive = true;
			const controller = new AbortController();
			fetch("/dsh-pet-7340/config", { signal: controller.signal }).then((r) => {
				if (!r.ok) throw new Error("HTTP " + r.status);
				return r.json();
			}).then((merged) => {
				if (!alive) return;
				applyConfig(merged);
				setLoadState("ready");
			}).catch(() => {
				if (alive) setLoadState("error");
			});
			return () => {
				alive = false;
				controller.abort();
			};
		}, [applyConfig, loadAttempt]);
		useEffect(() => {
			let alive = true;
			fetch("/dsh-pet-7340/models").then((r) => r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status))).then((d) => {
				if (!alive) return;
				if (d && Array.isArray(d.providers)) setCatalog(d.providers);
				else setCatalogErr(true);
			}).catch(() => {
				if (alive) setCatalogErr(true);
			});
			return () => {
				alive = false;
			};
		}, []);
		const toggleNotify = async (v) => {
			setNotifyEnabled(v);
			if (v) await requestNotificationPermission();
		};
		/**
		* 「测试弹窗」按钮：发一条测试系统通知，验证整条链路通不通。
		*
		* 顺带承担申请权限的职责——没授权时先申请（借这次用户手势，无手势的自动申请可能被浏览器
		* 静默压制），授权成功再发测试通知。所以这一个按钮同时是「拿权限」和「验链路」的入口，
		* 不需要再单独摆一个「获取权限」按钮。
		*/
		const testNotification = async () => {
			setPermMsg({
				kind: "",
				text: ""
			});
			const r = await requestNotificationPermission();
			if (!r.ok) {
				const reason = r.reason === "unsupported" ? t("notifyDenyUnsupported") : r.reason === "denied" ? t("notifyDenyBlocked") : r.reason === "rejected" ? t("notifyDenyRejected") : t("notifyDenyError") + (r.message ? "：" + r.message : "");
				setPermMsg({
					kind: "err",
					text: reason + (r.reason === "unsupported" ? "" : " " + t("notifyGuide"))
				});
				return;
			}
			try {
				wireNotificationClick(new Notification("测试通知", {
					body: "【dsh-pet】系统通知已就绪。",
					icon: NOTIFY_ICONS.test
				}));
			} catch {}
			setPermMsg({
				kind: "ok",
				text: t("notifyTestOk")
			});
		};
		const cur = pets.find((p) => p.id === selId) ?? null;
		const updateSel = (patch) => setPets((list) => list.map((p) => {
			if (p.id !== selId) return p;
			const { position: posPatch,...rest } = patch;
			return {
				...p,
				...rest,
				position: posPatch ? {
					...p.position,
					...posPatch
				} : p.position
			};
		}));
		const validated = () => {
			for (const p of pets) if (!Number.isFinite(p.size) || p.size <= 0 || !Number.isFinite(p.position.marginX) || !Number.isFinite(p.position.marginY)) {
				setMsg({
					kind: "err",
					text: t("invalid")
				});
				return false;
			}
			if (!Number.isFinite(physics.gravity) || physics.gravity < 0 || !Number.isFinite(physics.restitution) || physics.restitution < 0 || physics.restitution > 1 || !Number.isFinite(physics.groundFriction) || physics.groundFriction < 0 || !Number.isFinite(physics.throwPower) || physics.throwPower <= 0) {
				setMsg({
					kind: "err",
					text: t("invalidPhysics")
				});
				return false;
			}
			if (!modelPairValid(whisperModel) || !modelPairValid(chatModel)) {
				setMsg({
					kind: "err",
					text: t("invalidModel")
				});
				return false;
			}
			if (!Number.isFinite(chatImageLimit) || chatImageLimit < 0) {
				setMsg({
					kind: "err",
					text: t("invalidChatImageLimit")
				});
				return false;
			}
			if (!FONT_PRESETS.some((p) => p.id === font.family) || !Number.isFinite(font.size) || font.size < FONT_SIZE_MIN || font.size > FONT_SIZE_MAX) {
				setMsg({
					kind: "err",
					text: t("invalidFont")
				});
				return false;
			}
			return true;
		};
		const save = async (force = false) => {
			if (busy) return;
			const isOk = validated();
			if (!isOk) return;
			setBusy(true);
			setMsg({
				kind: "",
				text: ""
			});
			try {
				const body = {
					pets,
					notificationsEnabled: notifyEnabled$1,
					whisperImageEnabled: whisperImage,
					chatImageEnabled: chatImage,
					chatAnimationEnabled: chatAnimation,
					confineToScreen: confineScreen,
					physics,
					whisperModel,
					chatModel,
					chatImageLimit,
					font
				};
				const res = await fetch("/dsh-pet-7340/config" + (force === true ? "?force=1" : ""), {
					method: "PUT",
					headers: { "content-type": "application/json" },
					body: JSON.stringify(body)
				});
				if (res.status === 409) {
					const info = await res.json().catch(() => null);
					setDialog({
						kind: "corrupt",
						path: typeof info?.userFile === "string" ? info.userFile : paths?.user ?? ""
					});
					return;
				}
				if (!res.ok) throw new Error("HTTP " + res.status);
				petBridge.reload(await res.json());
				reloadNotifications();
				setMsg({
					kind: "ok",
					text: t("saved")
				});
			} catch {
				setMsg({
					kind: "err",
					text: t("loadError")
				});
			} finally {
				setBusy(false);
			}
		};
		const saveRef = useRef(() => {});
		useEffect(() => {
			saveRef.current = () => void save();
		});
		useEffect(() => {
			const onKey = (e) => {
				if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
				if (e.key.toLowerCase() !== "s") return;
				const root = rootRef.current;
				if (!root || !root.isConnected || root.getClientRects().length === 0) return;
				e.preventDefault();
				saveRef.current();
			};
			document.addEventListener("keydown", onKey);
			return () => document.removeEventListener("keydown", onKey);
		}, []);
		const sync = () => setDialog({ kind: "sync" });
		const doSync = async () => {
			setBusy(true);
			setMsg({
				kind: "",
				text: ""
			});
			try {
				const res = await fetch("/dsh-pet-7340/config", { method: "POST" });
				if (!res.ok) throw new Error("HTTP " + res.status);
				const merged = await res.json();
				applyConfig(merged);
				petBridge.reload(merged);
				reloadNotifications();
				setMsg({
					kind: "ok",
					text: t("saved")
				});
			} catch {
				setMsg({
					kind: "err",
					text: t("loadError")
				});
			} finally {
				setBusy(false);
			}
		};
		const addPet = () => {
			const tpl = petBridge.template;
			if (!tpl) return;
			const id = nextId(pets);
			setPets((list) => [...list, {
				id,
				name: id,
				size: tpl.size,
				balanceEnabled: tpl.balanceEnabled,
				whisperEnabled: tpl.whisperEnabled,
				workStatusEnabled: tpl.workStatusEnabled,
				fixedEnabled: tpl.fixedEnabled,
				display: tpl.display,
				position: { ...tpl.position }
			}]);
			setSelId(id);
		};
		const removeSel = () => {
			setDialog({ kind: pets.length <= 1 ? "lastOne" : "remove" });
		};
		const doRemove = () => {
			const list = pets.filter((p) => p.id !== selId);
			setPets(list);
			setSelId(list[0].id);
		};
		/** 宠物数值输入（大小 / 水平偏移 / 垂直偏移）——宽度交给栅格，不再各自写死 */
		const numInput = (key, value, setter) => h("input", {
			type: "number",
			className: inputClass,
			step: key === "size" ? "10" : "1",
			min: key === "size" ? "120" : "",
			value: String(value),
			disabled: busy,
			onChange: (e) => setter(Number(e.target.value))
		});
		/** 物理参数的一格：标签 + 问号在上、数字输入在下（说明进问号） */
		const physField = (key, step, min, end = false) => field(t("physics." + key), h("input", {
			type: "number",
			className: inputClass,
			step,
			min,
			value: String(physics[key]),
			disabled: busy,
			onChange: (e) => setPhysics((p) => ({
				...p,
				[key]: Number(e.target.value)
			}))
		}), t("physics." + key + "Hint"), end);
		/** 「全局默认」的一个数字格：标签 + 问号在上、数字输入在下（说明 = t(label + 'Hint') 进问号） */
		const globalNumField = (label, value, setter) => field(t(label), h("input", {
			type: "number",
			className: inputClass,
			step: "1",
			min: "0",
			value: String(value),
			disabled: busy,
			onChange: (e) => setter(Number(e.target.value))
		}), t(label + "Hint"));
		/** 「AI 模型」的一格：标签 + 问号在上、单下拉选择器在下 */
		const modelCell = (key, value, setter, end = false) => {
			const label = t(key === "whisperModel" ? "whisperModelLabel" : "chatModelLabel");
			return field(label, h(ModelPicker, {
				label,
				value,
				disabled: busy,
				catalog,
				failed: catalogErr,
				onChange: setter
			}), t("modelFieldHint"), end);
		};
		return h("section", {
			ref: rootRef,
			className: "dsh-pet-cfg",
			style: { maxWidth: "720px" },
			children: [
				h("h2", {
					className: "dsh-pet-cfg__title",
					children: [t("nav"), q(extraCount > 0 ? t("intro") + "\n" + t("extraPetsHint").replace("{n}", String(extraCount)) : t("intro"))]
				}),
				loadState !== "ready" ? h("div", {
					role: loadState === "error" ? "alert" : "status",
					className: "dsh-pet-cfg__actions",
					children: [h("span", { children: t(loadState === "error" ? "loadError" : "loading") }), loadState === "error" ? h("button", {
						type: "button",
						className: "dsh-pet-cfg__btn",
						onClick: () => {
							setLoadState("loading");
							setLoadAttempt((attempt) => attempt + 1);
						},
						children: t("retry")
					}) : null]
				}) : null,
				h("div", {
					className: "dsh-pet-cfg__tabs",
					children: [
						h("span", {
							key: "label",
							className: "dsh-pet-cfg__tabsLabel",
							children: t("petsLabel")
						}),
						...pets.map((p) => h("button", {
							key: p.id,
							type: "button",
							onClick: () => setSelId(p.id),
							className: "dsh-pet-cfg__tab" + (p.id === selId ? " is-active" : ""),
							children: (p.name || p.id) + " (" + p.size + "px)"
						})),
						h("button", {
							key: "add",
							type: "button",
							onClick: addPet,
							disabled: busy,
							className: "dsh-pet-cfg__tab is-ghost",
							children: "+ " + t("add")
						})
					]
				}),
				cur ? h("div", {
					className: "dsh-pet-cfg__card",
					children: [
						h("div", {
							className: "dsh-pet-cfg__cardHead",
							children: [
								h("span", {
									key: "t",
									className: "dsh-pet-cfg__cardTitle",
									children: t("petCardTitle")
								}),
								q(t("petCardHint")),
								h("div", {
									key: "acts",
									style: {
										marginLeft: "auto",
										display: "flex",
										alignItems: "center",
										gap: "6px"
									},
									children: [
										msg.text ? h("span", {
											key: "msg",
											className: "dsh-pet-cfg__msg" + (msg.kind === "err" ? " is-err" : ""),
											children: msg.text
										}) : null,
										h("button", {
											key: "sv",
											type: "button",
											onClick: () => void save(),
											disabled: busy,
											className: "dsh-pet-cfg__btn is-primary is-sm",
											...tip(t("saveHotkey")),
											children: t("save")
										}),
										h("button", {
											key: "rm",
											type: "button",
											onClick: removeSel,
											disabled: busy,
											className: "dsh-pet-cfg__btn is-danger is-sm",
											children: t("remove")
										})
									]
								})
							]
						}),
						h("div", {
							className: "dsh-pet-cfg__grid3",
							children: [
								field(t("nameLabel"), h("input", {
									type: "text",
									className: inputClass,
									value: String(cur.name ?? ""),
									disabled: busy,
									maxLength: 50,
									onChange: (e) => updateSel({ name: e.target.value })
								}), t("nameHint")),
								field(t("sizeLabel"), numInput("size", cur.size, (v) => updateSel({ size: v })), t("sizeHint")),
								field(t("displayLabel"), h("select", {
									className: inputClass,
									value: cur.display,
									disabled: busy,
									onChange: (e) => updateSel({ display: e.target.value }),
									children: PET_DISPLAYS.map((d) => h("option", {
										key: d,
										value: d,
										children: t("display." + d)
									}))
								}), t("displayHint"), true)
							]
						}),
						h("div", {
							className: "dsh-pet-cfg__grid3",
							children: [
								field(t("cornerLabel"), h("select", {
									className: inputClass,
									value: cur.position.corner,
									disabled: busy,
									onChange: (e) => updateSel({ position: { corner: e.target.value } }),
									children: CORNERS.map((c) => h("option", {
										key: c,
										value: c,
										children: cornerLabel(c)
									}))
								}), t("cornerHint")),
								field(t("marginX"), numInput("marginX", cur.position.marginX, (v) => updateSel({ position: { marginX: v } })), t("marginXHint")),
								field(t("marginY"), numInput("marginY", cur.position.marginY, (v) => updateSel({ position: { marginY: v } })), t("marginYHint"), true)
							]
						}),
						h("div", {
							className: "dsh-pet-cfg__grid4",
							children: [
								toggleCell("balanceEnabled", !!cur.balanceEnabled, busy, (v) => updateSel({ balanceEnabled: v })),
								toggleCell("whisperEnabled", !!cur.whisperEnabled, busy, (v) => updateSel({ whisperEnabled: v })),
								toggleCell("workStatusEnabled", !!cur.workStatusEnabled, busy, (v) => updateSel({ workStatusEnabled: v })),
								toggleCell("fixedEnabled", !!cur.fixedEnabled, busy, (v) => updateSel({ fixedEnabled: v }), true)
							]
						}),
						field(t("personaLabel"), h("div", {
							className: "dsh-pet-cfg__persona",
							children: [h("textarea", {
								className: inputClass + " dsh-pet-cfg__area",
								rows: 3,
								value: String(cur.whisperPrompt ?? ""),
								disabled: busy,
								placeholder: entryPrompt,
								onChange: (e) => updateSel({ whisperPrompt: e.target.value })
							}), h("span", {
								className: "dsh-pet-cfg__count",
								children: t("personaCount").replace("{n}", String(String(cur.whisperPrompt ?? "").length))
							})]
						}), t("personaHint"))
					]
				}) : h("p", {
					className: "dsh-pet-cfg__note",
					children: t("emptyPets")
				}),
				h("div", {
					className: "dsh-pet-cfg__card",
					children: [cardHead(t("globalTitle"), t("globalHint")), h("div", {
						className: "dsh-pet-cfg__grid4",
						children: [
							toggleCell("notifyToggle", notifyEnabled$1, busy, (v) => void toggleNotify(v)),
							toggleCell("voiceToggle", voiceEnabled, busy, (v) => {
								setVoiceEnabled(v);
								try { localStorage.setItem(VOICE_ENABLED_KEY, v ? "1" : "0"); } catch {}
							}),
							toggleCell("voiceNotifyToggle", notifyVoiceEnabled, busy, (v) => {
								setNotifyVoiceEnabled(v);
								try { localStorage.setItem(NOTIFY_VOICE_ENABLED_KEY, v ? "1" : "0"); } catch {}
							}),
							toggleCell("whisperImageToggle", whisperImage, busy, setWhisperImage),
							toggleCell("chatImageToggle", chatImage, busy, setChatImage),
							toggleCell("chatAnimationToggle", chatAnimation, busy, setChatAnimation),
							toggleCell("confineToggle", confineScreen, busy, setConfineScreen, true)
						]
					})]
				}),
				h("div", {
					className: "dsh-pet-cfg__card",
					children: [
						cardHead(t("fontTitle"), t("fontHint")),
						h("div", {
							className: "dsh-pet-cfg__grid2",
							children: [field(t("fontFamilyLabel"), h("select", {
								className: inputClass,
								value: font.family,
								disabled: busy,
								onChange: (e) => setFont((f) => ({
									...f,
									family: e.target.value
								})),
								children: FONT_PRESETS.map((p) => h("option", {
									key: p.id,
									value: p.id,
									children: t("font." + p.id)
								}))
							}), t("fontFamilyHint")), field(t("fontSizeLabel"), h("input", {
								type: "number",
								className: inputClass,
								step: "1",
								min: String(FONT_SIZE_MIN),
								max: String(FONT_SIZE_MAX),
								value: String(font.size),
								disabled: busy,
								onChange: (e) => setFont((f) => ({
									...f,
									size: Number(e.target.value)
								}))
							}), t("fontSizeHint"), true)]
						}),
						h("div", {
							className: "dsh-pet-cfg__grid2",
							children: [toggleCell("fontFollowToggle", font.followPet, busy, (v) => setFont((f) => ({
								...f,
								followPet: v
							})))]
						})
					]
				}),
				h("div", {
					className: "dsh-pet-cfg__card",
					children: [
						cardHead(t("modelTitle"), t("modelHint")),
						catalogErr ? h("p", {
							className: "dsh-pet-cfg__note",
							style: { color: "var(--dsw-alias-state-error-primary)" },
							children: t("modelCatalogFailed")
						}) : null,
						h("div", {
							className: "dsh-pet-cfg__grid2",
							children: [modelCell("whisperModel", whisperModel, setWhisperModel), modelCell("chatModel", chatModel, setChatModel, true)]
						}),
						h("div", {
							className: "dsh-pet-cfg__grid4",
							children: [globalNumField("chatImageLimit", chatImageLimit, setChatImageLimit)]
						})
					]
				}),
				h("div", {
					className: "dsh-pet-cfg__card",
					children: [
						cardHead(t("physicsTitle"), t("physicsHint")),
						h("div", {
							className: "dsh-pet-cfg__grid4",
							children: [
								physField("gravity", "50", "0"),
								physField("restitution", "0.01", "0"),
								physField("groundFriction", "0.1", "0"),
								physField("throwPower", "0.05", "0.05", true)
							]
						}),
						h("div", {
							className: "dsh-pet-cfg__grid2",
							children: [toggleCell("physicsCeilingBounce", physics.ceilingBounce, busy, (v) => setPhysics((p) => ({
								...p,
								ceilingBounce: v
							}))), toggleCell("physicsPetCollision", physics.petCollision, busy, (v) => setPhysics((p) => ({
								...p,
								petCollision: v
							})), true)]
						})
					]
				}),
				h("div", {
					className: "dsh-pet-cfg__actions",
					children: [
						h("button", {
							type: "button",
							disabled: busy,
							onClick: () => void save(),
							className: "dsh-pet-cfg__btn is-primary",
							...tip(t("saveHotkey")),
							children: t("save")
						}),
						h("button", {
							type: "button",
							disabled: busy,
							onClick: sync,
							className: "dsh-pet-cfg__btn",
							children: t("sync")
						}),
						h("button", {
							type: "button",
							onClick: () => void testNotification(),
							className: "dsh-pet-cfg__btn",
							children: t("notifyTest")
						}),
						q(t("syncHint")),
						msg.text ? h("span", {
							className: "dsh-pet-cfg__msg" + (msg.kind === "err" ? " is-err" : ""),
							children: msg.text
						}) : null,
						permMsg.text ? h("span", {
							className: "dsh-pet-cfg__msg" + (permMsg.kind === "err" ? " is-err" : ""),
							children: permMsg.text
						}) : null
					]
				}),
				paths ? h("div", {
					className: "dsh-pet-cfg__card",
					children: [
						cardHead(t("configMeta"), t("configMetaHint")),
						h("div", {
							className: "dsh-pet-cfg__path",
							children: t("defaultConfig") + "：" + paths.default
						}),
						h("div", {
							className: "dsh-pet-cfg__path",
							children: t("userConfig") + "：" + paths.user
						}),
						h("div", {
							className: "dsh-pet-cfg__path",
							children: t("animationDir") + "：" + paths.animations
						}),
						paths.memes ? h("div", {
							className: "dsh-pet-cfg__path",
							children: t("memesDir") + "：" + paths.memes
						}) : null
					]
				}) : null,
				paths && paths.storage && paths.storage.length > 0 ? h("div", {
					className: "dsh-pet-cfg__card",
					children: [
						cardHead(t("storageTitle"), t("storageHint")),
						...paths.storage.map((s) => h("div", {
							key: s.key,
							className: "dsh-pet-cfg__path",
							children: [h("b", {
								key: "p",
								style: { fontFamily: MONO },
								children: s.path
							}), h("span", {
								key: "d",
								children: " — " + t("storage." + s.key) + (s.exists === false ? t("storageMissing") : "")
							})]
						})),
						h("div", {
							key: "ut",
							className: "dsh-pet-cfg__cardTitle",
							style: { marginTop: "4px" },
							children: t("uninstallTitle")
						}),
						h("div", {
							key: "u1",
							className: "dsh-pet-cfg__note",
							children: t("uninstallStep1")
						}),
						h("div", {
							key: "u2",
							className: "dsh-pet-cfg__note",
							children: t("uninstallStep2")
						}),
						h("div", {
							key: "cmd",
							className: "dsh-pet-cfg__cmd",
							children: t("uninstallCmd").replace("{profile}", paths.profile || "<profile>")
						}),
						h("div", {
							key: "u3",
							className: "dsh-pet-cfg__note",
							children: t("uninstallStep3")
						})
					]
				}) : null,
				dialog ? h("div", {
					style: {
						position: "fixed",
						inset: 0,
						zIndex: 2147483647,
						display: "flex",
						alignItems: "center",
						justifyContent: "center",
						background: "rgba(0, 0, 0, 0.45)"
					},
					onClick: () => setDialog(null),
					children: h("div", {
						style: {
							width: "340px",
							maxWidth: "calc(100vw - 40px)",
							background: "var(--dsw-alias-bg-layer-1)",
							border: "1px solid var(--dsw-alias-border-l2)",
							borderRadius: "12px",
							padding: "16px 18px",
							boxShadow: "0 8px 30px rgba(0, 0, 0, 0.35)",
							display: "flex",
							flexDirection: "column",
							gap: "12px"
						},
						onClick: (e) => e.stopPropagation(),
						children: [
							h("div", {
								style: {
									fontSize: "14px",
									fontWeight: 500,
									color: "var(--dsw-alias-label-primary)"
								},
								children: dialog.kind === "corrupt" ? t("corruptTitle") : t("confirmTitle")
							}),
							h("div", {
								style: {
									fontSize: "13px",
									lineHeight: "20px",
									color: "var(--dsw-alias-label-secondary)"
								},
								children: dialog.kind === "remove" ? t("confirmRemove").replace("{id}", selId) : dialog.kind === "lastOne" ? t("atLeastOne") : dialog.kind === "corrupt" ? t("corruptBody").replace("{path}", dialog.path) : t("confirmSync")
							}),
							h("div", {
								style: {
									display: "flex",
									gap: "8px",
									justifyContent: "flex-end"
								},
								children: dialog.kind === "lastOne" ? [h("button", {
									key: "ok",
									type: "button",
									onClick: () => setDialog(null),
									className: "dsh-pet-cfg__btn is-primary",
									children: t("ok")
								})] : [h("button", {
									key: "cancel",
									type: "button",
									onClick: () => setDialog(null),
									className: "dsh-pet-cfg__btn",
									children: t("cancel")
								}), h("button", {
									key: "confirm",
									type: "button",
									onClick: () => {
										const d = dialog;
										setDialog(null);
										if (d.kind === "remove") doRemove();
										else if (d.kind === "corrupt") save(true);
										else doSync();
									},
									className: "dsh-pet-cfg__btn " + (dialog.kind === "sync" ? "is-primary" : "is-danger"),
									children: dialog.kind === "remove" ? t("remove") : dialog.kind === "corrupt" ? t("corruptConfirm") : t("sync")
								})]
							})
						]
					})
				}) : null
			]
		});
	};
}

//#endregion
//#region src/client/pet.ts
/** 本次会话已定论的动画扩展名（null = 尚未判断）。模块级：一次判断，整页复用。 */
let resolvedExt = null;
/** 是否该先要 mov：只有 macOS 上的 WebKit（Safari / WKWebView）需要 HEVC-with-Alpha。
*  **不能用 canPlayType 判断**——Safari 能播 VP9 webm 却会丢弃 alpha（表现为黑底），
*  「能解码」与「透明还在」是两件事，后者没有任何 Web API 可查询。 */
const prefersMov = () => {
	const ua = navigator.userAgent;
	if (/Chrome|Chromium|Edg|OPR|Firefox|FxiOS/i.test(ua)) return false;
	return /Mac/i.test(navigator.platform || ua);
};
/** 解析本次要用的扩展名：显式常量（用户按 README 改成 .mov）优先，否则按渲染端判断。
*  宿主侧对缺失的 .mov 会退回同名 .webm（src/host/index.ts 的 thumb 分支），
*  所以这里只管「要哪一种」，无需探测素材是否真的存在。 */
const thumbExt = () => {
	if (resolvedExt === null) {
		const explicit = ANIMATION_EXT;
		resolvedExt = explicit === ".mov" || prefersMov() ? ".mov" : ".webm";
	}
	return resolvedExt;
};
/** 余额气泡展示时长（ms）：定时自动消失，与动画生命周期解耦 */
const BUBBLE_DURATION_MS = 10 * 1e3;
/** /state 长轮询的挂起时长（ms）：宿主在"版本没变"时最多挂这么久。
*  1s 是**前端自己定的下限**——空闲时请求率因此与改造前完全一致（1 req/s），
*  而叶子一变宿主立刻返回，前端不必再等满一拍。 */
const STATE_WAIT_MS = 1e3;
/** 老宿主 / 请求失败时的轮询间隔（ms）。老宿主不认识 since/timeout，会**立刻**返回全量，
*  不退避就是忙等；网络失败同理。 */
const STATE_FALLBACK_MS = 1e3;
/** 内联 CSS —— 注入一次（官方插件标准做法） */
const css = [
	".dsh-pet-root{position:fixed;z-index:40;pointer-events:none;user-select:none}",
	".dsh-pet-root[data-corner=\"bottom-right\"]{right:var(--dsh-pet-mx,24px);bottom:var(--dsh-pet-my,0)}",
	".dsh-pet-root[data-corner=\"bottom-left\"]{left:var(--dsh-pet-mx,24px);bottom:var(--dsh-pet-my,0)}",
	".dsh-pet-root[data-corner=\"top-right\"]{right:var(--dsh-pet-mx,24px);top:var(--dsh-pet-my,0)}",
	".dsh-pet-root[data-corner=\"top-left\"]{left:var(--dsh-pet-mx,24px);top:var(--dsh-pet-my,0)}",
	".dsh-pet-stage{position:relative;width:var(--dsh-pet-size,462px);height:calc(var(--dsh-pet-size,462px)*9/16);pointer-events:none}",
	".dsh-pet-video{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:none;opacity:0;transition:opacity .18s ease;transform-origin:center}",
	".dsh-pet-video.is-front{opacity:1}",
	".dsh-pet-hit{position:absolute;pointer-events:auto;cursor:url(\"/dsh-pet-7340/pic/cursor-grab.png\") 16 16, grab;z-index:1;touch-action:none;-webkit-user-select:none;-webkit-touch-callout:none}",
	".dsh-pet-hit.dragging{cursor:url(\"/dsh-pet-7340/pic/cursor-grabbing.png\") 16 16, grabbing}",
	"@media (prefers-reduced-motion: reduce){.dsh-pet-video{transition:none}}",
	MENU_CSS,
	TOOLTIP_CSS
].join("\n");
const cssTag = "dsh-pet/style.css";
function injectCss$1() {
	if (typeof document !== "undefined" && document.querySelector("style[data-plugin-css=\"" + cssTag + "\"]") === null) {
		const tag = document.createElement("style");
		tag.dataset.plugin = "dsh-pet";
		tag.dataset.pluginCss = cssTag;
		tag.textContent = css;
		document.head.appendChild(tag);
	}
}
function makePetUI(rt) {
	const { h, useState, useEffect, useRef } = rt;
	injectCss$1();
	/** 余额气泡（哑组件：数据与显隐由 PetCard 传入；展开态的两个 hook 由这里注入） */
	const BalanceBubble = makeBalanceBubble({
		h,
		useState,
		useEffect
	});
	/** 碎碎念气泡（哑组件：文本与显隐由 PetCard 传入） */
	const WhisperBubble = makeWhisperBubble({ h });
	/** 单个宠物实例（配置由容器 PetMulti 传入；碎碎念轮询/触发/气泡完全自理） */
	function PetCard({ cfg, balance, balanceTick, balanceNoticeTick, balanceManual, workStatus, workStatusTick, say, sayTick, animCue, animCueTick, posCue, posCueTick, throwCue, throwCueTick, lock, lockTick, menuItemsRef, arena }) {
		const [size, setSize] = useState(cfg.size);
		const fontPx = resolveFontPx(cfg.font, size);
		const halfW = size / 2;
		const halfH = size * 9 / 16 / 2;
		const bottomPad = size * (9 / 16) * (CANVAS_H - FEET_Y) / CANVAS_H;
		const petAnims = cfg.animations;
		const petWeights = cfg.animationWeights;
		const [anim, setAnim] = useState(petAnims.idle[0] ?? "");
		const [once, setOnce] = useState(true);
		const [facing, setFacing] = useState("left");
		const [dragging, setDragging] = useState(false);
		const [tipOn, setTipOn] = useState(false);
		const tipRef = useRef(null);
		const [customPos, setCustomPos] = useState(null);
		const [corner, setCorner] = useState(cfg.position.corner);
		const [margin, setMargin] = useState({
			x: cfg.position.marginX,
			y: cfg.position.marginY
		});
		const [bubbleOn, setBubbleOn] = useState(false);
		const [balanceExpanded, setBalanceExpanded] = useState(false);
		const bubbleTimerRef = useRef(null);
		const [whisperBubbleOn, setWhisperBubbleOn] = useState(false);
		const whisperBubbleTimerRef = useRef(null);
		/** 气泡等语音结束的世代号：新气泡 / 清空 / 卸载都会让旧的等待回调作废。 */
		const whisperVoiceTokenRef = useRef(0);
		const [whisperText, setWhisperText] = useState(null);
		const [whisperImage, setWhisperImage] = useState(void 0);
		/** 配图的 url 形态（第三方自带地址；与 whisperImage 二选一，见 triggerWhisper） */
		const [whisperUrl, setWhisperUrl] = useState(void 0);
		const [workBubbleOn, setWorkBubbleOn] = useState(false);
		const workBubbleTimerRef = useRef(null);
		const [workText, setWorkText] = useState(null);
		const menuRef = useRef(null);
		const chatRef = useRef(null);
		useEffect(() => {
			setSize(cfg.size);
			setCorner(cfg.position.corner);
			setMargin({
				x: cfg.position.marginX,
				y: cfg.position.marginY
			});
		}, [
			cfg.size,
			cfg.position.corner,
			cfg.position.marginX,
			cfg.position.marginY
		]);
		const [seq, setSeq] = useState(0);
		const rootRef = useRef(null);
		const stageRef = useRef(null);
		const videoARef = useRef(null);
		const videoBRef = useRef(null);
		const frontRef = useRef(0);
		const pendingRef = useRef(null);
		/** 「这一段直接播这个地址」的一次性交接位（POST /anim 的 url 形态，issue #122 第 1 条）。
		*  为什么用 ref 而不是 state：它只在**设置它的那一拍**有效——switchTo 一进来就取走并清空，
		*  之后任何一次普通换源都不会误用上一个地址（换成 state 的话，"清空"本身会再触发一次 effect）。 */
		const cueUrlRef = useRef(null);
		const [cuePlayback, setCuePlayback] = useState(null);
		/** 当前正在播的第三方点播编号（null = 自播动画，不上报）；播完 / 失败 / 被打断后清空 */
		const playingPlaybackRef = useRef(null);
		const genRef = useRef(0);
		const frozenRef = useRef(lock?.locked === true && lock.expiresAt > Date.now());
		/** 解冻定时器：宿主不会到点推送"锁没了"，这里按叶子里的 expiresAt 自己解除 */
		const lockTimerRef = useRef(null);
		const dragRef = useRef({
			active: false,
			dragging: false,
			sx: 0,
			sy: 0,
			offX: 0,
			offY: 0,
			lpTimer: null,
			sling: false,
			anchorX: 0,
			anchorY: 0
		});
		const justDraggedRef = useRef(false);
		const dragTrailRef = useRef([]);
		const boxPxRef = useRef(null);
		const dragTargetRef = useRef(null);
		const dragVelRef = useRef({
			vx: 0,
			vy: 0
		});
		const dragFollowRef = useRef(null);
		const dragFollowTokenRef = useRef(0);
		const throwRef = useRef(null);
		const throwTokenRef = useRef(0);
		const throwStateRef = useRef(null);
		const pressScoreFiredRef = useRef(false);
		const lastPressAtRef = useRef(0);
		const squashRef = useRef(null);
		const squashTokenRef = useRef(0);
		const pendingSquashRef = useRef(false);
		const animRef = useRef(anim);
		animRef.current = anim;
		const workStatusRef = useRef(workStatus);
		workStatusRef.current = workStatus;
		const blobUrlRef = useRef({
			a: null,
			b: null
		});
		const mountedRef = useRef(false);
		const inflightRef = useRef([]);
		/**
		* 播放回执上报（issue #122 第 3 项）：把这一段点播的**真实**状态告诉 host。
		*
		* 只对第三方点播（带 playbackId）上报；自播动画（随机链 / 点击 / 拖拽 / 碎碎念 / 余额…）不报。
		* 为什么必须有这一层：host 只知道"受理了"，不知道播没播完——动画在浏览器里播，只有这里知道真相。
		* 失败静默（postAction 从不抛）+ 一条 warn：回执是附加能力，绝不能因为它把播放本身搞挂。
		*/
		const reportPlayback = (playbackId, status, reason) => {
			postAction("/dsh-pet-7340/playback/" + encodeURIComponent(playbackId) + "/report", reason === void 0 ? { status } : {
				status,
				reason
			}).then((ok) => {
				if (!ok) console.warn("[dsh-pet] 播放回执未送达 pet=" + cfg.id + " id=" + playbackId + " status=" + status);
			});
		};
		const switchTo = (next, nextOnce, cuePlaybackId) => {
			if (cuePlaybackId !== null) setCuePlayback(null);
			const cueUrl = cueUrlRef.current;
			cueUrlRef.current = null;
			if (!next) return;
			const pending = pendingRef.current;
			if (pending && pending.anim === next && pending.once === nextOnce) {
				if (pendingSquashRef.current) {
					pendingSquashRef.current = false;
					const front = frontRef.current === 0 ? videoARef : videoBRef;
					if (front.current) startSquash(front.current);
				}
				if (cuePlaybackId !== null) {
					playingPlaybackRef.current = cuePlaybackId;
					reportPlayback(cuePlaybackId, "playing");
				}
				return;
			}
			const gen = ++genRef.current;
			pendingRef.current = {
				anim: next,
				once: nextOnce,
				gen
			};
			const target = frontRef.current === 0 ? videoBRef : videoARef;
			const el = target.current;
			if (!el) return;
			const inEvents = isEventAnim(petAnims.events, next);
			if (inEvents) console.log("[dsh-pet] " + new Date().toTimeString().slice(0, 8) + " pet=" + cfg.id + " switch " + next + " once=" + nextOnce);
			const assetUrl = cueUrl ?? "/dsh-pet-7340/thumb/" + encodeURIComponent(cfg.assetRoot ?? cfg.id) + "/" + encodeURIComponent(next) + thumbExt();
			el.loop = !nextOnce;
			el.muted = true;
			el.autoplay = true;
			el.playsInline = true;
			el.onended = nextOnce ? handleEnded : null;
			el.onerror = cuePlaybackId === null ? null : () => reportPlayback(cuePlaybackId, "failed", "decode-error");
			const targetIsB = frontRef.current === 0;
			const ac = new AbortController();
			inflightRef.current.push(ac);
			const fetchTimer = window.setTimeout(() => ac.abort(), 1e4);
			fetch(assetUrl, {
				cache: "default",
				signal: ac.signal
			}).then((r) => {
				if (!r.ok) throw new Error("asset HTTP " + r.status);
				return r.blob();
			}).then((blob) => {
				window.clearTimeout(fetchTimer);
				const ix = inflightRef.current.indexOf(ac);
				if (ix !== -1) inflightRef.current.splice(ix, 1);
				if (!mountedRef.current) return;
				if (pendingRef.current?.gen !== gen) return;
				const slot = targetIsB ? "b" : "a";
				const oldUrl = blobUrlRef.current[slot];
				if (oldUrl) URL.revokeObjectURL(oldUrl);
				const obj = URL.createObjectURL(blob);
				blobUrlRef.current[slot] = obj;
				el.src = obj;
				el.load();
			}).catch((err) => {
				window.clearTimeout(fetchTimer);
				const ix = inflightRef.current.indexOf(ac);
				if (ix !== -1) inflightRef.current.splice(ix, 1);
				if (!mountedRef.current) return;
				if (pendingRef.current?.gen !== gen) return;
				pendingRef.current = null;
				if (cuePlaybackId !== null) {
					if (playingPlaybackRef.current === cuePlaybackId) playingPlaybackRef.current = null;
					reportPlayback(cuePlaybackId, "failed", "asset-load");
				}
				console.warn("[dsh-pet] 素材加载失败 pet=" + cfg.id + " anim=" + next + "：" + (err instanceof Error ? err.message : String(err)) + "（已释放本次切换）");
			});
			const onReady = () => {
				el.removeEventListener("loadeddata", onReady);
				if (pendingRef.current?.gen !== gen) return;
				const old = frontRef.current === 0 ? videoARef : videoBRef;
				el.classList.add("is-front");
				if (old.current && old.current !== el) {
					old.current.classList.remove("is-front");
					old.current.onended = null;
					old.current.onerror = null;
					old.current.pause();
					const outgoing = playingPlaybackRef.current;
					if (outgoing !== null && outgoing !== cuePlaybackId) reportPlayback(outgoing, "cancelled", "superseded");
				}
				frontRef.current = frontRef.current === 0 ? 1 : 0;
				pendingRef.current = null;
				playingPlaybackRef.current = cuePlaybackId;
				el.style.transform = facingRef.current === "right" ? "scaleX(-1)" : "";
				el.play().then(() => {
					if (cuePlaybackId !== null) reportPlayback(cuePlaybackId, "playing");
				}).catch(() => {
					if (cuePlaybackId === null) return;
					if (playingPlaybackRef.current === cuePlaybackId) playingPlaybackRef.current = null;
					reportPlayback(cuePlaybackId, "failed", "play-rejected");
				});
				if (pendingSquashRef.current) {
					pendingSquashRef.current = false;
					startSquash(el);
				}
				if (pendingMoveRef.current) startMoveDrive(el);
			};
			el.addEventListener("loadeddata", onReady);
		};
		useEffect(() => {
			switchTo(anim, once, cuePlayback);
		}, [
			anim,
			once,
			seq,
			cuePlayback
		]);
		useEffect(() => {
			mountedRef.current = true;
			const unregisterPose = registerPose(cfg.id, () => ({
				x: currentCenterX() / window.innerWidth,
				y: currentCenterY() / window.innerHeight,
				facing: facingRef.current
			}));
			const unregisterProgress = registerProgress(cfg.id, () => {
				const el = frontRef.current === 0 ? videoARef.current : videoBRef.current;
				const playbackId = playingPlaybackRef.current;
				const anim$1 = animRef.current;
				if (el === null) return {
					playbackId,
					anim: anim$1,
					currentTime: 0,
					duration: 0,
					paused: true,
					buffering: false
				};
				const duration = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0;
				return {
					playbackId,
					anim: anim$1,
					currentTime: el.currentTime,
					duration,
					paused: el.paused,
					buffering: el.readyState < 3 || el.seeking
				};
			});
			const bu = blobUrlRef.current;
			const inflight = inflightRef.current;
			return () => {
				mountedRef.current = false;
				unregisterPose();
				unregisterProgress();
				for (const c of inflight) c.abort();
				inflight.length = 0;
				stopMove();
				stopDragFollow();
				stopThrow();
				stopSquash();
				if (bu.a) URL.revokeObjectURL(bu.a);
				if (bu.b) URL.revokeObjectURL(bu.b);
			};
		}, []);
		useEffect(() => () => {
			if (bubbleTimerRef.current !== null) window.clearTimeout(bubbleTimerRef.current);
			whisperVoiceTokenRef.current += 1;
			if (whisperBubbleTimerRef.current !== null) window.clearTimeout(whisperBubbleTimerRef.current);
		}, []);
		useEffect(() => () => {
			if (menuRef.current) {
				menuRef.current.close();
				menuRef.current = null;
			}
			if (chatRef.current) {
				chatRef.current.close();
				chatRef.current = null;
			}
		}, []);
		const prevTickRef = useRef(0);
		useEffect(() => {
			if (balanceTick === 0 || balanceTick === prevTickRef.current) return;
			prevTickRef.current = balanceTick;
			if (frozenRef.current && !balanceManual) return;
			if (!balance || !balance.ok) return;
			if (!cfg.balanceEnabled && !balanceManual) return;
			const p = balancePercent(balance);
			if (balanceManual || p !== void 0) {
				setBalanceExpanded(false);
				setBubbleOn(true);
				if (bubbleTimerRef.current !== null) window.clearTimeout(bubbleTimerRef.current);
				bubbleTimerRef.current = window.setTimeout(() => setBubbleOn(false), BUBBLE_DURATION_MS);
			}
			if (!cfg.balanceEnabled) return;
			if (p === void 0) return;
			const pool = petAnims.events?.balance;
			if (!pool || pool.length === 0) {
				console.error("[dsh-pet] 配置缺少 animations.events.balance，无法播放余额事件动画");
				return;
			}
			const idx = balanceEventIndex(p);
			const slot = pool[idx];
			if (!slot) {
				console.error("[dsh-pet] balance 档位索引越界：p=" + p + " idx=" + idx);
				return;
			}
			const name = pickSlot(slot, animRef.current);
			console.log("[dsh-pet] " + new Date().toTimeString().slice(0, 8) + " balance pet=" + cfg.id + " p=" + p.toFixed(1) + "% -> [档" + idx + "] " + name);
			stopMove();
			setOnce(true);
			setAnim(name);
		}, [balanceTick]);
		const prevNoticeRef = useRef(0);
		useEffect(() => {
			if (!cfg.balanceEnabled && !balanceManual) return;
			if (balanceNoticeTick === 0 || balanceNoticeTick === prevNoticeRef.current) return;
			prevNoticeRef.current = balanceNoticeTick;
			if (frozenRef.current && !balanceManual) return;
			if (!balance || balance.ok) return;
			setBubbleOn(true);
			if (bubbleTimerRef.current !== null) window.clearTimeout(bubbleTimerRef.current);
			bubbleTimerRef.current = window.setTimeout(() => setBubbleOn(false), BUBBLE_DURATION_MS);
		}, [balanceNoticeTick]);
		const prevWorkTickRef = useRef(0);
		const prevWorkStateRef = useRef(void 0);
		useEffect(() => {
			if (!cfg.workStatusEnabled) return;
			if (workStatusTick === 0 || workStatusTick === prevWorkTickRef.current) return;
			prevWorkTickRef.current = workStatusTick;
			if (frozenRef.current) return;
			if (!workStatus || workStatus.state === null) {
				console.log("[dsh-pet] " + new Date().toTimeString().slice(0, 8) + " pet=" + cfg.id + " " + (prevWorkStateRef.current ?? "null") + "->null    播完即停（回待机，收起气泡）");
				prevWorkStateRef.current = null;
				if (poolIncludes(petAnims.events?.workStatus ?? [], animRef.current)) {
					const front = frontRef.current === 0 ? videoARef.current : videoBRef.current;
					if (front) {
						front.loop = false;
						front.onended = handleEnded;
					}
				}
				if (workBubbleTimerRef.current !== null) window.clearTimeout(workBubbleTimerRef.current);
				workBubbleTimerRef.current = null;
				setWorkText(null);
				setWorkBubbleOn(false);
				return;
			}
			const pool = petAnims.events?.workStatus;
			if (!pool || pool.length === 0) {
				console.error("[dsh-pet] 配置缺少 animations.events.workStatus，无法播放工作状态动画");
				return;
			}
			const idx = WORK_STATUS_INDEX[workStatus.state];
			const slot = pool[idx];
			if (slot === void 0) {
				console.error("[dsh-pet] work-status 档位索引越界：state=" + workStatus.state + " idx=" + idx);
				return;
			}
			const name = pickSlot(slot, animRef.current);
			console.log("[dsh-pet] " + new Date().toTimeString().slice(0, 8) + " pet=" + cfg.id + " " + (prevWorkStateRef.current ?? "null") + "->" + workStatus.state + "    " + name);
			const stateChanged = prevWorkStateRef.current !== workStatus.state;
			prevWorkStateRef.current = workStatus.state;
			stopMove();
			const textGroup = Array.isArray(cfg.workStatusTexts) ? cfg.workStatusTexts[idx] : void 0;
			const configuredText = Array.isArray(textGroup) && textGroup.length > 0 ? textGroup[Math.floor(Math.random() * textGroup.length)] : void 0;
			setWorkText(workStatus.task ?? configuredText ?? null);
			const terminal = workStatus.state === "success" || workStatus.state === "error";
			if (stateChanged) {
				setWorkBubbleOn(true);
				if (workBubbleTimerRef.current !== null) window.clearTimeout(workBubbleTimerRef.current);
				workBubbleTimerRef.current = terminal ? window.setTimeout(() => setWorkBubbleOn(false), BUBBLE_DURATION_MS) : null;
			}
			const rotating = !terminal && Array.isArray(slot) && slot.length > 1;
			setOnce(terminal || rotating);
			setAnim(name);
		}, [workStatusTick]);
		const prevSaySeqRef = useRef(0);
		useEffect(() => {
			if (!say || say.seq === prevSaySeqRef.current) return;
			prevSaySeqRef.current = say.seq;
			if (say.kind === "clear") {
				clearWhisperBubble();
				return;
			}
			triggerWhisper(say.text, say.image, say.url, say.duration, say.anim, say.voice);
		}, [sayTick]);
		const prevAnimSeqRef = useRef(0);
		useEffect(() => {
			if (!animCue || animCue.seq === prevAnimSeqRef.current) return;
			prevAnimSeqRef.current = animCue.seq;
			const explicitFacing = animCue.facing !== void 0;
			if (animCue.facing !== void 0) {
				setFacing(animCue.facing);
				facingRef.current = animCue.facing;
			}
			if (animCue.url !== void 0) {
				stopMove();
				cueUrlRef.current = animCue.url;
				setOnce(true);
				setSeq((s) => s + 1);
				setAnim(animCue.url);
				setCuePlayback(animCue.playbackId ?? null);
				return;
			}
			if (animCue.name === void 0) return;
			handleMenuAction({
				label: animCue.name,
				anim: animCue.name
			}, animCue.playbackId, explicitFacing);
		}, [animCueTick]);
		const prevPosSeqRef = useRef(0);
		useEffect(() => {
			if (!posCue || posCue.seq === prevPosSeqRef.current) return;
			prevPosSeqRef.current = posCue.seq;
			applyPositionCue(posCue.x, posCue.y, posCue.mode, posCue.duration);
		}, [posCueTick]);
		const prevThrowSeqRef = useRef(0);
		useEffect(() => {
			if (!throwCue || throwCue.seq === prevThrowSeqRef.current) return;
			prevThrowSeqRef.current = throwCue.seq;
			applyThrowCue(throwCue.angle, throwCue.power);
		}, [throwCueTick]);
		/** 收起说话气泡（`POST /bubble/clear` 的落点）。
		*  **只动气泡**：正在播的动画、余额气泡、工作状态气泡都不碰——气泡与动作是两把锁、
		*  分别释放（issue #122 第 5 条）。顺带清掉文本/配图，免得残留内容在下次渲染时闪一下。 */
		const clearWhisperBubble = () => {
			whisperVoiceTokenRef.current += 1;
			if (whisperBubbleTimerRef.current !== null) window.clearTimeout(whisperBubbleTimerRef.current);
			whisperBubbleTimerRef.current = null;
			setWhisperBubbleOn(false);
			setWhisperText(null);
			setWhisperImage(void 0);
		};
		const triggerWhisper = (text, image, url, duration, anim$1, voiceRequested) => {
			let name = null;
			if (anim$1 !== false) {
				const pool = petAnims.events?.whisper;
				if (!pool || pool.length === 0) {
					console.error("[dsh-pet] 配置缺少 animations.events.whisper，无法播放碎碎念动画");
					return;
				}
				name = pickSlot(pick(pool, animRef.current), animRef.current);
			}
			console.log("[dsh-pet] " + new Date().toTimeString().slice(0, 8) + " whisper pet=" + cfg.id + (name === null ? " （不联动动画）" : " -> [" + name + "]") + " 「" + text + "」");
			if (name !== null) {
				stopMove();
				setOnce(true);
				setAnim(name);
			}
			if (duration === 0) return;
			setWhisperText(text);
			setWhisperImage(image);
			setWhisperUrl(url);
			setWhisperBubbleOn(true);
			if (whisperBubbleTimerRef.current !== null) window.clearTimeout(whisperBubbleTimerRef.current);
			const voiceToken = ++whisperVoiceTokenRef.current;
			whisperBubbleTimerRef.current = window.setTimeout(() => {
				whisperBubbleTimerRef.current = null;
				if (whisperVoiceTokenRef.current !== voiceToken) return;
				if (voiceRequested === true && voiceQueue.isBusyForText(text, "reply")) {
					void voiceQueue.whenIdle(text, "reply").then(() => {
						if (whisperVoiceTokenRef.current !== voiceToken) return;
						setWhisperBubbleOn(false);
					});
					return;
				}
				setWhisperBubbleOn(false);
			}, duration ?? BUBBLE_DURATION_MS);
		};
		useEffect(() => {
			const onResize = () => setCustomPos((prev) => prev ? { ...prev } : prev);
			window.addEventListener("resize", onResize);
			return () => window.removeEventListener("resize", onResize);
		}, []);
		const pickNext = () => {
			if (frozenRef.current) return;
			const animations = petAnims;
			const animationWeights = petWeights;
			const roll = Math.random();
			const k = rollKind(roll, animationWeights, { fixed: cfg.fixedEnabled });
			let kind;
			let next;
			if (k === "idle") {
				kind = "IDLE";
				next = pick(animations.idle, animRef.current);
				setAnim(next);
			} else if (k === "turn") {
				kind = "TURN";
				next = pick(animations.turn, animRef.current);
				setAnim(next);
			} else if (k === "move") {
				const moved = tryMove();
				if (moved === false) {
					const act = pickCategoryAction(animations.categories, animations.idle, facingRef.current, animRef.current);
					kind = act.id;
					next = act.name;
					setAnim(next);
				} else {
					kind = "MOVES";
					next = typeof moved === "string" ? moved : "移动进行中(不重播)";
				}
			} else {
				const act = pickCategoryAction(animations.categories, animations.idle, facingRef.current, animRef.current);
				kind = act.id;
				next = act.name;
				setAnim(next);
			}
			console.log("[dsh-pet] " + new Date().toTimeString().slice(0, 8) + " pet=" + cfg.id + " facing=" + facingRef.current + " roll=" + roll.toFixed(4) + " -> [" + kind + "] " + next);
			setOnce(true);
			setSeq((s) => s + 1);
		};
		const resumeWorkStatusAnim = () => {
			if (frozenRef.current) return false;
			const ws = workStatusRef.current;
			if (!ws || !ws.state || ws.state === "success" || ws.state === "error") return false;
			const pool = petAnims.events?.workStatus;
			if (!pool || pool.length === 0) return false;
			const idx = WORK_STATUS_INDEX[ws.state];
			const slot = pool[idx];
			if (slot === void 0) return false;
			const name = pickSlot(slot, animRef.current);
			console.log("[dsh-pet] " + new Date().toTimeString().slice(0, 8) + " pet=" + cfg.id + " 互动结束恢复状态动画: " + name);
			setOnce(Array.isArray(slot) && slot.length > 1);
			setAnim(name);
			return true;
		};
		const handleEnded = (e) => {
			const evEl = e && e.currentTarget;
			if (evEl && !evEl.classList.contains("is-front")) return;
			const donePlayback = playingPlaybackRef.current;
			if (donePlayback !== null) {
				playingPlaybackRef.current = null;
				reportPlayback(donePlayback, "ended");
			}
			const animations = petAnims;
			if (dragRef.current.active) return;
			if (frozenRef.current) return;
			const isEvent = isEventAnim(animations.events, animRef.current);
			const wsNow = workStatusRef.current;
			if (isEvent && wsNow && wsNow.state && wsNow.state !== "success" && wsNow.state !== "error") {
				const nextWork = nextWorkStatusAnim(animations.events?.workStatus ?? [], animRef.current);
				if (nextWork !== null) {
					console.log("[dsh-pet] " + new Date().toTimeString().slice(0, 8) + " pet=" + cfg.id + " workStatus 档内轮换: " + animRef.current + " -> " + nextWork);
					setOnce(true);
					setAnim(nextWork);
					setSeq((s) => s + 1);
					return;
				}
				if (poolIncludes(animations.events?.workStatus ?? [], animRef.current)) {
					console.log("[dsh-pet] " + new Date().toTimeString().slice(0, 8) + " pet=" + cfg.id + " workStatus 循环续播: " + animRef.current);
					setOnce(false);
					setSeq((s) => s + 1);
					return;
				}
			}
			if (isEvent) {
				console.log("[dsh-pet] " + new Date().toTimeString().slice(0, 8) + " pet=" + cfg.id + " 事件动画播完 ended anim=" + animRef.current + " ws=" + (workStatusRef.current && workStatusRef.current.state || "null"));
				if (resumeWorkStatusAnim()) return;
				if (animations.idle.length) setAnim(pick(animations.idle, animRef.current));
				setOnce(true);
				setSeq((s) => s + 1);
				return;
			}
			if (animations.turn.includes(animRef.current)) {
				const next = facing === "left" ? "right" : "left";
				setFacing(next);
				facingRef.current = next;
			}
			if (animations.drag.includes(animRef.current) || animations.clicks.includes(animRef.current)) {
				if (resumeWorkStatusAnim()) return;
				if (animations.idle.length) setAnim(pick(animations.idle, animRef.current));
				setOnce(true);
				setSeq((s) => s + 1);
				return;
			}
			pickNext();
		};
		const moveRef = useRef(null);
		const moveTokenRef = useRef(0);
		const pendingMoveRef = useRef(null);
		const customPosRef = useRef(customPos);
		customPosRef.current = customPos;
		const currentCenterX = () => {
			const cp = customPosRef.current;
			if (cp) return cp.rx * window.innerWidth;
			const rootEl = rootRef.current;
			if (rootEl) return rootEl.getBoundingClientRect().left + halfW;
			return window.innerWidth - 24 - halfW;
		};
		const currentCenterY = () => {
			const cp = customPosRef.current;
			if (cp) return cp.ry * window.innerHeight;
			const rootEl = rootRef.current;
			if (rootEl) return rootEl.getBoundingClientRect().top + halfH;
			return window.innerHeight - 20 - halfH;
		};
		const startMoveDrive = (el) => {
			const pm = pendingMoveRef.current;
			if (!pm || moveRef.current !== null) return;
			pendingMoveRef.current = null;
			const { startRatio, startYRatio, targetRatio, dir, totalRatio, leadSec, tailSec } = pm;
			const duration = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 10.09;
			const travelWindow = Math.max(.1, duration - leadSec - tailSec);
			const token = ++moveTokenRef.current;
			const step = () => {
				if (moveTokenRef.current !== token) return;
				const t = el.currentTime || 0;
				const rootEl = rootRef.current;
				if (rootEl) {
					const W = window.innerWidth;
					const H = window.innerHeight;
					let ratioX;
					if (t <= leadSec) ratioX = startRatio;
					else if (t >= duration - tailSec) ratioX = targetRatio;
					else ratioX = startRatio + dir * totalRatio * ((t - leadSec) / travelWindow);
					const px = ratioX * W;
					const py = startYRatio * H;
					rootEl.style.left = px - halfW + "px";
					rootEl.style.top = py - halfH + "px";
					rootEl.style.right = "auto";
					rootEl.style.bottom = "auto";
				}
				if (t < duration - tailSec) moveRef.current = requestAnimationFrame(step);
				else {
					moveRef.current = null;
					setCustomPos({
						rx: targetRatio,
						ry: startYRatio
					});
				}
			};
			moveRef.current = requestAnimationFrame(step);
		};
		/** 尝试发起一次移动：占用中返回 true（不重播），无法移动返回 false，成功返回动作名（供日志显示具体动作）。
		*  preferredName 传入时固定使用该动画（右键菜单点播移动动画），否则与随机链一致随机从 moves.actions 选。 */
		const tryMove = (preferredName) => {
			if (moveRef.current !== null || pendingMoveRef.current || throwRef.current !== null) return true;
			const moves = petAnims.moves;
			const actions = moves.actions;
			if (!actions.length) return false;
			const chosen = preferredName ? actions.find((a) => a.name === preferredName) ?? null : actions[Math.floor(Math.random() * actions.length)];
			if (!chosen) return false;
			const mp = Object.assign({}, moves.default, chosen.params || {});
			const dir = facingRef.current === "right" ? 1 : -1;
			const W = window.innerWidth;
			const distScale = size / PET_REF_WIDTH;
			const plan = planMove({
				cx: currentCenterX(),
				cy: currentCenterY(),
				W,
				H: window.innerHeight,
				dir,
				minDist: mp.minDist * distScale,
				maxDist: mp.maxDist * distScale,
				margin: mp.margin,
				halfW,
				sideAllow
			});
			if (!plan) return false;
			pendingMoveRef.current = {
				...plan,
				dir,
				leadSec: mp.leadSec,
				tailSec: mp.tailSec
			};
			setOnce(true);
			setAnim(chosen.name);
			return chosen.name;
		};
		const stopMove = () => {
			pendingMoveRef.current = null;
			moveTokenRef.current++;
			if (moveRef.current !== null) {
				cancelAnimationFrame(moveRef.current);
				moveRef.current = null;
			}
			stopPosFollow();
		};
		/** 停止弹簧跟随（不碰 dragState：指针捕获期间由 pointerdown/up 独立管理） */
		const stopDragFollow = () => {
			dragFollowTokenRef.current++;
			if (dragFollowRef.current !== null) {
				cancelAnimationFrame(dragFollowRef.current);
				dragFollowRef.current = null;
			}
			dragTargetRef.current = null;
			dragVelRef.current = {
				vx: 0,
				vy: 0
			};
		};
		/** 停止抛掷（宠物在空中被抓住/点菜单/回家时立即定格在当前落点）。
		*  同时清速度状态 throwStateRef——否则「抓住后温柔放下」会残留最后一次飞行速度，
		*  静止的宠物点一下就误判为飞行中。点击积分用的飞行动态由 pointerdown 提前记录。 */
		const stopThrow = () => {
			throwTokenRef.current++;
			if (throwRef.current !== null) {
				cancelAnimationFrame(throwRef.current);
				throwRef.current = null;
			}
			throwStateRef.current = null;
		};
		/** rAF 弹簧跟随：包围盒朝拖拽目标（指针-抓取偏移）过阻尼追赶，抹平高频抖动 */
		const startDragFollow = (rootEl) => {
			if (dragFollowRef.current !== null) return;
			const token = ++dragFollowTokenRef.current;
			let last = performance.now();
			const step = () => {
				if (dragFollowTokenRef.current !== token) return;
				const target = dragTargetRef.current;
				if (!target) {
					dragFollowRef.current = null;
					return;
				}
				const now = performance.now();
				const dt = Math.min((now - last) / 1e3, 1 / 30);
				last = now;
				const vel = dragVelRef.current;
				let x = boxPxRef.current?.x ?? 0;
				let y = boxPxRef.current?.y ?? 0;
				vel.vx = springStep(vel.vx, x, target.x, dt, cfg.physics.throwPower);
				vel.vy = springStep(vel.vy, y, target.y, dt, cfg.physics.throwPower);
				x += vel.vx * dt;
				y += vel.vy * dt;
				boxPxRef.current = {
					x,
					y
				};
				rootEl.style.left = x + "px";
				rootEl.style.top = y + "px";
				rootEl.style.right = "auto";
				rootEl.style.bottom = "auto";
				dragFollowRef.current = requestAnimationFrame(step);
			};
			dragFollowRef.current = requestAnimationFrame(step);
		};
		/** 抛掷驱动：重力 + 边缘反弹 + 落地摩擦，落定后提交 customPos（飞行中只改 DOM，避免逐帧 React 重渲染） */
		const startThrow = (px, py, vx, vy) => {
			stopDragFollow();
			stopMove();
			const bounds = throwBounds({
				W: window.innerWidth,
				H: window.innerHeight,
				size,
				sideAllow
			});
			const token = ++throwTokenRef.current;
			let state = {
				x: px,
				y: py,
				vx,
				vy
			};
			let last = performance.now();
			let prevGrounded = false;
			const rootEl = rootRef.current;
			const step = () => {
				if (throwTokenRef.current !== token) return;
				const now = performance.now();
				const dt = (now - last) / 1e3;
				last = now;
				const fallingVy = state.vy;
				const substeps = throwSubsteps(state.vx, state.vy, dt);
				let res = throwStep(state, dt / substeps, bounds, cfg.physics);
				for (let i = 1; i < substeps && !res.atRest; i++) res = throwStep(res, dt / substeps, bounds, cfg.physics);
				state = {
					x: res.x,
					y: res.y,
					vx: res.vx,
					vy: res.vy
				};
				throwStateRef.current = state;
				if (cfg.physics.petCollision) {
					const myBody = bodyPixelBox({
						x: state.x,
						y: state.y,
						size,
						bottomPad
					});
					for (const slotId of Object.keys(arena.current.slots)) {
						if (slotId === cfg.id) continue;
						const slot = arena.current.slots[slotId];
						const otherBox = slot.getBox();
						if (!otherBox) continue;
						const otherBody = bodyPixelBox({
							x: otherBox.x,
							y: otherBox.y,
							size: slot.size,
							bottomPad: slot.bottomPad
						});
						if (!rectsOverlap(myBody, otherBody)) continue;
						const vel = slot.getVel();
						const hit = collidePet({
							x: state.x,
							y: state.y,
							vx: state.vx,
							vy: state.vy,
							size
						}, {
							x: otherBox.x,
							y: otherBox.y,
							vx: vel.vx,
							vy: vel.vy,
							size: slot.size
						});
						if (hit) {
							state.vx = hit.fvx;
							state.vy = hit.fvy;
							throwStateRef.current = state;
							slot.onHit(hit.hvx, hit.hvy);
							break;
						}
					}
				}
				if (rootEl) {
					rootEl.style.left = res.x + "px";
					rootEl.style.top = res.y + "px";
					rootEl.style.right = "auto";
					rootEl.style.bottom = "auto";
				}
				boxPxRef.current = {
					x: res.x,
					y: res.y
				};
				customPosRef.current = {
					rx: (res.x + halfW) / window.innerWidth,
					ry: (res.y + halfH) / window.innerHeight
				};
				const grounded = res.y >= bounds.maxY - 1;
				if (res.bounced && grounded && !prevGrounded) {
					const frontEl = frontRef.current === 0 ? videoARef.current : videoBRef.current;
					if (frontEl) startSquash(frontEl, landingSquash(fallingVy));
				}
				prevGrounded = grounded;
				if (res.atRest) {
					throwRef.current = null;
					throwStateRef.current = null;
					setCustomPos(customPosRef.current);
					return;
				}
				throwRef.current = requestAnimationFrame(step);
			};
			throwRef.current = requestAnimationFrame(step);
		};
		/** 被撞回调（宠物间碰撞）：被其它飞行中宠物撞到 → 停当前动作，从落点以新初速抛出去（全复用现有物理） */
		const startThrowLatestRef = useRef(() => {});
		startThrowLatestRef.current = startThrow;
		/** 位置指令的跟随 rAF（spring 与 line 共用同一个句柄）。与拖拽跟手分开：拖拽没有终点
		*  （指针一直喂目标），这条有终点，收敛/到点后必须自己收掉，否则 rAF 永远转下去。 */
		const posFollowRef = useRef(null);
		const posFollowTokenRef = useRef(0);
		const stopPosFollow = () => {
			posFollowTokenRef.current++;
			if (posFollowRef.current !== null) {
				cancelAnimationFrame(posFollowRef.current);
				posFollowRef.current = null;
			}
		};
		/**
		* 执行一条位置指令：把宠物**中心**挪到归一化坐标 (rx, ry)。
		* `mode` 三选一——`instant` 一帧到位并提交 customPos；`spring` 走拖拽那套过阻尼弹簧；
		* `line` 在 `duration` 毫秒里**直线**走完（`duration <= 0` 等同 instant）。
		* 用户正按着宠物（`active` 含点击与拖拽）时**整拍丢弃**——手指底下的东西不该跑；
		* 这与动画链的守卫同一语义（见 handleEnded）。丢弃是静默的：接口早已回过 ok。
		*/
		const applyPositionCue = (rx, ry, mode, duration) => {
			if (dragRef.current.active) return;
			stopThrow();
			stopMove();
			const px = rx * window.innerWidth - halfW;
			const py = ry * window.innerHeight - halfH;
			const rootEl = rootRef.current;
			if (!rootEl || mode === "instant" || mode === "line" && duration <= 0) {
				boxPxRef.current = {
					x: px,
					y: py
				};
				setCustomPos({
					rx,
					ry
				});
				return;
			}
			const token = ++posFollowTokenRef.current;
			/** 落笔：写 ref + 四个 style（弹簧与直线两条路共用；原先是各写一遍） */
			const paint = (x, y) => {
				boxPxRef.current = {
					x,
					y
				};
				rootEl.style.left = x + "px";
				rootEl.style.top = y + "px";
				rootEl.style.right = "auto";
				rootEl.style.bottom = "auto";
			};
			if (mode === "line") {
				const from = boxPxRef.current ?? {
					x: px,
					y: py
				};
				const t0 = performance.now();
				const step$1 = () => {
					if (posFollowTokenRef.current !== token) return;
					const p = Math.min((performance.now() - t0) / duration, 1);
					if (p >= 1) {
						paint(px, py);
						posFollowRef.current = null;
						setCustomPos({
							rx,
							ry
						});
						return;
					}
					paint(from.x + (px - from.x) * p, from.y + (py - from.y) * p);
					posFollowRef.current = requestAnimationFrame(step$1);
				};
				posFollowRef.current = requestAnimationFrame(step$1);
				return;
			}
			let last = performance.now();
			const vel = {
				vx: 0,
				vy: 0
			};
			const step = () => {
				if (posFollowTokenRef.current !== token) return;
				const now = performance.now();
				const dt = Math.min((now - last) / 1e3, 1 / 30);
				last = now;
				let x = boxPxRef.current?.x ?? px;
				let y = boxPxRef.current?.y ?? py;
				vel.vx = springStep(vel.vx, x, px, dt, cfg.physics.throwPower);
				vel.vy = springStep(vel.vy, y, py, dt, cfg.physics.throwPower);
				x += vel.vx * dt;
				y += vel.vy * dt;
				paint(x, y);
				if (Math.abs(px - x) < .5 && Math.abs(py - y) < .5 && Math.abs(vel.vx) < 1 && Math.abs(vel.vy) < 1) {
					paint(px, py);
					posFollowRef.current = null;
					setCustomPos({
						rx,
						ry
					});
					return;
				}
				posFollowRef.current = requestAnimationFrame(step);
			};
			posFollowRef.current = requestAnimationFrame(step);
		};
		/**
		* 执行一条抛掷指令：角度（度，`0` = 正右，逆时针为正）+ 力度倍率 → 初速度，交给 startThrow。
		* 下游（重力 / 反弹 / 地面摩擦 / 落地 Q 弹 / 宠物间碰撞 / 落定提交位置）全是**既有行为**，
		* 本接口不引入任何新物理。不设死区：接口是明确命令，power 再小也照抛。
		*/
		const applyThrowCue = (angleDeg, power) => {
			if (dragRef.current.active) return;
			const { vx, vy } = throwVelocity(angleDeg, power);
			const box = boxPxRef.current ?? {
				x: currentCenterX() - halfW,
				y: currentCenterY() - halfH
			};
			startThrow(box.x, box.y, vx, vy);
		};
		const onPetHit = (vx, vy) => {
			stopMove();
			stopDragFollow();
			stopThrow();
			const bx = boxPxRef.current;
			let sx = 0;
			let sy = 0;
			if (bx) {
				sx = bx.x;
				sy = bx.y;
			} else {
				const r = rootRef.current?.getBoundingClientRect();
				if (r) {
					sx = r.left;
					sy = r.top;
				}
			}
			startThrowLatestRef.current(sx, sy, vx, vy);
		};
		useEffect(() => {
			const arenaSlots = arena.current.slots;
			arenaSlots[cfg.id] = {
				size,
				bottomPad,
				getBox: () => {
					if (boxPxRef.current) return boxPxRef.current;
					const r = rootRef.current?.getBoundingClientRect();
					return r ? {
						x: r.left,
						y: r.top
					} : null;
				},
				getVel: () => throwRef.current !== null && throwStateRef.current ? {
					vx: throwStateRef.current.vx,
					vy: throwStateRef.current.vy
				} : {
					vx: 0,
					vy: 0
				},
				onHit: onPetHit
			};
			return () => {
				delete arenaSlots[cfg.id];
			};
		}, [
			cfg.id,
			size,
			bottomPad,
			arena
		]);
		/** Q 弹挤压：前台视频垂直压扁（贴地锚定，transform-origin:bottom）再回弹；
		*  与桌面同构，曲线在 shared（squashScale）。depth = 下压幅度（点击固定 0.55；
		*  落地按冲击速度 landingSquash 动态取）。reduce-motion 时跳过。 */
		const startSquash = (el, depth = SQ_SQUASH) => {
			if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
			const token = ++squashTokenRef.current;
			if (squashRef.current !== null) cancelAnimationFrame(squashRef.current);
			const origin = el.style.transformOrigin;
			el.style.transformOrigin = "bottom";
			const t0 = performance.now();
			const step = () => {
				if (squashTokenRef.current !== token) return;
				const u = Math.min((performance.now() - t0) / SQ_DURATION_MS, 1);
				const scale = squashScale(u, depth);
				el.style.transform = (facingRef.current === "right" ? "scaleX(-1) " : "") + "scaleY(" + scale + ")";
				if (u < 1) squashRef.current = requestAnimationFrame(step);
				else {
					squashRef.current = null;
					el.style.transformOrigin = origin;
					el.style.transform = facingRef.current === "right" ? "scaleX(-1)" : "";
				}
			};
			squashRef.current = requestAnimationFrame(step);
		};
		const stopSquash = () => {
			squashTokenRef.current++;
			if (squashRef.current !== null) {
				cancelAnimationFrame(squashRef.current);
				squashRef.current = null;
			}
		};
		const facingRef = useRef(facing);
		facingRef.current = facing;
		/** 把提示框摆到光标右下（右边/下边装不下自动翻边并夹回视口内）。
		*  直接写 DOM style 而不走 React 状态：鼠标每动一下都更新状态会让整个 PetCard 重渲染，
		*  代价远大于这一次样式写入（root 的位置也是这么直接写的）。
		*  bounds 用视口——提示是 position:fixed，坐标就是 clientX/clientY 这一套。 */
		const placeTip = (clientX, clientY) => {
			const tipEl = tipRef.current;
			if (!tipEl) return;
			const viewport = document.documentElement;
			const p = tooltipPlacement({
				x: clientX,
				y: clientY
			}, {
				w: tipEl.offsetWidth,
				h: tipEl.offsetHeight
			}, {
				x: 0,
				y: 0,
				w: viewport.clientWidth,
				h: viewport.clientHeight
			}, size * TOOLTIP_GAP_RATIO);
			tipEl.style.left = p.x + "px";
			tipEl.style.top = p.y + "px";
		};
		/** 冻结 / 解冻的**实际动作**（只在真的翻转时做事：挂载那一次不动作，否则平白补播一段 idle） */
		const applyFreeze = (next) => {
			if (frozenRef.current === next) return;
			frozenRef.current = next;
			const el = frontRef.current === 0 ? videoARef.current : videoBRef.current;
			const stamp = "[dsh-pet] " + new Date().toTimeString().slice(0, 8) + " pet=" + cfg.id;
			if (next) {
				stopMove();
				el?.pause();
				const interrupted = playingPlaybackRef.current;
				if (interrupted !== null) {
					playingPlaybackRef.current = null;
					reportPlayback(interrupted, "cancelled", "frozen");
				}
				console.log(stamp + " 占用锁生效：冻结（随机链停 + 当前动画暂停）");
				return;
			}
			console.log(stamp + " 占用锁解除：恢复");
			if (resumeWorkStatusAnim()) return;
			if (petAnims.idle.length) {
				setAnim(pick(petAnims.idle, animRef.current));
				setOnce(true);
				setSeq((s) => s + 1);
			}
		};
		useEffect(() => {
			if (lockTimerRef.current !== null) {
				window.clearTimeout(lockTimerRef.current);
				lockTimerRef.current = null;
			}
			const expiresAt = lock?.locked === true ? lock.expiresAt : 0;
			applyFreeze(expiresAt > Date.now());
			if (expiresAt <= Date.now()) return;
			lockTimerRef.current = window.setTimeout(() => {
				lockTimerRef.current = null;
				applyFreeze(false);
			}, Math.max(0, expiresAt - Date.now()));
			return () => {
				if (lockTimerRef.current !== null) {
					window.clearTimeout(lockTimerRef.current);
					lockTimerRef.current = null;
				}
			};
		}, [lockTick, lock]);
		const handlePointerDown = (e) => {
			if (e.button !== 0) return;
			if (frozenRef.current) {
				if (lockTimerRef.current !== null) {
					window.clearTimeout(lockTimerRef.current);
					lockTimerRef.current = null;
				}
				applyFreeze(false);
				postAction("/dsh-pet-7340/lock/release?pet=" + encodeURIComponent(cfg.id), { force: true });
			}
			const grabState = throwStateRef.current;
			console.log("[dsh-pet] " + new Date().toTimeString().slice(0, 8) + " pet=" + cfg.id + " grab vx=" + (grabState ? Math.round(grabState.vx) : 0) + " vy=" + (grabState ? Math.round(grabState.vy) : 0) + " |v|=" + (grabState ? Math.round(Math.hypot(grabState.vx, grabState.vy)) : 0));
			pressScoreFiredRef.current = false;
			if (grabState) {
				const grabSpeed = Math.hypot(grabState.vx, grabState.vy);
				if (grabSpeed >= SCORE_MIN_SPEED) {
					const sc = clickScore(grabSpeed, size);
					pressScoreFiredRef.current = true;
					console.log("[dsh-pet] " + new Date().toTimeString().slice(0, 8) + " pet=" + cfg.id + " click-score speed=" + Math.round(grabSpeed) + " size=" + size + " -> +" + sc);
					spawnScoreBurst(e.clientX, e.clientY);
					mountScorePopup({
						x: e.clientX,
						y: e.clientY,
						score: sc,
						speed: grabSpeed,
						size
					});
				}
			}
			stopThrow();
			stopDragFollow();
			stopMove();
			dragTrailRef.current = [];
			e.currentTarget.classList.add("dragging");
			e.currentTarget.setPointerCapture(e.pointerId);
			setTipOn(false);
			const rootEl = rootRef.current;
			let offX = 0;
			let offY = 0;
			if (rootEl) {
				const rr = rootEl.getBoundingClientRect();
				offX = e.clientX - (rr.left + rr.width / 2);
				offY = e.clientY - (rr.top + rr.height / 2);
				boxPxRef.current = {
					x: rr.left,
					y: rr.top
				};
			}
			const pressNow = performance.now();
			const sling = pressNow - lastPressAtRef.current < SLINGSHOT_DOUBLE_MS;
			lastPressAtRef.current = sling ? 0 : pressNow;
			const anchor = boxPxRef.current;
			dragRef.current = {
				active: true,
				dragging: false,
				sx: e.clientX,
				sy: e.clientY,
				offX,
				offY,
				lpTimer: null,
				sling,
				anchorX: anchor ? anchor.x + halfW : e.clientX,
				anchorY: anchor ? anchor.y + halfH : e.clientY
			};
			if (e.pointerType !== "mouse" && e.pointerType !== "pen") {
				const lpEl = e.currentTarget;
				const lpId = e.pointerId;
				const lpX = e.clientX;
				const lpY = e.clientY;
				dragRef.current.lpTimer = setTimeout(() => {
					dragRef.current.lpTimer = null;
					const dl = dragRef.current;
					if (!dl.active || dl.dragging) return;
					dl.active = false;
					pressScoreFiredRef.current = true;
					if (lpEl.hasPointerCapture(lpId)) lpEl.releasePointerCapture(lpId);
					console.log("[dsh-pet] " + new Date().toTimeString().slice(0, 8) + " pet=" + cfg.id + " -> [TOUCH-MENU]");
					lpEl.dispatchEvent(new MouseEvent("contextmenu", {
						bubbles: true,
						cancelable: true,
						view: window,
						clientX: lpX,
						clientY: lpY,
						button: 2
					}));
				}, 500);
			}
		};
		const handlePointerMove = (e) => {
			if (tipOn) placeTip(e.clientX, e.clientY);
			const d = dragRef.current;
			if (!d.active) return;
			const dx = e.clientX - d.sx;
			const dy = e.clientY - d.sy;
			if (d.lpTimer && Math.hypot(dx, dy) > 8) {
				clearTimeout(d.lpTimer);
				d.lpTimer = null;
			}
			if (!d.dragging) {
				if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
				d.dragging = true;
				setDragging(true);
				setOnce(true);
				if (petAnims.drag.length) {
					const name = pick(petAnims.drag);
					console.log("[dsh-pet] " + new Date().toTimeString().slice(0, 8) + " pet=" + cfg.id + " -> [DRAG] " + name);
					setAnim(name);
				}
			}
			const now = performance.now();
			dragTrailRef.current = trimTrail([...dragTrailRef.current, {
				t: now,
				x: e.clientX,
				y: e.clientY
			}], now);
			dragTargetRef.current = {
				x: e.clientX - d.offX - halfW,
				y: e.clientY - d.offY - halfH
			};
			const rootEl = rootRef.current;
			if (rootEl) startDragFollow(rootEl);
			const stageEl = stageRef.current;
			if (stageEl) stageEl.style.transform = "none";
		};
		const handlePointerUp = (e) => {
			const d = dragRef.current;
			if (d.lpTimer) {
				clearTimeout(d.lpTimer);
				d.lpTimer = null;
			}
			const wasDragging = d.dragging;
			d.active = false;
			d.dragging = false;
			e.currentTarget.classList.remove("dragging");
			stopDragFollow();
			if (wasDragging) {
				justDraggedRef.current = true;
				setTimeout(() => {
					justDraggedRef.current = false;
				}, 100);
				setDragging(false);
				const stageEl = stageRef.current;
				if (stageEl) stageEl.style.transform = "translateY(" + bottomPad + "px)";
				if (!resumeWorkStatusAnim()) {
					if (petAnims.idle.length) setAnim(pick(petAnims.idle, animRef.current));
					setOnce(true);
				}
				const bx = boxPxRef.current;
				const px = bx ? bx.x : e.clientX - d.offX - halfW;
				const py = bx ? bx.y : e.clientY - d.offY - halfH;
				if (d.sling) {
					const pullX = px + halfW - d.anchorX;
					const pullY = py + halfH - d.anchorY;
					const dist = Math.hypot(pullX, pullY);
					const power = slingshotPower(dist, size);
					const v = slingshotVelocity(pullAngle(pullX, pullY), power, cfg.physics.throwPower);
					dragTrailRef.current = [];
					console.log("[dsh-pet] " + new Date().toTimeString().slice(0, 8) + " pet=" + cfg.id + " sling dist=" + Math.round(dist) + " power=" + power.toFixed(2) + " vx=" + Math.round(v.vx) + " vy=" + Math.round(v.vy));
					startThrow(px, py, v.vx, v.vy);
				} else {
					const vel = estimateReleaseVelocity(dragTrailRef.current, performance.now(), cfg.physics);
					dragTrailRef.current = [];
					if (vel) {
						console.log("[dsh-pet] " + new Date().toTimeString().slice(0, 8) + " pet=" + cfg.id + " release vx=" + Math.round(vel.vx) + " vy=" + Math.round(vel.vy) + " |v|=" + Math.round(Math.hypot(vel.vx, vel.vy)));
						startThrow(px, py, vel.vx, vel.vy);
					} else setCustomPos({
						rx: (px + halfW) / window.innerWidth,
						ry: (py + halfH) / window.innerHeight
					});
				}
			}
			const hitRect = e.currentTarget.getBoundingClientRect();
			if (e.clientX >= hitRect.left && e.clientX <= hitRect.right && e.clientY >= hitRect.top && e.clientY <= hitRect.bottom) {
				placeTip(e.clientX, e.clientY);
				setTipOn(true);
			}
		};
		const handleClick = () => {
			const d = dragRef.current;
			if (d.active || d.dragging || justDraggedRef.current) return;
			if (pressScoreFiredRef.current) {
				pressScoreFiredRef.current = false;
				stopThrow();
				stopMove();
				return;
			}
			stopThrow();
			stopMove();
			setOnce(true);
			if (!petAnims.clicks.length) return;
			const name = pick(petAnims.clicks);
			console.log("[dsh-pet] " + new Date().toTimeString().slice(0, 8) + " pet=" + cfg.id + " -> [CLICK] " + name);
			pendingSquashRef.current = true;
			setSeq((s) => s + 1);
			setAnim(name);
		};
		/** `keepFacing` = 调用方已**显式指定**朝向（POST /anim 的 facing）：跳过下面"文字类动画
		*  点播前强制朝左"那条镜像修正——显式值优先。右键菜单点播不传（保持原语义）。 */
		const handleMenuAction = (leaf$1, playbackId, keepFacing = false) => {
			if (leaf$1.action === "third-party") {
				const owner = leaf$1.owner ?? "";
				if (owner !== "") postAction("/dsh-pet-7340/menu/click", {
					owner,
					label: leaf$1.label,
					pet: cfg.id
				}).catch((e) => console.warn("[dsh-pet] 第三方菜单点击上报失败", e));
				return;
			}
			if (leaf$1.action === "show-balance") {
				console.info("[dsh-pet] 菜单查看余额 pet=" + cfg.id);
				postAction("/dsh-pet-7340/balance").then((ok) => {
					if (!ok) console.warn("[dsh-pet] 余额刷新动作未成功 pet=" + cfg.id);
				}).catch((e) => console.warn("[dsh-pet] 余额刷新异常", e));
				return;
			}
			if (leaf$1.action === "whisper") {
				console.info("[dsh-pet] 菜单触发碎碎念 pet=" + cfg.id);
				postAction("/dsh-pet-7340/whisper?pet=" + encodeURIComponent(cfg.id) + "&surface=web").then((ok) => {
					if (!ok) console.warn("[dsh-pet] 碎碎念手动触发失败 pet=" + cfg.id);
				}).catch((e) => console.warn("[dsh-pet] 碎碎念手动触发异常", e));
				return;
			}
			if (leaf$1.action === "chat") {
				if (chatRef.current) chatRef.current.close();
				const hitRect = stageRef.current?.querySelector(".dsh-pet-hit")?.getBoundingClientRect();
				chatRef.current = mountChatDialog({
					petId: cfg.id,
					baseUrl: "/dsh-pet-7340/chat",
					surface: "web",
					x: hitRect ? hitRect.right + 6 : window.innerWidth - 256,
					y: hitRect ? hitRect.top + 6 : 8,
					onSent: () => {
						console.info("[dsh-pet] 对话已发送 pet=" + cfg.id);
					},
					onClose: () => {
						chatRef.current = null;
					}
				});
				return;
			}
			if (leaf$1.action === "set-display") {
				const display = leaf$1.display;
				if (!display) return;
				console.info("[dsh-pet] 菜单切换显示位置 pet=" + cfg.id + " display=" + display);
				fetch("/dsh-pet-7340/pet-display", {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({
						id: cfg.id,
						display
					})
				}).then(async (r) => {
					if (!r.ok) throw new Error("pet-display HTTP " + r.status);
					const body = await r.json();
					if (body.ok === false) throw new Error("pet-display 被拒：" + String(body.reason ?? ""));
					petBridge.reload(body);
				}).catch((e) => console.warn("[dsh-pet] 显示位置切换失败", e));
				return;
			}
			if (leaf$1.action === "home") {
				stopThrow();
				stopMove();
				setCustomPos(null);
				return;
			}
			if (!leaf$1.anim) return;
			const cuePlaybackId = playbackId ?? null;
			if (!keepFacing && isNoMirrorAnimation(petAnims.categories, leaf$1.anim) && facingRef.current === "right") setFacing("left");
			if (petAnims.moves.actions.some((a) => a.name === leaf$1.anim)) {
				if (tryMove(leaf$1.anim) === false) {
					stopMove();
					setOnce(true);
					setAnim(leaf$1.anim);
					setCuePlayback(cuePlaybackId);
				} else if (cuePlaybackId !== null) reportPlayback(cuePlaybackId, "failed", "busy");
				return;
			}
			stopMove();
			setOnce(true);
			setAnim(leaf$1.anim);
			setCuePlayback(cuePlaybackId);
		};
		const handleContextMenu = (e) => {
			const more = buildMoreBranch(menuItemsRef.current);
			const tools = [
				{
					label: "查看余额",
					action: "show-balance"
				},
				{
					label: "碎碎念",
					action: "whisper"
				},
				{
					label: "对话",
					action: "chat"
				},
				{
					label: "回到初始位置",
					action: "home"
				},
				displayMenuBranch()
			];
			const tree = [
				...tools,
				...buildMenuTree(petAnims),
				...more ? [more] : []
			];
			if (!tree.length) return;
			e.preventDefault();
			e.stopPropagation();
			const d = dragRef.current;
			if (d.active || d.dragging || justDraggedRef.current) return;
			stopThrow();
			stopMove();
			if (menuRef.current) menuRef.current.close();
			menuRef.current = mountContextMenu({
				tree,
				x: e.clientX,
				y: e.clientY,
				onAction: handleMenuAction,
				onClose: () => {
					if (menuRef.current) menuRef.current = null;
				}
			});
		};
		const sideAllow = HIT_BOX.x0 / 640 * size;
		const stageStyle = dragging ? { transform: "none" } : { transform: "translateY(" + bottomPad + "px)" };
		const rootStyle = customPos ? (() => {
			const rx = customPos.rx;
			const ry = customPos.ry;
			return {
				left: rx * window.innerWidth - halfW + "px",
				top: ry * window.innerHeight - halfH + "px",
				right: "auto",
				bottom: "auto"
			};
		})() : {};
		/** 点余额气泡：切换展开/收起，并把 10s 计时器重置一次
		*  （不重置的话，第 8 秒才点开就只剩 2 秒，"看完整信息"这个目的就落空了） */
		const toggleBalanceDetail = () => {
			setBalanceExpanded((v) => !v);
			if (bubbleTimerRef.current !== null) window.clearTimeout(bubbleTimerRef.current);
			bubbleTimerRef.current = window.setTimeout(() => setBubbleOn(false), BUBBLE_DURATION_MS);
		};
		const workTerminal = workStatus?.state === "success" || workStatus?.state === "error";
		const bubbleNode = (() => {
			if (workTerminal && workBubbleOn && workText && cfg.workStatusEnabled) return h(WhisperBubble, {
				text: workText,
				on: workBubbleOn
			});
			if (whisperBubbleOn && whisperText) return h(WhisperBubble, {
				text: whisperText,
				image: whisperImage,
				url: whisperUrl,
				assetRoot: cfg.assetRoot,
				on: whisperBubbleOn
			});
			if (bubbleOn && balance && (cfg.balanceEnabled || balanceManual)) return h(BalanceBubble, {
				state: balance,
				on: bubbleOn,
				expanded: balanceExpanded,
				onToggle: toggleBalanceDetail
			});
			if (workBubbleOn && workText && cfg.workStatusEnabled) return h(WhisperBubble, {
				text: workText,
				on: workBubbleOn
			});
			return null;
		})();
		const commonVideoProps = {
			muted: true,
			playsInline: true,
			autoPlay: true
		};
		const hitProps = {
			className: "dsh-pet-hit",
			style: {
				left: HIT_BOX.x0 / 640 * 100 + "%",
				top: HIT_BOX.y0 / 360 * 100 + "%",
				width: (HIT_BOX.x1 - HIT_BOX.x0) / 640 * 100 + "%",
				height: (HIT_BOX.y1 - HIT_BOX.y0) / 360 * 100 + "%"
			},
			onClick: handleClick,
			onPointerDown: handlePointerDown,
			onPointerMove: handlePointerMove,
			onPointerUp: handlePointerUp,
			onPointerCancel: handlePointerUp,
			onPointerEnter: (e) => {
				placeTip(e.clientX, e.clientY);
				setTipOn(true);
			},
			onPointerLeave: () => setTipOn(false),
			onContextMenu: handleContextMenu,
			"aria-label": cfg.name
		};
		return h("div", {
			ref: rootRef,
			className: "dsh-pet-root",
			"data-corner": corner,
			"data-facing": facing,
			style: Object.assign({
				"--dsh-pet-size": size + "px",
				"--dsh-pet-mx": margin.x + "px",
				"--dsh-pet-my": margin.y + "px",
				"--dsh-pet-font-bubble": fontPx.bubble + "px",
				"--dsh-pet-font-tip": fontPx.tip + "px"
			}, rootStyle),
			children: [
				bubbleNode,
				h("div", {
					ref: stageRef,
					className: "dsh-pet-stage",
					style: stageStyle,
					children: [
						h("video", Object.assign({}, commonVideoProps, {
							ref: videoARef,
							className: "dsh-pet-video is-front"
						})),
						h("video", Object.assign({}, commonVideoProps, {
							ref: videoBRef,
							className: "dsh-pet-video"
						})),
						h("div", hitProps)
					]
				}),
				h("div", {
					ref: tipRef,
					className: TOOLTIP_CLASS + (tipOn ? " is-on" : ""),
					"aria-hidden": "true",
					children: cfg.name
				})
			]
		});
	}
	/** 多开容器：一次拉取成品配置 → 拍平 → 渲染多个 PetCard */
	function PetMulti() {
		const [pets, setPets] = useState([]);
		const [ready, setReady] = useState(false);
		const arenaRef = useRef({ slots: {} });
		const [balance, setBalance] = useState(null);
		const [balanceTick, setBalanceTick] = useState(0);
		const [balanceNoticeTick, setBalanceNoticeTick] = useState(0);
		const [balanceManual, setBalanceManual] = useState(false);
		const noticeKeyRef = useRef(null);
		const applyBalanceRef = useRef(() => {});
		applyBalanceRef.current = (state, explicit) => {
			setBalance(state);
			setBalanceManual(explicit);
			if (state.ok) {
				setBalanceTick((t) => t + 1);
				return;
			}
			const { show, key } = decideBalanceNotice(state, noticeKeyRef.current, explicit);
			noticeKeyRef.current = key;
			if (show) setBalanceNoticeTick((t) => t + 1);
			if (state.reason !== "unsupported") console.error("[dsh-pet] 余额查询失败 reason=" + state.reason + (state.message ? " " + state.message : ""));
		};
		const [workStatus, setWorkStatus] = useState(null);
		const [workStatusTick, setWorkStatusTick] = useState(0);
		useEffect(() => {
			const family = pets[0]?.font?.family;
			if (family === void 0) return;
			document.documentElement.style.setProperty("--dsh-pet-font-family", fontStackOf(family));
		}, [pets]);
		useEffect(() => {
			let alive = true;
			/** 唯一填充点：host 成品聚合 → 渲染列表。初始加载与设置页保存/同步后重载都走这里——
			*  条目级字段（动画池/权重/刷新周期/物理参数/工作状态文案）只由 flattenConfigPets 吹入，
			*  容器不再自己拼任何字段（曾经的第二份补吹实现漏过 physics，导致新增/同步后拖不动）。 */
			const applyMerged = (merged) => {
				const main = merged?.main;
				if (typeof main !== "object" || main === null) throw new Error("配置响应不是成品聚合（host 版本不匹配？）");
				const flattened = flattenConfigPets(merged);
				petBridge.current = flattened;
				petBridge.template = Array.isArray(main.pets) ? main.pets[0] ?? void 0 : void 0;
				setPets(flattened);
			};
			/** 拉成品聚合：host readAllConfig 的输出（字段填满、绝对正确），客户端零校验零兜底 */
			const loadMerged = async () => {
				const r = await fetch("/dsh-pet-7340/config", { cache: "no-store" });
				if (!r.ok) throw new Error("config HTTP " + r.status);
				return await r.json();
			};
			(async () => {
				try {
					const merged = await loadMerged();
					if (!alive) return;
					applyMerged(merged);
					setReady(true);
				} catch (e) {
					console.error("[dsh-pet] 配置加载失败", e);
				}
			})();
			petBridge.reload = (merged) => {
				(async () => {
					try {
						const next = merged ?? await loadMerged();
						if (!alive) return;
						applyMerged(next);
					} catch (e) {
						console.error("[dsh-pet] 配置重载失败，保留当前渲染列表", e);
					}
				})();
			};
			return () => {
				alive = false;
				petBridge.reload = () => {};
			};
		}, []);
		const visiblePets = pets.filter((p) => isWebVisible(p.display));
		const [sayTick, setSayTick] = useState(0);
		const sayRef = useRef({});
		const [animCueTick, setAnimCueTick] = useState(0);
		const animCueRef = useRef({});
		const [posCueTick, setPosCueTick] = useState(0);
		const posCueRef = useRef({});
		const [throwCueTick, setThrowCueTick] = useState(0);
		const throwCueRef = useRef({});
		const [lockTick, setLockTick] = useState(0);
		const lockRef = useRef({});
		const menuItemsRef = useRef([]);
		useEffect(() => {
			if (!ready) return;
			let alive = true;
			let baseline = null;
			let since;
			let longPoll = true;
			/** 应用一份 S：首拉只记基线，之后按 counter 变化逐个分发 */
			const applyState = (s) => {
				if (baseline === null) {
					baseline = flattenCounters(s);
					menuItemsRef.current = readMenuItems(s.sections.menu?.data);
					return;
				}
				for (const { path, leaf: leaf$1 } of takeChanged(s, baseline)) {
					if (leaf$1.data === null) continue;
					if (path === "sections.config") petBridge.reload();
					else if (path === "sections.balance") {
						const hit = readBalance(leaf$1);
						if (hit) applyBalanceRef.current(hit.state, hit.manual);
					} else if (path === "sections.workStatus") {
						const snap = readWorkStatus(leaf$1);
						if (snap) {
							setWorkStatus(snap);
							setWorkStatusTick((t) => t + 1);
						}
					} else if (path === "sections.notify") notifyFromFrame(leaf$1.data);
					else if (path === "sections.menu") menuItemsRef.current = readMenuItems(leaf$1.data);
					else if (path.startsWith("pets.") && path.endsWith(".say")) {
						const petId = path.slice(5, -4);
						const said = readSay(leaf$1);
						if (said) {
							sayRef.current[petId] = {
								...said,
								seq: (sayRef.current[petId]?.seq ?? 0) + 1
							};
							setSayTick((t) => t + 1);
							sidebarChatRefreshEvents.publish(petId);
						}
					} else if (path.startsWith("pets.") && path.endsWith(".anim")) {
						const petId = path.slice(5, -5);
						const hit = readAnim(leaf$1);
						if (hit) {
							animCueRef.current[petId] = {
								name: hit.name,
								url: hit.url,
								playbackId: hit.playbackId,
								facing: hit.facing,
								seq: (animCueRef.current[petId]?.seq ?? 0) + 1
							};
							setAnimCueTick((t) => t + 1);
						}
					} else if (path.startsWith("pets.") && path.endsWith(".position")) {
						const petId = path.slice(5, -9);
						const hit = readPosition(leaf$1);
						if (hit) {
							posCueRef.current[petId] = {
								...hit,
								seq: (posCueRef.current[petId]?.seq ?? 0) + 1
							};
							setPosCueTick((t) => t + 1);
						}
					} else if (path.startsWith("pets.") && path.endsWith(".throw")) {
						const petId = path.slice(5, -6);
						const hit = readThrow(leaf$1);
						if (hit) {
							throwCueRef.current[petId] = {
								...hit,
								seq: (throwCueRef.current[petId]?.seq ?? 0) + 1
							};
							setThrowCueTick((t) => t + 1);
						}
					} else if (path.startsWith("pets.") && path.endsWith(".lock")) {
						const petId = path.slice(5, -5);
						const hit = readLock(leaf$1);
						if (hit) {
							lockRef.current[petId] = hit;
							setLockTick((t) => t + 1);
						}
					}
				}
			};
			const loop = async () => {
				while (alive) {
					let s = null;
					try {
						s = await fetchState(void 0, longPoll && since !== void 0 ? {
							since,
							timeoutMs: STATE_WAIT_MS
						} : void 0);
					} catch {}
					if (!alive) return;
					if (s) {
						longPoll = typeof s.counter === "number";
						if (longPoll) since = s.counter;
						applyState(s);
					}
					if (!s || !longPoll) await new Promise((r) => setTimeout(r, STATE_FALLBACK_MS));
				}
			};
			loop();
			return () => {
				alive = false;
			};
		}, [ready]);
		return ready ? visiblePets.map((p) => h(PetCard, {
			key: p.id,
			cfg: p,
			balance,
			balanceTick,
			balanceNoticeTick,
			balanceManual,
			workStatus,
			workStatusTick,
			say: sayRef.current[p.id],
			sayTick,
			animCue: animCueRef.current[p.id],
			animCueTick,
			posCue: posCueRef.current[p.id],
			posCueTick,
			throwCue: throwCueRef.current[p.id],
			throwCueTick,
			lock: lockRef.current[p.id],
			lockTick,
			menuItemsRef,
			arena: arenaRef
		})) : null;
	}
	return PetMulti;
}

//#endregion
//#region src/client/command-faces.ts
function installCommandFaces(commandUi, faces) {
	const original = commandUi.candidates;
	if (typeof original !== "function") {
		console.warn("[dsh-pet] 命令图标不可用：commandUi.candidates 缺失（命令本身仍可用，只是没有图标）");
		return () => {};
	}
	const patched = async (session, req) => {
		const rows = await original.call(commandUi, session, req);
		try {
			if (!Array.isArray(rows)) return rows;
			return rows.map((raw) => {
				if (raw === null || typeof raw !== "object") return raw;
				const row = raw;
				const face = faces.get(typeof row.name === "string" ? row.name : "");
				if (face === void 0 || row.icon !== void 0) return row;
				return {
					...row,
					label: face.label(),
					icon: face.icon
				};
			});
		} catch (error) {
			console.warn("[dsh-pet] 命令图标补丁异常，本次退回原始菜单行：" + (error instanceof Error ? error.message : String(error)));
			return rows;
		}
	};
	commandUi.candidates = patched;
	return () => {
		if (commandUi.candidates === patched) commandUi.candidates = original;
	};
}

//#endregion
//#region src/client/nav-icon.ts
/**
* 设置面板导航图标补丁 —— 把「桌宠配置」那一行的兜底齿轮换成指定图标。
*
* ## 为什么需要它
*
* DSH 设置面板的导航图标是**按分区 id 硬编码的白名单 + 兜底齿轮**，没有任何给第三方
* 分区配图标的入口：
*
*   · `dsh-client-ui-settings-general/lib/client.js` 的 `navIcon(id)`（:243-269）只认
*     account / models / agent-presets / plugins / archived-sessions 五个 id，其余
*     一律 `IconSettingsOutlineMedium` —— 源码注释原文就是 "unknown ids fall back
*     to the settings gear"；
*   · 导航行数据是 `ctx.slots.entries("settings.section")` 投影出来的
*     `{ id, order, label }`（同文件 :1023-1028），**没有图标位**；
*   · slot 契约里也没有：ui-slots 的 `KindOptions`（list 分支，:564-569）与
*     `StoredEntry.options`（:621-627）都只有 id / order / label / priority，
*     `settings.section` 的 owner props 只有 `{ close }`。
*
* `navIcon` 是 settings-general 模块内部的私有函数，外部拿不到引用，所以只能在
* **DOM 层**做：盯住设置面板（shell 用 `createPortal(..., document.body)` 直接挂在
* body 上）→ 按行标题认出我们那一行 → 打标记 → 用 CSS 盖住齿轮、画上我们的字形。
*
* ## 为什么是「打标记 + CSS」而不是「换掉那个 svg」
*
* 那个 `<svg>` 是 shell 的 React 节点。`replaceWith` 成自己的节点后，React 手里仍
* 攥着已脱离文档的旧 svg，那一行卸载时 React 会对它 `removeChild` →
* `NotFoundError` 直接崩。本模块**不动 DOM 结构**：只加一个 React 从不 diff 的
* `data-*` 属性，字形交给 `::before` + `mask` 画，React 全程无感。
*
* ## 认行只能靠标题文本
*
* 行里只有 id / order / label 三个字段，而投影到 DOM 的只有 label —— `<button>` 上
* 只有 class / aria-current / data-modal-autofocus，既没有 id 也没有 order。所以按标题
* 文本认。不能用 `:nth-child`：`account` 行是**条件出现**的（凭据存储后才注册），
* 位置会漂。
*
* ## 降级策略（保证绝不会把设置面板弄坏）
*
* 1. 环境缺 document / MutationObserver → 完全不装，只告警；
* 2. 图标渲不成 SVG（react-dom 不可用等）→ 完全不装，只告警（齿轮照旧）；
* 3. 认不出那一行 → 什么都不做（齿轮照旧），不报错；
* 4. 面板反复开关 → 观察者重新打标记，幂等。
*
* 将来 DSH 给 `settings.section` 加上 icon 选项后，删掉本模块与调用点即可。
*/
/** 注入的样式表去重标记（与宠物页面 / 设置页同一套 `data-plugin-css` 约定）。 */
const STYLE_TAG = "dsh-pet/nav-icon.css";
/** 打在目标行 `<button>` 上的标记属性：React 从不 diff 它，重渲染 / 切语言都不会掉。 */
const MARK = "data-dsh-pet-nav";
/** 设置面板根节点：shell 用 `createPortal(..., document.body)`（settings-general lib/client.js:341）。 */
const PANEL_SELECTOR = "[data-shortcut-modal=\"settings\"]";
/**
* 面板内部的类名来自 CSS Modules，**哈希前缀会随 DSH 构建变**（当前是 `VOzbGW_navList`），
* 但 `navList` / `navCell` / `navLabel` / `navIcon` 这些名字是源码里写死的
* （`"navIcon": "VOzbGW_navIcon"`），所以只匹配名字部分，不硬编码全名。
*/
const LIST_SELECTOR = "[class*=\"navList\"]";
const CELL_SELECTOR = "[class*=\"navCell\"]";
const LABEL_SELECTOR = "[class*=\"navLabel\"]";
function svgMaskUri(svg) {
	const source = svg.trim();
	if (source === "") return "";
	const namespaced = /<svg[^>]*\sxmlns=/i.test(source) ? source : source.replace(/<svg\b/i, "<svg xmlns=\"http://www.w3.org/2000/svg\"");
	return "url(\"data:image/svg+xml," + encodeURIComponent(namespaced.split("currentColor").join("#000")) + "\")";
}
/** 换字形用的 CSS：盖住齿轮，用 `::before` + mask 画上我们的图标。 */
function cssFor(glyph) {
	return [
		"/* 「桌宠配置」行的导航图标：见 dsh-pet/src/client/nav-icon.ts 的模块注释 */",
		"[" + MARK + "] [class*=\"navIcon\"]{display:none}",
		"[" + MARK + "]::before{content:\"\";flex:none;width:16px;height:16px;background-color:currentColor;-webkit-mask:" + glyph + " center/16px 16px no-repeat;mask:" + glyph + " center/16px 16px no-repeat}"
	].join("\n");
}
/** 注入样式表（只注入一次）。 */
function injectCss(doc, glyph) {
	if (doc.querySelector("style[data-plugin-css=\"" + STYLE_TAG + "\"]") !== null) return;
	const tag = doc.createElement("style");
	tag.dataset.plugin = "dsh-pet";
	tag.dataset.pluginCss = STYLE_TAG;
	tag.textContent = cssFor(glyph);
	doc.head.appendChild(tag);
}
/** 异常 → 单行文案（告警用）。 */
function describe(error) {
	return error instanceof Error ? error.message : String(error);
}
function installSectionNavIcon(target) {
	const doc = typeof document === "undefined" ? void 0 : document;
	const Observer = typeof MutationObserver === "undefined" ? void 0 : MutationObserver;
	if (doc === void 0 || Observer === void 0 || doc.body === null) {
		console.warn("[dsh-pet] 设置页导航图标不可用：缺少 document / body / MutationObserver（齿轮照旧）");
		return () => {};
	}
	let glyph;
	try {
		glyph = svgMaskUri(target.renderSvg());
	} catch (error) {
		console.warn("[dsh-pet] 设置页导航图标不可用：图标渲染失败（齿轮照旧）：" + describe(error));
		return () => {};
	}
	if (glyph === "") {
		console.warn("[dsh-pet] 设置页导航图标不可用：图标渲成了空 SVG（齿轮照旧）");
		return () => {};
	}
	injectCss(doc, glyph);
	let warned = false;
	/** 给面板里标题匹配的那一行打标记（幂等；已打过的不再读标题）。 */
	const markPanel = (panel) => {
		try {
			const wanted = target.label();
			if (wanted === "") return;
			const list = panel.querySelector(LIST_SELECTOR);
			if (list === null) return;
			for (const cell of list.querySelectorAll(CELL_SELECTOR)) {
				if (cell.getAttribute(MARK) !== null) continue;
				if (cell.querySelector(LABEL_SELECTOR)?.textContent === wanted) cell.setAttribute(MARK, "");
			}
		} catch (error) {
			if (!warned) {
				warned = true;
				console.warn("[dsh-pet] 设置页导航图标补丁异常，本次跳过（齿轮照旧）：" + describe(error));
			}
		}
	};
	let watched;
	let panelObserver;
	const sync = () => {
		const panel = doc.querySelector(PANEL_SELECTOR);
		if (panel === null) {
			panelObserver?.disconnect();
			panelObserver = void 0;
			watched = void 0;
			return;
		}
		markPanel(panel);
		if (panel === watched) return;
		panelObserver?.disconnect();
		watched = panel;
		panelObserver = new Observer(() => {
			markPanel(panel);
		});
		panelObserver.observe(panel, {
			childList: true,
			subtree: true
		});
	};
	sync();
	const bodyObserver = new Observer(sync);
	bodyObserver.observe(doc.body, { childList: true });
	return () => {
		bodyObserver.disconnect();
		panelObserver?.disconnect();
	};
}

//#endregion
//#region sidebar-chat-core
/**
 * Rightbar pet chat core: route builders, the memory snapshot reader and the
 * timeline helpers used by the merged memory panel.
 */
const SIDEBAR_CHAT_ROUTE = "/dsh-pet-7340/chat";
const SIDEBAR_MEMORY_ROUTE = "/dsh-pet-memory";
const SIDEBAR_CHAT_TAB_ID = "dsh-xilian-core/pet-chat";
const SIDEBAR_CHAT_TAB_KIND = "xilian-pet-chat";
const SIDEBAR_CHAT_VISIBLE_INITIAL = 10;
const SIDEBAR_CHAT_VISIBLE_STEP = 20;
function sidebarChatSendUrl(petId) {
	return SIDEBAR_CHAT_ROUTE + "?pet=" + encodeURIComponent(String(petId ?? "")) + "&surface=any";
}
const CHAT_IMAGE_MEDIA_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const CHAT_IMAGE_ACCEPT = CHAT_IMAGE_MEDIA_TYPES.join(",");
const CHAT_IMAGE_MAX_BYTES = 12 * 1024 * 1024;
const CHAT_IMAGE_MAX_COUNT = 4;
const CHAT_IMAGE_MEDIA_BY_EXT = {
	png: "image/png",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	webp: "image/webp",
	gif: "image/gif"
};
const SIDEBAR_CHAT_IMAGE_ROUTE = "/dsh-pet-7340/chat-image";
const CHAT_SCREENSHOT_URL = "/dsh-pet-7340/screen-shot";
function chatImageMediaType(file) {
	const declared = String(file?.type || "").toLowerCase();
	if (CHAT_IMAGE_MEDIA_TYPES.includes(declared)) return declared;
	const name = String(file?.name || "");
	const dot = name.lastIndexOf(".");
	return dot < 0 ? undefined : CHAT_IMAGE_MEDIA_BY_EXT[name.slice(dot + 1).toLowerCase()];
}
function chatImageFilesFromFileList(list) {
	const out = [];
	for (const file of Array.from(list || [])) {
		if (file && chatImageMediaType(file)) out.push(file);
	}
	return out;
}
function chatImageFilesFromClipboard(data) {
	if (!data) return [];
	const out = [];
	const push = (file) => {
		if (file && chatImageMediaType(file)) out.push(file);
	};
	if (data.files) for (const file of Array.from(data.files)) push(file);
	if (out.length === 0 && data.items) {
		for (const item of Array.from(data.items)) {
			if (!item || item.kind !== "file" || typeof item.getAsFile !== "function") continue;
			push(item.getAsFile());
		}
	}
	return out;
}
function readChatImageFile(file) {
	return new Promise((resolve, reject) => {
		const mime = chatImageMediaType(file);
		if (!file || mime === undefined) {
			const error = new Error("只支持 PNG / JPEG / WebP / GIF 图片");
			error.code = "type";
			reject(error);
			return;
		}
		if (Number(file.size) > CHAT_IMAGE_MAX_BYTES) {
			const error = new Error("图片超过 12MB");
			error.code = "size";
			reject(error);
			return;
		}
		const reader = new FileReader();
		reader.onload = () => {
			const dataUrl = String(reader.result || "");
			resolve({
				name: file.name || "image",
				mime,
				data: dataUrl.replace(/^data:[^;]+;base64,/, ""),
				dataUrl
			});
		};
		reader.onerror = () => {
			const error = new Error("读取图片失败");
			error.code = "read";
			reject(error);
		};
		reader.readAsDataURL(file);
	});
}
function sidebarChatImageUrl(file) {
	return SIDEBAR_CHAT_IMAGE_ROUTE + "?file=" + encodeURIComponent(String(file ?? ""));
}
function sidebarChatImagesOf(message) {
	const source = Array.isArray(message?.images)
		? message.images
		: message?.image && typeof message.image === "object" ? [message.image] : [];
	const out = [];
	for (const image of source) {
		if (!image || typeof image !== "object") continue;
		if (typeof image.file !== "string" || image.file.trim() === "") continue;
		out.push({
			file: image.file.trim(),
			...(typeof image.description === "string" && image.description ? { description: image.description } : {})
		});
	}
	return out;
}
const SIDEBAR_TIME_PREFIX_RE = /^\[\d{2}-\d{2} \d{2}:\d{2}:\d{2}\]\s*/;
const SIDEBAR_EMOJI_TAG_RE = /\[表情\s*[:：]\s*([^\]]+)\]/g;
const SIDEBAR_TWO_HOURS = 2 * 60 * 60 * 1000;
function sidebarChatTextOf(value) {
	if (typeof value === "string") return value;
	if (value === null || value === undefined) return "";
	if (Array.isArray(value)) {
		return value.map((part) => {
			if (typeof part === "string") return part;
			if (part && typeof part.text === "string") return part.text;
			return JSON.stringify(part);
		}).join("\n");
	}
	if (typeof value === "object") {
		return typeof value.text === "string" ? value.text : JSON.stringify(value, null, 2);
	}
	return String(value);
}
function sidebarChatMessageTimestamp(message) {
	const numeric = Number(message?.ts);
	if (Number.isFinite(numeric) && numeric > 0) return numeric;
	const match = /^\[(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})\]/.exec(sidebarChatTextOf(message?.content));
	if (!match) return 0;
	const now = new Date();
	const date = new Date(now.getFullYear(), Number(match[1]) - 1, Number(match[2]), Number(match[3]), Number(match[4]), Number(match[5]));
	if (date.getTime() > now.getTime() + 24 * 60 * 60 * 1000) date.setFullYear(now.getFullYear() - 1);
	return date.getTime();
}
function sidebarChatStripTimePrefix(value) {
	return sidebarChatTextOf(value).replace(SIDEBAR_TIME_PREFIX_RE, "");
}
function sidebarChatDayKey(ts) {
	const date = new Date(ts);
	if (Number.isNaN(date.getTime())) return "";
	return date.getFullYear() + "-" + (date.getMonth() + 1) + "-" + date.getDate();
}
function sidebarChatFormatClock(ts) {
	const date = new Date(ts);
	if (Number.isNaN(date.getTime())) return "";
	return String(date.getHours()).padStart(2, "0") + ":" + String(date.getMinutes()).padStart(2, "0");
}
function sidebarChatDayLabel(ts, t) {
	const date = new Date(ts);
	if (Number.isNaN(date.getTime())) return "";
	const now = new Date();
	const day = sidebarChatDayKey(ts);
	if (day === sidebarChatDayKey(now.getTime())) return String(t("sidebarChatToday"));
	if (day === sidebarChatDayKey(now.getTime() - 24 * 60 * 60 * 1000)) return String(t("sidebarChatYesterday"));
	const options = { month: "long", day: "numeric" };
	if (date.getFullYear() !== now.getFullYear()) options.year = "numeric";
	try {
		return new Intl.DateTimeFormat(undefined, options).format(date);
	} catch {
		return date.getFullYear() + "-" + (date.getMonth() + 1) + "-" + date.getDate();
	}
}
function sidebarChatContentParts(value) {
	const text = sidebarChatStripTimePrefix(value);
	const parts = [];
	let cursor = 0;
	const matcher = new RegExp(SIDEBAR_EMOJI_TAG_RE.source, "g");
	let match;
	while ((match = matcher.exec(text)) !== null) {
		if (match.index > cursor) parts.push({ type: "text", text: text.slice(cursor, match.index) });
		parts.push({ type: "emoji", name: String(match[1] || "").trim(), raw: match[0] });
		cursor = match.index + match[0].length;
	}
	if (cursor < text.length) parts.push({ type: "text", text: text.slice(cursor) });
	return { text, parts };
}
function sidebarChatAudioSource(message) {
	const candidates = [
		message?.audioUrl,
		message?.voiceUrl,
		message?.audio,
		message?.voice,
		message?.audioFile,
		message?.voiceFile
	];
	for (const candidate of candidates) {
		if (typeof candidate === "string" && candidate.trim() !== "") return candidate.trim();
		if (candidate && typeof candidate === "object") {
			const url = candidate.url || candidate.src || candidate.href;
			if (typeof url === "string" && url.trim() !== "") return url.trim();
		}
	}
	return "";
}
function sidebarChatBuildTimeline(messages) {
	const items = [];
	let lastDay = "";
	let lastTs = 0;
	(Array.isArray(messages) ? messages : []).forEach((message, index) => {
		const ts = sidebarChatMessageTimestamp(message);
		if (ts > 0) {
			const day = sidebarChatDayKey(ts);
			if (day && day !== lastDay) {
				items.push({ type: "day", key: "day:" + day, ts, day });
				lastDay = day;
				lastTs = 0;
			} else if (lastTs > 0 && ts - lastTs > SIDEBAR_TWO_HOURS) {
				items.push({ type: "time", key: "time:" + day + ":" + ts, ts });
			}
		}
		items.push({ type: "message", key: "message:" + index + ":" + (message?.ts || ""), message, ts, index });
		if (ts > 0) lastTs = ts;
	});
	return items;
}
function sidebarChatMemoryMessages(payload, petId, assetRoot) {
	const data = payload && payload.ok === true ? payload.data : null;
	const id = typeof petId === "string" ? petId : "";
	if (!data || typeof data !== "object" || id === "") return [];
	const leaves = [];
	const addLeaf = (leaf) => {
		if (leaf && Array.isArray(leaf.messages)) leaves.push(leaf.messages);
	};
	if (typeof assetRoot === "string" && assetRoot !== "") {
		const bucket = data[assetRoot];
		if (bucket && typeof bucket === "object") addLeaf(bucket[id]);
	}
	for (const entry of Object.keys(data)) {
		const byPet = data[entry];
		if (byPet && typeof byPet === "object" && !Array.isArray(byPet)) addLeaf(byPet[id]);
	}
	if (leaves.length > 0) return leaves[0];
	if (Array.isArray(data.messages)) return data.messages;
	return [];
}
function sidebarChatVisibleSlice(messages, visibleCount) {
	const list = Array.isArray(messages) ? messages : [];
	const count = Math.max(0, Math.floor(Number(visibleCount) || 0));
	const visible = list.slice(Math.max(0, list.length - count));
	return { visible, hasOlder: list.length > visible.length };
}
const sidebarChatRefreshEvents = (() => {
	const listeners = new Set();
	return {
		subscribe(listener) {
			if (typeof listener !== "function") return () => {};
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		publish(petId) {
			for (const listener of [...listeners]) {
				try {
					listener(petId);
				} catch (error) {
					console.warn("[dsh-pet] 对话面板刷新通知失败", error);
				}
			}
		}
	};
})();
function registerSidebarChatTab(ctx, options) {
	const tabs = ctx.get?.("sidebarRightTabs");
	if (!tabs || typeof tabs.register !== "function") {
		console.warn("[dsh-pet] 右侧栏不可用：没有 sidebarRightTabs 服务，桌宠对话标签未注册");
		return () => {};
	}
	const disposeType = tabs.register({
		id: options.id,
		kind: options.kind,
		title: options.title,
		guide: options.guide
	});
	let disposeSlot = null;
	if (ctx.slots && typeof ctx.slots.inject === "function") {
		disposeSlot = ctx.slots.inject("sidebar.right.pane.tab", function* () {
			yield ctx.slots.register({
				name: "sidebar.right.pane.tab",
				key: options.id,
				order: 100
			}, options.component);
		});
	}
	return () => {
		try {
			if (typeof disposeSlot === "function") disposeSlot();
		} catch {}
		try {
			if (typeof disposeType === "function") disposeType();
		} catch {}
	};
}
//#endregion

//#region sidebar-chat-api
async function sidebarChatLoadPets() {
	const res = await fetch("/dsh-pet-7340/config", { cache: "no-store" });
	const merged = await res.json().catch(() => null);
	if (!res.ok) throw new Error("HTTP " + res.status);
	if (!merged || typeof merged !== "object" || Array.isArray(merged)) throw new Error("配置响应非法");
	return flattenConfigPets(merged)
		.filter((pet) => pet && typeof pet.id === "string" && pet.id.trim() !== "")
		.map((pet) => ({
			id: pet.id,
			name: typeof pet.name === "string" && pet.name.trim() !== "" ? pet.name.trim() : pet.id,
			assetRoot: typeof pet.assetRoot === "string" ? pet.assetRoot : ""
		}));
}
async function sidebarChatLoadMemory() {
	const res = await fetch(SIDEBAR_MEMORY_ROUTE, {
		cache: "no-store",
		headers: { accept: "application/json" }
	});
	const body = await res.json().catch(() => null);
	if (!res.ok) throw new Error("HTTP " + res.status);
	if (!body || typeof body !== "object") throw new Error("memory response invalid");
	return body;
}
async function captureChatScreenshot() {
	const res = await fetch(CHAT_SCREENSHOT_URL, { method: "POST" });
	const body = await res.json().catch(() => null);
	if (!res.ok || !body || body.ok !== true || !body.image || typeof body.image.data !== "string") {
		throw new Error(typeof body?.message === "string" && body.message ? body.message : "截图失败");
	}
	const mime = typeof body.image.mime === "string" && body.image.mime ? body.image.mime : "image/jpeg";
	const name = typeof body.image.name === "string" && body.image.name ? body.image.name : "screen.jpg";
	return {
		name,
		mime,
		data: body.image.data,
		dataUrl: "data:" + mime + ";base64," + body.image.data
	};
}
//#endregion

//#region sidebar-chat-css
const SIDEBAR_CHAT_CSS = [
	".dsh-xilian-chat{box-sizing:border-box;display:flex;flex-direction:column;height:100%;min-height:0;gap:8px;padding:12px;color:var(--dsw-alias-label-primary);font:inherit}",
	".dsh-xilian-chat.is-drop{outline:2px dashed var(--dsw-alias-brand-primary);outline-offset:-3px}",
	".dsh-xilian-chat *{box-sizing:border-box}",
	".dsh-xilian-chat-top{display:flex;align-items:center;flex-wrap:wrap;gap:8px;flex:0 0 auto}",
	".dsh-xilian-chat-tabs{display:flex;flex-wrap:wrap;gap:6px;flex:1 1 auto;min-width:0}",
	".dsh-xilian-chat-tab{border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);padding:3px 10px;font:inherit;line-height:1.45;cursor:pointer}",
	".dsh-xilian-chat-tab:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2)}",
	".dsh-xilian-chat-tab[aria-pressed=true]{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-1)}",
	".dsh-xilian-chat-tab:disabled,.dsh-xilian-chat-btn:disabled,.dsh-xilian-chat-send:disabled{opacity:.55;cursor:default}",
	".dsh-xilian-chat-btn{border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);padding:4px 10px;font:inherit;line-height:1.45;cursor:pointer}",
	".dsh-xilian-chat-btn:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2)}",
	".dsh-xilian-chat-error{flex:0 0 auto;border-radius:8px;padding:8px;font-size:12px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}",
	".dsh-xilian-chat-error{color:var(--dsw-alias-state-error-primary);border:1px solid var(--dsw-alias-state-error-primary)}",
	".dsh-xilian-chat-list{display:flex;flex:1 1 auto;flex-direction:column;gap:8px;min-height:0;overflow-y:auto;padding-right:2px}",
	".dsh-xilian-chat-text{max-width:100%;border-radius:8px;padding:4px 8px;white-space:pre-wrap;overflow-wrap:anywhere}",
	".dsh-xilian-chat-images{display:flex;flex-wrap:wrap;gap:6px;max-width:100%}",
	".dsh-xilian-chat-image{display:block;border-radius:8px;overflow:hidden;border:1px solid var(--dsw-alias-border-l1);line-height:0}",
	".dsh-xilian-chat-image img{display:block;max-width:160px;max-height:160px;width:auto;height:auto;object-fit:cover;background:var(--dsw-alias-bg-layer-1)}",
	".dsh-xilian-chat-empty{padding:24px 4px;color:var(--dsw-alias-label-secondary);text-align:center;line-height:1.6}",
	".dsh-xilian-chat-line{display:flex;align-items:flex-start;gap:8px;min-width:0}",
	".dsh-xilian-chat-line.is-user{flex-direction:row-reverse}",
	".dsh-xilian-chat-line.is-system{justify-content:center}",
	".dsh-xilian-chat-avatar{flex:0 0 auto;width:28px;height:28px;border-radius:50%;display:grid;place-items:center;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);font-size:11px;font-weight:600;line-height:1}",
	".dsh-xilian-chat-avatar.is-user{background:rgba(59,130,246,.16);border-color:rgba(59,130,246,.28)}",
	".dsh-xilian-chat-avatar.is-assistant{background:rgba(236,72,153,.14);border-color:rgba(236,72,153,.24)}",
	".dsh-xilian-chat-line-body{display:flex;flex-direction:column;gap:4px;min-width:0;max-width:82%}",
	".dsh-xilian-chat-line.is-user .dsh-xilian-chat-line-body{align-items:flex-end}",
	".dsh-xilian-chat-line.is-system .dsh-xilian-chat-line-body{align-items:center;max-width:100%}",
	".dsh-xilian-chat-line-meta{display:flex;flex-wrap:wrap;align-items:center;gap:6px;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:1.4}",
	".dsh-xilian-chat-source{border:1px solid var(--dsw-alias-border-l2);border-radius:999px;padding:0 5px;font-size:10px;line-height:1.5;opacity:.8}",
	".dsh-xilian-chat-line .dsh-xilian-chat-text{max-width:100%;border-radius:8px;padding:4px 8px;white-space:pre-wrap;overflow-wrap:anywhere}",
	".dsh-xilian-chat-line.is-user .dsh-xilian-chat-text{align-self:flex-end;background:var(--dsw-alias-bg-layer-2)}",
	".dsh-xilian-chat-line.is-assistant .dsh-xilian-chat-text{background:var(--dsw-alias-bg-layer-1)}",
	".dsh-xilian-chat-line.is-system .dsh-xilian-chat-text{background:transparent;color:var(--dsw-alias-label-secondary);text-align:center}",
	".dsh-xilian-chat-line.is-user .dsh-xilian-chat-images{align-self:flex-end}",
	".dsh-xilian-chat-line .dsh-xilian-chat-images{align-self:flex-start}",
	".dsh-xilian-chat-day{display:flex;align-items:center;gap:8px;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:1.4;margin:2px 0}",
	".dsh-xilian-chat-day::before,.dsh-xilian-chat-day::after{content:\"\";flex:1 1 auto;height:1px;background:var(--dsw-alias-border-l1)}",
	".dsh-xilian-chat-gap{text-align:center;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:1.4;margin:1px 0}",
	".dsh-xilian-chat-load-older{align-self:center;margin:2px 0 4px}",
	".dsh-xilian-chat-emoji{display:inline-block;width:18px;height:18px;margin:0 1px;vertical-align:-4px;object-fit:contain}",
	".dsh-xilian-chat-audio{display:block;width:100%;max-width:260px;height:32px}",
	".dsh-xilian-chat-pending{display:flex;flex-wrap:wrap;gap:6px;flex:0 0 auto}",
	".dsh-xilian-chat-pending-item{position:relative;width:64px;height:64px;border-radius:8px;overflow:hidden;border:1px solid var(--dsw-alias-border-l1)}",
	".dsh-xilian-chat-pending-img{display:block;width:100%;height:100%;object-fit:cover}",
	".dsh-xilian-chat-pending-remove{position:absolute;top:2px;right:2px;width:18px;height:18px;border:0;border-radius:999px;background:rgba(0,0,0,.6);color:#fff;font:inherit;line-height:18px;padding:0;cursor:pointer}",
	".dsh-xilian-chat-pending-remove:disabled{opacity:.55;cursor:default}",
	".dsh-xilian-chat-composer{display:flex;align-items:flex-end;gap:8px;flex:0 0 auto}",
	".dsh-xilian-chat-input{flex:1 1 auto;min-width:0;min-height:40px;max-height:140px;resize:vertical;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);padding:6px 8px;font:inherit;line-height:1.45}",
	".dsh-xilian-chat-input::placeholder{color:var(--dsw-alias-label-secondary)}",
	".dsh-xilian-chat-input:disabled{opacity:.55}",
	".dsh-xilian-chat-send{flex:0 0 auto;border:1px solid var(--dsw-alias-brand-primary);border-radius:8px;background:transparent;color:var(--dsw-alias-brand-primary);padding:6px 12px;font:inherit;line-height:1.45;cursor:pointer}",
	".dsh-xilian-chat-send:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2)}",
	".dsh-xilian-chat-tools{display:flex;flex-wrap:wrap;gap:8px;flex:0 0 auto}"
].join("");
function injectSidebarChatCss() {
	if (typeof document === "undefined") return () => {};
	const id = "dsh-pet/sidebar-chat";
	if (document.querySelector("style[data-plugin-css=\"" + id + "\"]") !== null) return () => {};
	const tag = document.createElement("style");
	tag.dataset.plugin = "dsh-pet";
	tag.dataset.pluginCss = id;
	tag.textContent = SIDEBAR_CHAT_CSS;
	document.head.appendChild(tag);
	return () => {
		if (tag.isConnected) tag.remove();
	};
}
//#endregion

//#region sidebar-chat-ui
function makeSidebarChatPanel(rt) {
	const { useState, useEffect, useRef, t, memeImageUrl } = rt;
	// `rt.h` is react/jsx-runtime's `jsx(type, props, maybeKey)`: its third
	// argument is a key, never children. Normalize the three-argument form
	// used below so every render tree actually carries its children.
	const h = (type, props, children) => children === void 0
		? rt.h(type, props)
		: rt.h(type, { ...(props ?? {}), children });
	return function SidebarChatPanel() {
		const [pets, setPets] = useState([]);
		const [petId, setPetId] = useState("");
		const [memory, setMemory] = useState(null);
		const [loading, setLoading] = useState(true);
		const [sending, setSending] = useState(false);
		const [error, setError] = useState("");
		const [loadError, setLoadError] = useState("");
		const [visibleCount, setVisibleCount] = useState(SIDEBAR_CHAT_VISIBLE_INITIAL);
		const [draft, setDraft] = useState("");
		const [pendingImages, setPendingImages] = useState([]);
		const [capturing, setCapturing] = useState(false);
		const [dragOver, setDragOver] = useState(false);
		const aliveRef = useRef(true);
		const busyRef = useRef(false);
		const petIdRef = useRef("");
		const loadSeqRef = useRef(0);
		const listRef = useRef(null);
		const fileInputRef = useRef(null);
		const capturingRef = useRef(false);
		const stickRef = useRef(true);
		const olderScrollRef = useRef(null);
		const loadMemoryRef = useRef(() => {});
		const text = (key) => String(t(key));
		const failText = (key, error) => String(t(key, {
			message: error instanceof Error ? error.message : String(error ?? "")
		}));

		async function loadMemory() {
			const seq = ++loadSeqRef.current;
			try {
				const payload = await sidebarChatLoadMemory();
				if (!aliveRef.current || seq !== loadSeqRef.current) return;
				if (payload && payload.ok === true) {
					setMemory(payload);
					setLoadError("");
					return;
				}
				setMemory(payload && typeof payload === "object" ? payload : null);
				const errorCode = payload && typeof payload === "object" ? payload.error : "";
				if (errorCode === "missing") {
					setLoadError("");
					return;
				}
				const detail = payload?.detail || payload?.message || errorCode || "memory response invalid";
				setLoadError(failText("sidebarChatLoadFailed", detail));
			} catch (memoryError) {
				if (aliveRef.current && seq === loadSeqRef.current) {
					setLoadError(failText("sidebarChatLoadFailed", memoryError));
				}
			}
		}
		loadMemoryRef.current = loadMemory;

		async function refreshAll(options = {}) {
			if (busyRef.current) return;
			setError("");
			setLoading(true);
			try {
				const nextPets = await sidebarChatLoadPets();
				if (!aliveRef.current) return;
				const preferred = options.preferredPetId === void 0 ? petIdRef.current : options.preferredPetId;
				const nextPetId = nextPets.some((pet) => pet.id === preferred) ? preferred : (nextPets[0]?.id ?? "");
				if (nextPetId !== petIdRef.current) {
					setPendingImages([]);
					setDragOver(false);
				}
				petIdRef.current = nextPetId;
				setPets(nextPets);
				setPetId(nextPetId);
				if (nextPetId === "") {
					setMemory(null);
					setLoadError("");
					return;
				}
				await loadMemory();
			} catch (configError) {
				if (aliveRef.current) setError(failText("sidebarChatLoadFailed", configError));
			} finally {
				if (aliveRef.current) setLoading(false);
			}
		}

		useEffect(() => {
			aliveRef.current = true;
			void refreshAll({ preferredPetId: "" });
			const unsubscribe = sidebarChatRefreshEvents.subscribe((changedPetId) => {
				if (busyRef.current || changedPetId !== petIdRef.current) return;
				void loadMemoryRef.current();
			});
			const timer = setInterval(() => {
				if (busyRef.current) return;
				if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
				void loadMemoryRef.current();
			}, 5e3);
			return () => {
				aliveRef.current = false;
				loadSeqRef.current += 1;
				clearInterval(timer);
				unsubscribe();
			};
		}, []);

		useEffect(() => {
			petIdRef.current = petId;
			setVisibleCount(SIDEBAR_CHAT_VISIBLE_INITIAL);
			stickRef.current = true;
			olderScrollRef.current = null;
		}, [petId]);

		useEffect(() => {
			const el = listRef.current;
			if (el === null) return;
			const older = olderScrollRef.current;
			if (older !== null) {
				olderScrollRef.current = null;
				el.scrollTop = older.top + Math.max(0, el.scrollHeight - older.height);
				return;
			}
			if (stickRef.current) el.scrollTop = el.scrollHeight;
		});

		const imageErrorText = (imageError) => {
			if (imageError?.code === "type") return text("sidebarChatImageType");
			if (imageError?.code === "size") return text("sidebarChatImageTooLarge");
			return failText("sidebarChatImageReadFailed", imageError);
		};
		const addImageFiles = async (files) => {
			if (busyRef.current || capturingRef.current || loading || petIdRef.current === "") return;
			const source = Array.from(files || []).filter(Boolean);
			if (source.length === 0) return;
			const imageFiles = chatImageFilesFromFileList(source);
			if (imageFiles.length === 0) {
				setError(text("sidebarChatImageType"));
				return;
			}
			const available = Math.max(0, CHAT_IMAGE_MAX_COUNT - pendingImages.length);
			if (available === 0) {
				setError(text("sidebarChatImageTooMany"));
				return;
			}
			const selected = imageFiles.slice(0, available);
			if (imageFiles.length > selected.length) setError(text("sidebarChatImageTooMany"));
			else setError("");
			try {
				const items = await Promise.all(selected.map(readChatImageFile));
				if (!aliveRef.current) return;
				setPendingImages((previous) => [...previous, ...items].slice(0, CHAT_IMAGE_MAX_COUNT));
			} catch (imageError) {
				if (aliveRef.current) setError(imageErrorText(imageError));
			}
		};
		const removePendingImage = (index) => {
			if (busyRef.current || capturingRef.current || loading) return;
			setPendingImages((previous) => previous.filter((_, itemIndex) => itemIndex !== index));
		};
		const addScreenshot = async () => {
			if (busyRef.current || capturingRef.current || loading || petIdRef.current === "") return;
			if (pendingImages.length >= CHAT_IMAGE_MAX_COUNT) {
				setError(text("sidebarChatImageTooMany"));
				return;
			}
			setError("");
			capturingRef.current = true;
			setCapturing(true);
			try {
				const shot = await captureChatScreenshot();
				if (!aliveRef.current) return;
				setPendingImages((previous) => previous.length >= CHAT_IMAGE_MAX_COUNT ? previous : [...previous, shot]);
			} catch (captureError) {
				if (aliveRef.current) setError(failText("sidebarChatImageCaptureFailed", captureError));
			} finally {
				capturingRef.current = false;
				if (aliveRef.current) setCapturing(false);
			}
		};
		const selectPet = (id) => {
			if (busyRef.current || capturingRef.current || loading || sending || id === petIdRef.current) return;
			setError("");
			setPendingImages([]);
			setDragOver(false);
			setVisibleCount(SIDEBAR_CHAT_VISIBLE_INITIAL);
			petIdRef.current = id;
			setPetId(id);
		};
		const doSend = async () => {
			const id = petIdRef.current;
			const message = draft.trim();
			const images = pendingImages.map(({ name, mime, data }) => ({ name, mime, data }));
			if (id === "" || (message === "" && images.length === 0) || loading || busyRef.current || capturingRef.current) return;
			setError("");
			busyRef.current = true;
			setSending(true);
			let ok = false;
			try {
				const result = await sendChat(sidebarChatSendUrl(id), message, images);
				if (!aliveRef.current) return;
				if (!result.ok) {
					setError(failText("sidebarChatSendFailed", result.message || result.reason));
					return;
				}
				ok = true;
				if (petIdRef.current === id) {
					setDraft("");
					setPendingImages([]);
				}
				if (result.voice === true) void playReplyVoice(result.text);
			} catch (sendError) {
				if (aliveRef.current) setError(failText("sidebarChatSendFailed", sendError));
			} finally {
				busyRef.current = false;
				if (aliveRef.current) setSending(false);
			}
			if (ok && aliveRef.current) await loadMemoryRef.current();
		};
		const onDraftKeyDown = (event) => {
			if (event.key !== "Enter" || event.shiftKey) return;
			if (event.isComposing || event.nativeEvent?.isComposing || event.keyCode === 229) return;
			event.preventDefault();
			if (!busyRef.current) void doSend();
		};

		const currentPet = pets.find((pet) => pet.id === petId);
		const petLabel = currentPet?.name || currentPet?.id || text("sidebarChatPetFallback");
		const allMessages = sidebarChatMemoryMessages(memory, petId, currentPet?.assetRoot);
		const { visible: visibleMessages, hasOlder } = sidebarChatVisibleSlice(allMessages, visibleCount);
		const timeline = sidebarChatBuildTimeline(visibleMessages);
		const locked = loading || sending || capturing;
		const noPet = petId === "";
		const controlsLocked = locked || noPet;

		const loadOlder = () => {
			if (!hasOlder) return;
			const el = listRef.current;
			if (el !== null) olderScrollRef.current = { top: el.scrollTop, height: el.scrollHeight };
			stickRef.current = false;
			setVisibleCount((value) => Math.min(allMessages.length, value + SIDEBAR_CHAT_VISIBLE_STEP));
		};
		const pictureLink = (src, title, key) => h("a", {
			key,
			className: "dsh-xilian-chat-image",
			href: src,
			target: "_blank",
			rel: "noreferrer noopener",
			title: title || text("sidebarChatImageAlt")
		}, h("img", {
			src,
			alt: text("sidebarChatImageAlt"),
			loading: "lazy"
		}));
		const assistantMeme = (meme) => {
			if (typeof meme !== "string" || meme === "") return null;
			const root = currentPet?.assetRoot || currentPet?.id || "";
			return pictureLink(memeImageUrl(meme, "/dsh-pet-7340", root), text("sidebarChatImageAlt"), "meme");
		};
		const renderMessage = (message, index, key) => {
			const role = message?.role === "user" || message?.role === "system" ? message.role : "assistant";
			const isUser = role === "user";
			const isSystem = role === "system";
			const images = sidebarChatImagesOf(message);
			const audio = sidebarChatAudioSource(message);
			const content = sidebarChatContentParts(message?.content);
			const hasText = content.parts.some((part) => part.type === "emoji" || String(part.text || "").trim() !== "");
			const meme = !isUser && !isSystem && typeof message?.meme === "string" && message.meme !== ""
				? assistantMeme(message.meme)
				: null;
			const roleName = isUser ? text("sidebarChatYou") : isSystem ? text("sidebarChatSystem") : petLabel;
			const avatarName = isUser ? text("sidebarChatYou") : petLabel;
			const sourceLabel = message?.source === "qq" ? "QQ" : message?.source === "local" ? text("sidebarChatSourceLocal") : "";
			const meta = h("div", { key: "meta", className: "dsh-xilian-chat-line-meta" }, [
				h("span", { key: "role", children: roleName }),
				sourceLabel === "" ? null : h("span", {
					key: "source",
					className: "dsh-xilian-chat-source",
					children: sourceLabel
				})
			].filter(Boolean));
			const imagesNode = images.length === 0 ? null : h("div", {
				key: "images",
				className: "dsh-xilian-chat-images"
			}, images.map((image, imageIndex) => pictureLink(
				sidebarChatImageUrl(image.file),
				image.description,
				"image-" + imageIndex
			)));
			const audioNode = audio === "" ? null : h("audio", {
				key: "audio",
				className: "dsh-xilian-chat-audio",
				controls: true,
				preload: "none",
				src: audio
			});
			const textNode = hasText
				? h("div", { key: "text", className: "dsh-xilian-chat-text" }, content.parts.map((part, partIndex) => (
					part.type === "emoji"
						? h("img", {
							key: "emoji:" + partIndex + ":" + part.name,
							className: "dsh-xilian-chat-emoji",
							src: "/dsh-pet-7340/emoji/" + encodeURIComponent(part.name),
							alt: part.raw,
							loading: "lazy"
						})
						: h("span", { key: "text:" + partIndex, children: part.text })
				)))
				: (images.length === 0 && audio === "" && meme === null)
					? h("div", { key: "text", className: "dsh-xilian-chat-text", children: text("sidebarChatEmptyMessage") })
					: null;
			const body = h("div", {
				key: "body",
				className: "dsh-xilian-chat-line-body"
			}, [meta, imagesNode, audioNode, textNode, meme].filter(Boolean));
			return h("div", {
				key,
				className: "dsh-xilian-chat-line is-" + role,
				"data-role": role
			}, [
				isSystem ? null : h("div", {
					key: "avatar",
					className: "dsh-xilian-chat-avatar " + (isUser ? "is-user" : "is-assistant"),
					"aria-hidden": true,
					children: avatarName.slice(0, 1)
				}),
				body
			].filter(Boolean));
		};
		const timelineNodes = timeline.map((item) => {
			if (item.type === "day") return h("div", {
				key: item.key,
				className: "dsh-xilian-chat-day",
				children: sidebarChatDayLabel(item.ts, t)
			});
			if (item.type === "time") return h("div", {
				key: item.key,
				className: "dsh-xilian-chat-gap",
				children: sidebarChatFormatClock(item.ts)
			});
			return renderMessage(item.message, item.index, item.key);
		});
		const onListScroll = (event) => {
			const el = event.currentTarget;
			if (!el) return;
			stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
		};
		const notices = [loadError, error].filter(Boolean);
		const noticeNode = notices.length === 0 ? null : h("div", {
			key: "error",
			className: "dsh-xilian-chat-error",
			role: "alert",
			children: notices.join("\n")
		});
		const onDragOverFiles = (event) => {
			if (!event.dataTransfer?.types || !Array.from(event.dataTransfer.types).includes("Files")) return;
			event.preventDefault();
			event.stopPropagation();
			if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
			if (!controlsLocked && !capturing) setDragOver(true);
		};
		const onDragLeaveFiles = (event) => {
			if (event.relatedTarget && event.currentTarget?.contains?.(event.relatedTarget)) return;
			setDragOver(false);
		};
		const onDropFiles = (event) => {
			const files = event.dataTransfer?.files;
			if (!files || files.length === 0) return;
			event.preventDefault();
			event.stopPropagation();
			setDragOver(false);
			if (!controlsLocked && !capturing) void addImageFiles(Array.from(files));
		};
		const onPasteImages = (event) => {
			const imageFiles = chatImageFilesFromClipboard(event.clipboardData);
			if (imageFiles.length === 0) return;
			event.preventDefault();
			event.stopPropagation();
			if (!controlsLocked && !capturing) void addImageFiles(imageFiles);
		};
		let listChildren;
		if (timelineNodes.length > 0) {
			listChildren = hasOlder
				? [h("button", {
					key: "older",
					type: "button",
					className: "dsh-xilian-chat-btn dsh-xilian-chat-load-older",
					onClick: loadOlder,
					children: text("sidebarChatLoadOlder")
				}), ...timelineNodes]
				: timelineNodes;
		} else if (loading) {
			listChildren = h("div", {
				key: "loading",
				className: "dsh-xilian-chat-empty",
				children: text("sidebarChatLoading")
			});
		} else if (pets.length === 0) {
			listChildren = h("div", {
				key: "no-pets",
				className: "dsh-xilian-chat-empty",
				children: text("sidebarChatNoPets")
			});
		} else if (notices.length === 0) {
			listChildren = h("div", {
				key: "empty",
				className: "dsh-xilian-chat-empty",
				children: text("sidebarChatNoChat")
			});
		}

		return h("div", {
			className: "dsh-xilian-chat" + (dragOver ? " is-drop" : ""),
			"aria-busy": String(loading || sending || capturing),
			onDragOver: onDragOverFiles,
			onDragLeave: onDragLeaveFiles,
			onDrop: onDropFiles,
			onPaste: onPasteImages
		}, [
			h("div", { key: "top", className: "dsh-xilian-chat-top" }, [
				pets.length === 0 ? null : h("div", {
					key: "tabs",
					className: "dsh-xilian-chat-tabs",
					role: "group",
					"aria-label": text("sidebarChatPetGroup")
				}, pets.map((pet) => h("button", {
					key: pet.id,
					type: "button",
					className: "dsh-xilian-chat-tab",
					"aria-pressed": String(pet.id === petId),
					disabled: locked,
					onClick: () => selectPet(pet.id),
					children: pet.name || pet.id
				}))),
				h("button", {
					key: "refresh",
					type: "button",
					className: "dsh-xilian-chat-btn",
					disabled: locked,
					onClick: () => void refreshAll({}),
					children: text("sidebarChatRefresh")
				})
			].filter(Boolean)),
			noticeNode,
			h("div", {
				key: "list",
				className: "dsh-xilian-chat-list",
				ref: listRef,
				onScroll: onListScroll
			}, listChildren),
			pendingImages.length === 0 ? null : h("div", {
				key: "pending",
				className: "dsh-xilian-chat-pending"
			}, pendingImages.map((image, index) => h("div", {
				key: "pending-" + index,
				className: "dsh-xilian-chat-pending-item"
			}, [
				h("img", {
					key: "img",
					className: "dsh-xilian-chat-pending-img",
					src: image.dataUrl,
					alt: image.name || text("sidebarChatImageAlt")
				}),
				h("button", {
					key: "remove",
					type: "button",
					className: "dsh-xilian-chat-pending-remove",
					title: text("sidebarChatRemoveImage"),
					"aria-label": text("sidebarChatRemoveImage"),
					disabled: locked,
					onClick: () => removePendingImage(index),
					children: "×"
				})
			]))),
			h("div", { key: "tools", className: "dsh-xilian-chat-tools" }, [
				h("button", {
					key: "upload",
					type: "button",
					className: "dsh-xilian-chat-btn",
					title: text("sidebarChatUploadImage"),
					disabled: controlsLocked || pendingImages.length >= CHAT_IMAGE_MAX_COUNT,
					onClick: () => fileInputRef.current?.click(),
					children: text("sidebarChatUploadImage")
				}),
				h("button", {
					key: "shot",
					type: "button",
					className: "dsh-xilian-chat-btn",
					title: text("sidebarChatScreenshot"),
					disabled: controlsLocked || pendingImages.length >= CHAT_IMAGE_MAX_COUNT,
					onClick: () => void addScreenshot(),
					children: capturing ? text("sidebarChatCapturing") : text("sidebarChatScreenshot")
				}),
				h("input", {
					key: "file",
					type: "file",
					accept: CHAT_IMAGE_ACCEPT,
					multiple: true,
					style: { display: "none" },
					ref: fileInputRef,
					disabled: controlsLocked || pendingImages.length >= CHAT_IMAGE_MAX_COUNT,
					onChange: (event) => {
						const files = Array.from(event.target.files || []);
						event.target.value = "";
						void addImageFiles(files);
					},
					"aria-label": text("sidebarChatUploadImage")
				})
			]),
			h("div", { key: "composer", className: "dsh-xilian-chat-composer" }, [
				h("textarea", {
					key: "input",
					className: "dsh-xilian-chat-input",
					value: draft,
					rows: 2,
					maxLength: 2e3,
					placeholder: text("sidebarChatPlaceholder"),
					"aria-label": text("sidebarChatInputLabel"),
					disabled: controlsLocked,
					onChange: (event) => setDraft(String(event.target.value ?? "")),
					onKeyDown: onDraftKeyDown
				}),
				h("button", {
					key: "send",
					type: "button",
					className: "dsh-xilian-chat-send",
					disabled: controlsLocked || sending || (draft.trim() === "" && pendingImages.length === 0),
					onClick: () => void doSend(),
					children: sending ? text("sidebarChatSending") : text("sidebarChatSend")
				})
			])
		]);
	};
}
//#endregion

//#region src/client/app.ts
function makeFactory() {
	return (require) => {
		const module = { exports: {} };
		const react = require("react");
		const { useEffect, useRef, useState, useCallback } = react;
		const { jsx: h } = require("react/jsx-runtime");
		let primitives;
		// DSH 0.3.0 起 ui-primitives 是动态插件包，推荐 `<包名>/client`；旧宿主只认包根。
		for (const specifier of ["@deepseek-ai/dsh-client-ui-primitives/client", "@deepseek-ai/dsh-client-ui-primitives"]) {
			try {
				const mod = require(specifier);
				if (mod && Object.keys(mod).length > 0) {
					primitives = mod;
					break;
				}
			} catch (error) {
				if (specifier.endsWith("/client")) continue;
				console.warn("[dsh-pet] 图标模块不可用：" + (error instanceof Error ? error.message : String(error)));
			}
		}
		let renderIconSvg;
		try {
			const { createRoot } = require("react-dom/client");
			const { flushSync } = require("react-dom");
			renderIconSvg = (icon) => {
				const holder = document.createElement("div");
				const root = createRoot(holder);
				try {
					flushSync(() => root.render(h(icon, { size: 16 })));
					return holder.innerHTML;
				} finally {
					root.unmount();
				}
			};
		} catch (error) {
			console.warn("[dsh-pet] 图标渲染器不可用（react-dom 缺失）：" + (error instanceof Error ? error.message : String(error)));
		}
		const PetMulti = makePetUI({
			h,
			useState,
			useEffect,
			useRef
		});
		const name = "pet";
		const inject = [
			"slots",
			"locale",
			"connection",
			"remote",
			"remote.commands",
			"commandUi"
		];
		// [merged] Pink diary panel, formerly src/plugins/pink-diary/client.js.
		// Host routes live in lib/index.js; the panel registers into sidebar.panellist and main.
		const xuPinkDiaryPanel = (() => {
			const React = react;
			const h = React.createElement;
    const NS = 'xu-pink-diary'
    const PANEL_ID = 'xu-pink-diary'
    const DIARY_ROUTE = '/xu-diary'
    const PET_CHAT_ROUTE = '/dsh-pet-7340/chat?pet=main&surface=any'
    const SUMMARY_ROUTE = '/dsh-pet-7340/diary/summary?pet=main&surface=any'
    const FALLBACK_DIR = '~/.dsh/pink-diary'
    const PINK = '#ec4899'
    const PINK_DARK = '#db2777'

    const zh = {
      panel: '絮的粉色日记',
      title: '絮的粉色日记',
      subtitle: 'dsh-pet · 粉色日记本',
      autoNote: '珍贵对话自动记入当天日记；每天 23:59 写一日总结，也可以随时点「写今日总结」提前写——每天只会有一篇。',
      count: '篇日记',
      updated: '最近更新',
      refresh: '刷新',
      refreshing: '刷新中…',
      writeForMe: '让絮写今天',
      writing: '絮正在写…',
      summaryForMe: '写今日总结',
      summarizing: '絮在总结…',
      summaryDone: '今天已经有一日总结了',
      summaryTooEarly: '今天对话还太少，晚点再让絮总结吧',
      summaryBusy: '絮正在写别的，稍后再试',
      readByPet: '让絮读',
      reading: '絮正在读…',
      delete: '删除',
      deleting: '删除中…',
      confirmDelete: '删除这篇日记？此操作不可恢复。',
      xuSays: '絮说',
      readFailed: '读取失败',
      placeholder: '把今天写进絮的粉色日记…',
      save: '保存日记',
      saving: '保存中…',
      authorLabel: '署名',
      you: '你',
      xu: '絮',
      emptyTitle: '还没有日记',
      emptyText: '让絮写第一篇，或者自己在下面写点什么。',
      emptyAction: '让絮写第一篇',
      errorTitle: '日记本暂时打不开',
      retry: '重试',
      loading: '正在翻开日记本…',
    }

    const en = {
      panel: "Xu's Pink Diary",
      title: "Xu's Pink Diary",
      subtitle: 'dsh-pet · pink diary',
      autoNote: 'Precious moments go into today’s diary; a summary is added at 23:59, or write it early with the button above — once per day.',
      count: 'entries',
      updated: 'Updated',
      refresh: 'Refresh',
      refreshing: 'Refreshing…',
      writeForMe: 'Let Xu write',
      writing: 'Xu is writing…',
      summaryForMe: 'Write today\'s summary',
      summarizing: 'Xu is summarizing…',
      summaryDone: 'Today\'s summary already exists',
      summaryTooEarly: 'Too few messages today - try again later',
      summaryBusy: 'Xu is busy writing - try again later',
      readByPet: 'Let Xu read',
      reading: 'Xu is reading…',
      delete: 'Delete',
      deleting: 'Deleting…',
      confirmDelete: 'Delete this entry? This cannot be undone.',
      xuSays: 'Xu says',
      readFailed: 'Could not read',
      placeholder: 'Write today into Xu’s pink diary…',
      save: 'Save entry',
      saving: 'Saving…',
      authorLabel: 'Sign as',
      you: 'You',
      xu: 'Xu',
      emptyTitle: 'No entries yet',
      emptyText: 'Let Xu write the first one, or write something below.',
      emptyAction: 'Let Xu write the first entry',
      errorTitle: 'The diary cannot be opened',
      retry: 'Retry',
      loading: 'Opening the diary…',
    }

    async function fetchEntries() {
      const response = await fetch(DIARY_ROUTE + '/entries?t=' + Date.now(), {
        cache: 'no-store',
        headers: { accept: 'application/json' },
      })
      if (!response.ok) throw new Error('HTTP ' + response.status)
      const result = await response.json()
      if (!result.ok) throw new Error(result.error || '读取失败')
      return result
    }

    async function createEntry(content, author) {
      const response = await fetch(DIARY_ROUTE + '/entries', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ content, author }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok || result === null || result.ok !== true) {
        throw new Error((result && result.error) || 'HTTP ' + response.status)
      }
      return result.entry
    }

    async function deleteEntry(id) {
      const response = await fetch(DIARY_ROUTE + '/delete', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ id }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok || result === null || result.ok !== true) {
        throw new Error((result && result.error) || 'HTTP ' + response.status)
      }
      return result
    }

    async function petChat(text) {
      const response = await fetch(PET_CHAT_ROUTE, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ text }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok || result === null || result.ok !== true) {
        throw new Error((result && (result.message || result.reason)) || 'HTTP ' + response.status)
      }
      return result
    }

    function formatEntryDate(value) {
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return ''
      try {
        return date.toLocaleString('zh-CN', {
          month: 'long',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        })
      } catch {
        return ''
      }
    }

    function formatFull(value) {
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return ''
      try {
        return date.toLocaleString('zh-CN', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        })
      } catch {
        return ''
      }
    }

    function todayLong() {
      try {
        return new Date().toLocaleDateString('zh-CN', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
          weekday: 'long',
        })
      } catch {
        return new Date().toISOString().slice(0, 10)
      }
    }

    function DiaryIcon({ size = 18 }) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
        },
        h('path', { d: 'M5 4.8h11.2A2.8 2.8 0 0 1 19 7.6v11.6a1.8 1.8 0 0 1-1.8 1.8H7.4A2.4 2.4 0 0 1 5 18.6V4.8Z' }),
        h('path', { d: 'M8.2 4.8v14.2' }),
        h('path', {
          d: 'M16.3 9.9c-.8-1.1-2.6-.8-2.6.6 0 1.2 1.7 2.2 2.6 2.9.9-.7 2.6-1.7 2.6-2.9 0-1.4-1.8-1.7-2.6-.6Z',
          fill: 'currentColor',
          stroke: 'none',
        }),
      )
    }

    function EntryCard({ t, entry, comment, busy, deleting, onRead, onDelete }) {
      const isXu = entry.author === '絮'
      return h(
        'article',
        { style: S.card },
        h(
          'div',
          { style: S.cardHead },
          h('div', { style: S.cardDate }, formatEntryDate(entry.date)),
          h('span', { style: isXu ? S.chipXu : S.chipYou }, entry.author),
        ),
        h('div', { style: S.cardText }, entry.content),
        comment === null
          ? h('div', { style: S.comment }, h('span', { style: { opacity: 0.6 } }, t('reading')))
          : null,
        typeof comment === 'string' && comment !== ''
          ? h(
              'div',
              { style: S.comment },
              h('div', { style: S.commentLabel }, t('xuSays')),
              h('div', { style: S.commentText }, comment),
            )
          : null,
        h(
          'div',
          { style: S.cardActions },
          h(
            'button',
            { type: 'button', style: S.action, onClick: () => onRead(entry), disabled: busy },
            busy ? t('reading') : t('readByPet'),
          ),
          h(
            'button',
            { type: 'button', style: S.actionDanger, onClick: () => onDelete(entry), disabled: deleting },
            deleting ? t('deleting') : t('delete'),
          ),
        ),
      )
    }

    function DiaryPage({ t }) {
      const [entries, setEntries] = React.useState([])
      const [phase, setPhase] = React.useState('loading')
      const [error, setError] = React.useState(null)
      const [dir, setDir] = React.useState(FALLBACK_DIR)
      const [draft, setDraft] = React.useState('')
      const [author, setAuthor] = React.useState('你')
      const [saving, setSaving] = React.useState(false)
      const [petBusy, setPetBusy] = React.useState(null)
      const [summary, setSummary] = React.useState(null)
      const [deletingId, setDeletingId] = React.useState(null)
      const [comments, setComments] = React.useState({})
      const scrollRef = React.useRef(null)

      const load = React.useCallback(async (silent) => {
        if (!silent) setPhase('loading')
        try {
          const result = await fetchEntries()
          setEntries(result.entries)
          setDir(result.dir || FALLBACK_DIR)
          setPhase('ready')
          setError(null)
        } catch (error) {
          setError(String(error?.message ?? error))
          setPhase('error')
        }
      }, [])

      const refreshSummary = React.useCallback(async () => {
        try {
          const response = await fetch(SUMMARY_ROUTE + '&t=' + Date.now(), { cache: 'no-store' })
          const result = await response.json().catch(() => null)
          if (result && result.ok === true) setSummary(result)
        } catch {
          // 拿不到状态就当未知，按钮仍可点（服务端还会再挡一次）
        }
      }, [])

      React.useEffect(() => {
        load(false)
        refreshSummary()
      }, [load, refreshSummary])

      const saveManual = React.useCallback(async () => {
        const text = draft.trim()
        if (text === '' || saving) return
        setSaving(true)
        setError(null)
        try {
          await createEntry(text, author)
          setDraft('')
          await load(true)
          if (scrollRef.current) scrollRef.current.scrollTop = 0
        } catch (error) {
          setError(String(error?.message ?? error))
        } finally {
          setSaving(false)
        }
      }, [draft, author, saving, load])

      const writeSummary = React.useCallback(async () => {
        if (petBusy || (summary && summary.exists === true)) return
        setPetBusy('summary')
        setError(null)
        try {
          const response = await fetch(SUMMARY_ROUTE, {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: '{}',
          })
          const result = await response.json().catch(() => null)
          if (result && result.ok === true) {
            await load(true)
            await refreshSummary()
            if (scrollRef.current) scrollRef.current.scrollTop = 0
          } else if (result && result.reason === 'too-early') {
            setError(t('summaryTooEarly') + '（' + String(result.messages ?? 0) + '/' + String(result.minMessages ?? 4) + '）')
          } else if (result && result.reason === 'summary-exists') {
            await refreshSummary()
            setError(t('summaryDone') + (result.at ? '（' + result.at + '）' : ''))
          } else if (result && result.reason === 'busy') {
            setError(t('summaryBusy'))
          } else {
            throw new Error((result && (result.message || result.reason)) || 'HTTP ' + response.status)
          }
        } catch (error) {
          setError(String(error?.message ?? error))
        } finally {
          setPetBusy(null)
        }
      }, [petBusy, summary, load, refreshSummary, t])

      const writeByPet = React.useCallback(async () => {
        if (petBusy) return
        setPetBusy('write')
        setError(null)
        try {
          const response = await fetch('/dsh-pet-7340/diary?pet=main&surface=any', {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: '{}',
          })
          const result = await response.json().catch(() => null)
          if (!response.ok || result === null || result.ok !== true) {
            throw new Error((result && (result.message || result.reason)) || 'HTTP ' + response.status)
          }
          await load(true)
          if (scrollRef.current) scrollRef.current.scrollTop = 0
        } catch (error) {
          setError(String(error?.message ?? error))
        } finally {
          setPetBusy(null)
        }
      }, [petBusy, load])

      const readByPet = React.useCallback(
        async (entry) => {
          if (petBusy) return
          setPetBusy(entry.id)
          setError(null)
          setComments((previous) => ({ ...previous, [entry.id]: null }))
          try {
            const whose = entry.author === '絮' ? '你' : '我'
            const prompt = `这是${whose}写于 ${formatFull(entry.date)} 的粉色日记：\n\n${entry.content}\n\n读完后，用两三句话说说你现在的感受。只回复感受，不要复述日记。`
            const result = await petChat(prompt)
            setComments((previous) => ({ ...previous, [entry.id]: result.text.trim() }))
          } catch (error) {
            setComments((previous) => ({
              ...previous,
              [entry.id]: t('readFailed') + '：' + String(error?.message ?? error),
            }))
          } finally {
            setPetBusy(null)
          }
        },
        [petBusy, t],
      )

      const removeEntry = React.useCallback(
        async (entry) => {
          if (deletingId) return
          if (!window.confirm(t('confirmDelete'))) return
          setDeletingId(entry.id)
          setError(null)
          try {
            await deleteEntry(entry.id)
            setComments((previous) => {
              const next = { ...previous }
              delete next[entry.id]
              return next
            })
            await load(true)
          } catch (error) {
            setError(String(error?.message ?? error))
          } finally {
            setDeletingId(null)
          }
        },
        [deletingId, load, t],
      )

      const header = h(
        'div',
        { style: S.header },
        h(
          'div',
          { style: S.headerText },
          h(
            'div',
            { style: S.titleRow },
            h('span', { style: S.titleIcon }, h(DiaryIcon, { size: 22 })),
            h('h1', { style: S.title }, t('title')),
          ),
          h('div', { style: S.subtitle }, t('subtitle')),
          h('div', { style: S.path }, dir),
          h('div', { style: S.autoNote }, t('autoNote')),
        ),
        h(
          'div',
          { style: S.headerActions },
          h(
            'button',
            { type: 'button', style: S.primary, onClick: writeByPet, disabled: Boolean(petBusy) },
            petBusy === 'write' ? t('writing') : t('writeForMe'),
          ),
          h(
            'button',
            {
              type: 'button',
              style: S.ghost,
              onClick: writeSummary,
              disabled: Boolean(petBusy) || Boolean(summary && summary.exists === true),
              title: summary && summary.exists === true && summary.at ? t('summaryDone') + ' ' + summary.at : undefined,
            },
            petBusy === 'summary'
              ? t('summarizing')
              : summary && summary.exists === true
                ? t('summaryDone')
                : t('summaryForMe'),
          ),
          h(
            'button',
            { type: 'button', style: S.ghost, onClick: () => load(false), disabled: phase === 'loading' },
            phase === 'loading' ? t('refreshing') : t('refresh'),
          ),
        ),
      )

      const meta =
        phase === 'ready' && entries.length > 0
          ? h(
              'div',
              { style: S.meta },
              h('span', null, entries.length + ' ' + t('count')),
              h('span', null, t('updated') + ' ' + formatEntryDate(entries[0].date)),
            )
          : null

      let body
      if (phase === 'loading' && entries.length === 0) {
        body = h('div', { style: S.notice }, t('loading'))
      } else if (phase === 'error') {
        body = h(
          'div',
          { style: S.errorCard },
          h('div', { style: S.errorTitle }, t('errorTitle')),
          h('div', { style: S.path }, dir),
          error ? h('div', { style: S.errorText }, error) : null,
          h(
            'button',
            { type: 'button', style: S.primary, onClick: () => load(false) },
            t('retry'),
          ),
        )
      } else if (entries.length === 0) {
        body = h(
          'div',
          { style: S.empty },
          h('div', { style: S.emptyIcon }, h(DiaryIcon, { size: 36 })),
          h('div', { style: S.emptyTitle }, t('emptyTitle')),
          h('div', { style: S.emptyText }, t('emptyText')),
          h(
            'button',
            { type: 'button', style: S.primary, onClick: writeByPet, disabled: Boolean(petBusy) },
            petBusy === 'write' ? t('writing') : t('emptyAction'),
          ),
        )
      } else {
        body = h(
          'div',
          { style: S.list },
          entries.map((entry) =>
            h(EntryCard, {
              key: entry.id,
              t,
              entry,
              comment: comments[entry.id],
              busy: petBusy === entry.id,
              deleting: deletingId === entry.id,
              onRead: readByPet,
              onDelete: removeEntry,
            }),
          ),
        )
      }

      const composer = h(
        'div',
        { style: S.composerBar },
        h(
          'div',
          { style: S.composerInner },
          h(
            'div',
            { style: S.composerTop },
            h('span', { style: S.composerLabel }, t('authorLabel')),
            h(
              'div',
              { style: S.toggle },
              h(
                'button',
                {
                  type: 'button',
                  style: author === '你' ? S.toggleActive : S.toggleIdle,
                  onClick: () => setAuthor('你'),
                },
                t('you'),
              ),
              h(
                'button',
                {
                  type: 'button',
                  style: author === '絮' ? S.toggleActive : S.toggleIdle,
                  onClick: () => setAuthor('絮'),
                },
                t('xu'),
              ),
            ),
          ),
          error ? h('div', { style: S.errorText }, error) : null,
          h(
            'div',
            { style: S.composerRow },
            h('textarea', {
              value: draft,
              rows: 2,
              maxLength: 20000,
              placeholder: t('placeholder'),
              style: S.textarea,
              onChange: (event) => setDraft(event.target.value),
              onKeyDown: (event) => {
                if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
                  event.preventDefault()
                  saveManual()
                }
              },
            }),
            h(
              'button',
              {
                type: 'button',
                style: draft.trim() === '' ? { ...S.save, ...S.saveDisabled } : S.save,
                onClick: saveManual,
                disabled: draft.trim() === '' || saving,
              },
              saving ? t('saving') : t('save'),
            ),
          ),
        ),
      )

      return h(
        'div',
        { style: S.page },
        h('div', { style: S.headerArea }, h('div', { style: S.wrap }, header)),
        h(
          'div',
          { ref: scrollRef, style: S.scroll },
          h('div', { style: S.wrap }, meta, body),
        ),
        composer,
      )
    }

    const S = {
      page: {
        height: '100%',
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        boxSizing: 'border-box',
        paddingTop: 'calc(var(--dsh-frame-top-clearance, 48px) + 18px)',
        color: 'inherit',
        overflow: 'hidden',
      },
      headerArea: { flex: 'none', padding: '0 30px 8px' },
      scroll: { flex: '1 1 auto', minHeight: 0, overflowY: 'auto', padding: '0 30px 30px' },
      wrap: { maxWidth: 880, margin: '0 auto', width: '100%' },
      header: { display: 'flex', alignItems: 'flex-start', gap: 18, flexWrap: 'wrap' },
      headerText: { flex: 1, minWidth: 260 },
      titleRow: { display: 'flex', alignItems: 'center', gap: 9 },
      titleIcon: { display: 'flex', color: PINK },
      title: { margin: 0, fontSize: 22, lineHeight: 1.25, fontWeight: 600, letterSpacing: '-0.01em' },
      subtitle: { marginTop: 4, fontSize: 12, opacity: 0.55 },
      path: {
        marginTop: 6,
        fontSize: 11.5,
        opacity: 0.5,
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
      },
      autoNote: {
        marginTop: 5,
        fontSize: 11,
        opacity: 0.42,
      },
      headerActions: { display: 'flex', gap: 9, alignItems: 'center', flex: 'none', paddingTop: 4 },
      primary: {
        appearance: 'none',
        border: 'none',
        borderRadius: 10,
        background: PINK,
        color: '#ffffff',
        padding: '8px 14px',
        fontSize: 13,
        fontWeight: 500,
        lineHeight: 1.4,
        cursor: 'pointer',
        boxShadow: '0 2px 8px rgba(236,72,153,0.22)',
      },
      ghost: {
        appearance: 'none',
        border: '1px solid rgba(236,72,153,0.28)',
        borderRadius: 10,
        background: 'transparent',
        color: 'inherit',
        padding: '7px 12px',
        fontSize: 12.5,
        lineHeight: 1.4,
        cursor: 'pointer',
      },
      meta: { display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 11.5, opacity: 0.55, margin: '16px 0 14px' },
      list: { display: 'flex', flexDirection: 'column', gap: 14 },
      card: {
        border: '1px solid rgba(236,72,153,0.20)',
        background: 'rgba(244,114,182,0.055)',
        borderRadius: 16,
        padding: '16px 18px 12px',
      },
      cardHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 9 },
      cardDate: { fontSize: 12.5, opacity: 0.55, fontWeight: 500 },
      chipXu: {
        flex: 'none',
        fontSize: 11,
        lineHeight: 1.6,
        padding: '1px 9px',
        borderRadius: 999,
        background: 'rgba(236,72,153,0.14)',
        color: PINK_DARK,
        border: '1px solid rgba(236,72,153,0.24)',
      },
      chipYou: {
        flex: 'none',
        fontSize: 11,
        lineHeight: 1.6,
        padding: '1px 9px',
        borderRadius: 999,
        background: 'rgba(127,127,127,0.10)',
        color: 'inherit',
        border: '1px solid rgba(127,127,127,0.18)',
        opacity: 0.7,
      },
      cardText: {
        fontSize: 'var(--dsh-content-font-size, 14px)',
        lineHeight: 1.85,
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
      },
      comment: {
        marginTop: 12,
        padding: '10px 12px',
        borderLeft: '3px solid ' + PINK,
        background: 'rgba(236,72,153,0.07)',
        borderRadius: '0 10px 10px 0',
      },
      commentLabel: { fontSize: 11, fontWeight: 600, color: PINK_DARK, marginBottom: 4 },
      commentText: { fontSize: 13, lineHeight: 1.7, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
      cardActions: {
        display: 'flex',
        gap: 16,
        marginTop: 13,
        paddingTop: 10,
        borderTop: '1px dashed rgba(236,72,153,0.22)',
      },
      action: {
        appearance: 'none',
        border: 'none',
        background: 'transparent',
        color: PINK_DARK,
        padding: 0,
        fontSize: 12,
        lineHeight: 1.5,
        cursor: 'pointer',
      },
      actionDanger: {
        appearance: 'none',
        border: 'none',
        background: 'transparent',
        color: 'inherit',
        opacity: 0.45,
        padding: 0,
        fontSize: 12,
        lineHeight: 1.5,
        cursor: 'pointer',
      },
      empty: {
        marginTop: 26,
        padding: '36px 24px 32px',
        borderRadius: 18,
        border: '1.5px dashed rgba(236,72,153,0.30)',
        background: 'rgba(244,114,182,0.045)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 10,
        textAlign: 'center',
      },
      emptyIcon: { display: 'flex', color: PINK, opacity: 0.55 },
      emptyTitle: { fontSize: 16, fontWeight: 600 },
      emptyText: { fontSize: 12.5, opacity: 0.55, lineHeight: 1.7, marginBottom: 4 },
      notice: {
        marginTop: 28,
        padding: '22px 18px',
        borderRadius: 12,
        border: '1px dashed rgba(236,72,153,0.28)',
        fontSize: 13,
        opacity: 0.65,
        textAlign: 'center',
      },
      errorCard: {
        marginTop: 24,
        padding: '18px 18px 16px',
        borderRadius: 14,
        border: '1px solid rgba(236,72,153,0.25)',
        background: 'rgba(236,72,153,0.06)',
      },
      errorTitle: { fontSize: 14, fontWeight: 600, marginBottom: 6 },
      errorText: { fontSize: 12, color: '#d9534f', lineHeight: 1.6, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
      composerBar: {
        flex: 'none',
        borderTop: '1px solid rgba(236,72,153,0.22)',
        background: 'rgba(244,114,182,0.05)',
        padding: '10px 30px 16px',
      },
      composerInner: { maxWidth: 880, margin: '0 auto' },
      composerTop: { display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 },
      composerLabel: { fontSize: 11.5, opacity: 0.55 },
      toggle: { display: 'flex', gap: 2, padding: 2, borderRadius: 999, background: 'rgba(127,127,127,0.09)' },
      toggleActive: {
        appearance: 'none',
        border: 'none',
        borderRadius: 999,
        background: PINK,
        color: '#ffffff',
        padding: '2px 12px',
        fontSize: 11.5,
        lineHeight: 1.8,
        cursor: 'pointer',
      },
      toggleIdle: {
        appearance: 'none',
        border: 'none',
        borderRadius: 999,
        background: 'transparent',
        color: 'inherit',
        opacity: 0.6,
        padding: '2px 12px',
        fontSize: 11.5,
        lineHeight: 1.8,
        cursor: 'pointer',
      },
      composerRow: { display: 'flex', alignItems: 'flex-end', gap: 10 },
      textarea: {
        flex: 1,
        minWidth: 0,
        minHeight: 76,
        maxHeight: 220,
        boxSizing: 'border-box',
        resize: 'none',
        padding: '11px 14px',
        borderRadius: 12,
        border: '1px solid rgba(236,72,153,0.28)',
        background: 'transparent',
        color: 'inherit',
        fontSize: 'var(--dsh-content-font-size, 14px)',
        lineHeight: 1.65,
        fontFamily: 'inherit',
        outline: 'none',
      },
      save: {
        flex: 'none',
        appearance: 'none',
        border: 'none',
        borderRadius: 11,
        background: PINK,
        color: '#ffffff',
        height: 42,
        padding: '0 18px',
        fontSize: 13,
        fontWeight: 500,
        cursor: 'pointer',
      },
      saveDisabled: { background: 'rgba(236,72,153,0.22)', color: 'rgba(255,255,255,0.75)', cursor: 'default' },
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'xu-pink-diary: dictionaries')
        const t = ctx.locale.bind(NS)
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register(
            {
              name: 'sidebar.panellist',
              id: PANEL_ID,
              order: 41,
              locale: NS,
              label: () => t('panel'),
            },
            DiaryIcon,
          ),
        )
        ctx.slots.inject('main', () =>
          ctx.slots.register(
            {
              name: 'main',
              key: PANEL_ID,
              locale: NS,
              inject: () => ({ t }),
            },
            DiaryPage,
          ),
        )
      },
    }
		})();


		function apply(ctx) {
			ctx.effect(() => ctx.locale.register(NS, {
				zh,
				en
			}), "dsh-pet: dictionaries");
			const t = ctx.locale.bind(NS);
			ctx.provide("petApi7340", {
				pose: readPose,
				progress: readProgress
			});
			ctx.effect(() => initNotify({ openSession: (sessionId) => ctx.get?.("uiWorkspace")?.openSession?.(sessionId) }), "dsh-pet: notifications");
			ctx.effect(() => {
				const commandUi = ctx.get?.("commandUi");
				if (!commandUi || typeof commandUi.decorate !== "function") {
					console.warn("[dsh-pet] 命令选择框不可用：commandUi 服务缺失（/pet 仍可手输 id 或名字）");
					return () => {};
				}
				return commandUi.decorate({
					name: "pet",
					available: () => true,
					ui: {
						kind: "popupSelect",
						options: async () => petBridge.current.map((p) => ({
							id: p.id,
							label: p.name || p.id,
							detail: (p.assetRoot && p.assetRoot !== p.id ? p.assetRoot + " / " : "") + p.id
						})),
						onSelect: async (option, session) => {
							await ctx.remote?.commands?.execute(session.sessionId, "/pet " + option.id, []);
						}
					}
				});
			}, "dsh-pet: /pet picker");
			ctx.effect(() => {
				const commandUi = ctx.get?.("commandUi");
				const icons = primitives;
				if (commandUi === void 0 || icons === void 0) {
					console.warn("[dsh-pet] 命令图标不可用（命令本身仍可用，只是没有图标）");
					return () => {};
				}
				return installCommandFaces(commandUi, new Map([
					["chat", {
						label: () => t("cmd.chat"),
						icon: icons.IconQueueOutlineRegular
					}],
					["pet", {
						label: () => t("cmd.pet"),
						icon: icons.IconUsersOutlineRegular
					}],
					["balance", {
						label: () => t("cmd.balance"),
						icon: icons.IconGaugeOutlineRegular
					}]
				]));
			}, "dsh-pet: command faces");
			ctx.effect(() => {
				const renderIcon = renderIconSvg;
				const icon = primitives?.IconSlidersTwoOutlineMedium;
				if (renderIcon === void 0 || icon === void 0) {
					console.warn("[dsh-pet] 设置页导航图标不可用（那一行仍是齿轮）");
					return () => {};
				}
				return installSectionNavIcon({
					label: () => t("nav"),
					renderSvg: () => renderIcon(icon)
				});
			}, "dsh-pet: settings nav icon");
			ctx.slots.inject("shell.overlay", function* () {
				yield ctx.slots.register({
					name: "shell.overlay",
					id: "pet",
					order: 1e3
				}, () => h(PetMulti, {}));
			});
			const PetConfigSection = makePetConfigSection({
				h,
				useState,
				useEffect,
				useRef,
				useCallback,
				t
			});
			ctx.slots.inject("settings.section", function* () {
				yield ctx.slots.register({
					name: "settings.section",
					id: "pet-config",
					order: 30,
					label: () => t("nav"),
					inject: () => ({ t })
				}, PetConfigSection);
			});
			try {
				const SidebarChatPanel = makeSidebarChatPanel({
					h,
					useState,
					useEffect,
					useRef,
					memeImageUrl,
					t
				});
				const SidebarChatIcon = ({ size = 24 } = {}) => h("svg", {
					width: size,
					height: size,
					viewBox: "0 0 24 24",
					fill: "none",
					"aria-hidden": "true",
					children: [
						h("path", {
							key: "bubble",
							d: "M5.5 5.25h13a2.25 2.25 0 0 1 2.25 2.25v7.5a2.25 2.25 0 0 1-2.25 2.25H11.5l-4.25 3v-3h-1.75a2.25 2.25 0 0 1-2.25-2.25V7.5a2.25 2.25 0 0 1 2.25-2.25Z",
							stroke: "currentColor",
							strokeWidth: 1.5,
							strokeLinejoin: "round"
						}),
						h("path", {
							key: "lines",
							d: "M7.5 9.25h9M7.5 12.25h6",
							stroke: "currentColor",
							strokeWidth: 1.5,
							strokeLinecap: "round"
						})
					]
				});
				ctx.effect(() => {
					const disposeCss = injectSidebarChatCss();
					let disposeTab = () => {};
					try {
						disposeTab = registerSidebarChatTab(ctx, {
							id: SIDEBAR_CHAT_TAB_ID,
							kind: SIDEBAR_CHAT_TAB_KIND,
							title: () => t("sidebarChatTitle"),
							component: SidebarChatPanel,
							guide: [{
								id: "pet-chat",
								order: 400,
								title: () => t("sidebarChatTitle"),
								description: () => t("sidebarChatGuide"),
								icon: SidebarChatIcon
							}]
						});
					} catch (registerError) {
						console.error("[dsh-pet] 右侧栏对话面板注册失败（已忽略，不影响启动）：", registerError);
					}
					return () => {
						try {
							disposeTab();
						} finally {
							disposeCss();
						}
					};
				}, "dsh-pet: sidebar chat tab");
			} catch (initError) {
				console.error("[dsh-pet] 右侧栏对话面板初始化失败（已忽略，不影响启动）：", initError);
			}
			try {
				xuPinkDiaryPanel.apply(ctx);
			} catch (error) {
				console.error("[dsh-pet] pink diary panel registration failed (ignored, startup continues):", error);
			}
		}
		module.exports = {
			apply,
			inject,
			name
		};
		return module.exports;
	};
}

//#endregion
//#region src/client/index.ts
window.__ModuleLoader__.load({
	id: "dsh-xilian-core",
	factory: makeFactory()
});

//#endregion
})();
