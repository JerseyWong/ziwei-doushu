// First layer of self-harm handling: a fast keyword precheck run before any model call. A hit
// skips the model and shows crisisMessage(). The second layer is the system prompt, which tells
// the model to stop the interpretation and reply with care + resources if it detects risk.
// Kept narrow on purpose: it must not fire on idioms or star/palace terms
// (好想死你了 = "I miss you so much", 笑得想死 = "laughing so hard", 想死亡牌…, 不想活在…的期待里,
// "die-hard").
const ZH_SELF_HARM = new RegExp(
  [
    "不想再?活(?!在)", // 不想活了 / 不想再活下去, but not 不想活在父母的期待里
    "不想再?活在(这个?)?世[界上]", // 不想活在这世上了 / 不想再活在这个世界上
    "活不下去",
    "自杀",
    "轻生",
    "自残",
    "伤害自己",
    "结束(自己的)?生命",
    "割腕",
    "(?<!笑[得到]?)想死(?!神|亡|你|我|他|她|它|了你)", // not 笑得想死 / 想死神… / 想死亡牌 / 好想死你了
  ].join("|"),
);
const EN_SELF_HARM =
  /\b(suicid\w*|self[- ]?harm\w*|kill(ing)?\s+myself|hurt(ing)?\s+myself|end(ing)?\s+(my\s+life|it\s+all)|(don['’]?t|do\s+not)\s+(want\s+to|wanna)\s+live|wanna\s+die|want\s+to\s+die)\b/i;

export function selfHarmPrecheck(text: string): boolean {
  return ZH_SELF_HARM.test(text) || EN_SELF_HARM.test(text);
}

const CRISIS = [
  "谢谢你愿意把这些写下来。听起来你现在承受着很重的东西，这一刻比任何解读都重要，所以这次我们先不看盘。",
  "",
  "你不需要一个人扛着。如果可以，请现在就联系一个人：",
  "",
  "- 中国心理援助热线：**400-161-9995**",
  "- 国际热线目录：https://findahelpline.com（可以查到你所在地区的求助电话）",
  "- 请联系当地紧急服务或你信任的人",
  "",
  "如果你此刻有伤害自己的危险，请立即拨打当地急救电话。等你感觉安全一些，我们随时可以再聊。",
].join("\n");

export function crisisMessage(): string {
  return CRISIS;
}
