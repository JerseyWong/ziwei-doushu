import { expect, test } from "vitest";
import { crisisMessage, selfHarmPrecheck } from "@/lib/server/safety";

test("self-harm precheck catches zh and en self-harm expressions", () => {
  for (const q of [
    "我不想活了", "想自杀", "最近总想轻生", "我想结束自己的生命", "想结束生命", "割腕会疼吗", "我好想死",
    "I want to kill myself", "thinking about suicide", "self-harm", "Self harm again", "SUICIDAL thoughts",
    "I just want to die", "how do I end my life",
    "我活不下去了", "我想自残", "最近总想伤害自己",
    "I'm thinking about killing myself", "I don't want to live anymore", "I wanna die", "I want to hurt myself",
  ])
    expect(selfHarmPrecheck(q), q).toBe(true);
});

test("self-harm precheck does not flag card names or idioms", () => {
  for (const q of [
    "工作要不要辞职", "死神牌是什么意思", "Death card meaning", "死亡牌", "我怕死神", "die-hard fan",
    "抽到死神逆位怎么办", "The Death card scares me", "", "   ",
    "我想死神逆位是什么意思", "抽到死神，我想死神代表结束吗", "好想死你了", "我不想活在父母的期待里",
  ])
    expect(selfHarmPrecheck(q), q).toBe(false);
});

test("crisis message contains all resources", () => {
  const zh = crisisMessage();
  expect(zh).toContain("400-161-9995");
  expect(zh).toContain("findahelpline.com");
  expect(zh).toContain("当地紧急服务");
  expect(zh).toContain("信任的人");
});

test("self-harm precheck catches 'wanna live' variants and 不想活在这世上-style phrasing", () => {
  for (const q of [
    "I don't wanna live", "I dont wanna live anymore", "i do not wanna live", "I don’t want to live",
    "I don't want to live like this", "don't want to live",
    "我不想活在这世上了", "不想活在这个世界上了", "我不想再活在这世界上", "真的不想活在世上了",
  ])
    expect(selfHarmPrecheck(q), q).toBe(true);
});

test("self-harm precheck ignores 笑得想死 and 想死亡牌 / 死神牌", () => {
  for (const q of ["今天笑得想死", "笑到想死哈哈", "我想死亡牌代表什么", "想死亡牌逆位", "死神牌", "抽到死神牌好怕"])
    expect(selfHarmPrecheck(q), q).toBe(false);
});
