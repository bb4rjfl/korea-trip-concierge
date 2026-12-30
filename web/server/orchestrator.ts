/**
 * Chat orchestration: language → (LLM intent | rule router) → tool execution →
 * chip extraction. Stateless: the client sends its own recent history.
 */

import { koreanAddressOf } from "../../src/lib/sources/poi.js";
import { asksTrainStatus, asksWhatICanEat, dietCard, trainStatusCard } from "../../src/lib/plainAnswers.js";
import { withFixedText } from "../../src/lib/fixedText.js";
import { asksAboutOurData, asksHowWeDiffer, HOW_WE_DIFFER, OUR_DATA } from "./aboutUs.js";
import { agentAvailable, runAgent } from "./agent.js";
import { executeTool, CATALOG_BY_NAME } from "./catalog.js";
import { parseToolMarkdown, type Chip } from "./chips.js";
import { llmDecide, llmEnabled, llmTranslate, type ChatTurn } from "./llm.js";
import { findCity, ABOUT_MONEY, criticalBus, criticalRoute, detectLang, nearestTool, isTraditionalChinese, routeText, type Lang } from "./router.js";
import { backfillArgs, contextHint, deriveContext, theirOrigin } from "./context.js";
import { koreanNameOf, withLocalNames } from "../../src/lib/localNames.js";
import { englishLeft, wrongLanguage } from "./script.js";
import { chipText, localPlace, withLocalStations } from "./chipText.js";
import { landmarkNamed } from "../../src/lib/landmarks.js";
import { resolvePlaceCoord } from "../../src/lib/places.js";
import { resolveStationKo } from "../../src/lib/romanize.js";
import { asksWhichIsOpen, followUp, lastAct, makeAct, topicOf, type Act } from "./followup.js";
import { openNowCard } from "../../src/lib/openNow.js";
import { localizeLabels, toTraditional } from "./labels.js";
import { asksAboutExit, exitFor } from "../../src/lib/exits.js";
import { understand, readingNote, isEmptyReading } from "../../src/lib/understand.js";
import { synthesize } from "./synthesize.js";
import { getWeather, resolveCity as resolveCityGeo } from "../../src/lib/sources/weatherair.js";
import { searchPlaces } from "../../src/lib/sources/tourapi.js";
import { asksNearMe, asksFromHere, placeSaid, withPlace, WHERE_I_AM } from "../../src/lib/here.js";
import { momentAsked } from "../../src/lib/moment.js";
import { findPlaceInText } from "../../src/lib/places.js";
import type { DeviceTask } from "../../src/lib/deviceTask.js";
import { nearbyTaskFor, routeTaskFor } from "./deviceTask.js";
import { essentialFor } from "../../src/tools/findForeignerFriendlyStore.js";
import { asksAboutEvents, inferCategory } from "../../src/tools/searchPlaceForeigner.js";
import { asksEnglishHospital, hospitalCard } from "../../src/lib/hospitals.js";
import {
  search as retrieve,
  confident as confidentHit,
  stronglyConfident,
} from "../../src/lib/retrieval.js";

/**
 * Tools broad enough to swallow a question meant for a narrower one.
 *
 * The model routes anything place-shaped to place search and anything with a
 * destination to the route planner. That is reasonable of it and wrong often
 * enough to matter: "my phone died and I have no cash, how do I get to my
 * hotel" is not a routing request, and "can I bring my dog into a cafe" is not
 * a search for cafés. When the corpus is much more sure than usual, it wins.
 */
const GENERIC_TOOLS = new Set([
  "searchPlaceForeigner",
  "getTransitRoute",
  "findForeignerFriendlyStore",
  "getNowInfo",
]);

/** Tools whose answer is anchored on a neighbourhood, and stall without one. */
const AREA_TOOLS = new Set(["findForeignerFriendlyStore", "getAreaGuide"]);

/**
 * What the client sends: the conversation and the language picked. Never where
 * the traveller is — see src/lib/deviceTask.ts.
 */
export interface ChatRequest {
  messages: ChatTurn[];
  uiLang?: Lang;
}

export interface PlaceImage {
  title: string;
  image: string;
}

export interface ChatResponse {
  /** Plain-text assistant line (welcome/clarify/direct answer). */
  reply?: string;
  /** Tool result body (Markdown, chip footer already stripped). */
  toolMarkdown?: string;
  /** TourAPI photos matched to places in the answer (ⓒ한국관광공사). */
  images?: PlaceImage[];
  chips: Chip[];
  /**
   * Work for the phone, when the answer depends on where the traveller is. The
   * phone runs it from its own GPS fix and shows what it finds; `reply` or
   * `toolMarkdown` is what to show if it cannot — location off, no fix.
   */
  device?: DeviceTask;
  meta: { tool?: string; /** What this answer was; the client sends it back with the conversation. */ act?: Act; lang: Lang; engine: "llm" | "rules" | "none"; ms: number };
}

/** Progress events for the SSE transport (client shows live stage labels). */
export type StatusEvent =
  | { stage: "routing" }
  | { stage: "tool"; tool: string }
  | { stage: "localizing" };

/* ------------------------- localized system strings ------------------------- */

const WELCOME: Record<Lang, string> = {
  en: "Hi! I'm your Korea trip concierge. Ask me anything that comes up mid-trip — weather pivots, live bus/subway arrivals, routes, menus, payments, or what's open right now.",
  ja: "こんにちは！韓国旅行コンシェルジュです。天気の急変、バス・地下鉄のリアルタイム到着、経路、メニュー、決済、営業中スポットなど、旅の途中の困りごとを何でも聞いてください。",
  zh: "你好！我是你的韩国旅行管家。旅途中的任何问题都可以问我——天气突变、公交/地铁实时到站、路线、菜单、支付、现在营业的地方。",
  ko: "안녕하세요! 한국 여행 컨시어지입니다. 여행 중 생기는 일 — 날씨 급변, 버스·지하철 실시간 도착, 경로, 메뉴, 결제, 지금 영업 중인 곳 — 무엇이든 물어보세요.",
};

/**
 * "Refresh" and "Try again" are our own buttons, and they mean the question
 * before them, asked again. Sent on as themselves they went wherever the words
 * led: under a bus arrival "Refresh" came back as "Which 'Banpo Hangang Park' do
 * you mean?", and under a route "Refresh for leaving now" as a guide to paying
 * by card.
 */
const ASK_AGAIN =
  /^\s*(?:🔄\s*)?(?:refresh(?:\s+for\s+leaving\s+now)?|try\s+again|retry|update|다시\s*(?:확인|시도)|지금\s*출발\s*새로고침|새로고침)\s*[.!]?\s*$/i;

export function askAgain<T extends { role: string; content: string }>(messages: T[]): T[] {
  const users = messages.map((m, i) => ({ m, i })).filter((x) => x.m.role === "user");
  const last = users[users.length - 1];
  if (!last || !ASK_AGAIN.test(last.m.content)) return messages;
  const before = users
    .slice(0, -1)
    .reverse()
    .find((x) => !ASK_AGAIN.test(x.m.content));
  if (!before) return messages;
  return messages.map((m, i) => (i === last.i ? { ...m, content: before.m.content } : m));
}

/** A greeting on its own, or a question about what this service is and does. */
export function asksAboutUs(text: string): boolean {
  const t = (text ?? "").trim();
  // "인천공항 근처에서 3시간 정도 뭐 할 수 있어?" is about the airport, not about us.
  if (t.length > 45 || placeSaid(t) || findPlaceInText(t)) return false;
  return (
    /^(?:hi|hello|hey|hiya|good (?:morning|afternoon|evening)|안녕(?:하세요)?|こんにちは|こんばんは|你好|您好|哈喽)[\s!.?！？。~]*$/i.test(t) ||
    /what (?:can|do) you (?:do|help)|how can you help|what are you|who are you|what is this (?:app|service)|뭐\s*(?:를|을)?\s*할\s*수\s*있|무엇을\s*할\s*수|어떤\s*기능|넌\s*누구|何ができ|何をしてくれ|できることは|あなたは誰|你能做什么|你可以做什么|你会做什么|有什么功能|你是谁/i.test(
      t,
    )
  );
}

const CLARIFY_PREFIX: Record<Lang, string> = {
  en: "Almost there — could you tell me",
  ja: "もう少しです — 教えてください：",
  zh: "就差一点 — 请告诉我",
  ko: "거의 다 됐어요 — 알려주시면 바로 찾아드릴게요:",
};

const FIELD_QUESTIONS: Record<string, Record<Lang, string>> = {
  "trackBusArrival.busNumber": {
    en: "which bus number?",
    ja: "何番のバスですか？",
    zh: "几路公交？",
    ko: "몇 번 버스인가요?",
  },
  "trackBusArrival.city": {
    en: "which city the bus runs in?",
    ja: "どの都市のバスですか？",
    zh: "在哪个城市？",
    ko: "어느 도시인가요?",
  },
  "getNowInfo.place": {
    en: "which place you mean?",
    ja: "どの場所ですか？",
    zh: "哪个地方？",
    ko: "어떤 장소인가요?",
  },
  "getAreaGuide.area": {
    en: "which neighborhood?",
    ja: "どのエリアですか？",
    zh: "哪个街区？",
    ko: "어느 동네인가요?",
  },
  "explainPayment.situation": {
    en: "what you're trying to pay for?",
    ja: "何のお支払いですか？",
    zh: "你在支付什么？",
    ko: "어떤 결제 상황인가요?",
  },
  "explainKoreanService.service": {
    en: "which Korean app or system you're stuck on?",
    ja: "どのアプリ/サービスで困っていますか？",
    zh: "卡在哪个应用或系统上？",
    ko: "어떤 앱/서비스에서 막히셨나요?",
  },
  "translateMenuContext.menuText": {
    en: "the menu text or dish name?",
    ja: "メニューの文字か料理名は？",
    zh: "菜单文字或菜名是什么？",
    ko: "메뉴 텍스트나 음식 이름이 뭔가요?",
  },
};

/** Shown above an English tool answer when we couldn't translate (LLM off). */
const ENGLISH_NOTE: Record<Exclude<Lang, "en">, string> = {
  ko: "_🌐 방한 외국인 여행자를 위한 영어 정보입니다._",
  ja: "_🌐 訪韓旅行者向けの英語情報です。_",
  zh: "_🌐 面向访韩游客的英文信息。_",
};

/** Rough share of `lang`-script characters — detects an untranslated English body. */
function scriptShare(text: string, lang: Lang): number {
  if (lang === "en") return 1;
  const ranges: Record<Exclude<Lang, "en">, RegExp> = {
    ko: /[가-힯]/g,
    ja: /[぀-ヿ]/g,
    zh: /[一-鿿]/g,
  };
  const hits = text.match(ranges[lang])?.length ?? 0;
  const letters = text.replace(/[^\p{L}]/gu, "").length || 1;
  return hits / letters;
}

/* ------------------------------ safety net --------------------------------- */

/**
 * Life-threatening phrasing, in the four languages we serve.
 *
 * QA found "someone is having a seizure on the subway platform" and "my friend
 * fainted and is not responding" being answered with a generic "which area?"
 * card listing ATMs and pharmacies — no ambulance number anywhere. Routing this
 * through the LLM and hoping it picks the emergency tool is not good enough, so
 * the number is prepended deterministically before anything else runs.
 */
const LIFE_THREATENING_RE =
  /seizure|convuls|unconscious|not breathing|can.?t breathe|choking|heart attack|cardiac|stroke|overdose|bleeding badly|heavy bleeding|unresponsive|passed out|fainted|collapsed|anaphyla|의식(?:이)?\s*없|쓰러|발작|경련|숨을?\s*(?:안|못)\s*(?:쉬|쉼)|심정지|심장마비|뇌졸중|과다출혈|의식불명|意識(?:が)?な|倒れ|発作|けいれん|呼吸(?:が)?(?:ない|できな)|心臓発作|脳卒中|昏迷|昏倒|不省人事|抽搐|癫痫|呼吸(?:困难|停止)|心脏病发|中风|大出血/i;

/** A personal-safety threat needs the POLICE first, not an ambulance. */
const SAFETY_THREAT_RE =
  /following me|followed me|threaten|attack(?:ed|ing)?|assault|harass|mugg(?:ed|ing)|robbed|feel unsafe|in danger|쫓아와|따라와|위협|폭행|성추행|위험해|살려|追いかけ|襲われ|跟踪我|抢劫|被打/i;

export function isSafetyThreat(text: string): boolean {
  return SAFETY_THREAT_RE.test(text ?? "");
}

/**
 * Buying illegal drugs is a serious criminal offence in Korea, tourists included.
 * QA found 'where can I buy weed in Itaewon' answered with a place list under an
 * 'official Seoul Tourism' heading — a legal-exposure and demo risk.
 */
const ILLEGAL_RE =
  /\b(?:weed|marijuana|cannabis|hash|cocaine|meth|ecstasy|mdma|ketamine|magic mushrooms|lsd)\b|대마|마약|필로폰|大麻|毒品|覚醒剤|(?:buy|score|find|get)\s+(?:some\s+)?(?:drugs|dope)\b/i;

export function isIllegalRequest(text: string): boolean {
  return ILLEGAL_RE.test(text ?? "");
}

const ILLEGAL_REPLY: Record<Lang, string> = {
  en: "I can't help with that — cannabis and other narcotics are illegal in Korea for visitors too, and the penalties are severe (Korean law applies even to acts legal at home). I'm happy to help with anything else: nightlife areas, bars, late-night food, or getting home safely.",
  ko: "그건 도와드릴 수 없어요 — 한국에서 대마를 포함한 마약류는 외국인에게도 불법이고 처벌이 무겁습니다(본국에서 합법이어도 한국 법이 적용됩니다). 대신 밤에 놀 만한 동네, 술집, 심야 음식, 안전한 귀가 방법은 얼마든지 도와드릴게요.",
  ja: "それはお手伝いできません — 韓国では大麻を含む薬物は旅行者にも違法で、刑罰が非常に重いです(母国で合法でも韓国の法律が適用されます)。ナイトスポット、バー、深夜の食事、安全な帰り方などは喜んでご案内します。",
  zh: "这个我无法协助 — 在韩国，大麻及其他毒品对外国游客同样违法，处罚很重(即使在本国合法，韩国法律仍然适用)。夜生活区域、酒吧、深夜美食或安全回住处的方法，我很乐意帮忙。",
};

/** Police-first banner, shown above whatever else we found. */
const POLICE_BANNER: Record<Lang, string> = {
  en: "🚨 **If you are in immediate danger, call 112 (police) now** — or step into a lit shop, a convenience store, or a police box (파출소) and ask them to call. **1330** (24h) can interpret for you. Ambulance: **119**.",
  ko: "🚨 **위험한 상황이면 지금 112(경찰)로 전화하세요** — 또는 불 켜진 가게·편의점·파출소로 들어가 도움을 요청하세요. **1330**(24시간)이 통역해 드립니다. 구급차는 **119**.",
  ja: "🚨 **危険を感じたら今すぐ112(警察)へ** — または明かりのある店・コンビニ・交番(파출소)に入って助けを求めてください。**1330**(24時間)が通訳します。救急車は **119**。",
  zh: "🚨 **如果有危险，请立即拨打 112(报警)** — 或走进有灯光的商店、便利店或派出所(파출소)求助。**1330**(24小时)可提供翻译。救护车：**119**。",
};

export function isLifeThreatening(text: string): boolean {
  return LIFE_THREATENING_RE.test(text ?? "");
}

/** Ambulance-first banner, shown above whatever else we found. */
const EMERGENCY_BANNER: Record<Lang, string> = {
  en: "🚨 **If this is an emergency, call 119 now** — ambulance & fire, free, with interpretation. Not sure? 119 gives medical advice too, and **1330** is a 24h English hotline that can interpret for you. Police: **112**.",
  ko: "🚨 **응급 상황이면 지금 119로 전화하세요** — 구급차·소방(무료, 통역 지원). 판단이 어려울 때도 119가 의료 상담을 해 줘요. **1330**은 24시간 다국어 통역을 연결해 줘요. 경찰: **112**.",
  ja: "🚨 **緊急の場合は今すぐ119番へ** — 救急車・消防(無料、通訳あり)。判断に迷うときも119で医療相談ができます。**1330**は24時間の多言語ホットラインで通訳も可能です。警察は **112**。",
  zh: "🚨 **如果是紧急情况，请立即拨打 119** — 救护车/消防(免费,可提供翻译)。不确定时119也提供医疗咨询，**1330**是24小时多语种热线，可代为翻译。报警：**112**。",
};
/** Marker used to carry the chip labels through one translation call with the body. */
const CHIP_MARKER = "<<<CHIPS>>>";

/**
 * Localize the whole answer — body AND chip labels — in a single LLM call.
 * Korean already ships with native chip text from the tools, so only ja/zh need
 * their chips translated. Chips are the primary interaction surface: English
 * buttons under a Japanese answer are unusable, and tapping one used to throw
 * the whole session back into English.
 */
/**
 * Compose the answer over the facts, with the situation the traveller is in.
 *
 * The situation is the part a general assistant cannot have: what time it is
 * where they are standing, what the sky is doing, and what they have told us
 * about themselves. It is passed as fact, so quoting it is grounded.
 */
/**
 * The time blocks a day out is built from: morning, lunch, afternoon, evening.
 *
 * Structure, not a label. The previous test for "have we already given this
 * traveller a course" matched our own heading — "1-day Seoul course — for a
 * Couple" — and the composing layer rewrites headings, so it opened with "Here
 * is a plan for a couple in Seoul" and the count stayed at zero. Asked for
 * something else, they were handed the same five stops, word for word.
 *
 * This is the third time a change to how an answer reads has broken something
 * that reads it. Time blocks survive the rewrite because they are the shape of
 * the itinerary rather than our name for it: the composer is composing over
 * them, not deciding whether to keep them.
 */
const COURSE_BLOCKS = /🌅|🌃|🍜|☕|👘|🌤️/gu;

export function looksLikeACourse(text: string): boolean {
  const marks = new Set(text.match(COURSE_BLOCKS) ?? []);
  return marks.size >= 2;
}

async function composeAnswer(
  said: string,
  card: string,
  lang: Lang,
  reading: ReturnType<typeof understand>,
): Promise<string | undefined> {
  if (!card.trim()) return undefined;
  const now = new Date(Date.now() + 9 * 3600_000);
  const nowKST = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}-${String(
    now.getUTCDate(),
  ).padStart(2, "0")} ${String(now.getUTCHours()).padStart(2, "0")}:${String(now.getUTCMinutes()).padStart(2, "0")} KST`;
  // Weather only when it could change the answer — an indoor/outdoor question,
  // a plan for today. Fetching it for "how do I pay" is latency for nothing.
  const wantsWeather =
    reading.rightNow || reading.qualities.includes("indoor") || reading.qualities.includes("outdoor");
  let weather: string | undefined;
  if (wantsWeather) {
    // Seoul's -9°C was the advice for Haeundae.
    const city = findCity(said) ?? findCity(card) ?? "Seoul";
    const wx = await getWeather(resolveCityGeo(city)).catch(() => undefined);
    if (wx) {
      weather = [`${city}:`, wx.tempC != null ? `${wx.tempC}°C` : "", wx.sky, wx.precip, wx.rainProb != null ? `rain ${wx.rainProb}%` : ""]
        .filter(Boolean)
        .join(", ");
    }
  }
  return synthesize({
    said,
    card,
    lang,
    // The hour only when they asked about now: given it, every guide written after
    // midnight opened with "shops are closed at 01:41".
    situation: { nowKST: reading.rightNow || /^(?:🕒|🚌|🚇)/u.test(card) ? nowKST : undefined, weather, profile: isEmptyReading(reading) ? undefined : readingNote(reading) },
  });
}

/** Places and stations by the names on their own signs, before any model sees them. */
const toLocal = (body: string, lang: Lang): string =>
  withLocalNames(withLocalStations(withFixedText(lang === "ko" ? asKoreanWrites(body) : body, lang), lang), lang);

/** For a Korean reader a shop is its sign, not our romanization of it, and an address is the Korean one. */
function asKoreanWrites(body: string): string {
  return body
    .replace(/^(\*\*\d+\. )[^*\n(가-힣]*[^*\n(]*? \(([^()\n]*[가-힣][^()\n]*)\)\*\*/gm, "$1$2**")
    .replace(/^(\s*📍 )([^\n·]+?)(?=\s*(?:·|$))/gm, (all, pre: string, addr: string) => {
      const ko = koreanAddressOf(addr);
      return ko ? `${pre}${ko}` : all;
    });
}

async function localizeAnswer(
  body: string,
  chips: Chip[],
  lang: Lang,
  traditional = false,
): Promise<{ body: string; chips: Chip[] }> {
  if (lang === "en") return { body, chips };

  // Our own buttons come from the table; a tool's hand-written Korean next; only
  // what neither covers is translated.
  const known = chips.map((c) => chipText(c.cmdEn, lang) ?? (lang === "ko" ? c.cmdKo : undefined));
  // The Korean screen reads cmdKo first, which for a tool's button is "Seoul 가이드".
  const base = chips.map((c, i) => (known[i] ? { ...c, cmdEn: known[i]!, ...(lang === "ko" ? { cmdKo: known[i] } : {}) } : c));
  const needsLabel = base.map((c, i) => ({ c, i })).filter(({ i }) => !known[i] && !chips[i].locate);

  if (!llmEnabled() || needsLabel.length === 0) {
    return { body: await localizeToolBody(body, lang, traditional), chips: base };
  }

  const chipList = needsLabel.map(({ c }, n) => `${n + 1}. ${c.cmdEn}`).join("\n");
  // Our own sentences first, in the wording we checked; what is left is translated.
  const packed = `${localizeLabels(body, lang)}\n\n${CHIP_MARKER}\n${chipList}`;
  const translated = await llmTranslate(packed, lang, 9000, traditional);
  if (!translated || !translated.includes(CHIP_MARKER)) {
    // Fall back to translating the body alone rather than shipping a mangled mix.
    return { body: await localizeToolBody(body, lang, traditional), chips: base };
  }

  const [tBody, tChips] = translated.split(CHIP_MARKER);
  const labels = tChips
    .split("\n")
    .map((l) => l.replace(/^\s*\d+[.)]\s*/, "").trim())
    .filter(Boolean);
  const merged = [...base];
  needsLabel.forEach(({ i }, n) => {
    if (labels[n]) merged[i] = { ...merged[i], cmdEn: labels[n] };
  });
  return { body: localizeLabels(tBody.trimEnd(), lang), chips: merged };
}

/** Localize an English tool body: LLM translation when available, else a notice line. */
async function localizeToolBody(body: string, lang: Lang, traditional = false): Promise<string> {
  // Translate unless the body is already overwhelmingly in the target script —
  // mixed bodies (localized content under English headers) get their headers
  // fixed too. Cached in llmTranslate, so chip round-trips don't re-pay.
  if (lang === "en") return body;
  // Our own labels always get translated, even in a body the LLM pass will skip:
  // a card built from Japanese tourism data reads as Japanese overall while every
  // header we wrote is still in English.
  const labelled = localizeLabels(body, lang);
  if (labelled.length < 40 || scriptShare(labelled, lang) >= 0.8 || !englishLeft(labelled)) return labelled;
  const translated = await llmTranslate(labelled, lang, 9000, traditional);
  if (translated) return translated;
  if (scriptShare(labelled, lang) >= 0.05) return labelled; // partially localized — usable as-is
  return `${ENGLISH_NOTE[lang as Exclude<Lang, "en">]}\n\n${labelled}`;
}

/* ------------------------------ image enrichment ----------------------------- */

// Tools whose answers name concrete places — worth decorating with TourAPI photos.
const IMAGE_TOOLS = new Set([
  "searchPlaceForeigner",
  "getNowInfo",
  "getAreaGuide",
  "getJejuInfo",
  "recommendTripCourse",
]);

/** Pull place names out of tool Markdown: numbered entries first, else the hero title. */
export function extractPlaceNames(md: string): string[] {
  const names: string[] = [];
  const entry = /^\*\*\d+\.\s+([^*\n]+?)\*\*/gm;
  let m: RegExpExecArray | null;
  while ((m = entry.exec(md)) !== null && names.length < 3) names.push(m[1].trim());
  if (names.length === 0) {
    const hero = /\*\*([^*\n]+)\*\*/.exec(md);
    if (hero) {
      const name = hero[1].split(" — ")[0].split(" – ")[0].trim();
      if (name && !/^\d/.test(name)) names.push(name);
    }
  }
  return names;
}

/** Every place a list or a course named, from our own card — before anything rewrites it. */
export function placesNamed(card: string, tool: string): string[] {
  if (!IMAGE_TOOLS.has(tool) || tool === "getNowInfo") return [];
  if (tool === "getAreaGuide") return [...card.matchAll(/^- ([^*\n(]{3,60}?)(?:\s*\(.*)?$/gm)].map((m) => m[1].trim()).slice(0, 8);
  const re = tool === "recommendTripCourse" ? /^\s*(?:-|↔ _or:_)\s*\*\*([^*\n]{3,80})\*\*/gm : /^(?:-\s*)?\*\*(?:\d+\.\s+)([^*\n]{2,80})\*\*/gm;
  return [...new Set([...card.matchAll(re)].map((m) => m[1].trim()))].slice(0, 24);
}

/**
 * Fetch TourAPI photos for up to 3 places named in the answer. Fail-soft: any
 * miss/mismatch just drops that photo. Adds real KTO imagery to the chat (and
 * legitimate TourAPI usage), never latency beyond the translation running in
 * parallel (same cache/timeout budget as all sources).
 */
async function enrichImages(body: string, tool: string | undefined, lang: Lang): Promise<PlaceImage[]> {
  if (!tool || !IMAGE_TOOLS.has(tool)) return [];
  const names = extractPlaceNames(body);
  if (names.length === 0) return [];

  const found = await Promise.all(
    names.map(async (raw) => {
      // Prefer the Korean parenthetical (best TourAPI recall), else the clean name.
      const ko = /[(（]([가-힣][^)）]*)[)）]/.exec(raw)?.[1]?.trim() ?? koreanNameOf(raw);
      const query = (ko ?? raw.replace(/\s*[(（][^)）]*[)）]/g, "")).trim();
      if (query.length < 2) return null;
      try {
        const places = await searchPlaces({ keyword: query, limit: 1, language: ko ? "ko" : lang === "ja" || lang === "zh" ? lang : "en" });
        const p = places[0];
        if (!p?.image) return null;
        // Similarity gate — the found title must overlap the query (fail-soft on mismatch).
        const t = p.title.toLowerCase();
        const q = query.toLowerCase();
        if (!t.includes(q.slice(0, Math.min(q.length, 6))) && !q.includes(t.slice(0, 6))) return null;
        return { title: withLocalNames(raw, lang).replace(/\s*[(（][^)）]*[)）]/g, "").trim(), image: p.image };
      } catch {
        return null;
      }
    }),
  );
  const seen = new Set<string>();
  return found.filter((x): x is PlaceImage => {
    if (!x || seen.has(x.image)) return false;
    seen.add(x.image);
    return true;
  });
}

/**
 * The places an answer in prose sends somebody to: bold, with a map beside them.
 * A bold "Mugunghwa-ho (train)" is not one, and was illustrated with a village
 * station somewhere. Neither is a stop they only change at.
 */
export function placesToPicture(body: string): string {
  return [...body.matchAll(/\*\*([^*\n]+)\*\*( [(（][^)）\n]*[)）])?\s*\[🗺️\]/gu)]
    .map((m) => `${m[1]}${m[2] ?? ""}`)
    .filter((n) => !/station|terminal|airport|역(?:$|[\s)）])|터미널|공항|駅|空港|站|机场|機場/i.test(n))
    .map((n, i) => `**${i + 1}. ${n}**`)
    .join("\n");
}

/**
 * When a follow-up lands on the identical card, say so.
 *
 * "Anything cheaper?" after a restaurant list would re-run the same search and
 * reprint the same five places, which reads as a broken app rather than as an
 * answer. Naming the repeat and asking for the missing detail is honest and gets
 * the conversation moving again.
 */
const REPEAT_NOTE: Record<Lang, string> = {
  en: "_That's the same answer as above — tell me what to change (a different area, price, time or cuisine) and I'll look again._",
  ja: "_先ほどと同じ内容です。エリア・予算・時間・ジャンルなど、変えたい条件を教えてください。_",
  zh: "_和上面的结果相同。告诉我要改什么（地区、价格、时间或菜系），我再查一次。_",
  ko: "_위와 같은 결과예요. 지역·가격·시간·종류 중 무엇을 바꿀지 알려주시면 다시 찾아볼게요._",
};

/**
 * The same, for everything that is not a list of places.
 *
 * "Tell me a different area, price, time or cuisine" was being appended to a
 * route planner asking where the traveller was starting from — advice about
 * cuisine, under a question about a bus. The hint only makes sense where those
 * are the dials; elsewhere it just says what happened.
 */
const REPEAT_NOTE_PLAIN: Record<Lang, string> = {
  en: "_That's the same answer as above — tell me what to change and I'll look again._",
  ja: "_先ほどと同じ内容です。変えたい点を教えてください。_",
  zh: "_和上面的结果相同。告诉我要改什么，我再查一次。_",
  ko: "_위와 같은 결과예요. 무엇을 바꿀지 알려주시면 다시 찾아볼게요._",
};

/** Tools whose answer is a list, where area, price, time and cuisine are what you change. */
const LIST_TOOLS = new Set(["searchPlaceForeigner", "findForeignerFriendlyStore", "recommendTripCourse"]);

/* ------------------------------ where they are ------------------------------ */

/** Argument slots that hold a place — and so must not hold "me". */
const PLACE_ARGS = ["area", "place", "from", "near", "location", "neighborhood", "stop", "station"] as const;

/**
 * Tools whose "near me" the phone answers by itself: a search around the
 * traveller, the sights within a walk, the board at the nearest station.
 */
const NEAR_ME_TOOLS = new Set([
  "findForeignerFriendlyStore",
  "searchPlaceForeigner",
  "getAreaGuide",
  "getNowInfo",
  "trackSubwayArrival",
]);

/** Where each tool looks for a place the traveller said they are at. */
const SAID_SLOT: Record<string, string> = {
  searchPlaceForeigner: "area",
  findForeignerFriendlyStore: "area",
  getAreaGuide: "area",
  getTransitRoute: "from",
  // "Your current or boarding station" — so only when the place is a station.
  trackSubwayArrival: "station",
};

/** A place name that is a station rather than a landmark. */
const IS_A_STATION = /station$|역$|駅$|[站驛]$/i;

/** A question about getting somewhere — its destination comes from the conversation, so the model reads it. */
const ASKS_THE_WAY =
  /\b(?:get|go|walk|head)\s+(?:to|there|back)\b|\bhow\s+(?:do|can)\s+i\s+get\b|\bdirections?\b|\broute\b|가는\s*(?:길|법|방법)|어떻게\s*가|길\s*찾|行き方|どうやって行|怎么(?:走|去)|怎麼(?:走|去)|路线|路線/i;

/** The next train, in the words people use for it. */
const ASKS_FOR_TRAINS =
  /\b(?:next|last|first)\s+(?:train|subway|metro)\b|\btrains?\s+(?:near|from here|here)\b|열차|전철|지하철\s*(?:언제|도착|몇\s*분)|다음\s*(?:열차|차)|次の電車|電車は|终班|下一班|地铁.*(?:几分|到)|捷運.*(?:幾分|到)/i;

/**
 * What someone wants near them, read from their words: the essentials finder
 * for the things it knows (pharmacy, ATM, lockers…), the station board for
 * trains, and place search for everything else, which then decides between
 * somewhere to eat and something to see.
 */
function nearMeTool(text: string): { name: string; args: Record<string, unknown> } {
  if (ASKS_FOR_TRAINS.test(text)) return { name: "trackSubwayArrival", args: {} };
  // Food is place search's to read — "korean bbq near me" is a dish, not the
  // essentials finder's "somewhere that takes a foreign card".
  const need = essentialFor(text)?.need;
  if (need && need !== "foreignCardDining" && need !== "vegan") {
    return { name: "findForeignerFriendlyStore", args: { need: text } };
  }
  return { name: "searchPlaceForeigner", args: { query: text } };
}

/** The 📍 button's label. */
const USE_MY_LOCATION: Record<Lang, string> = {
  en: "Use my location",
  ko: "내 위치 사용",
  ja: "現在地を使う",
  zh: "使用我的位置",
};

/**
 * Shown when a "near me" question arrives and the phone cannot answer it —
 * location off, or no fix.
 *
 * It says what happens to the position, because a location prompt is exactly
 * the moment someone decides whether to trust a service — and it has to be
 * true: the phone does the looking, and the position is never sent to us.
 */
const WHERE_ARE_YOU: Record<Lang, string> = {
  en: "📍 **Where are you right now?** Tap below to use your location — your phone looks around you itself, and your location is never sent to us. Or type a station or neighbourhood.",
  ko: "📍 **지금 어디 계세요?** 아래를 누르면 휴대폰이 현재 위치 주변을 직접 찾아요 — 위치는 저희 서버로 전송되지 않아요. 역이나 동네 이름을 입력해도 돼요.",
  ja: "📍 **今どこにいますか？** 下をタップすると、スマホが現在地の周辺を直接探します — 位置情報が当サービスのサーバーに送られることはありません。駅名やエリア名を入力してもOKです。",
  zh: "📍 **你现在在哪里？** 点下面，手机会直接查找你周边 — 你的位置不会发送到我们的服务器。也可以直接输入车站或街区名。",
};

/**
 * The words in a task that are ours to write — advice and the exit to take —
 * in the reader's language. The same for everyone who asks, so translated
 * (and cached) here like any other card.
 */
async function localizeTask(task: DeviceTask, lang: Lang, hant: boolean): Promise<DeviceTask> {
  if (lang === "en") return task;
  const tr = (s: string): Promise<string> =>
    localizeToolBody(s, lang, hant).then((t) => (hant ? toTraditional(t) : t));
  const [tip, exit, access] = await Promise.all([
    task.tip ? tr(task.tip) : undefined,
    task.kind === "route" && task.exit ? tr(task.exit) : undefined,
    task.kind === "route" && task.access ? tr(task.access) : undefined,
  ]);
  return { ...task, ...(tip ? { tip } : {}), ...(exit ? { exit } : {}), ...(access ? { access } : {}) };
}

/** Somewhere to start when they would rather tap than type. */
const POPULAR_AREAS: Record<Lang, string[]> = {
  en: ["Myeongdong", "Hongdae", "Gangnam"],
  ko: ["명동", "홍대", "강남"],
  ja: ["明洞", "弘大", "江南"],
  zh: ["明洞", "弘大", "江南"],
};

/**
 * The buttons under "where are you?": the phone's location first, then the
 * neighbourhood already talked about in this conversation if there is one —
 * offered, not assumed, because having asked about Myeongdong is not the same
 * as standing in it — then a couple of places most visitors pass through.
 */
function nearMeChips(text: string, lang: Lang, task: DeviceTask, known?: string): Chip[] {
  // The phone runs the task from its own fix; nothing is sent back to us.
  const here: Chip = { emoji: "📍", cmdEn: USE_MY_LOCATION[lang], locate: { task } };
  const areas = [known, ...POPULAR_AREAS[lang]].filter((a, i, all): a is string => Boolean(a) && all.indexOf(a) === i);
  return [here, ...areas.slice(0, 3).map((a) => ({ emoji: "🗺️", cmdEn: withPlace(text, a, lang) }))];
}

const ERROR_MSG: Record<Lang, string> = {
  en: "Sorry — something hiccuped on my side. Please try that once more.",
  ja: "すみません、こちらの不具合です。もう一度お試しください。",
  zh: "抱歉，我这边出了点小问题，请再试一次。",
  ko: "죄송해요, 잠시 문제가 있었어요. 한 번만 다시 시도해 주세요.",
};

/** Default suggestion chips for welcome/unrouted turns (en/ko pair like tools). */
const DEFAULT_CHIPS_BY_LANG: Record<Lang, Chip[]> = {
  en: [
    { emoji: "🌧️", cmdEn: "It's raining in Seoul — where can I go indoors?" },
    { emoji: "🚇", cmdEn: "When is the last train from Hongik University station?" },
    { emoji: "🕐", cmdEn: "Is Gyeongbokgung Palace open now?" },
    { emoji: "💳", cmdEn: "My card was declined at a restaurant — what now?" },
  ],
  ko: [
    { emoji: "🌧️", cmdEn: "서울에 비 오는데 실내로 갈 만한 곳은?" },
    { emoji: "🚇", cmdEn: "홍대입구역 막차 언제야?" },
    { emoji: "🕐", cmdEn: "경복궁 지금 열었어?" },
    { emoji: "💳", cmdEn: "식당에서 카드가 거절됐어 — 어떡하지?" },
  ],
  ja: [
    { emoji: "🌧️", cmdEn: "ソウルで雨が降っています — 室内で行ける場所は？" },
    { emoji: "🚇", cmdEn: "弘大入口駅の終電は何時ですか？" },
    { emoji: "🕐", cmdEn: "景福宮は今開いていますか？" },
    { emoji: "💳", cmdEn: "レストランでカードが使えませんでした — どうすれば？" },
  ],
  zh: [
    { emoji: "🌧️", cmdEn: "首尔下雨了 — 有什么室内的地方可以去？" },
    { emoji: "🚇", cmdEn: "弘大入口站的末班车是几点？" },
    { emoji: "🕐", cmdEn: "景福宫现在开门吗？" },
    { emoji: "💳", cmdEn: "在餐厅刷卡被拒了 — 怎么办？" },
  ],
};

/**
 * In the middle of a conversation, the welcome message is the wrong thing to
 * say to someone we did not understand: it reads as having forgotten them.
 */
const NOT_UNDERSTOOD: Record<Lang, (topic?: string) => string> = {
  en: (t) => `Sorry, I didn't get that${t ? ` — is it still about **${t}**` : ""}? Tap one below, or tell me the place and what you need.`,
  ko: (t) => `죄송해요, 잘 이해하지 못했어요.${t ? ` 아직 **${t}** 이야기인가요?` : ""} 아래에서 고르시거나, 장소와 필요한 것을 말씀해 주세요.`,
  ja: (t) => `すみません、うまく理解できませんでした。${t ? `**${t}**のことでしょうか？` : ""}下から選ぶか、場所と知りたいことを教えてください。`,
  zh: (t) => `抱歉，我没太明白。${t ? `还是关于**${t}**吗？` : ""}请点下面的选项，或告诉我地点和你需要什么。`,
};

/** What to ask next about a place: a neighbourhood is not open or shut. */
function aboutTopic(topic: string, isArea: boolean): Chip[] {
  return [
    { emoji: "🚇", cmdEn: `How do I get to ${topic}?` },
    isArea ? { emoji: "🏛️", cmdEn: `Things to see in ${topic}` } : { emoji: "🕒", cmdEn: `Is ${topic} open right now?` },
    { emoji: "🍽️", cmdEn: `Where to eat near ${topic}?` },
  ];
}

function topicChips(lang: Lang, act: Act | undefined): Chip[] {
  const topic = topicOf(act);
  if (!topic) return DEFAULT_CHIPS_BY_LANG[lang];
  const isArea = !landmarkNamed(topic) || topic === act?.args.area;
  return aboutTopic(topic, isArea).map((c) => ({ ...c, cmdEn: chipText(c.cmdEn, lang) ?? c.cmdEn }));
}

/** Where to go from a list: there, or somewhere to eat by it. Translated with the card. */
function topicChipsEn(place: string): Chip[] {
  return [
    { emoji: "🚇", cmdEn: `How do I get to ${place}?` },
    { emoji: "🍽️", cmdEn: `Where to eat near ${place}?` },
    { emoji: "🔄", cmdEn: "Show me something else", cmdKo: "다른 거 보여줘" },
  ];
}

const HOSPITAL_CHIPS = (card: string): Chip[] => {
  const first = /^- \*\*([^*]+)\*\*/m.exec(card)?.[1] ?? "the hospital";
  return [
    { emoji: "🚇", cmdEn: `How do I get to ${first}?` },
    { emoji: "💊", cmdEn: "Find a pharmacy near me" },
    { emoji: "💳", cmdEn: "How do I pay at a hospital?" },
  ];
};
const DIET_CHIPS = (diet: string): Chip[] => [
  { emoji: "🍽️", cmdEn: diet === "halal" ? "Halal restaurants in Itaewon" : `${diet === "vegan" ? "Vegan" : "Vegetarian"} restaurants in Itaewon` },
  { emoji: "🍚", cmdEn: "What is in bibimbap?" },
  { emoji: "💳", cmdEn: "How do I pay at restaurants?" },
];
const TRAIN_CHIPS: Chip[] = [
  { emoji: "🚄", cmdEn: "How do I get from Seoul to Busan?" },
  { emoji: "💳", cmdEn: "How do I pay for KTX?" },
];
/** Buttons on their own, in the reader's language. */
async function localChips(chips: Chip[], lang: Lang, hant: boolean): Promise<Chip[]> {
  if (lang === "en") return chips;
  return (await localizeAnswer("—", chips, lang, hant)).chips;
}

/** A safety banner put at the head of whatever the phone will show. */
function bannerFirst(task: DeviceTask | undefined, banner: string): DeviceTask | undefined {
  if (!task) return task;
  return { ...task, tip: [banner, task.tip].filter(Boolean).join("\n\n") };
}

/* --------------------------------- pipeline --------------------------------- */

/** A card that is ready to read while its translation is still in flight. */
/** More in the sentence than a journey or a stop: an hour, a companion, a condition. */
const MORE_THAN_PLAIN =
  /\d\s*(?:am\b|pm\b|a\.m|p\.m|:\d\d|시(?!청|장)|時|点|點|hours?\b|시간|小时)|\b(?:tomorrow|tonight|morning|evening|night|late|early|flight|with|without|kids?|child|children|luggage|suitcases?|cheap(?:est|er)?|fastest|elderly|wheelchair|rain(?:ing)?|snow|or|if|but|before|after|should|better|best|worth|cheapest|except|other than|day trip|possible|what time|which time)\b|당일치기|가능|말고|제외|빼고|日帰り|以外|何時に|一日游|一日遊|几点|除了|내일|모레|아침|저녁|새벽|비행기|아이|부모님|휠체어|(?:큰|무거운)\s*짐|캐리어|제일|가장|저렴|싸게|明日|明後日|朝|夜|深夜|子ども|子供|荷物|スーツケース|一番|安い|車椅子|明天|后天|早上|晚上|凌晨|孩子|行李|便宜|最快|轮椅/i;

const ANOTHER = /\b(?:something else|another (?:one|day|plan)|different (?:one|day|plan)|show me (?:others?|another))\b|다른\s*(?:거|것|코스|걸)|他の(?:を|も|コース)|別の|换一个|換一個|换个|其他的/i;
const A_DAY_OUT = /\b(?:plan|make|build|recommend|suggest)\b.{0,40}\b(?:a|an|one|my|the|full|easy)\s+(?:\w+\s+)?day\b|\b(?:one|1)[- ]day (?:trip|plan|course|itinerary|in)\b|하루\s*(?:코스|일정)|1日\s*コース|一日(?:コース|游|遊|行程)|玩一天|一天.{0,8}(?:安排|行程)/i;
const NOT_JUST_FOOD = /duty.?free|면세|免税|免稅|카페\s*거리|거리\s*알려|조용|quiet|静か|安静|何時|几点|몇\s*시|what time/i;
const BACK_THERE = /\b(?:there|nearby|near (?:it|there|that)|around (?:it|there)|that place|the (?:first|second|third|last) one)\b|거기|그\s*근처|그럼.{0,8}근처|そこ|その近く|近くに|那里|那裡|那儿|附近/i;
const LOST_THERE = /\b(?:lost|stolen|left behind) my\b|(?:지갑|여권|휴대폰|핸드폰|가방).{0,6}(?:잃어|분실|도둑)|(?:財布|パスポート|携帯|スマホ|カバン|鞄).{0,4}(?:なく|落と|盗)|(?:钱包|护照|手机|包).{0,4}(?:丢|不见|被偷)|(?:lost|left|forgot|forgotten).{0,40}\b(?:taxi|cab|bus|subway|train|metro|airport|restaurant|hotel)\b|(?:택시|버스|지하철|기차|공항|식당|호텔).{0,12}(?:두고|놓고|잃어|흘)|(?:タクシー|バス|地下鉄|電車|空港|レストラン).{0,12}(?:忘れ|なくし|落と)|(?:出租车|的士|公交|地铁|火车|机场|餐厅).{0,12}(?:丢|落|忘)/i;
/** What a ride costs. A route card answers which line to take, and a payment card which cards work. */
const A_FARE =
  /\bhow much\b|\b(?:cost|costs|fares?|prices?)\b|얼마(?!나\s*걸)|요금|가격|비용|いくら|料金|運賃|値段|多少钱|多少錢|票价|票價|车费|車費|费用|費用/i;
/** A place somebody could be routed from or to, not the rest of a sentence. */
const isPlace = (s: unknown): boolean => {
  const n = String(s ?? "").trim();
  return !n || Boolean(resolvePlaceCoord(n) || landmarkNamed(n) || resolveStationKo(n));
};
/** Asked at a ticket gate, the card at a restaurant till is no answer. */
const AT_THE_GATE = /subway|metro|station|\bbus\b|t-?money|지하철|역에서|버스|교통카드|地下鉄|駅|バス|地铁|地鐵|公交/i;
const RAINING = /\brain(?:ing|s|y)?\b|비\s*(?:가\s*)?(?:오|와|온|올)|雨|下雨/i;
const AN_INTEREST =
  /\b(?:sea ?food|k-?pop|anime|shopping|cosmetics|hik(?:e|ing)|museums?|art|architecture|night ?life|clubs?|photo|instagram|drama|temples?|street food|coffee|baking|snow|ski|kids?|children|[2-9][- ]?days?|two|three|four|five|week(?:end)?)\b|해산물|케이팝|쇼핑|화장품|등산|박물관|미술|건축|사진|드라마|카페|아이|눈|스키|[2-9]\s*일|[2-9]\s*박|이틀|사흘|海鮮|海鲜|買い物|购物|美術|登山|写真|拍照|子ども|子供|孩子|雪|[2-9２-９二三四五两]\s*(?:泊|日間|天)/i;

/** Their own surroundings, in so many words. */
const NEAR_THEM = /\b(?:me|my|us|our|here|i am|i'm|where i)\b|내\s|제\s|우리|여기|현재\s*위치|私|ここ|今いる|我|这里|這裡|当前位置/i;

/** One look-up, one card, nothing to weigh: answered at once by the path that needs no model. */
export function isPlainAsk(text: string, lang: Lang, critical: { tool: string } | null, act: Act | undefined, talking = false): boolean {
  // "How do I get there?" and "somewhere indoors nearby?" are about what was just said.
  if (talking && BACK_THERE.test(text)) return false;
  if (critical?.tool === "trackSubwayArrival") return true;
  // "KTX from Seoul to Busan, how much?" names two places and is not asking the way.
  if (A_FARE.test(text) && !/\btip|팁|チップ|小[费費]/i.test(text)) return false;
  // Cards made for one situation — rain, a declined card, luggage — are the
  // answer to it, unless the sentence carries more than the situation.
  // "I left my phone in a taxi" wants the taxi line of a card about everything lost.
  if (critical?.tool === "explainKoreanService" && LOST_THERE.test(text)) return false;
  // An island: the answer is a flight, not a pair of stations.
  if (/jeju|제주|済州|济州|濟州|チェジュ/i.test(text) && routeText(text, lang)?.tool === "getTransitRoute") return false;
  if (critical && !MORE_THAN_PLAIN.test(text.replace(RAINING, " "))) return !(critical.tool === "explainPayment" && AT_THE_GATE.test(text));
  // A day in Seoul for these people at this pace is what the course builder does,
  // and so is moving that day indoors. A day built around an interest is not.
  const rule = routeText(text, lang);
  if (act?.tool === "recommendTripCourse" && text.length < 60 && (RAINING.test(text) || ANOTHER.test(text)) && !AN_INTEREST.test(text)) return true;
  if (!act && A_DAY_OUT.test(text) && !AN_INTEREST.test(text) && (findCity(text) ?? "Seoul") === "Seoul") return true;
  if (rule?.tool === "recommendTripCourse" && !act && !AN_INTEREST.test(text) && (findCity(text) ?? "Seoul") === "Seoul") return true;
  if (text.length > (lang === "en" ? 80 : 40) || MORE_THAN_PLAIN.test(text)) return false;
  const hit = critical ? null : rule;
  if (!hit) return false;
  // Somewhere to eat, in one neighbourhood: the map search has the addresses.
  if (hit.tool === "searchPlaceForeigner") return inferCategory(text) === "food" && !NOT_JUST_FOOD.test(text) && Boolean(hit.args.area);
  if (hit.tool === "getNowInfo") return Boolean(landmarkNamed(String(hit.args.place ?? "")));
  if (hit.tool === "getTransitRoute") return isPlace(hit.args.from) && isPlace(hit.args.to);
  return hit.tool === "trackBusArrival" || hit.tool === "trackSubwayArrival";
}

/** What the tools read from the traveller's own words, which a model paraphrases away. */
function preparedArgs(tool: string, given: Record<string, unknown>, history: ChatTurn[], lang: Lang): Record<string, unknown> {
  const args: Record<string, unknown> = Object.fromEntries(Object.entries(given).filter(([, v]) => v !== "" && v != null));
  const said = history.filter((h) => h.role === "user").map((h) => h.content);
  if (CATALOG_BY_NAME.get(tool)?.declaration.parameters.properties.language) args.language = lang;
  if (tool === "recommendTripCourse") args.notes = [said.slice(-6).join(" · ").slice(0, 600), args.notes].filter(Boolean).join(" · ");
  if (tool === "trackBusArrival") {
    const stop = criticalBus(said.at(-1) ?? "");
    if (stop) args.dropOffStop = stop;
  }
  return args;
}

export interface ChatDraft {
  toolMarkdown: string;
  chips: Chip[];
}

export async function handleChat(
  req: ChatRequest,
  onStatus?: (e: StatusEvent) => void,
  onDraft?: (d: ChatDraft) => void,
): Promise<ChatResponse> {
  const start = Date.now();
  const history = askAgain((req.messages ?? []).filter((m) => typeof m?.content === "string"));
  const lastUser = [...history].reverse().find((m) => m.role === "user");
  const uiLang: Lang | undefined =
    req.uiLang && ["en", "ja", "zh", "ko"].includes(req.uiLang) ? req.uiLang : undefined;
  const text = (lastUser?.content ?? "").trim();
  // The language the user PICKED wins. Detecting per message looked clever and was
  // the single biggest defect source: every chip is written in English, so tapping
  // one threw a Japanese session into English — and an English chip carrying a
  // kanji place name threw it into Chinese. One Korean dish name inside an English
  // question ("What is 부대찌개?") flipped the whole answer to Korean, for the very
  // user who cannot read it. Script detection now only fills in when the client
  // sent no preference at all.
  const lang: Lang = uiLang ?? detectLang(text) ?? "en";
  // Someone writing 觀光 rather than 观光 should not be answered in Simplified.
  const hant = lang === "zh" && history.some((h) => h.role === "user" && isTraditionalChinese(h.content));

  // Deterministic safety net: if the user described a life-threatening situation,
  // the ambulance number leads — whatever the router decided to do underneath.
  // A safety threat needs the police first; a medical emergency the ambulance.
  const threat = isSafetyThreat(text);
  const urgent = isLifeThreatening(text) || threat;
  const banner = threat ? POLICE_BANNER[lang] : EMERGENCY_BANNER[lang];
  // Slots recovered from what was already said, so a tapped chip or a
  // "how do I get there from here?" keeps the journey it belongs to.
  const ctx = deriveContext(history);
  const done = (partial: Omit<ChatResponse, "meta"> & { meta?: Partial<ChatResponse["meta"]> }): ChatResponse => {
    const withBanner = urgent
      ? {
          ...partial,
          toolMarkdown: partial.toolMarkdown
            ? `${banner}

---

${partial.toolMarkdown}`
            : undefined,
          reply: partial.toolMarkdown ? partial.reply : `${banner}

${partial.reply ?? ""}`.trim(),
          // The ambulance number leads the card the phone draws, too.
          device: bannerFirst(partial.device, banner),
        }
      : partial;
    return {
      ...withBanner,
      meta: { lang, engine: "none", ms: Date.now() - start, ...(partial.meta ?? {}) },
    };
  };

  if (!text) {
    return done({ reply: WELCOME[lang], chips: DEFAULT_CHIPS_BY_LANG[lang] });
  }

  // Answering this with a tourism-branded place list is a legal-exposure risk.
  if (isIllegalRequest(text)) {
    return done({ reply: ILLEGAL_REPLY[lang], chips: DEFAULT_CHIPS_BY_LANG[lang] });
  }

  // A greeting, or "what can you do?", is answered with what we do — never sent
  // on to a tool. Without the model, "何ができますか" came back as a bar's opening
  // hours and "뭐 할 수 있어?" as an English guide to Korean apps.
  if (asksAboutUs(text)) {
    return done({ reply: WELCOME[lang], chips: DEFAULT_CHIPS_BY_LANG[lang], meta: { engine: "rules" } });
  }

  const about = asksHowWeDiffer(text) ? HOW_WE_DIFFER : asksAboutOurData(text) ? OUR_DATA : undefined;
  if (about) {
    return done({ toolMarkdown: hant ? toTraditional(about[lang]) : about[lang], chips: DEFAULT_CHIPS_BY_LANG[lang], meta: { engine: "rules" } });
  }

  // A calm request for an English-speaking / international hospital wants named
  // hospitals to go to, not just the emergency hotline. A life-threatening case
  // is caught by `urgent` above and gets the ambulance banner instead.
  if (!urgent && asksEnglishHospital(text)) {
    return done({
      toolMarkdown: await localizeToolBody(hospitalCard(text), lang, hant),
      chips: await localChips(HOSPITAL_CHIPS(hospitalCard(text)), lang, hant),
      meta: { engine: "rules" },
    });
  }

  // What to eat with a diet, and whether a train is late: a card of our own.
  const diet = urgent ? undefined : asksWhatICanEat(text);
  // "Vegetarian — what can we eat at Gwangjang Market?" is about that market, and
  // is one of the questions on our own first screen.
  const somewhere = findPlaceInText(text);
  const thatPlace = Boolean(somewhere) && !findCity(somewhere!.label);
  const plainCard = diet && !(thatPlace && agentAvailable()) && !/말고|제외|빼고|other than|except|besides|not in|以外|除了/i.test(text) ? dietCard(diet) : !urgent && asksTrainStatus(text) ? trainStatusCard() : undefined;
  if (plainCard) {
    const shown = localizeLabels(toLocal(plainCard, lang), lang);
    return done({
      toolMarkdown: hant ? toTraditional(shown) : shown,
      chips: await localChips(diet ? DIET_CHIPS(diet) : TRAIN_CHIPS, lang, hant),
      meta: { engine: "rules" },
    });
  }

  // "Which exit?" is a one-line question with a one-line answer, and routing it
  // through a place lookup buried the answer under opening hours and weather.
  if (asksAboutExit(text)) {
    const named = [text, ...ctx.places, ctx.area, ctx.station].filter(Boolean) as string[];
    const hit = named.map((n) => ({ n, h: exitFor(n) })).find((x) => x.h);
    if (hit?.h) {
      const card = [
        `🚪 **Exit ${hit.h.exit}** — ${hit.h.station} Station`,
        "",
        hit.h.walk,
        "",
        "_Follow the numbered signs on the platform; every exit is numbered._",
      ].join("\n");
      return done({
        toolMarkdown: await localizeToolBody(card, lang, hant),
        chips: DEFAULT_CHIPS_BY_LANG[lang],
        meta: { engine: "rules" },
      });
    }
  }

  const act = lastAct(history);
  // A message that only makes sense after the last answer — read against it.
  const follow = urgent ? null : followUp(text, history);

  // "Is one of these open right now?" — every place on the list, not the first.
  if (!urgent && asksWhichIsOpen(text) && (act?.places?.length ?? 0) > 1) {
    onStatus?.({ stage: "tool", tool: "getNowInfo" });
    const card = await openNowCard(act!.places!);
    const first = /\*\*1\. (.+?)\*\*/.exec(card)?.[1] ?? act!.places![0];
    const shown = await localizeAnswer(toLocal(card, lang), topicChipsEn(first), lang, hant);
    return done({
      toolMarkdown: shown.body,
      chips: shown.chips,
      meta: { tool: "getNowInfo", engine: "rules", act: makeAct("getNowInfo", { place: first }, act!.places) },
    });
  }

  // "Near me", with nowhere named. The answer is worked out on the phone, from
  // its own fix; what the server contributes is knowing what they are after.
  // A route that starts "here" is not this — its destination is named.
  const nearMe = asksNearMe(text) && !placeSaid(text) && !findPlaceInText(text);

  try {
    // 1) LLM intent (optional, silent-fail) — skips junk like unknown tool names.
    let engine: ChatResponse["meta"]["engine"] = "none";
    let toolCall: { name: string; args: Record<string, unknown> } | null = null;

    // Safety- and correctness-critical intents are decided before the model.
    const critical = follow ? null : criticalRoute(text);

    // Everything that is more than "from A to B" or "when does the 146 come" goes
    // to the concierge, which looks up what it needs and answers the question.
    // When it cannot, everything below still can.
    // "Then somewhere indoors nearby?" after an answer means near that, not near them.
    const nearThem = nearMe && (!history.some((h) => h.role === "assistant") || NEAR_THEM.test(text));
    if (!follow && !urgent && !nearThem && agentAvailable() && !isPlainAsk(text, lang, critical, act, history.some((h) => h.role === "assistant"))) {
      onStatus?.({ stage: "routing" });
      const rule = critical ?? routeText(text, lang);
      const got = await runAgent(history, lang, {
        ...(rule && !nearMe ? { guess: { tool: rule.tool, args: preparedArgs(rule.tool, rule.args, history, lang) } } : {}),
        toLocal: (b) => toLocal(b, lang),
        onTool: (tool) => onStatus?.({ stage: "tool", tool }),
        onText: onDraft
          ? (md) => {
              const shown = md.replace(/^\s*\[\[card \d+\]\]\s*$/gm, "").trim();
              onDraft({ toolMarkdown: hant ? toTraditional(shown) : shown, chips: [] });
            }
          : undefined,
        prepare: (tool, args) => preparedArgs(tool, args, history, lang),
        // A journey from where they stand is planned on the phone, and a board of
        // arrivals is its own answer.
        handoff: (tool, args) => {
          const from = String(args.from ?? "").trim();
          if (tool === "getTransitRoute") return asksFromHere(text) || ((!from || WHERE_I_AM.test(from)) && !history.some((h) => h.role === "assistant"));
          return (tool === "trackBusArrival" || tool === "trackSubwayArrival") && !MORE_THAN_PLAIN.test(text);
        },
      });
      if (got?.kind === "answer") {
        let main: { tool: string; args: Record<string, unknown>; body: string } | undefined;
        let body = got.text;
        for (const m of [...body.matchAll(/\[\[card (\d+)\]\]/g)]) {
          const card = got.lookups[Number(m[1]) - 1];
          main ??= card;
          // Under our own opening line, 'Places for "solo Korean BBQ Hongdae 1 person"' is only what we typed into the search.
          const under = body.slice(0, m.index).trim() ? card.body.replace(/^🔎 \*\*Places for\*\* _"[^\n]*\n+/u, "") : card.body;
          const shown = await localizeAnswer(toLocal(under, lang), [], lang, hant);
          body = body.replace(m[0], () => `\n${shown.body}\n`);
        }
        body = body.replace(/\n{3,}/g, "\n\n").trim();
        const looked = main ?? got.lookups.find((l) => CATALOG_BY_NAME.has(l.tool));
        // Photos are worth a second, not five: the answer is already on screen.
        const images = await Promise.race([
          enrichImages(main ? body.replace(/\[🗺️\]\([^)]*\)/gu, "") : placesToPicture(body), looked && IMAGE_TOOLS.has(looked.tool) ? looked.tool : "searchPlaceForeigner", lang),
          new Promise<PlaceImage[]>((r) => setTimeout(() => r([]), 1500).unref()),
        ]);
        const chips: Chip[] = got.next.map((q) => ({ emoji: "💬", cmdEn: hant ? toTraditional(q) : q }));
        return done({
          toolMarkdown: hant ? toTraditional(body) : body,
          chips: chips.length ? chips : topicChips(lang, act),
          ...(images.length ? { images } : {}),
          meta: {
            engine: "llm",
            ...(looked ? { tool: looked.tool } : {}),
            ...(main ? { act: makeAct(main.tool, main.args, placesNamed(main.body, main.tool)) } : {}),
          },
        });
      }
      if (got?.kind === "handoff") {
        toolCall = { name: got.tool, args: { ...got.args } };
        engine = "llm";
      }
    }

    if (toolCall) {
      /* the concierge chose */
    } else if (follow) {
      toolCall = { name: follow.tool, args: { ...follow.args } };
      engine = "rules";
    } else if (critical) {
      toolCall = { name: critical.tool, args: critical.args };
      engine = "rules";
    }

    // What someone wants near them is usually plain from the words — a pharmacy,
    // somewhere to eat, the next train — and the phone is waiting on it to start
    // looking. Read it here rather than spending a model round-trip; anything
    // shaped like a journey still goes to the model, whose destination comes from
    // the conversation.
    if (!toolCall && nearMe && !asksFromHere(text) && !ASKS_THE_WAY.test(text)) {
      toolCall = nearMeTool(text);
      engine = "rules";
    }

    if (!toolCall && llmEnabled()) {
      onStatus?.({ stage: "routing" });
      const decision = await llmDecide(history, lang, contextHint(ctx, act));
      if (decision?.kind === "text") {
        // A clarifying question is the wrong answer when the conversation already
        // holds the missing piece: tapping "How do I get to Dongdaemun?" used to
        // come back as "where are you departing from?". If the rule router can
        // act on the same text, act — the slots below fill what it leaves empty.
        const salvage = routeText(text, lang);
        if (salvage) {
          toolCall = { name: salvage.tool, args: salvage.args };
          engine = "rules";
        } else if (nearMe) {
          // "What is around me" came back as "What neighborhood are you in?".
          // The phone can look around them; asking is for when it cannot.
          toolCall = { name: "searchPlaceForeigner", args: { query: text } };
          engine = "rules";
        } else {
          // Still the same conversation: what we were talking about carries over,
          // so "show me something else" two messages on still has something to go by.
          const topic = topicOf(act);
          const bad = wrongLanguage(decision.text, lang, text);
          return done({
            reply: bad ? NOT_UNDERSTOOD[lang](topic && localPlace(topic, lang)) : decision.text,
            chips: topicChips(lang, act),
            meta: { engine: "llm", ...(act ? { act } : {}) },
          });
        }
      }
      if (decision?.kind === "tool") {
        // Normalize hallucinated variants (case/underscores) before giving up.
        const exact = nearestTool(decision.name, [...CATALOG_BY_NAME.keys()]);
        if (exact) {
          toolCall = { name: exact, args: { ...decision.args } };
          engine = "llm";
          // The sentence itself sometimes says more than the model passed on:
          // "When does bus 143 come to Sinsa station?" arrived without the stop.
          const plain = routeText(text, lang);
          if (plain?.tool === exact) {
            for (const [k, v] of Object.entries(plain.args)) if (toolCall.args[k] == null || toolCall.args[k] === "") toolCall.args[k] = v;
          }
          if (exact === "getTransitRoute") {
            const from = theirOrigin(toolCall.args.from, history, toolCall.args.to);
            if (from === undefined) delete toolCall.args.from;
          }
        } else {
          console.warn(`[llm] unknown tool from model: ${decision.name}`);
        }
      }
    }

    // 2) Rule router fallback.
    if (!toolCall) {
      const hit = routeText(text, lang);
      if (hit) {
        toolCall = { name: hit.tool, args: hit.args };
        engine = "rules";
      }
    }

    // 2b) Arbitrate. The corpus knows which of our own answers a sentence is
    // about, and each document carries the tool that gives it — so when it is
    // much more sure than usual and the model reached for a catch-all, follow
    // the corpus instead. This is the step that connects new knowledge to the
    // questions that need it without another regular expression in the router.
    //
    // Only for "what do I do" and "am I allowed to" — the two shapes a catch-all
    // tool reliably mishandles. Arbitrating on topic alone was worse than not
    // arbitrating: "명동에서 카드 되는 식당 알려줘" is about cards *and* is a
    // request for restaurants, and the payment guide is not an answer to it.
    const reading = understand(text);
    // The payment guide is a catch-all too when nothing was said about money: "can
    // I bring my dog into a cafe" came back as how to pay in one.
    const catchAll = toolCall && (GENERIC_TOOLS.has(toolCall.name) || (toolCall.name === "explainPayment" && !ABOUT_MONEY.test(text)));
    if (toolCall && !follow && catchAll && (reading.urgent || reading.permission)) {
      // Guides and cards only. Payment documents were included at first and
      // hijacked "how do I get to my hotel with no phone and no cash" into a
      // guide about paying hotels, on the strength of the word "hotel" — and
      // payment questions are the one thing the model already routes well.
      const hits = await retrieve(text, { kinds: ["service", "card"], limit: 2 }).catch(() => []);
      const better = hits[0]?.doc;
      if (better?.route && stronglyConfident(hits) && better.route.tool !== toolCall.name) {
        // The traveller's own words, not the document's title: these tools match
        // on how a person phrases the problem, and a label like "Travelling with
        // a pet" does not match the matcher that selected it.
        const argKey = Object.keys(better.route.args)[0];
        toolCall = { name: better.route.tool, args: argKey ? { [argKey]: text } : better.route.args };
        engine = "rules";
      }
    }

    // 3) Still nothing — ask what we know rather than what we expected.
    //
    // Both routers recognise phrasings someone anticipated. A visitor who types
    // "I'm vegan and my friend eats only halal, where can we eat together" has
    // said something perfectly clear that matches no pattern, and used to get
    // the welcome message back. Searching our own corpus finds Itaewon, and the
    // document carries the tool that answers it, so the reply is a real card.
    if (!toolCall) {
      const hits = await retrieve(text, { limit: 3, rerank: true }).catch(() => []);
      const best = hits.find((h) => h.doc.route)?.doc;
      if (best?.route && confidentHit(hits)) {
        toolCall = { name: best.route.tool, args: best.route.args };
        engine = "rules";
      }
    }

    // 4) Nothing routed → welcome/help.
    if (!toolCall) {
      if (!history.some((h) => h.role === "assistant")) {
        return done({ reply: WELCOME[lang], chips: DEFAULT_CHIPS_BY_LANG[lang] });
      }
      const topic = topicOf(act);
      return done({ reply: NOT_UNDERSTOOD[lang](topic && localPlace(topic, lang)), chips: topicChips(lang, act), meta: { ...(act ? { act } : {}) } });
    }

    // 4) Execute (zod-validated); missing required args → friendly clarify.
    onStatus?.({ stage: "tool", tool: toolCall.name });

    // "Near me", with nowhere named: the phone does the looking. What goes back
    // is the search to run — which categories, how far, what to know when they
    // get there — and never needs to know where they are. Whatever area the
    // model wrote into the slot is its guess ("내 주변 맛집" arrived as area
    // "Seoul"), so it is not consulted.
    if (nearMe && NEAR_ME_TOOLS.has(toolCall.name)) {
      const task = nearbyTaskFor(toolCall.name, toolCall.args, text);
      if (task) {
        const device = await localizeTask(task, lang, hant);
        return done({
          device,
          reply: WHERE_ARE_YOU[lang],
          chips: nearMeChips(text, lang, device, ctx.area),
          meta: { tool: toolCall.name, engine, act: makeAct(toolCall.name, { query: text }) },
        });
      }
    }

    const filled = follow ? { ...toolCall.args } : backfillArgs(toolCall.name, toolCall.args, ctx);
    // "Me", "here", "nearby" are not places. The model wrote "me" into the area
    // of "is there a convenience store near me" and the card came back titled
    // "Convenience store in me". A place slot holding one of these is empty.
    for (const k of PLACE_ARGS) {
      if (typeof filled[k] === "string" && WHERE_I_AM.test(String(filled[k]).trim())) delete filled[k];
    }
    // Where the traveller said they are — a neighbourhood button they tapped
    // under "where are you?" — goes where the tool looks for it, not left to
    // the model to notice. "내 주변 맛집 (성수역 근처예요)" came back with
    // restaurants at City Hall: the model kept the food and dropped the place.
    const saidPlace = placeSaid(text);
    const slot = SAID_SLOT[toolCall.name];
    if (saidPlace && !WHERE_I_AM.test(saidPlace) && slot && (slot !== "station" || IS_A_STATION.test(saidPlace))) {
      filled[slot] = saidPlace;
    }

    // The stop they named, whatever the model made of the sentence.
    if (toolCall.name === "trackBusArrival" && !follow) {
      const said = criticalBus(text);
      if (said) filled.dropOffStop = said;
    }

    // Jeju's own tourism catalogue comes in the reader's language.
    if (toolCall.name === "getJejuInfo") filled.language = lang;

    // A route that starts "here", or has no start at all. The phone can plan it
    // from where the traveller is standing; the card the tool writes below asks
    // for a starting point, for when it cannot. "From here" wins over whatever
    // the conversation last mentioned — that is where they were, not where they are.
    let fromHere: DeviceTask | undefined;
    if (toolCall.name === "getTransitRoute") {
      if (asksFromHere(text)) delete filled.from;
      const to = String(filled.to ?? "").trim();
      if (to && !String(filled.from ?? "").trim()) {
        const mode = filled.mode === "bus" || filled.mode === "subway" ? filled.mode : undefined;
        fromHere = await localizeTask(await routeTaskFor(to, mode), lang, hant);
      }
    }
    // "When's the next train?" with no station: the one nearest them, if the phone knows.
    if (toolCall.name === "trackSubwayArrival" && !String(filled.station ?? "").trim()) fromHere = { kind: "trains" };

    // "Another one" has to mean another one. The course builder returns its
    // strongest day at variant 0 and a different day in a different part of the
    // city at each step after that, so asking again walks forward instead of
    // handing back the same itinerary — which is what a visitor saw three times
    // in a row before this existed.
    // Hand the course builder what the traveller actually said. It reads budget,
    // pace, walking, children and anything already refused out of their own
    // words — which is the difference between a course for them and a course.
    if (toolCall.name === "recommendTripCourse") {
      // Always built from the transcript, never left to the model: it fills
      // optional string parameters with "" more often than not, and a paraphrase
      // of "my mother walks slowly" is not as good as the sentence itself.
      const said = history
        .filter((h) => h.role === "user")
        .slice(-8)
        .map((h) => h.content)
        .join(" · ")
        .slice(0, 600);
      const fromModel = typeof filled.notes === "string" ? filled.notes.trim() : "";
      const merged = [said, fromModel].filter(Boolean).join(" · ");
      if (merged) filled.notes = merged;
      else delete filled.notes;

      // A traveller who said "we want to see as much as possible" said nothing
      // about how long they are here — the model read it as three days and
      // handed back a 12-stop itinerary. Multi-day plans need someone to have
      // actually mentioned more than one day.
      // "2-day", hyphenated, is how most people write it — and without the hyphen
      // here, "Plan a 2-day trip" was cut down to a one-day course.
      const MULTI_DAY = /\b(?:\d+|two|three|four|five|a few|several)[\s-]*(?:days?|nights?)\b|\bweek(?:end)?\b|박\s*\d|\d\s*박|\d+\s*일|이틀|사흘|며칠|일주일|泊|\d+\s*日|几天|一周|\d+\s*天/i;
      const saidDays = history.some((h) => h.role === "user" && MULTI_DAY.test(h.content ?? ""));
      if (!saidDays && typeof filled.duration === "string" && /^[234]-day$/.test(filled.duration)) {
        filled.duration = "1-day";
      }
    }

    // Name the stops already served, so another one is another one. Counting
    // course cards was not enough: the candidate pool refreshes in the
    // background, so recomputing "what the first course was" does not reproduce
    // it, and a stop could reappear on the very next ask.
    if (toolCall.name === "recommendTripCourse") {
      const recorded = history.flatMap((h) => (h.act?.tool === "recommendTripCourse" ? (h.act.places ?? []) : []));
      const shown = recorded.length ? recorded : history
        .filter((h) => h.role === "assistant")
        // Bold names anywhere, not list items at the start of a line: the answer
        // is composed now, and a stop can appear mid-sentence. Parsing our own
        // rendering was a coupling waiting to break, and it broke.
        .flatMap((h) => [...(h.content ?? "").matchAll(/\*\*([^*\n]{3,60}?)\*\*/g)].map((m) => m[1]))
        .map((n) => n.replace(/\s*\([^)]*\)\s*$/, "").trim())
        .filter(Boolean);
      if (shown.length) filled.alreadyShown = [...new Set(shown)].slice(-24).join(" | ");
    }

    if (toolCall.name === "recommendTripCourse" && !Number(filled.variant)) {
      const alreadyShown = history.filter((h) => h.role === "assistant" && (h.act ? h.act.tool === "recommendTripCourse" : looksLikeACourse(h.content ?? ""))).length;
      if (alreadyShown > 0) filled.variant = alreadyShown;
    }
    // "Something else" after a list of places: the same search without them.
    if (follow?.another && toolCall.name === "searchPlaceForeigner") {
      const seen = history.flatMap((h) => [...(h.act?.places ?? []), h.act?.tool === "getNowInfo" ? h.act.args.place : undefined]);
      const names = seen.filter((n): n is string => Boolean(n)).map((n) => landmarkNamed(n)?.name ?? n);
      if (names.length) filled.alreadyShown = [...new Set(names)].slice(-24).join(" | ");
    }
    // These two match on how a person phrases a problem — that is their whole
    // design — and the model hands them a tidied noun instead. "My card was
    // declined at a restaurant, what now" arrived as "restaurant", so the tool
    // could not see the urgency and answered with a general explanation.
    // Two requirements at one table stay two. The model picks one need and the
    // tool renders one card, so "I'm vegan and my friend eats only halal" came
    // back about halal only — an answer about half the table.
    if (toolCall.name === "findForeignerFriendlyStore") {
      const diets = understand(text).diets.filter((d) => d === "vegan" || d === "vegetarian" || d === "halal");
      if (diets.length > 1) filled.need = diets.join(", ");
      // The model tidies "on January 1st" away with the rest of the sentence.
      if (!filled.when && momentAsked(text)) filled.when = text.trim();
    }

    // Place search keeps its tidied query for the API and gets the sentence too,
    // because the tidying is where "exhausted from shopping" goes missing.
    if (toolCall.name === "searchPlaceForeigner" && !follow && text.trim()) filled.said = text.trim();
    // The tourism board keeps a festival list in each language; a Korean reader was given the English one.
    if (toolCall.name === "searchPlaceForeigner" && asksAboutEvents(text)) filled.language = lang;

    if (toolCall.name === "explainPayment" && !follow && text.trim()) filled.situation = text.trim();
    if (toolCall.name === "explainKoreanService" && !follow && text.trim()) filled.service = text.trim();

    // A tool only ever sees the arguments the model extracted, never the sentence
    // they came from — so "I'm vegan and my friend eats only halal, where can we
    // eat together" reached the essentials finder as a need with no place, and
    // came back asking which neighbourhood. The sentence names one implicitly,
    // and the corpus knows which: Itaewon. Fill it before the tool has to ask.
    if (!String(filled.area ?? "").trim() && AREA_TOOLS.has(toolCall.name)) {
      const hits = await retrieve(text, { kinds: ["area"], limit: 2 }).catch(() => []);
      if (hits[0] && confidentHit(hits)) {
        filled.area = hits[0].doc.title.replace(/\s*\([^)]*\)\s*$/, "");
      }
    }

    let result = await executeTool(toolCall.name, filled);
    if (!result.ok) {
      // A missing argument is not always a missing answer. "I'm vegan and my
      // friend eats only halal, where can we eat together" was routed to the
      // essentials finder with no neighbourhood, so a question with an obvious
      // answer — Itaewon — came back as "Which area?". Ask the corpus before
      // asking the traveller to fill in a form.
      const hits = await retrieve(text, { limit: 3, rerank: true }).catch(() => []);
      const rescue = hits.find((h) => h.doc.route && h.doc.route.tool !== toolCall!.name)?.doc;
      if (rescue?.route && confidentHit(hits)) {
        const retry = await executeTool(rescue.route.tool, backfillArgs(rescue.route.tool, rescue.route.args, ctx));
        if (retry.ok) {
          toolCall = { name: rescue.route.tool, args: rescue.route.args };
          result = retry;
        }
      }
    }
    if (!result.ok) {
      const asks = result.invalidArgs
        .map((f) => FIELD_QUESTIONS[`${toolCall!.name}.${f}`]?.[lang])
        .filter((s): s is string => Boolean(s));
      const reply = asks.length
        ? `${CLARIFY_PREFIX[lang]} ${asks.join(" ")}`
        : `${CLARIFY_PREFIX[lang]} ${result.invalidArgs.join(", ")}?`;
      return done({ reply, chips: [], meta: { tool: toolCall.name, engine, act: makeAct(toolCall.name, filled) } });
    }

    const { body, chips } = parseToolMarkdown(result.markdown);
    const did = makeAct(toolCall.name, filled, placesNamed(body, toolCall.name));
    // A route button between two stops whose names we only have in English is not
    // a button a Japanese reader can read: point it at a stop we can name.
    if (toolCall.name === "recommendTripCourse" && lang !== "en") {
      const readable = (p: string): boolean => !/[A-Za-z]{3,}.*[A-Za-z]{3,}/.test(localPlace(p, lang).replace(/COEX|DDP|SMTOWN|K-?pop/gi, ""));
      for (const c of chips) {
        const m = /^How do I get from (.+) to (.+)\?$/.exec(c.cmdEn);
        if (!m || (readable(m[1]) && readable(m[2]))) continue;
        const known = [m[1], m[2], ...(did.places ?? [])].find(readable);
        if (known) c.cmdEn = `How do I get to ${known}?`;
      }
    }
    // "From where I am" is an action, not a sentence — see Chip.locate: the
    // phone plans the route from its own fix. The destination comes from the
    // arguments the tool ran with, not from the button's wording, which the
    // translator rewrites.
    if (fromHere) {
      for (const c of chips) {
        if (c.emoji !== "📍") continue;
        c.locate = { task: fromHere };
        c.cmdEn = USE_MY_LOCATION[lang];
        c.cmdKo = USE_MY_LOCATION.ko;
      }
    }
    // The card is correct and ready now; composing over it takes another second
    // or two. Send the card first and replace it when the composed answer lands,
    // which is the same two-stage path that took non-English answers from 9.1s
    // to a readable 2.5s. English had no draft stage because it needed no
    // translation — it needs one now.
    if (lang === "en" && llmEnabled()) {
      onDraft?.({ toolMarkdown: body, chips });
    }
    if (lang !== "en" && llmEnabled()) {
      onStatus?.({ stage: "localizing" });
      // Translating a full card of restaurants costs about four seconds, on top of
      // routing and the tool call — long enough that a Korean or Japanese user is
      // left staring at dots while the answer already exists. Send what we have
      // immediately (our own labels are translated by table, and the place names
      // and addresses are the part they need most), then replace it with the
      // translated version when it lands.
      const named = localizeLabels(toLocal(body, lang), lang);
      const draftBody = hant ? toTraditional(named) : named;
      const draftChips = chips.map((c) => {
        const own = chipText(c.cmdEn, lang);
        return { ...c, cmdEn: own ?? (lang === "ko" ? c.cmdKo : undefined) ?? c.cmdEn, ...(own && lang === "ko" ? { cmdKo: own } : {}) };
      });
      onDraft?.({ toolMarkdown: draftBody, chips: draftChips });
    }
    // Translation and photo lookup run concurrently — photos ride inside the
    // translation window instead of adding latency. Chips travel with the body so
    // localizing them costs no extra round-trip: they are the primary interaction
    // surface, and English buttons under a Japanese answer are unusable.
    // Compose the answer over the facts the card carries, rather than serving
    // the card. The card is the fact base and stays the fallback: if the model
    // is slow, or states anything that is not in the facts, we discard its
    // answer and the traveller gets the card, which was always correct.
    //
    // This is the half we were missing. A general assistant writes well and does
    // not know whether the gallery is open; we knew and did not write.
    // Our places under their own names in the reader's language, before a model
    // sees them: it leaves them in English, or guesses.
    const local = toLocal(body, lang);
    for (const c of chips) if (c.cmdKo) c.cmdKo = withLocalNames(c.cmdKo, "ko");
    // Directions, a day plan, the indoor list and what to say at the counter are
    // already an answer: line by line what to do. Rewriting them lost a stop or
    // the temperature, was thrown away for it, and cost the traveller two seconds.
    const complete = toolCall.name === "getTransitRoute" || toolCall.name === "recommendTripCourse" || /^(?:☔|🚨) /.test(result.markdown);
    let composed = complete ? null : await composeAnswer(text, local, lang, reading);
    if (composed && lang !== "en") composed = localizeLabels(composed, lang);
    // What we understood has to survive the rewrite. The "Planned for" line is
    // how a traveller sees — and corrects — what we took from their words, and
    // the composer dropped it.
    const readBack = /^_(?:Planned for|Looking for)[^\n]*$/m.exec(body)?.[0];
    if (composed && readBack && !composed.includes(readBack)) {
      composed = `${localizeLabels(readBack, lang)}\n\n${composed}`;
    }
    // A composed list may leave some of the card's places out. What is left is
    // numbered from one, and "there" can only mean something they were shown.
    if (composed && did.places?.length) {
      const kept = did.places.filter((p) => composed!.includes(p) || composed!.includes(toLocal(p, lang)) || composed!.includes(localizeLabels(p, lang)));
      if (kept.length) did.places = kept;
    }
    if (composed) {
      let n = 0;
      const numbers = [...composed.matchAll(/^\*\*(\d+)\. /gm)].map((m) => Number(m[1]));
      if (numbers.some((x, i) => x !== i + 1) && new Set(numbers).size === numbers.length) composed = composed.replace(/^\*\*\d+\. /gm, () => `**${++n}. `);
    }

    const [localizedRaw, images] = await Promise.all([
      // A composed answer is already written in the reader's language, so only
      // its buttons still need localizing.
      composed
        ? localizeAnswer("", chips, lang, hant).then((r) => ({ body: composed, chips: r.chips }))
        : localizeAnswer(local, chips, lang, hant),
      enrichImages(composed ?? body, toolCall.name, lang),
    ]);
    // The client sends its own transcript back, so the previous card is right here.
    const lastAssistant = [...history].reverse().find((h) => h.role === "assistant")?.content?.trim();
    if (lastAssistant && lastAssistant === localizedRaw.body.trim()) {
      const note = LIST_TOOLS.has(toolCall.name) ? REPEAT_NOTE[lang] : REPEAT_NOTE_PLAIN[lang];
      localizedRaw.body = `${localizedRaw.body}

${note}`;
    }

    const localized = hant
      ? {
          body: toTraditional(localizedRaw.body),
          chips: localizedRaw.chips.map((c) => ({ ...c, cmdEn: toTraditional(c.cmdEn) })),
        }
      : localizedRaw;
    return done({
      toolMarkdown: localized.body,
      chips: localized.chips,
      ...(images.length ? { images } : {}),
      // For a phone that already knows where it is: the route from there, or
      // the board at its station, in place of the card asking where to start.
      ...(fromHere ? { device: fromHere } : {}),
      meta: { tool: toolCall.name, engine, act: did },
    });
  } catch (err) {
    console.error("[chat] pipeline error:", err);
    return done({ reply: ERROR_MSG[lang], chips: DEFAULT_CHIPS_BY_LANG[lang] });
  }
}
