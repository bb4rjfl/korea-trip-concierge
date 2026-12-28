/**
 * Two questions about the service itself, answered in our own words.
 *
 * Asked "what makes you better than ChatGPT?", the model introduced itself as
 * another company's product and compared context windows. What this service is
 * built on is not something to leave to whichever model is writing today.
 */

import type { Lang } from "./router.js";

const OTHERS = /chat\s*gpt|챗\s*(?:gpt|지피티)|gemini|제미나이|claude|클로드|copilot|perplexity|google\s*maps?|구글\s*(?:맵|지도)?|naver|네이버|papago|파파고|グーグル|谷歌|百度|other (?:apps?|ai|chatbots?|services?)|다른\s*(?:앱|서비스|AI|챗봇)|他の(?:アプリ|AI|サービス)|其他(?:的)?(?:应用|AI|软件)/i;
const COMPARED = /better|differ|\bvs\b|versus|instead of|compared|than|advantage|why (?:should|use|not)|차이|나아|낫|다른\s*점|뭐가\s*달|왜|비교|장점|違い|違う|より|比べ|なぜ|区别|區別|比.{0,12}(?:好|强)|不同|优势|为什么/i;
const DATA = /tour\s?api|투어\s?api|관광공사|공공\s?데이터|(?:what|which|where).{0,30}\bdata\b|data sources?|(?:어떤|무슨|뭔)\s*데이터|데이터.{0,12}(?:뭐|어디|출처|쓰|사용)|출처|観光公社|(?:どんな|何の|どの).{0,8}データ|データ.{0,10}(?:どこ|何|出典|使)|出典|旅游发展局|(?:什么|哪些|哪里).{0,8}数据|数据.{0,8}(?:来源|哪|什么)/i;

export function asksHowWeDiffer(text: string): boolean {
  return text.length < 120 && OTHERS.test(text) && COMPARED.test(text) && /\b(?:you|this|your)\b|너|넌|당신|이\s*(?:앱|서비스)|여기|あなた|これ|この(?:サービス|アプリ)|你|这个|這個/i.test(text);
}

export function asksAboutOurData(text: string): boolean {
  return text.length < 80 && DATA.test(text);
}

export const HOW_WE_DIFFER: Record<Lang, string> = {
  en: [
    "I do one job: getting a visitor through a day in Korea, with today's data rather than remembered text.",
    "",
    "- **Live, not recalled** — bus and subway arrivals, weather and air quality, and whether a place is open at this hour.",
    "- **Korea's own sources** — Korea Tourism Organization sights, festivals and photos in four languages, Seoul and nationwide transit data.",
    "- **The parts that trip visitors up** — a declined card, apps that want a Korean phone number, which exit to take, what is in a dish.",
    "- **Near you, privately** — your location stays on your phone and is never sent to us.",
    "- **No invented prices or hours** — when the data does not have it, I say so.",
  ].join("\n"),
  ko: [
    "저는 한 가지 일만 합니다. 한국에 온 여행자가 오늘 하루를 막힘없이 보내도록, 기억이 아니라 오늘의 데이터로 답하는 일이에요.",
    "",
    "- **실시간 정보** — 버스·지하철 도착, 날씨와 미세먼지, 지금 문을 열었는지까지 확인해서 답합니다.",
    "- **한국의 공식 데이터** — 한국관광공사의 4개 언어 관광지·축제·사진, 서울과 전국의 대중교통 데이터를 씁니다.",
    "- **외국인이 막히는 지점** — 해외카드 거절, 한국 번호가 필요한 앱, 몇 번 출구인지, 음식에 무엇이 들어가는지.",
    "- **내 위치는 휴대폰 안에서만** — 주변 찾기는 휴대폰이 직접 하고, 위치를 서버로 보내지 않습니다.",
    "- **지어내지 않는 요금과 시간** — 데이터에 없으면 없다고 말합니다.",
  ].join("\n"),
  ja: [
    "私の仕事はひとつです。韓国を旅する方の今日一日を、記憶ではなく今日のデータでお手伝いします。",
    "",
    "- **リアルタイム** — バス・地下鉄の到着、天気と大気、今その場所が開いているかを確認してお答えします。",
    "- **韓国の公式データ** — 韓国観光公社の4言語の観光地・祭り・写真、ソウルと全国の交通データを使います。",
    "- **旅行者がつまずく所** — 海外カードの拒否、韓国の電話番号が必要なアプリ、何番出口か、料理に何が入っているか。",
    "- **位置情報は端末の中だけ** — 周辺検索はスマートフォンが行い、位置をサーバーに送りません。",
    "- **料金や時間を作りません** — データにないことは、ないとお伝えします。",
  ].join("\n"),
  zh: [
    "我只做一件事：用今天的数据，而不是记忆，帮来韩国的旅客顺利过好这一天。",
    "",
    "- **实时信息** — 公交和地铁到站、天气和空气质量、某个地方现在是否营业。",
    "- **韩国官方数据** — 韩国旅游发展局四种语言的景点、庆典和照片，以及首尔和全国的交通数据。",
    "- **旅客容易卡住的地方** — 外国卡被拒、需要韩国手机号的应用、该走几号出口、菜里有什么。",
    "- **位置只留在手机里** — 附近搜索由手机完成，位置不会发送到服务器。",
    "- **不编造价格和时间** — 数据里没有的，我会直说。",
  ].join("\n"),
};

export const OUR_DATA: Record<Lang, string> = {
  en: [
    "Mostly the Korea Tourism Organization's open data, joined with live public feeds:",
    "",
    "- **Korea Tourism Organization (TourAPI)** — sights, restaurants, festivals, opening hours and photos, in Korean, English, Japanese and Chinese.",
    "- **Transport** — Seoul bus and subway arrivals, and nationwide buses from the Ministry of Land, Infrastructure and Transport (TAGO).",
    "- **Weather and air** — Korea Meteorological Administration and AirKorea.",
    "- **City guides** — Visit Seoul and Visit Jeju.",
  ].join("\n"),
  ko: [
    "한국관광공사의 개방 데이터가 중심이고, 여기에 실시간 공공데이터를 연결해 답합니다.",
    "",
    "- **한국관광공사 TourAPI** — 관광지·음식점·축제·운영시간·사진을 한국어·영어·일본어·중국어로 조회합니다.",
    "- **교통** — 서울 버스·지하철 실시간 도착, 국토교통부(TAGO) 전국 버스 정보.",
    "- **날씨와 대기** — 기상청 예보, 에어코리아 미세먼지.",
    "- **지역 관광** — 비짓서울, 비짓제주.",
  ].join("\n"),
  ja: [
    "韓国観光公社のオープンデータを中心に、リアルタイムの公共データをつないでお答えしています。",
    "",
    "- **韓国観光公社 TourAPI** — 観光地・飲食店・祭り・営業時間・写真を韓国語・英語・日本語・中国語で。",
    "- **交通** — ソウルのバス・地下鉄の到着情報、国土交通部（TAGO）の全国バス情報。",
    "- **天気と大気** — 韓国気象庁、エアコリア。",
    "- **地域の観光** — Visit Seoul、Visit Jeju。",
  ].join("\n"),
  zh: [
    "以韩国旅游发展局的开放数据为主，再结合实时公共数据：",
    "",
    "- **韩国旅游发展局 TourAPI** — 景点、餐厅、庆典、营业时间和照片，提供韩、英、日、中四种语言。",
    "- **交通** — 首尔公交和地铁实时到站，以及国土交通部（TAGO）的全国公交信息。",
    "- **天气和空气** — 韩国气象厅、AirKorea。",
    "- **地方旅游** — Visit Seoul、Visit Jeju。",
  ].join("\n"),
};
