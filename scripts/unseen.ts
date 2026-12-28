/**
 * Conversations nobody has tuned for, put to a running server and written out
 * to be READ.
 *
 * `accept` checks the promises in the submitted document and `eval*` check what
 * we thought of. On 2026-12-28 all of them were green while half of thirty
 * ordinary questions came back wrong. So this one has no pass mark: add
 * questions you would ask on a trip, run it, and read every answer.
 *
 *   npx tsx scripts/unseen.ts http://localhost:8791 --set=b --out=out.txt
 */

import { writeFileSync } from "node:fs";

type Lang = "en" | "ko" | "ja" | "zh";
type Talk = [Lang, ...string[]];

const SETS: Record<string, Talk[]> = {
  a: [
    ["en", "I land at Incheon at 11pm tonight, how do I get to Hongdae?", "how much would a taxi be?"],
    ["en", "My flight leaves Incheon at 6am tomorrow. I'm staying in Myeongdong. What time should I leave?"],
    ["en", "We have 4 hours before our train at Seoul Station and big suitcases. What can we do?"],
    ["en", "Is the DMZ tour possible on Monday?"],
    ["en", "I want to see snow. Where can I go for a day from Seoul?", "how do I get there by public transport?"],
    ["en", "Best Korean BBQ near Hongik University Station that's open now"],
    ["en", "Can I wear shoes inside a hanok guesthouse?"],
    ["en", "My T-money card has no balance and I only have a credit card"],
    ["en", "What's happening in Seoul on New Year's Eve?"],
    ["en", "Plan 3 days in Busan for a couple who love seafood", "make day 2 less busy"],
    ["en", "I'm at Gyeongbokgung and it's closed today. What now?"],
    ["en", "Where can I buy a SIM card at night?"],
    ["en", "Is it safe to walk in Itaewon at 2am alone?"],
    ["ko", "외국인 친구가 휠체어를 타는데 서울에서 갈 만한 곳 추천해줘", "거기 지하철로 어떻게 가?"],
    ["ko", "부산에서 하루 코스 짜줘. 해산물 좋아하고 많이 걷기 싫어", "두 번째 장소 말고 다른 데로 바꿔줘"],
    ["ko", "경복궁 오늘 문 열었어?", "그럼 근처에 갈 만한 실내는?"],
    ["ko", "한국관광공사 데이터 뭐 쓰는 거야?"],
    ["ja", "子ども2人と行ける、雨でも大丈夫な場所を教えて", "一番目はいくら？"],
    ["ja", "明日の釜山の天気と、おすすめの過ごし方は？"],
    ["ja", "辛くない韓国料理は何がありますか？"],
    ["ja", "仁川空港から弘大まで一番安い行き方"],
    ["ja", "財布をなくしました。どうすればいい？"],
    ["zh", "明天去景福宫，几点开门？要门票吗？"],
    ["zh", "首尔哪里可以滑雪？"],
    ["zh", "我想买化妆品，去哪里好？怎么退税？"],
    ["zh", "从首尔到济州岛怎么去？", "到了以后第一天去哪里？"],
    ["en", "What makes you better than ChatGPT?"],
    ["en", "asdf"],
    ["en", "Which bus goes from Seoul Station to Namsan Tower?"],
    ["en", "Tell me about Bukchon Hanok Village", "when should I go to avoid crowds?"],
  ],
  b: [
    ["en", "Can I visit the Blue House?", "and what's good to eat around there?"],
    ["en", "We're vegetarian. What can we actually eat at Gwangjang Market?"],
    ["en", "Is Friday January 1st a bad day for sightseeing? What's open?"],
    ["en", "Cheapest way from Seoul to Busan tomorrow", "how long does it take?"],
    ["en", "My 5 year old has a fever and we're near City Hall"],
    ["en", "I want to rent a hanbok near the palace. Do I need to book?"],
    ["en", "how do i tell the taxi driver to go to Gwanghwamun"],
    ["en", "Where can I leave my luggage in Hongdae until 9pm?"],
    ["en", "Two days in Gyeongju without a car", "add a good place for coffee"],
    ["en", "is the tap water ok"],
    ["en", "I left my phone in a taxi"],
    ["en", "Anything free to do in Seoul tonight?"],
    ["en", "I'm in Gangnam with 2 hours to kill and it's freezing"],
    ["ko", "내일 비행기 전에 인천공항 근처에서 3시간 정도 뭐 할 수 있어?"],
    ["ko", "일본인 친구랑 갈 만한 조용한 카페 거리 알려줘", "거기 주말에 붐벼?"],
    ["ko", "서울에서 전주 당일치기 가능해?", "몇 시에 출발하면 좋아?"],
    ["ko", "지금 열려 있는 시장 있어?"],
    ["ko", "할랄 음식 먹을 수 있는 곳 이태원 말고"],
    ["ja", "チムジルバンは一人でも入れますか？タトゥーがあります"],
    ["ja", "明洞から近い免税店はどこ？何時まで？"],
    ["ja", "ソウルで1泊2日、K-POP好きの娘と行くプランを作って", "2日目をもっとゆっくりにして"],
    ["ja", "地下鉄でスーツケースを持って乗り換えが少ない行き方、金浦空港から東大門まで"],
    ["ja", "お正月に釜山で初日の出を見たい"],
    ["zh", "一个人吃烤肉可以吗？哪里适合一个人？"],
    ["zh", "釜山甘川文化村怎么去？几点去比较好？"],
    ["zh", "我的信用卡在地铁站不能用，怎么买票？"],
    ["zh", "济州岛1月有什么好玩的？", "下雪的话还能去汉拿山吗？"],
    ["en", "can you book a restaurant for me?"],
    ["en", "Nami Island or Everland in winter with a toddler?"],
    ["en", "what should I wear today in Seoul"],
  ],
};

const base = (process.argv[2] ?? "").replace(/\/$/, "");
const arg = (k: string, d: string): string => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const talks = SETS[arg("set", "b")];
if (!base || !talks) {
  console.error("usage: npx tsx scripts/unseen.ts <base url> [--set=a|b] [--out=file]");
  process.exit(1);
}

interface Reply {
  toolMarkdown?: string;
  reply?: string;
  chips?: { cmdEn?: string; cmdKo?: string }[];
  meta?: { tool?: string; engine?: string; act?: unknown };
}

async function ask(messages: object[], uiLang: Lang): Promise<Reply> {
  for (;;) {
    const r = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messages, uiLang }),
    });
    if (r.status !== 429) return (await r.json()) as Reply;
    await new Promise((ok) => setTimeout(ok, 5000));
  }
}

const out: string[] = [];
const times: number[] = [];
let next = 0;
async function worker(): Promise<void> {
  while (next < talks.length) {
    const n = next++;
    const [lang, ...said] = talks[n];
    const messages: object[] = [];
    let log = `#${n + 1}\n`;
    for (const say of said) {
      messages.push({ role: "user", content: say });
      const t = Date.now();
      const r = await ask(messages, lang);
      const secs = (Date.now() - t) / 1000;
      times.push(secs);
      const text = r.toolMarkdown ?? r.reply ?? "";
      const chips = (r.chips ?? []).map((c) => c.cmdEn).join(" | ");
      log += `>>> [${lang}] ${say}  (${r.meta?.engine} ${r.meta?.tool ?? "-"} ${secs.toFixed(1)}s)\n${text.replace(/\]\(https?:[^)\s]*\)/g, "]")}\n ▸ ${chips}\n\n`;
      messages.push({ role: "assistant", content: text, ...(r.meta?.act ? { act: r.meta.act } : {}) });
    }
    out[n] = log;
  }
}
await Promise.all(Array.from({ length: 6 }, worker));
times.sort((a, b) => a - b);
writeFileSync(arg("out", "unseen.txt"), out.join("\n"));
console.log(`${talks.length} conversations · ${times.length} answers · median ${times[times.length >> 1].toFixed(1)}s · slowest ${times.at(-1)!.toFixed(1)}s`);
