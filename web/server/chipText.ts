/**
 * Our own buttons, in Korean, Japanese and Chinese.
 *
 * A button is a sentence we wrote with a place in it, and tapping it sends that
 * sentence back as a question. Having a model translate it each time cost a
 * round trip, left some in English, produced 案内してくだい, and now and then a
 * sentence our own reader did not recognise. They are a closed set, so they are
 * written here; only what is not here goes to the model.
 */

import type { Lang } from "./router.js";
import { cityName, withLocalNames } from "../../src/lib/localNames.js";
import { STATIONS } from "../../src/lib/places.js";
import { resolveStationFuzzy, romanizeText } from "../../src/lib/romanize.js";

type Row = [RegExp, string, string, string];

const P = "(.+?)";
const row = (en: string, ko: string, ja: string, zh: string): Row => [
  new RegExp(`^${en.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{\}/g, P)}$`, "i"),
  ko,
  ja,
  zh,
];

/** $1, $2: the places, already in the reader's language. */
const ROWS: Row[] = [
  [/^Where do foreign cards work to eat here\?$/, "외국 카드 되는 식당은 어디예요?", "海外カードが使える飲食店はどこ？", "哪些餐厅可以刷外国卡？"],
  row("How do I get from {} to {}?", "$1에서 $2까지 어떻게 가?", "$1から$2への行き方は？", "从$1到$2怎么走？"),
  row("Route from {} to {} by bus", "$1에서 $2까지 버스로 어떻게 가?", "$1から$2までバスで行くには？", "从$1到$2坐公交怎么走？"),
  row("Route from {} to {} by subway", "$1에서 $2까지 지하철로 어떻게 가?", "$1から$2まで地下鉄で行くには？", "从$1到$2坐地铁怎么走？"),
  row("Route from {} to {}", "$1에서 $2까지 가는 길", "$1から$2への行き方", "从$1到$2怎么走"),
  row("From {} to {}", "$1에서 $2까지", "$1から$2まで", "从$1到$2"),
  row("Route to {}", "$1 가는 길", "$1への行き方", "怎么去$1"),
  row("How do I get to one of these?", "여기 어떻게 가?", "ここへの行き方は？", "这里怎么去？"),
  row("How do I get there?", "거기 어떻게 가?", "そこへの行き方は？", "那里怎么去？"),
  row("How do I get to {}?", "$1 어떻게 가?", "$1への行き方は？", "怎么去$1？"),
  row("Is one of these open right now?", "이 중에 지금 열려 있는 곳 있어?", "この中で今開いているところは？", "这些里面哪个现在开着？"),
  row("Is {} open right now?", "$1 지금 열었어?", "$1は今開いていますか？", "$1现在开门吗？"),
  row("Is {} good to go now?", "$1 지금 가도 돼?", "$1は今行っても大丈夫？", "$1现在适合去吗？"),
  row("Where to eat near {}?", "$1 근처 맛집 추천해줘", "$1の近くのおすすめグルメは？", "$1附近有什么好吃的？"),
  row("Where to eat in {} with a foreign card?", "$1에서 해외 카드 되는 식당", "$1で海外カードが使える飲食店は？", "$1有哪些餐厅可以刷外国卡？"),
  row("Where can I eat in {} with a foreign card?", "$1에서 해외 카드 되는 식당", "$1で海外カードが使える飲食店は？", "$1有哪些餐厅可以刷外国卡？"),
  row("What are {}'s famous spots & shops?", "$1 유명한 곳 알려줘", "$1の有名スポットとお店は？", "$1有哪些有名的景点和店铺？"),
  row("What's a popular {} course for my style?", "$1 추천 코스 짜줘", "$1のおすすめコースは？", "推荐一条$1的行程"),
  row("What's good in {} right now?", "$1 지금 뭐가 좋아?", "$1で今おすすめは？", "$1现在有什么推荐？"),
  row("Things to see in {}", "$1 볼거리", "$1の見どころ", "$1有什么好看的"),
  row("Guide me around this area", "이 동네 안내해줘", "この辺りを案内して", "介绍一下这一带"),
  row("How do I get a taxi without a Korean number?", "한국 번호 없이 택시 부르는 법", "韓国の番号なしでタクシーを呼ぶには？", "没有韩国号码怎么叫出租车？"),
  row("How do I book a restaurant as a tourist?", "관광객이 식당 예약하는 법", "観光客がレストランを予約するには？", "游客怎么预订餐厅？"),
  row("How do I use a Korean-only kiosk?", "한국어 키오스크 쓰는 법", "韓国語だけの注文機の使い方", "只有韩文的点餐机怎么用？"),
  row("Explain a dish from the food stops", "코스에 나온 음식 설명해줘", "コースの料理を説明して", "介绍一下路线里的美食"),
  row("Guide me around {}", "$1 동네 안내해줘", "$1を案内して", "介绍一下$1"),
  row("Where is bus {} in Seoul right now?", "서울 $1번 버스 지금 어디야?", "ソウルのバス$1は今どこ？", "首尔$1路公交现在在哪里？"),
  row("When does bus {} come to {}?", "$1번 버스 $2에 언제 와?", "バス$1は$2にいつ来る？", "$1路公交什么时候到$2？"),
  row("Next train at {}", "$1 다음 지하철 언제야?", "$1の次の電車は？", "$1下一班地铁几点？"),
  row("Track the subway at {}", "$1 다음 지하철 언제야?", "$1の次の電車は？", "$1下一班地铁几点？"),
  row("Show me something else", "다른 거 보여줘", "他のを見せて", "换一个看看"),
  row("Refresh for leaving now", "지금 출발 기준으로 다시", "今出発で更新", "按现在出发刷新"),
  row("Refresh", "다시 확인", "更新", "刷新"),
  row("Try again", "다시 시도", "もう一度試す", "再试一次"),
  row("How do I pay for this?", "이건 어떻게 결제해?", "支払い方法は？", "怎么付款？"),
  row("How do I pay for transit?", "교통비는 어떻게 내?", "交通費の払い方は？", "交通费怎么付？"),
  row("Find a Global ATM near me", "근처 외국인 카드 ATM", "近くの海外カード対応ATM", "附近能用外国卡的ATM"),
  row("What other essentials are nearby?", "근처에 다른 필수시설은?", "近くにほかの生活施設は？", "附近还有哪些生活设施？"),
  row("Essentials near me", "내 주변 필수시설", "近くの生活施設", "附近的生活设施"),
  row("Find a pharmacy near me", "내 주변 약국", "近くの薬局", "附近的药店"),
  row("Find foreigner-friendly places to eat", "외국인이 가기 좋은 식당", "外国人が入りやすい飲食店", "适合外国人的餐厅"),
  row("Any free official guided tours for these?", "무료 도보해설 투어 있어?", "無料の公式ガイドツアーはある？", "有免费的官方导览吗？"),
  row("Remix this — different persona, days, or theme", "취향·일정 바꿔서 다시 짜줘", "好みや日数を変えて組み直す", "换个风格或天数重新安排"),
  row("When's a better time to visit?", "언제 가면 좋아?", "いつ行くのがいい？", "什么时候去比较好？"),
  row("Plan a transit route instead", "길찾기로 볼래", "ルート検索にする", "改为查路线"),
  row("Plan a transit route", "길찾기", "ルートを調べる", "查路线"),
  row("Tell me about the destination area", "도착지 동네 알려줘", "目的地周辺を教えて", "介绍一下目的地周边"),
  row("Explain a Korean menu item", "한국 메뉴 설명해줘", "韓国のメニューを説明して", "解释韩国菜单"),
];

const STATION_BY_EN = new Map(STATIONS.map((s) => [s.e.toLowerCase(), s]));

/** A place inside a button: ours by its own name, a station by its sign, anything else as it is. */
export function localPlace(name: string, lang: Lang): string {
  if (lang === "en") return name;
  const city = cityName(name, lang);
  if (city) return city;
  // "Mokmyeok Sanbang (목멱산방)": only a Korean reader can do without the first half.
  const sign = /^[^가-힣]+\(([^()]*[가-힣][^()]*)\)$/.exec(name)?.[1];
  if (sign) return lang === "ko" ? sign : name;
  const st = /^(.+?)\s+Station$/i.exec(name);
  const s = st ? STATION_BY_EN.get(st[1].toLowerCase()) : undefined;
  if (s) {
    if (lang === "ko") return /역$/.test(s.k) ? s.k : `${s.k}역`;
    const own = stationName(s, lang);
    if (own) return /[駅站]$/.test(own) ? own : `${own}${lang === "ja" ? "駅" : "站"}`;
  }
  return withLocalNames(name, lang);
}

/** 江南, the way it is written in the question, before カンナム, the way it is read out. */
function stationName(s: (typeof STATIONS)[number], lang: Lang): string | undefined {
  const known = withLocalNames(s.e, lang);
  // Half of it known is no name at all: "東大門 History Culture Park".
  if (known !== s.e && !/[A-Za-z]{3}/.test(known)) return known;
  return lang === "ja" ? s.j : lang === "zh" ? s.z : s.k;
}

const STATION_BY_KO = new Map(STATIONS.map((s) => [s.k.replace(/역$/, ""), s]));

/** Every name the train board may have printed for a station, back to the station. */
const STATION_AS_SAID = new Map(STATIONS.flatMap((s) => [s.e, romanizeText(s.k.replace(/역$/, ""))].map((n) => [n.toLowerCase(), s] as const)));

const BOARD_LINES: Record<string, [string, string, string]> = {
  "Gyeongui–Jungang": ["경의중앙선", "京義・中央線", "京义·中央线"],
  "Airport Railroad (AREX)": ["공항철도", "空港鉄道", "机场铁路"],
  Gyeongchun: ["경춘선", "京春線", "京春线"],
  "Suin–Bundang": ["수인분당선", "水仁・盆唐線", "水仁·盆唐线"],
  Sinbundang: ["신분당선", "新盆唐線", "新盆唐线"],
  "Ui–Sinseol": ["우이신설선", "牛耳新設線", "牛耳新设线"],
  Seohae: ["서해선", "西海線", "西海线"],
  "GTX-A": ["GTX-A", "GTX-A", "GTX-A"],
  Gyeonggang: ["경강선", "京江線", "京江线"],
  Sillim: ["신림선", "新林線", "新林线"],
};

/**
 * The board of next trains, in our own words. Left to the model, "train now at
 * Gongdeok" came back in Chinese as "now heading for Gongdeok".
 */
export function localTrainBoard(text: string, lang: Lang): string {
  if (lang === "en" || !/^🚇 \*\*.+ — next trains\*\*/mu.test(text)) return text;
  const i = lang === "ko" ? 0 : lang === "ja" ? 1 : 2;
  const at = (en: string): string => {
    // The heading has it as they said it: "Hongik University".
    const near = resolveStationFuzzy(en);
    const s = STATION_AS_SAID.get(en.replace(/ Station$/i, "").toLowerCase()) ?? (near.kind === "exact" ? STATION_BY_KO.get(near.item.ko.replace(/역$/, "")) : undefined);
    if (!s) return localPlace(en, lang);
    // The sign at the station itself says 弘大入口, whatever the timetable office calls it.
    if (s.k === "홍대입구" && lang !== "ko") return "弘大入口";
    return (lang === "ko" ? s.k : (stationName(s, lang) ?? en).replace(/\s*[(（].*$/, "")).replace(/(?<=.)[역駅站]$/, "");
  };
  const stn = ["역", "駅", "站"][i];
  return text
    .replace(/^🚇 \*\*(.+) — next trains\*\*/mu, (_a, n: string) => `🚇 **${at(n)}${stn} — ${["다음 열차", "次の電車", "下一班列车"][i]}**`)
    .replace(/^\*\*→ to (.+?)(?: \(via (.+?)\))?(?: \((express|local)\))?\*\*$/gm, (_a, to: string, via?: string, speed?: string) => {
      const how = speed === "express" ? ["급행", "急行", "快车"][i] : speed ? ["완행", "各停", "普通车"][i] : "";
      const by = via ? [` (${at(via)} 방면)`, `（${at(via)}方面）`, `（经${at(via)}）`][i] : "";
      return `**→ ${[`${at(to)}행`, `${at(to)}行き`, `开往${at(to)}`][i]}${by}${how ? ` · ${how}` : ""}**`;
    })
    .replace(/^- (?:Line (\d)|([^:\n]+)): /gm, (all, n?: string, named?: string) => {
      const line = n ? `${n}${["호선", "号線", "号线"][i]}` : BOARD_LINES[named!]?.[i];
      return line ? `- ${line}: ` : all;
    })
    .replace(/: \*\*(\d+) min\*\*/g, (_a, m: string) => `: **${m}${["분 후", "分後", "分钟后"][i]}**`)
    .replace(/ · train now at (.+)$/gm, (_a, n: string) => [` · 지금 ${at(n)}역`, ` · 現在${at(n)}駅`, ` · 列车现在在${at(n)}站`][i])
    .replace("_Tap Refresh on the platform to keep it live._", ["_승강장에서 새로고침을 누르면 최신 정보로 바뀌어요._", "_ホームで「更新」を押すと最新の情報になります。_", "_在站台上点“刷新”即可更新。_"][i])
    .replace(/_…and (\d+) more direction\(s\)[^_]*_/g, (_a, n: string) => ["_…외 $개 방향. '1호선'처럼 노선을 말하면 그 노선만 보여 드려요._", "_…ほか$方面。「1号線」のように路線を言えば、その路線だけ表示します。_", "_…还有$个方向。说出线路（如“1号线”）就只显示那条线。_"][i].replace("$", n));
}

/** "Gangnam (강남)" → "江南 (강남)", "Gangnam Station" → "江南駅": as the platform sign has it. */
export function withLocalStations(text: string, lang: Lang): string {
  if (lang === "en") return text;
  text = localTrainBoard(text, lang);
  // A Korean reader needs only what the stop's sign says, whatever we made of it in English.
  if (lang === "ko") text = text.replace(/^.*(?:🚏|🔔).*$/gmu, (l) => l.replace(/[A-Z][^()*\n·,가-힣]*? \(([가-힣0-9][^()*\n]*)\)/g, "$1"));
  const out = text.replace(/([A-Z][A-Za-z0-9.'’· -]*?)( Station)? \(([가-힣0-9.·]+)\)/g, (all, en: string, st: string | undefined, ko: string) => {
    const s = STATION_BY_KO.get(ko.replace(/역$/, ""));
    if (!s || s.e.toLowerCase() !== en.toLowerCase()) return all;
    if (lang === "ko") return ko;
    const name = stationName(s, lang);
    return name ? `${name}${st && !/[駅站]$/.test(name) ? (lang === "ja" ? "駅" : "站") : ""} (${ko})` : all;
  });
  return out.replace(/(?<![A-Za-z(])([A-Z][A-Za-z.'’]*(?: [A-Z][A-Za-z.'’]*){0,4}) Station(?![A-Za-z])/g, (all, en: string) => {
    const local = localPlace(`${en} Station`, lang);
    return /Station/.test(local) ? all : local;
  });
}

/** The button in the reader's language, or undefined when it is not one of these. */
export function chipText(en: string, lang: Lang): string | undefined {
  if (lang === "en") return en;
  const col = lang === "ko" ? 1 : lang === "ja" ? 2 : 3;
  for (const r of ROWS) {
    const m = r[0].exec(en.trim());
    if (m) return (r[col] as string).replace(/\$(\d)/g, (_x, i: string) => localPlace(m[Number(i)], lang));
  }
  return undefined;
}
