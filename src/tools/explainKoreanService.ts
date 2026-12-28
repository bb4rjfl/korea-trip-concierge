import { z } from "zod";
import { asksHowToGetAround, gettingAroundCard } from "../lib/gettingAround.js";
import {
  asksAboutEtiquette,
  asksAboutAccess,
  renderCard,
  ETIQUETTE_CARD,
  ACCESSIBILITY_CARD,
} from "../lib/culture.js";
import { SERVICE_NAME } from "../lib/constants.js";
import { ok } from "../lib/responses.js";
import { todayKST } from "../lib/holidays.js";
import type { Choice } from "../lib/footer.js";
import type { ToolDef } from "./types.js";

/**
 * explainKoreanService — curated "get past the Korean system" navigator (docs/18
 * §C, feasibility GO). The biggest foreigner friction in Korea is that everyday
 * services assume you're a local: taxi/delivery/reservation/shopping/signup all
 * gate on a Korean phone number + identity verification (본인인증), so one gap
 * blocks a dozen services at once.
 *
 * The durable insight ("teach the twin, not the brand"): every Korean incumbent
 * app has a foreigner-targeted twin built to bypass that wall — Kakao T → k.ride,
 * Baemin → Shuttle Delivery, CatchTable(KR) → CatchTable Global, Coupang → its
 * Global site, tickets → Klook/Trazy. We curate the blocker + the workaround +
 * the twin + a human fallback + the 1330 hotline. Knowledge-only: no API, no
 * login, no personal data (Kakao-rule-safe). Volatile facts are date-stamped and
 * entry-document advice has a year-guard so it can't silently go stale.
 */

export interface ServiceGuide {
  match: RegExp;
  label: string;
  emoji: string;
  blocker: string;
  workaround: string[];
  twin?: string; // the foreigner-friendly alternative app/site
  fallback?: string; // the human / offline path
  dated?: string; // volatile facts → "As of …; verify at …"
}

export const SERVICES: ServiceGuide[] = [
  {
    // "My phone died and I have no cash, how do I get to my hotel" was answered
    // with "Where are you starting from?" — a form field put to someone who has
    // just told us they cannot use a form. The answer is what to do in the next
    // five minutes, and none of it needs a phone.
    match:
      /(phone (?:died|is dead|has no battery)|no (?:battery|charge|phone|signal|data|cash|money)|out of (?:battery|cash|money)|lost my (?:wallet|money)|can'?t pay|stranded|stuck (?:with|without)|missed the last (?:train|bus|subway)|배터리\s*(?:없|나가|방전)|폰\s*꺼|현금\s*없|돈\s*없|막차\s*놓|고립|충전\s*(?:못|없)|電池(?:が)?(?:切れ|ない)|充電(?:が)?(?:ない|切れ)|現金(?:が)?ない|終電(?:を)?逃|没[电電]了|没[现現]金|手机没[电電]|末班[车車](?:错错|[错錯][过過]))/i,
    label: "Stranded — no phone, no cash, or no last train",
    emoji: "🔌",
    blocker:
      "Nearly every fallback a visitor is told about — call a taxi, tap a card, look up a route — assumes a working phone and a payment method. With neither, the advice runs out, and the systems that could help are Korean-only.",
    workaround: [
      "**Charging first, if you can** — every subway station, most convenience stores (GS25/CU/7-Eleven), and every café have outlets, and station customer-service desks lend cables. Fifteen minutes of charge is enough to call.",
      "**No cash for the subway** → buy a **single-journey ticket** at the machine; it takes cards *and* coins, and it refunds ₩500 of your deposit at the exit machine. Machines have an English button.",
      "**No cash and no card** → go to the station office (역무실) at the gate. Staff can let you through for a genuine emergency and will point you to help; Seoul stations see this often.",
      "**Nothing works** → any **파출소 (police box)** — they are on main streets, staffed 24h, and helping a stranded visitor is squarely their job. They will call your hotel, call **1330** to interpret, and in a real bind arrange transport.",
      "**Your hotel is the other lever** — staff will pay a taxi on arrival and add it to your bill. Show the driver the hotel name in Korean; a printed hotel card is worth carrying for exactly this.",
      "**Missed the last train** → night buses (**N-numbered**, ~₩2,500, run 23:30–05:30) cover most of Seoul, and they take T-money or cash.",
    ],
    twin: "**1330** works from any phone, including a stranger's, and is free — they interpret and can call your hotel or a taxi for you.",
    fallback: "Police box 파출소 · **112** · Travel hotline **1330** · Seoul city **120**.",
  },
  {
    // "Can I bring my dog into a cafe" returned an art museum. We had nothing to
    // say about being allowed to do something, only about where things are.
    match:
      // "travelling with a pet" is here because it is this guide's own label, and
      // the corpus routes by document title — a label that does not match the
      // matcher that selected it lands on the tool and falls through to a
      // generic card, which is exactly what happened.
      /(bring (?:my )?(?:dog|pet|cat|puppy)|pet.?friendly|travell?ing with a pet|with (?:my )?(?:dog|pet)|dogs? allowed|pets? allowed|애견|반려(?:견|동물)|강아지.*(?:데리|같이|가능)|ペット(?:同伴|可)|犬(?:と|を連れ)|[宠寵]物|可以[带帶].*狗)/i,
    label: "Travelling with a pet",
    emoji: "🐾",
    blocker:
      "Korea separates 'pet-friendly' from 'ordinary' sharply, and the rule is not posted in English. Assuming a café will take a dog because cafés elsewhere do is how people get turned away at the door.",
    workaround: [
      "**Ordinary cafés and restaurants: assume no.** Food-hygiene rules keep animals out of most, and staff will refuse politely at the door. This is not negotiable by asking nicely.",
      "**애견동반 (pet-friendly) is a category of its own** — search Naver Map for **애견동반 카페** plus the neighbourhood. Seongsu, Yeonnam, Hannam and the Han River parks have clusters, and many have off-lead gardens.",
      "**Public transport**: subway and buses allow pets **in a closed carrier only**. A dog on a lead will be refused. Taxis are the driver's decision — Kakao T has a pet option.",
      "**Parks are the easy yes** — Han River parks, Seoul Forest and Olympic Park all welcome leashed dogs, and are where people actually take them.",
      "**Guide dogs are different**: legally admitted everywhere, including restaurants and transport, and refusing one is an offence.",
    ],
    fallback: "Search 애견동반 on Naver Map · Han River parks and Seoul Forest are reliably fine.",
  },
  {
    // Lost passport / wallet / phone / bag, theft and scams. QA found every one of
    // these routed to the medical-emergency card — no embassy, no 112, no lost112.
    match: /(lost|stole|stolen|theft|pickpocket|missing|left (?:my|it|the)|scam|overcharg|rip(?:ped)? me off|분실|잃어버|도난|소매치기|바가지|사기|置き忘|なくし|盗まれ|丢了|丢失|被偷|被骗)/i,
    label: "Lost or stolen — passport, wallet, phone, bag",
    emoji: "🆘",
    blocker:
      "Korean lost-property and police systems assume a Korean phone and resident ID, and the reporting sites are Korean-only — so the usual advice ('report it online') doesn't work for a visitor.",
    workaround: [
      "**Passport gone** → report to police (**112**, or any 파출소) for a report slip, then contact **your embassy in Seoul** for an emergency travel document. Bring the police slip, a photo, and any ID copy. Most embassies are in Jongno/Yongsan.",
      "**Left on a train/bus/taxi** → Seoul Metro **Lost & Found** at City Hall (Line 1/2) and Chungmuro (Line 3/4); taxi items via **120 Dasan Call** (press 9 for English). Have the vehicle number, line, time and exit.",
      "**Anything else** → the national lost-property portal **lost112.go.kr**; items are logged nationwide.",
      "**Card stolen** → freeze it in your bank's app first, then report to 112.",
      "**Overcharged or scammed** → keep the receipt/plate number and call **1330** (24h, multilingual) — they mediate and can call the shop or taxi company for you.",
    ],
    twin: "**1330** (Korea Travel Hotline) is the practical English front door for all of the above — they interpret and route.",
    fallback: "Police **112** · Emergency **119** · Travel hotline **1330** · Seoul city **120**.",
  },
  {
    // `kakao ?t\b` so "KakaoTalk" (a different service) doesn't match the taxi guide (N1).
    match: /(taxi|kakao ?t\b|cab|\bhail\b|ride.?hail|택시|카카오\s*t\b)/i,
    label: "Taxi apps (Kakao T)",
    emoji: "🚕",
    blocker:
      "Kakao T rejects **foreign-card registration** for in-app payment (it routes through Korean domestic gateways + phone verification).",
    workaround: [
      "Sign up with an **email / overseas number**, hail the taxi, then swipe to **“Pay to the driver” (직접결제)** — pay the **metered** fare to the driver by cash, foreign card, or T-money.",
      "Insist on the **meter** (\"미터기 켜주세요\"); a flat quote is a red flag.",
    ],
    twin: "**k.ride** (Kakao Mobility's foreigner app — Google/email sign-up, foreign card works in-app), **Uber/UT**, or **TABA**.",
    fallback: "Street-hail any metered taxi and pay the driver directly. Overcharged or refused? Note the plate and call **1330**.",
  },
  {
    match: /(deliver|baemin|coupang eats|yogiyo|배달|배민|food to my)/i,
    label: "Food delivery",
    emoji: "🛵",
    blocker:
      "Baemin / Coupang Eats / Yogiyo need a **Korean-phone identity check** and Korean payment — most foreigners can't get past sign-up.",
    workaround: ["Order in English with a **foreign card / PayPal** — no Korean phone or ID required."],
    twin: "**Shuttle Delivery** — English app built for foreigners (foreign cards + PayPal). Coverage is limited to certain cities/areas.",
    fallback: "Ask your hotel's front desk to order for you, or grab a meal at a 24h convenience store.",
    dated: "Shuttle's delivery zones change — check the app covers your area.",
  },
  {
    // Require a determiner-ish word after "book" so "book a (popular) restaurant"
    // matches but "I read a book about restaurants" doesn't (P5).
    match: /(reserv|booking|book(?:ing)?\s+(?!about|on\b|by\b)[\w\s]{0,15}?(?:table|seat|spot|restaurant|reservation|hotel|room|stay|ticket)|book me|waitlist|catch ?table|tabling|naver booking|예약|웨이팅|catchtable)/i,
    label: "Booking a table, a room or a ticket",
    emoji: "🍽️",
    blocker:
      "Popular restaurants book via **Naver / CatchTable(KR) / Tabling**, which require a **Korean-phone-verified** account in Korean.",
    workaround: [
      "Book popular and Michelin spots with **Google/Apple/email** sign-up and a **foreign card** — no Korean number.",
      "**Hotels and guesthouses**: the international platforms (Agoda, Booking.com, Airbnb) work normally with a foreign card and cover Korea well. Korean-only apps like Yanolja and Yeogi Eottae are cheaper for motels but need a Korean number.",
      "**Attraction and show tickets**: Klook and Trazy sell the foreigner-facing versions with English support; Interpark is the Korean original and needs verification.",
      "_I don't book anything for you — I can only tell you which door actually opens for a foreign visitor._",
    ],
    twin: "**CatchTable Global** (EN/JA/ZH, foreign cards). For Tabling waitlists, use the **on-site kiosk's “Foreigner” / QR** option.",
    fallback: "Call the restaurant, ask your hotel concierge to book, or simply **walk in and wait** (most places take walk-ins).",
  },
  {
    // Include "website" and card-failure phrasings so the tool's OWN chip
    // ("Why does my card fail on Korean websites?") routes here, not to GENERIC.
    match: /(online shop|checkout|coupang|gmarket|e.?commerce|buy.*online|website|payment fail|card.?fail|card.*(declin|reject)|온라인|쇼핑몰|결제\s*오류|카드.*(안\s*돼|실패|거절))/i,
    label: "Online shopping & checkout",
    emoji: "🛒",
    blocker:
      "Korean checkout pages route through **domestic gateways + identity verification (본인인증)**, so foreign cards often fail — sometimes only after your first order.",
    workaround: ["Use the **global version** of the shop — **Coupang Global** / **Gmarket Global** — which accept foreign cards / PayPal."],
    twin: "For tickets, passes, SIMs, and even KTX, buy on **Klook** or **Trazy** (international, foreign-card-friendly).",
    fallback: "Buy in person, or have a Korean friend pay with Kakao/Naver Pay and settle up.",
  },
  {
    // No bare "ticket" (would steal "train/bus ticket"); require an event context.
    match: /(concert|k-?pop|kpop|interpark|yes24|melon ?ticket|fan ?meet|fan.?sign|musical|baseball game|event ?ticket|show ?ticket|gig|예매|콘서트|공연|티켓)/i,
    label: "Concert & event tickets",
    emoji: "🎫",
    blocker:
      "Interpark / Yes24 / Melon Ticket — Korea's main ticketing sites — need a **Korean-phone identity check (본인인증)**, and many K-pop sales are Korean-only or open a tiny global window that sells out instantly.",
    workaround: [
      "Use the **global ticketing site** when one exists — **Interpark Global** (English) sells many concerts, musicals, and shows to overseas buyers with a foreign card.",
      "For festivals, shows, and theme parks, **Klook / Trazy** resell tickets to foreigners (no Korean ID).",
    ],
    twin: "**Interpark Global** (globalinterpark, EN/JA/ZH) and **Klook / Trazy** for events; for a **baseball** game, just buy at the **stadium box office** on the day.",
    fallback: "Ask your hotel concierge to book, or have a Korean friend buy with their account and pay them back.",
    dated: "K-pop on-sales and global-window timing change per tour — check the artist's official channels for the global sale date.",
  },
  {
    // No bare "account" — that stole "open a bank account" from the banking guide;
    // a KakaoTalk/Naver account still matches by name or "sign-up".
    match: /(kakaotalk|kakao talk|naver|sign.?up|본인인증|verif|카톡|가입|인증)/i,
    label: "KakaoTalk / Naver sign-up & identity verification",
    emoji: "🆔",
    blocker:
      "Basic **chat/maps** work with a foreign number — the wall is Korean **identity verification (본인인증)**, which is tied to a Korean ID/ARC and locks the **Pay** features.",
    workaround: [
      "Sign up with **email** and use KakaoTalk/Naver for **messaging and maps** normally.",
      "Treat **KakaoPay / Naver Pay / Toss** as residents-only — don't rely on them.",
    ],
    fallback: "Pay with a **foreign card** on global sites and in stores instead of a domestic pay app.",
  },
  {
    match: /(sim|esim|e-?sim|wifi|wi-?fi|data plan|mobile|phone number|유심|이심|데이터)/i,
    label: "SIM / eSIM / data",
    emoji: "📶",
    blocker:
      "A tourist SIM/eSIM is **anonymous**: it can receive SMS codes for reservation/taxi apps, but it **cannot pass bank or government identity verification** (that needs a Korean ID/ARC).",
    workaround: [
      "**eSIM** = instant data, no airport queue. A **voice SIM (010 number)** also gets you SMS codes for app sign-ups.",
      "Buy a **T-money** card separately for transit (a SIM doesn't cover that).",
    ],
    twin: "Order a **Klook/Trazy eSIM** before you fly, or buy at an **airport carrier desk** (SK/KT/LG U+) — they register SIMs in English.",
    fallback: "A pocket **WiFi egg** covers a group on one device.",
    dated: "Plan prices and data caps change constantly — don't trust an old quote; compare on arrival.",
  },
  {
    match: /(tax.?refund|vat|refund|tax.?free|duty.?free|tax back|텍스|환급|부가세|면세)/i,
    label: "Tourist tax refund (VAT)",
    emoji: "🧾",
    blocker: "Two refund systems (immediate in-store vs. at the airport) and a customs step trip people up.",
    workaround: [
      "Spend **≥₩15,000** at a **“Tax Free”** store and show your **passport**.",
      "Take the **immediate** refund at the counter for smaller buys, or keep the **slip** for the airport.",
      "At the airport (after check-in, before security): scan the slip/passport at a **customs/refund kiosk**, keep the goods accessible, then collect the refund.",
    ],
    fallback: "Downtown refund counters exist too, but they put a hold on your card until you scan out at the airport.",
    dated: "As of 2026: ≥₩15,000/receipt, stays ≤6 months, ≈5–7% back. Verify at koreataxrefund / VisitKorea.",
  },
  {
    match: /(k-?eta|keta|arrival card|e-?arrival|entry|immigration|visa|입국|입국신고|q-?code)/i,
    label: "Entry documents (e-Arrival Card / K-ETA)",
    emoji: "🛂",
    blocker: "Three things get confused: **K-ETA**, the **e-Arrival Card**, and **Q-code**.",
    workaround: [
      "Paper arrival cards were **abolished (Jan 2026)**. If you hold a valid **K-ETA**, you're **exempt** from the e-Arrival Card.",
      "If you don't need K-ETA, file the **e-Arrival Card** online (up to 72h before arrival) and show the QR at the gate.",
      "**Q-code** is only for arrivals from a designated health watch-zone — most travelers skip it.",
    ],
    fallback: "Unsure? Your airline or the official sites can confirm what your nationality needs.",
    dated:
      "⚠️ Rules change every year — K-ETA is **waived for the exempted visa-waiver nationalities (US, UK, Japan, Australia and others) through Dec 31 2027**. **Always verify** at **k-eta.go.kr** and **e-arrivalcard.go.kr** before you fly.",
  },
  {
    match: /(emergency|ambulance|hospital|sick|doctor|medical|pharmac|119|1339|약국|응급|병원|아파)/i,
    label: "Emergency & medical help",
    emoji: "🆘",
    blocker: "Not knowing which number to call for **English** help, or where to go after pharmacies close.",
    workaround: [
      "**119** — ambulance & fire, medical advice and the nearest open ER (free, 24h; has interpretation). **112** — police.",
      "**1330** — 24h multilingual hotline that does **3-way medical interpretation**.",
      "Pharmacies (**약국**, green sign) close ~20:00–21:00 → after hours use a **24h pharmacy** or a hospital **ER** (foreign cards accepted).",
    ],
    fallback: "Carry your medicines' **generic names**; major hospitals have international clinics with English-speaking staff.",
  },
  {
    match: /(kiosk|self.?order|touchscreen|unmanned|키오스크|무인|주문기)/i,
    label: "Korean-only ordering kiosks",
    emoji: "🖥️",
    blocker: "Touchscreen kiosks (fast food, cafés) are often **Korean-only** or hide the language toggle.",
    workaround: [
      "Look for a **flag / “ENG”** button (usually a **top corner**).",
      "No toggle? Point **Google Translate's camera** at the screen.",
    ],
    fallback: "Order at the **counter** (\"영어 메뉴 있어요?\") — counter registers usually take foreign cards even when the kiosk doesn't.",
  },
  {
    match: /(banking|bank account|open.*account|mobile bank|kakao ?bank|toss bank|\bwise\b|revolut|remittance|wire money|send money|transfer money|송금|계좌|은행)/i,
    label: "Banking & money transfers",
    emoji: "🏦",
    blocker:
      "Opening a Korean bank account or using **KakaoPay / Toss / Naver Pay** needs an **ARC (resident card) + Korean phone** — short-stay tourists generally can't, which also locks domestic transfers and pay apps.",
    workaround: [
      "For spending, use a **foreign card** + cash from **Global ATMs** (choose KRW, decline the DCC conversion).",
      "To move money in or out, use **Wise / Revolut** or your home bank — not a Korean account.",
    ],
    twin: "**Wise** or **Revolut** for FX and transfers; for cash, the **Global ATMs** in convenience stores (24h).",
    fallback: "Staying long-term with an **ARC** (student/work)? Internet banks **Kakao Bank / Toss Bank** onboard foreigners who have one.",
    dated: "Foreign-card and FX-app fees change — compare Wise/Revolut and your bank's overseas-ATM fee before you travel.",
  },
];

export const GENERIC: ServiceGuide = {
  match: /.*/,
  label: "Korean services that assume you're a local",
  emoji: "🧭",
  blocker:
    "Many Korean apps/services gate on a **Korean phone number + identity verification (본인인증)** or **domestic-only payment**, so foreigners hit a wall.",
  workaround: [
    "Look for the **foreigner / global version** of the app (most have one), pay with a **foreign card**, and verify with **email** where possible.",
  ],
  fallback: "When a Korean-only flow blocks you, a human can usually do it — counter staff, hotel concierge, or the 1330 hotline.",
};

/** entryDocs is the one volatile, dangerous-if-stale category — flip the advice
 *  once the 2026 K-ETA waiver expires so we never serve "you don't need K-ETA"
 *  in 2027 (feasibility year-guard). */
function entryDocsExpired(): boolean {
  return todayKST() >= "2028-01-01";
}

function render(g: ServiceGuide, matched: boolean): string {
  const lines = matched
    ? [`🧭 **${g.emoji} ${g.label} — getting past it**`]
    : [
        `🧭 **${g.label}**`,
        "",
        `_(General guidance — name the exact service, e.g. "taxi app", "food delivery", "restaurant booking", "tax refund", for specific steps.)_`,
      ];
  lines.push("", `**⛔ The blocker**`, g.blocker);
  lines.push("", `**✅ What to do**`, ...g.workaround.map((w) => `- ${w}`));
  if (g.twin) lines.push("", `**🔁 Foreigner-friendly app:** ${g.twin}`);
  if (g.fallback) lines.push("", `**🆘 Fallback:** ${g.fallback}`);
  // Year-guard for entry documents.
  if (g.label.startsWith("Entry documents") && entryDocsExpired()) {
    lines.push(
      "",
      "**⚠️ Update:** the K-ETA waiver we know of ran **through Dec 31 2027**. Check at **k-eta.go.kr** whether you need one before you fly.",
    );
  } else if (g.dated) {
    lines.push("", `📅 _${g.dated}_`);
  }
  // 1330 is the universal safety net — thread it through every answer.
  lines.push("", "☎️ _Stuck on anything? Call **1330** — Korea's free 24h tourist hotline (English/JA/ZH) with live interpretation._");
  return lines.join("\n");
}

// Reusable bridging chips → the sibling tool or related service the visitor most
// likely needs next, so a "stuck" answer flows into the next step (N4).
const C = {
  pay: { emoji: "💳", cmdEn: "How do I pay for this in Korea?", descEn: "cards, cash, T-money" },
  route: { emoji: "🚇", cmdEn: "Plan a transit route", descEn: "subway/bus directions" },
  menu: { emoji: "🍜", cmdEn: "Explain a Korean menu item", descEn: "what's in this dish" },
  pharm: { emoji: "💊", cmdEn: "Find a pharmacy near me", descEn: "약국 + after-hours" },
  resv: { emoji: "🍽️", cmdEn: "How do I book a restaurant as a tourist?", descEn: "CatchTable Global, walk-ins" },
  sim: { emoji: "📶", cmdEn: "Which SIM or eSIM should I get?", descEn: "data + the verification trap" },
  taxi: { emoji: "🚕", cmdEn: "How do I get a taxi without a Korean number?", descEn: "Kakao T workaround" },
  kiosk: { emoji: "🖥️", cmdEn: "How do I use a Korean-only kiosk?", descEn: "find the English toggle" },
  shop: { emoji: "🛒", cmdEn: "Why does my card fail on Korean websites?", descEn: "online checkout workaround" },
  refund: { emoji: "🧾", cmdEn: "How does the tourist tax refund work?", descEn: "VAT refund steps" },
  open: { emoji: "🕒", cmdEn: "Is this place open right now?", descEn: "live hours" },
  eat: { emoji: "🔎", cmdEn: "Find foreigner-friendly places to eat", descEn: "restaurants nearby" },
} satisfies Record<string, Choice>;

/** 3 next-step chips tailored to the matched service (never itself). */
function serviceChips(g: ServiceGuide): Choice[] {
  const L = g.label;
  if (L.startsWith("Taxi")) return [C.pay, C.route, C.resv];
  if (L.startsWith("Food")) return [C.resv, C.eat, C.pay];
  if (L.startsWith("Restaurant")) return [C.open, C.eat, C.pay];
  if (L.startsWith("Online")) return [C.pay, C.refund, C.resv];
  if (L.startsWith("Concert")) return [C.shop, C.pay, C.route];
  if (L.startsWith("KakaoTalk")) return [C.pay, C.taxi, C.resv];
  if (L.startsWith("SIM")) return [C.taxi, C.route, C.pay];
  if (L.startsWith("Tourist tax")) return [C.shop, C.pay, C.resv];
  if (L.startsWith("Entry")) return [C.sim, C.taxi, C.pay];
  if (L.startsWith("Emergency")) return [C.pharm, C.route, C.pay]; // find care → get there → pay (P6: drop off-topic kiosk)
  if (L.startsWith("Korean-only")) return [C.menu, C.pay, C.resv];
  if (L.startsWith("Banking")) return [C.pay, C.shop, C.refund];
  return [C.taxi, C.resv, C.kiosk]; // GENERIC
}

export const explainKoreanService: ToolDef = {
  name: "explainKoreanService",
  description:
    "Explains how a foreign visitor gets past Korean services and apps that assume you're a local — taxi apps " +
    "(Kakao T), food delivery, restaurant reservations, online checkout, concert/event ticketing, KakaoTalk/Naver " +
    "sign-up & identity verification, SIM/eSIM, banking & money transfers, the tourist VAT refund, entry documents " +
    "(e-Arrival Card / K-ETA), medical emergencies, and Korean-only kiosks — naming the foreigner-usable workaround " +
    "or alternative app for each. " +
    `No login or personal information needed. Part of ${SERVICE_NAME}.`,
  inputSchema: {
    service: z
      .string()
      .describe(
        "The Korean service/system you're stuck on, e.g. 'taxi app', 'food delivery', 'restaurant reservation', " +
          "'online shopping', 'KakaoTalk sign-up', 'eSIM', 'tax refund', 'K-ETA / arrival card', 'medical emergency', 'kiosk'.",
      ),
    detail: z.string().optional().describe("Optional specifics, e.g. 'Kakao T card error' or 'K-ETA for the US'."),
  },
  annotations: {
    title: "Get Past Korean Apps & Systems",
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: (args) => {
    const service = String(args.service ?? "");
    const detail = args.detail ? String(args.detail) : "";
    const q = `${service} ${detail}`.trim();
    // "How do I get around Jeju?" is a question about a city's transport, not about
    // getting past a Korean app — and it used to fall through to an area guide.
    if (asksHowToGetAround(q)) {
      return ok(gettingAroundCard(q), [
        { emoji: "💳", cmdEn: "How do I pay for transit?", cmdKo: "교통 결제 방법", descEn: "T-money and cards" },
        { emoji: "🚇", cmdEn: "Plan a route for me", cmdKo: "경로 알려줘", descEn: "point to point" },
        { emoji: "🚕", cmdEn: "How do taxis work here?", cmdKo: "택시 이용법", descEn: "apps and fares" },
      ]);
    }
    // Accessibility is checked before etiquette: "is it rude to ask for a ramp"
    // is an access question, and the access card answers it better.
    if (asksAboutAccess(q)) {
      return ok(renderCard(ACCESSIBILITY_CARD), [
        { emoji: "🚇", cmdEn: "Plan a step-free route", cmdKo: "무장애 경로", descEn: "subway with lifts" },
        { emoji: "🏛️", cmdEn: "Which palaces are easiest to visit?", cmdKo: "가기 쉬운 궁궐", descEn: "flat, wheelchairs lent" },
        { emoji: "📞", cmdEn: "How do I get help in English?", cmdKo: "영어 도움 받기", descEn: "1330 and more" },
      ]);
    }
    if (asksAboutEtiquette(q)) {
      return ok(renderCard(ETIQUETTE_CARD), [
        { emoji: "🍽️", cmdEn: "What's on a Korean menu?", cmdKo: "메뉴 해설", descEn: "dishes and allergens" },
        { emoji: "💳", cmdEn: "Do I tip? How do I pay?", cmdKo: "결제·팁", descEn: "payment guide" },
        { emoji: "🗺️", cmdEn: "Where should I go first?", cmdKo: "어디부터 갈까", descEn: "a course for you" },
      ]);
    }
    const matched = SERVICES.find((s) => s.match.test(q));
    const g = matched ?? GENERIC;
    return ok(render(g, Boolean(matched)), serviceChips(g));
  },
};
