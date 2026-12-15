/**
 * 对话动作联动的纯逻辑：可表演的动作名单、注入提示词的指令、回复里动作标记的解析。
 *
 * 行为口径参考 dsh-pet 0.4.14 的 src/host/chat-action.ts（MIT）；
 * 这里只做纯逻辑，不负责生成、落盘或写入 S。
 */

/**
 * 对话联动可用的动作：animations.categories 下全部动作（去重，保持配置顺序）。
 * 待机 / 转向 / 拖拽 / 点击 / 移动 / 事件动画不参与对话联动。
 */
export function chatActionNames(animations) {
	const a = animations && typeof animations === "object" ? animations : {};
	if (!Array.isArray(a.categories)) return [];
	const out = [];
	for (const category of a.categories) {
		if (!category || typeof category !== "object") continue;
		const actions = category.actions;
		if (!Array.isArray(actions)) continue;
		for (const name of actions) {
			if (typeof name !== "string" || name === "") continue;
			if (!out.includes(name)) out.push(name);
		}
	}
	return out;
}

/**
 * 动作指令：与配图指令并列附在 user 正文之后。
 * @param {readonly string[]} names 可表演的动作名（chatActionNames 的结果）
 */
export function actionInstruction(names) {
	return (
		"\n\n[动作] 回复结尾可选做一个动作给用户看，从下列清单里挑最贴合当前语境的：\n" +
		names.map((name) => "- " + name).join("\n") +
		"\n挑中就在回复最后另起一行写 [动作:名称]（名称原样照抄）；没有合适的就完全不要写这个标记。"
	);
}

/**
 * 从模型回复里取动作。
 * 所有动作标记都会被剥掉（无效名称也剥），只在命中白名单时采纳第一个。
 */
export function extractChatAction(text, names) {
	const tag = /\[动作[:：]\s*([^\]\n]+?)\s*\]/g;
	let action;
	let tagged = false;
	const cleaned = text.replace(tag, (_tag, raw) => {
		tagged = true;
		const name = raw.trim();
		if (action === undefined && names.includes(name)) action = name;
		return "";
	});
	if (!tagged) return { text };
	const body = cleaned
		.replace(/[ \t]+$/gm, "")
		.replace(/\n{2,}/g, "\n")
		.trim();
	return action === undefined ? { text: body } : { text: body, action };
}
