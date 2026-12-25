/**
 * Two questions every visitor asks and no search answers.
 *
 * "I'm vegetarian, what can I eat here?" was a payment guide, because the tools
 * know restaurants, dishes and cards but not that question. "Is my KTX late?" was
 * a paragraph about T-money. Both have a short, stable, true answer.
 */

import { understand } from "./understand.js";

type Diet = "vegetarian" | "vegan" | "halal";

export const DIET_TEXT = {
  head: "🥬 **What you can eat in an ordinary Korean restaurant**",
  headHalal: "🕌 **Eating halal in Korea**",
  hidden: "The meat you see is easy to avoid; what is hidden is harder. **Kimchi** is usually made with salted shrimp or fish sauce, and most **soups and stews** start from anchovy or beef broth.",
  order: "**Good things to order**",
  dishes: [
    "**Bibimbap** (비빔밥) — rice with vegetables. Ask for no beef.",
    "**Vegetable gimbap** (야채김밥) — ask for no ham and no fish cake.",
    "**Potato pancake** (감자전) — potato, fried crisp.",
    "**Grilled tofu** (두부구이) — with a soy-based sauce on the side.",
    "**Cold soy-milk noodles** (콩국수) — mostly in summer.",
    "**Temple food** (사찰음식) — cooked without meat, fish or garlic. The safest choice.",
  ],
  halal: [
    "**Itaewon**, around the Seoul Central Mosque, has the most halal restaurants in the country.",
    "Elsewhere, choose **grilled fish** (생선구이) or vegetable dishes, and ask about pork and alcohol in the sauce.",
    "Meat in an ordinary restaurant is not halal-slaughtered, beef and chicken included.",
  ],
  show: "🪧 **Show this to the staff:**",
  egg: "No egg or milk either: **\"계란과 우유도 못 먹어요.\"**",
};
const SAY: Record<Diet, string> = {
  vegetarian: "저는 고기와 해산물을 못 먹어요. 육수와 젓갈도 안 돼요. 먹을 수 있는 메뉴가 있나요?",
  vegan: "저는 고기, 해산물, 계란, 우유를 못 먹어요. 육수와 젓갈도 안 돼요. 먹을 수 있는 메뉴가 있나요?",
  halal: "저는 돼지고기와 술이 들어간 음식을 못 먹어요. 이 음식에 들어가나요?",
};

const WHAT_CAN_I =
  /what (?:can|could|should|do) (?:i|we) (?:eat|order|have)|anything (?:i|we) can eat|(?:is|are) there (?:any)?thing.*eat|easy to (?:eat|find)|뭐\s*(?:를\s*)?먹|먹을\s*수\s*있|먹을\s*만한|何(?:が|を|か)?食べ|食べられる|能吃(?:什么|什麼|到|的)|可以吃(?:什么|什麼|的)|吃(?:什么|什麼)/i;
const A_PLACE = /\b(?:near|around|nearby|where)\b|restaurants?\s+(?:in|near|around)\s+(?!korea|seoul)|근처|주변|어디|맛집|추천|近く|どこ|おすすめ|附近|哪里|哪裡|哪儿|推荐|推薦/i;

/** Which diet, when the question is what they can eat rather than where. */
export function asksWhatICanEat(text: string): Diet | undefined {
  const t = text ?? "";
  if (!WHAT_CAN_I.test(t) || A_PLACE.test(t)) return undefined;
  const diets = understand(t).diets;
  if (diets.length > 1) return undefined;
  return (["vegan", "vegetarian", "halal"] as const).find((d) => diets.includes(d));
}

export function dietCard(diet: Diet): string {
  const t = DIET_TEXT;
  const body = diet === "halal" ? [t.headHalal, "", ...t.halal.map((l) => `- ${l}`)] : [t.head, "", t.hidden, "", t.order, ...t.dishes.map((l) => `- ${l}`)];
  return [...body, "", t.show, `> **"${SAY[diet]}"**`].join("\n");
}

export const TRAIN_TEXT = [
  "🚄 **I can't see live delays for KTX, SRT or other intercity trains**",
  "I have their timetable, not where a train is right now, so I won't guess.",
  "**At the station:** the departure boards show a delay in minutes, in English too.",
  "**On your phone:** the **Korail Talk** app for KTX and ITX, or the **SRT** app, shows it for your train.",
  "**Someone to ask:** **1330**, the free 24-hour Korea Travel Hotline, in your language.",
];

const TRAIN = /\bktx\b|\bsrt\b|\bitx\b|mugunghwa|korail|intercity train|기차|열차|고속철|무궁화호|新幹線|高速鉄道|列車|高铁|高鐵|火车|火車/i;
const STATUS = /delay|on time|\blate\b|cancell?ed|running (?:today|now|normally)|지연|연착|늦|정시|운휴|취소됐|遅れ|遅延|定刻|運休|晚点|晚點|误点|誤點|延误|延誤|准时|準時|停运|停運/i;
export const asksTrainStatus = (text: string): boolean => TRAIN.test(text ?? "") && STATUS.test(text ?? "");
export const trainStatusCard = (): string => [TRAIN_TEXT[0], "", TRAIN_TEXT[1], "", ...TRAIN_TEXT.slice(2).map((l) => `- ${l}`)].join("\n");
