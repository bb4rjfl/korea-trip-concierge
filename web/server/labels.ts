/**
 * The fixed English chrome our own cards print — "Map:", "Current Korea time",
 * "Open now" — translated deterministically.
 *
 * The LLM pass skips a body that already reads as mostly Japanese or Chinese,
 * which is exactly what a card built from Japanese tourism data looks like: the
 * content is localized and only our labels are not. Those labels are a closed set
 * we wrote ourselves, so translating them by table is both free and always right,
 * and it leaves the language model to handle the prose it is actually needed for.
 */

import type { Lang } from "./router.js";
import { toTraditionalChar } from "../../src/lib/hanzi.js";

type Target = Exclude<Lang, "en">;

/** Ordered longest-first at build time so "Opening hours" wins over "hours". */
const LABELS: [RegExp, Record<Target, string>][] = (
  [
    ["Current Korea time", { ko: "현재 한국 시각", ja: "現在の韓国時間", zh: "韩国当前时间" }],
    ["live local search", { ko: "실시간 현지 검색", ja: "現地リアルタイム検索", zh: "实时本地搜索" }],
    ["from Korea Tourism data", { ko: "한국관광공사 데이터", ja: "韓国観光公社データ", zh: "韩国观光公社数据" }],
    ["official Seoul Tourism", { ko: "서울시 공식 관광정보", ja: "ソウル市公式観光情報", zh: "首尔市官方旅游信息" }],
    ["Seoul ideas for", { ko: "서울 추천 —", ja: "ソウルのおすすめ —", zh: "首尔推荐 —" }],
    ["Places to go", { ko: "가볼 만한 곳", ja: "行ってみたい場所", zh: "值得去的地方" }],
    ["Seoul ideas", { ko: "서울 추천", ja: "ソウルのおすすめ", zh: "首尔推荐" }],
    ["Places for", { ko: "장소 —", ja: "スポット —", zh: "地点 —" }],
    ["Top spots", { ko: "주요 명소", ja: "主なスポット", zh: "主要景点" }],
    ["What's on", { ko: "지금 열리는 것", ja: "開催中", zh: "近期活动" }],
    ["Worth knowing", { ko: "알아두면 좋은 점", ja: "知っておくと良いこと", zh: "值得注意" }],
    ["Opening hours", { ko: "영업시간", ja: "営業時間", zh: "营业时间" }],
    ["Getting there", { ko: "가는 길", ja: "行き方", zh: "怎么去" }],
    ["Directions", { ko: "길찾기", ja: "ルート案内", zh: "路线" }],
    ["Weather warnings in effect", { ko: "기상특보 발효 중", ja: "気象警報発表中", zh: "气象警报生效中" }],
    ["Air quality", { ko: "대기질", ja: "大気の質", zh: "空气质量" }],
    ["Open now", { ko: "지금 영업 중", ja: "現在営業中", zh: "现在营业中" }],
    ["Closed now", { ko: "지금 영업 종료", ja: "現在休業中", zh: "现在已打烊" }],
    ["right now", { ko: "지금", ja: "今の状況", zh: "此刻" }],
    ["Tomorrow", { ko: "내일", ja: "明日", zh: "明天" }],
    ["Hours", { ko: "영업시간", ja: "営業時間", zh: "营业时间" }],
    ["Map", { ko: "지도", ja: "地図", zh: "地图" }],
    ["Exit", { ko: "출구", ja: "出口", zh: "出口" }],
    ["stops", { ko: "개 역", ja: "駅", zh: "站" }],
    ["no transfers", { ko: "환승 없음", ja: "乗り換えなし", zh: "无需换乘" }],
    ["Station", { ko: "역", ja: "駅", zh: "站" }],
    ["transfer", { ko: "환승", ja: "乗り換え", zh: "换乘" }],
    ["transfers", { ko: "환승", ja: "乗り換え", zh: "换乘" }],
    ["min", { ko: "분", ja: "分", zh: "分钟" }],
    ["Kakao Map", { ko: "카카오맵", ja: "カカオマップ", zh: "Kakao地图" }],
    ["Naver Map", { ko: "네이버 지도", ja: "NAVERマップ", zh: "Naver地图" }],
  ] as [string, Record<Target, string>][]
)
  .sort((a, b) => b[0].length - a[0].length)
  // Markdown italics wrap labels in underscores, and `\b` does not fire between
  // `_` and a letter because `_` is a word character — so `_live local search_`
  // slipped through untranslated. Bound on "not a letter or digit" instead.
  .map(([en, tr]) => {
    const escaped = en.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return [new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "gu"), tr] as [
      RegExp,
      Record<Target, string>,
    ];
  });

/** Whole phrases of ours with a value inside, before the single words. */
const DAY: Record<Target, string[]> = {
  ko: ["일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일"],
  ja: ["日曜", "月曜", "火曜", "水曜", "木曜", "金曜", "土曜"],
  zh: ["周日", "周一", "周二", "周三", "周四", "周五", "周六"],
};
const EN_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const PHRASES: [RegExp, Record<Target, string>][] = [
  [/^🟢 \*\*Open right now\*\* — (\d+) of (\d+), _(.+?)_(?: in (.+))?$/gm, { ko: "🟢 **지금 열려 있어요** — $2곳 중 $1곳, _$3_ $4", ja: "🟢 **今開いています** — $2か所中$1か所、_$3_ $4", zh: "🟢 **现在营业** — $2处中$1处，_$3_ $4" }],
  [/🔴 Closed to visitors — (.+?)\.?$/gm, { ko: "🔴 지금은 관람할 수 없어요 — $1.", ja: "🔴 現在は見学できません — $1。", zh: "🔴 目前不对外开放 — $1。" }],
  [/^🚌 \*\*Bus (\S+) at ([^*\n]+)\*\* — finished for today$/gm, { ko: "🚌 **$2의 $1번 버스** — 오늘 운행 종료", ja: "🚌 **$2の$1番バス** — 本日の運行は終了", zh: "🚌 **$2的$1路公交** — 今日已停运" }],
  [/^🚌 \*\*Bus (\S+) at ([^*\n]+)\*\*$/gm, { ko: "🚌 **$2의 $1번 버스**", ja: "🚌 **$2の$1番バス**", zh: "🚌 **$2的$1路公交**" }],
  [/^_Its stop is about (\d+) m from (.+?)\._$/gm, { ko: "_정류장은 $2에서 약 $1m 떨어져 있어요._", ja: "_停留所は$2から約$1mのところです。_", zh: "_站点距$2约$1米。_" }],
  [/(?<=^- (?:toward|this direction)[^\n]*), then /gm, { ko: ", 그다음 ", ja: "、その次は", zh: ", 再下一班" }],
  [/(?<=^- (?:toward|this direction)[^\n]*)\*\*arriving now\*\*/gm, { ko: "**곧 도착**", ja: "**まもなく到着**", zh: "**即将到站**" }],
  [/(?<=^- (?:toward|this direction)[^\n]*)\*\*(\d+) min\*\*/gm, { ko: "**$1분 뒤**", ja: "**あと$1分**", zh: "**$1分钟后**" }],
  [/(?<=^- (?:toward|this direction)[^\n]*) \((\d+) stops? away\)/gm, { ko: " ($1정거장 전)", ja: "（$1つ前の停留所）", zh: "（还有$1站）" }],
  [/(?<=^- (?:toward|this direction)[^\n]*) — \*\*last bus today\*\*/gm, { ko: " — **오늘 막차**", ja: " — **本日の最終バス**", zh: " — **今日末班车**" }],
  [/(?<=^- (?:toward|this direction)[^\n]*)finished for today\./gm, { ko: "오늘 운행이 끝났어요.", ja: "本日の運行は終了しました。", zh: "今日已停运。" }],
  [/(?<=^- (?:toward|this direction)[^\n]*)the next bus has not left the terminus yet\./gm, { ko: "다음 버스가 아직 기점에서 출발하지 않았어요.", ja: "次のバスはまだ始発停留所を出ていません。", zh: "下一班车还没有从起点站发出。" }],
  [/(?<=^- (?:toward|this direction)[^\n]*)no live arrival is showing\./gm, { ko: "지금 표시되는 도착 정보가 없어요.", ja: "現在、到着情報は表示されていません。", zh: "目前没有实时到站信息。" }],
  [/(?<=^- (?:toward|this direction)[^\n]*) First bus here ([\d:]+), last ([\d:]+)\./gm, { ko: " 이 정류장 첫차 $1, 막차 $2.", ja: " この停留所の始発は$1、終発は$2です。", zh: " 本站首班车$1，末班车$2。" }],
  [/^- toward \*\*(.+?)\*\*: /gm, { ko: "- **$1** 방면: ", ja: "- **$1**方面：", zh: "- 开往**$1**：" }],
  [/^- this direction: /gm, { ko: "- 이 방향: ", ja: "- この方向：", zh: "- 此方向：" }],
  [/^( *)🚏 stop \*\*(.+?)\*\* · stop no\. (\d+)$/gm, { ko: "$1🚏 **$2** 정류장 · 정류장 번호 $3", ja: "$1🚏 停留所 **$2** · 停留所番号 $3", zh: "$1🚏 站点 **$2** · 站牌编号 $3" }],
  [/^_The two directions stop on opposite sides of the road — check the name on the front of the bus\._$/gm, { ko: "_두 방향은 길 건너편에서 따로 서요. 버스 앞면의 행선지를 확인하세요._", ja: "_2つの方向は道路の反対側に停まります。バス前面の行き先を確認してください。_", zh: "_两个方向的站点在马路两侧，请看清车头显示的终点。_" }],
  [/^🚌 \*\*Seoul Bus (\S+)\*\* — (\d+) bus(?:es)? running now$/gm, { ko: "🚌 **서울 $1번 버스** — 지금 $2대 운행 중", ja: "🚌 **ソウル$1番バス** — 現在$2台が運行中", zh: "🚌 **首尔$1路公交** — 现在有$2辆在运行" }],
  [/^Toward \*\*(.+?)\*\* — (\d+) bus(?:es)?, now near:$/gm, { ko: "**$1** 방면 — $2대, 지금 위치:", ja: "**$1**方面 — $2台、現在地：", zh: "开往**$1** — $2辆，目前在：" }],
  [/^  - and (\d+) more places$/gm, { ko: "  - 그 밖에 $1곳", ja: "  - ほか$1か所", zh: "  - 另有$1处" }],
  [/^\*\*Which stop are you waiting at\?\*\* Tell me and I'll say when the next one gets there\.$/gm, { ko: "**어느 정류장에서 기다리세요?** 알려 주시면 다음 버스가 언제 오는지 알려 드려요.", ja: "**どの停留所でお待ちですか？** 教えていただければ、次のバスがいつ来るかお伝えします。", zh: "**您在哪个站等车？** 告诉我，我来查下一班什么时候到。" }],
  [/(?<=☔ \*\*Indoors in )Seoul(?=\*\*)/g, { ko: "서울", ja: "ソウル", zh: "首尔" }],
  [/(?<=☔ \*\*Indoors in )Busan(?=\*\*)/g, { ko: "부산", ja: "釜山", zh: "釜山" }],
  [/(?<=☔ \*\*Indoors in )Jeju(?=\*\*)/g, { ko: "제주", ja: "済州", zh: "济州" }],
  [/(?<=☔ \*\*Indoors in )Incheon(?=\*\*)/g, { ko: "인천", ja: "仁川", zh: "仁川" }],
  [/(?<=☔ \*\*Indoors in )Daegu(?=\*\*)/g, { ko: "대구", ja: "大邱", zh: "大邱" }],
  [/(?<=☔ \*\*Indoors in )Daejeon(?=\*\*)/g, { ko: "대전", ja: "大田", zh: "大田" }],
  [/(?<=☔ \*\*Indoors in )Gwangju(?=\*\*)/g, { ko: "광주", ja: "光州", zh: "光州" }],
  [/(?<=☔ \*\*Indoors in )Gyeongju(?=\*\*)/g, { ko: "경주", ja: "慶州", zh: "庆州" }],
  [/(?<=☔ \*\*Indoors in )Jeonju(?=\*\*)/g, { ko: "전주", ja: "全州", zh: "全州" }],
  [/(?<=☔ \*\*Indoors in )Gangneung(?=\*\*)/g, { ko: "강릉", ja: "江陵", zh: "江陵" }],
  [/(?<=☔ \*\*Indoors in )Suwon(?=\*\*)/g, { ko: "수원", ja: "水原", zh: "水原" }],
  [/_☔ Rain plan — every stop is indoors or under a roof\._/g, { ko: "_☔ 비 오는 날 일정 — 모든 곳이 실내거나 지붕이 있어요._", ja: "_☔ 雨の日プラン — すべて屋内か屋根のある場所です。_", zh: "_☔ 雨天行程 — 每一站都在室内或有顶棚。_" }],
  [/ · _Korean BBQ_/g, { ko: " · _고기구이_", ja: " · _韓国焼肉_", zh: " · _韩式烤肉_" }],
  [/ · _BBQ Joint_/g, { ko: " · _고기구이_", ja: " · _焼肉_", zh: " · _烤肉_" }],
  [/ · _Seafood_/g, { ko: " · _해산물_", ja: " · _海鮮_", zh: " · _海鲜_" }],
  [/ · _Korean_/g, { ko: " · _한식_", ja: " · _韓国料理_", zh: " · _韩餐_" }],
  [/ · _Korean Restaurant_/g, { ko: " · _한식_", ja: " · _韓国料理_", zh: " · _韩餐_" }],
  [/ · _Japanese_/g, { ko: " · _일식_", ja: " · _日本料理_", zh: " · _日料_" }],
  [/ · _Chinese_/g, { ko: " · _중식_", ja: " · _中華_", zh: " · _中餐_" }],
  [/ · _Western_/g, { ko: " · _양식_", ja: " · _洋食_", zh: " · _西餐_" }],
  [/ · _Asian_/g, { ko: " · _아시아 음식_", ja: " · _アジア料理_", zh: " · _亚洲菜_" }],
  [/ · _Café_/g, { ko: " · _카페_", ja: " · _カフェ_", zh: " · _咖啡馆_" }],
  [/ · _Korean street food_/g, { ko: " · _분식_", ja: " · _粉食（屋台料理）_", zh: " · _韩式小吃_" }],
  [/ · _Chicken_/g, { ko: " · _치킨_", ja: " · _チキン_", zh: " · _炸鸡_" }],
  [/ · _Burger_/g, { ko: " · _버거_", ja: " · _バーガー_", zh: " · _汉堡_" }],
  [/ · _Buffet_/g, { ko: " · _뷔페_", ja: " · _ビュッフェ_", zh: " · _自助餐_" }],
  [/ · _Bar \/ pub_/g, { ko: " · _술집_", ja: " · _居酒屋・バー_", zh: " · _酒馆_" }],
  [/ · _Restaurant_/g, { ko: " · _음식점_", ja: " · _レストラン_", zh: " · _餐厅_" }],
  [/ · _Bossam\/Jokbal Restaurant_/g, { ko: " · _보쌈·족발_", ja: " · _ポッサム・チョッパル_", zh: " · _菜包肉·猪蹄_" }],
  [/⭐ \*\*Must-see sights\*\*/g, { ko: "⭐ **꼭 가볼 명소**", ja: "⭐ **必見スポット**", zh: "⭐ **必看景点**" }],
  [/🎉 \*\*On around Korea (?:right now|지금|今|现在)\*\* — _[^_\n]+_/g, { ko: "🎉 **지금 한국에서 열리는 축제** — _한국관광공사 데이터_", ja: "🎉 **今、韓国で開催中のお祭り** — _韓国観光公社データ_", zh: "🎉 **韩国正在举办的节庆** — _韩国观光公社数据_" }],
  [/☔ \*\*Indoors in ([^*\n]+)\*\* — it's ([\d:]+), \*\*(\d+) worth going to now\*\*/g, { ko: "☔ **$1 실내 명소** — 지금 $2, **지금 가기 좋은 곳 $3곳**", ja: "☔ **$1の屋内スポット** — 現在$2、**今行けるところ$3か所**", zh: "☔ **$1室内好去处** — 现在$2，**现在适合去的有$3处**" }],
  [/☔ \*\*Indoors in ([^*\n]+)\*\* — it's ([\d:]+), and the ones below are shut for now/g, { ko: "☔ **$1 실내 명소** — 지금 $2, 아래는 지금 닫혀 있어요", ja: "☔ **$1の屋内スポット** — 現在$2、以下は今閉まっています", zh: "☔ **$1室内好去处** — 现在$2，以下目前都已关门" }],
  [/_\(([\d.]+) km from ([^)\n]+)\)_/g, { ko: "_($2에서 $1km)_", ja: "_($2から$1km)_", zh: "_(距$2 $1公里)_" }],
  [/, closed ([^_\n]+)_/g, { ko: ", $1 휴무_", ja: "、$1休み_", zh: "，$1休息_" }],
  [/🌤️ \*\*([^*\n]+) — weather & air\*\*/g, { ko: "🌤️ **$1 — 날씨·공기**", ja: "🌤️ **$1 — 天気と空気**", zh: "🌤️ **$1 — 天气与空气**" }],
  [/🚨 \*\*Weather warnings in effect:\*\*/g, { ko: "🚨 **발효 중인 기상특보:**", ja: "🚨 **発表中の気象警報・注意報:**", zh: "🚨 **生效中的气象预警：**" }],
  [/_\(for this area — confirm locally\)_/g, { ko: "_(이 지역 기준)_", ja: "_(この地域)_", zh: "_(本地区)_" }],
  [/Typhoon warning/g, { ko: "태풍 경보", ja: "台風警報", zh: "台风警报" }],
  [/Typhoon advisory/g, { ko: "태풍 주의보", ja: "台風注意報", zh: "台风注意报" }],
  [/Heavy rain warning/g, { ko: "호우 경보", ja: "大雨警報", zh: "暴雨警报" }],
  [/Heavy rain advisory/g, { ko: "호우 주의보", ja: "大雨注意報", zh: "暴雨注意报" }],
  [/Heavy snow warning/g, { ko: "대설 경보", ja: "大雪警報", zh: "大雪警报" }],
  [/Heavy snow advisory/g, { ko: "대설 주의보", ja: "大雪注意報", zh: "大雪注意报" }],
  [/Cold wave warning/g, { ko: "한파 경보", ja: "寒波警報", zh: "寒潮警报" }],
  [/Cold wave advisory/g, { ko: "한파 주의보", ja: "寒波注意報", zh: "寒潮注意报" }],
  [/Heat wave warning/g, { ko: "폭염 경보", ja: "猛暑警報", zh: "高温警报" }],
  [/Heat wave advisory/g, { ko: "폭염 주의보", ja: "猛暑注意報", zh: "高温注意报" }],
  [/Strong wind warning/g, { ko: "강풍 경보", ja: "強風警報", zh: "强风警报" }],
  [/Strong wind advisory/g, { ko: "강풍 주의보", ja: "強風注意報", zh: "强风注意报" }],
  [/High seas warning/g, { ko: "풍랑 경보", ja: "波浪警報", zh: "大浪警报" }],
  [/High seas advisory/g, { ko: "풍랑 주의보", ja: "波浪注意報", zh: "大浪注意报" }],
  [/Dry\/fire risk warning/g, { ko: "건조 경보", ja: "乾燥警報", zh: "干燥警报" }],
  [/Dry\/fire risk advisory/g, { ko: "건조 주의보", ja: "乾燥注意報", zh: "干燥注意报" }],
  [/Yellow dust warning/g, { ko: "황사 경보", ja: "黄砂警報", zh: "沙尘警报" }],
  [/Yellow dust advisory/g, { ko: "황사 주의보", ja: "黄砂注意報", zh: "沙尘注意报" }],
  [/Storm surge warning/g, { ko: "폭풍해일 경보", ja: "高潮警報", zh: "风暴潮警报" }],
  [/Storm surge advisory/g, { ko: "폭풍해일 주의보", ja: "高潮注意報", zh: "风暴潮注意报" }],
  [/Dense fog warning/g, { ko: "안개 경보", ja: "濃霧警報", zh: "大雾警报" }],
  [/Dense fog advisory/g, { ko: "안개 주의보", ja: "濃霧注意報", zh: "大雾注意报" }],
  [/🚌 \*\*Seoul Bus ([^*\n]+)\*\* — (\d+) bus(?:es)? running now/g, { ko: "🚌 **서울 $1번 버스** — 지금 $2대 운행 중", ja: "🚌 **ソウル $1番バス** — 現在$2台運行中", zh: "🚌 **首尔$1路公交** — 目前有$2辆在运行" }],
  [/^Toward \*\*(.+?)\*\* — (\d+) bus(?:es)?, now near:/gm, { ko: "**$1** 방면 — $2대, 지금 이 근처예요:", ja: "**$1**方面 — $2台、現在地の近く:", zh: "开往**$1** — $2辆，现在在：" }],
  [/_That fare is the all-stop AREX train\. The non-stop Express \((.+?) → T1, 43 .+?\) is ₩13,000 booked ahead and needs a seat reservation\._/g, { ko: "_이 요금은 공항철도 일반열차 기준이에요. 직통열차($1 → T1, 43분)는 약 ₩13,000이고 좌석을 예매해야 해요._", ja: "_この運賃は空港鉄道の一般列車です。直通列車（$1 → T1、43分）は約₩13,000で、座席予約が必要です。_", zh: "_此票价为机场铁路普通列车。直达列车（$1 → T1，43分钟）约₩13,000，需预订座位。_" }],
  [/_\(General guidance — name the exact service, e\.g\. .+?for specific steps\.\)_/g, { ko: "_(일반 안내예요 — 택시 앱, 배달, 식당 예약, 세금 환급처럼 서비스를 말해 주시면 자세히 알려드려요.)_", ja: "_（一般的な案内です — タクシーアプリ、出前、レストラン予約、免税など、サービス名を教えていただければ具体的にご案内します。）_", zh: "_（一般说明 — 告诉我具体服务，如打车、外卖、餐厅预订、退税，我会给出具体步骤。）_" }],
  [/\*\*⛔ The blocker\*\*/g, { ko: "**⛔ 막히는 이유**", ja: "**⛔ つまずく理由**", zh: "**⛔ 卡在哪里**" }],
  [/\*\*✅ What to do\*\*/g, { ko: "**✅ 이렇게 하세요**", ja: "**✅ こうしてください**", zh: "**✅ 这样做**" }],
  [/\*\*🆘 Fallback:\*\*/g, { ko: "**🆘 그래도 안 되면:**", ja: "**🆘 それでもだめなら:**", zh: "**🆘 还是不行的话：**" }],
  [/\*\*🔁 Foreigner-friendly app:\*\*/g, { ko: "**🔁 외국인이 쓰기 쉬운 앱:**", ja: "**🔁 外国人向けアプリ:**", zh: "**🔁 适合外国人的应用：**" }],
  [/☎️ _Stuck on anything\? Call \*\*1330\*\* — .+?_/g, { ko: "☎️ _막히면 **1330** — 24시간 무료 관광통역 안내전화예요._", ja: "☎️ _困ったら**1330**へ — 24時間無料の観光案内電話（日本語対応）です。_", zh: "☎️ _遇到困难请拨**1330** — 24小时免费旅游热线（有中文）。_" }],
  [/& BIFF eats/g, { ko: "& BIFF 먹거리", ja: "＆BIFFの屋台グルメ", zh: "和BIFF小吃" }],
  [/_More from VisitJeju:_/g, { ko: "_제주관광공사 추천:_", ja: "_済州観光公社のおすすめ:_", zh: "_济州观光公社推荐：_" }],
  [/The bus data didn't answer just now/g, { ko: "지금 버스 데이터가 응답하지 않아요", ja: "バスのデータが今応答していません", zh: "公交数据暂时没有响应" }],
  [/The national bus feed isn't responding, so I can't tell you which bus runs \*\*([^*\n]+)\*\*\. Try again in a minute\./g, { ko: "국토교통부 버스 데이터가 잠시 응답하지 않아 **$1** 버스를 확인하지 못했어요. 1분 뒤에 다시 물어봐 주세요.", ja: "国のバスデータが応答せず、**$1**のバスを確認できませんでした。1分後にもう一度お試しください。", zh: "全国公交数据暂时没有响应，无法确认**$1**的公交。请一分钟后再试。" }],
  [/The map apps work meanwhile:/g, { ko: "그동안은 지도 앱에서 볼 수 있어요:", ja: "その間は地図アプリで確認できます：", zh: "在此期间可以用地图应用查询：" }],
  [/🚫 Closed: /g, { ko: "🚫 휴무: ", ja: "🚫 休み: ", zh: "🚫 休息日: " }],
  [/🌤️ Now in ([^:\n]+): /g, { ko: "🌤️ $1 지금: ", ja: "🌤️ $1の現在の天気: ", zh: "🌤️ $1当前天气：" }],
  [/(?<=°C[^\n]* · )rain (\d+)%/g, { ko: "비 올 확률 $1%", ja: "降水確率$1%", zh: "降水概率$1%" }],
  [/ · air (?:Good)\b/g, { ko: " · 공기 좋음", ja: " · 空気 良い", zh: " · 空气良" }],
  [/ · air (?:Moderate)\b/g, { ko: " · 공기 보통", ja: " · 空気 普通", zh: " · 空气一般" }],
  [/ · air (?:Unhealthy|Bad)\b/g, { ko: " · 공기 나쁨", ja: " · 空気 悪い", zh: " · 空气差" }],
  [/ · air (?:Very (?:unhealthy|bad))\b/gi, { ko: " · 공기 매우 나쁨", ja: " · 空気 非常に悪い", zh: " · 空气很差" }],
  [/ Plaza (?=\([가-힣])/g, { ko: "$&", ja: "広場 ", zh: "广场 " }],
  [/ Bus Depot (?=\([가-힣])/g, { ko: "$&", ja: " バス車庫 ", zh: " 公交车库 " }],
  [/\*\*💡 Tip:\*\*/g, { ko: "**💡 팁:**", ja: "**💡 ヒント:**", zh: "**💡 提示：**" }],
  [/_Your card: \*\*([^*\n]+)\*\* — foreign-issued cards follow the same rules above; acceptance depends on the merchant terminal, not the brand\._/g, { ko: "_내 카드: **$1** — 해외 발급 카드는 모두 위와 같아요. 되는지는 브랜드가 아니라 가게 단말기에 달려 있어요._", ja: "_お持ちのカード: **$1** — 海外発行カードはどれも上と同じです。使えるかどうかはブランドではなく店の端末によります。_", zh: "_您的卡：**$1** — 境外发行的卡都适用以上说明，能否使用取决于商家的刷卡机，而不是卡的品牌。_" }],
  [/🎉 \*\*On around ([^*\n]+?) (\d\d\/\d\d–\d\d\/\d\d)\*\* — _festivals from Korea Tourism data_/g, { ko: "🎉 **$1 축제 ($2)** — _한국관광공사 데이터_", ja: "🎉 **$1のお祭り（$2）** — _韓国観光公社データ_", zh: "🎉 **$1的节庆（$2）** — _韩国观光公社数据_" }],
  [/The tourism board lists no festival in ([^*\n]+?) for these dates\./g, { ko: "이 기간에 $1에서 열리는 축제는 관광공사 데이터에 없습니다.", ja: "この期間に$1で開催されるお祭りは観光公社のデータにありません。", zh: "观光公社数据中没有这段时间在$1举办的节庆。" }],
  [/🎉 \*\*No festival dates have been posted for then yet\.\*\* Organisers usually post them a month or two ahead\./g, { ko: "🎉 **그때 열릴 축제 일정은 아직 발표되지 않았어요.** 보통 한두 달 전에 올라옵니다.", ja: "🎉 **その時期のお祭りの日程はまだ発表されていません。** 通常は1〜2か月前に公開されます。", zh: "🎉 **那段时间的节庆日期尚未公布。** 主办方通常会提前一两个月发布。" }],
  [/\*\*What ran in the same month last year:\*\*/g, { ko: "**작년 같은 달에 열린 축제:**", ja: "**昨年の同じ月に開催されたお祭り:**", zh: "**去年同月举办的节庆：**" }],
  [/\*\*Nearest elsewhere:\*\*/g, { ko: "**가장 가까운 다른 지역:**", ja: "**ほかの地域で近いもの:**", zh: "**其他地区中较近的：**" }],
  [/🎉 \*\*On around ([^*\n]+?) right now\*\* — _festivals from Korea Tourism data_/g, { ko: "🎉 **지금 $1에서 열리는 축제** — _한국관광공사 데이터_", ja: "🎉 **今、$1で開催中のお祭り** — _韓国観光公社データ_", zh: "🎉 **$1正在举办的节庆** — _韩国观光公社数据_" }],
  [/_Dates come from the organisers via the tourism board; check the venue page before a long trip\._/g, { ko: "_날짜는 주최 측이 관광공사에 알린 것이에요. 멀리 가신다면 출발 전에 행사 안내를 확인하세요._", ja: "_日程は主催者が観光公社に知らせたものです。遠出の前に公式ページをご確認ください。_", zh: "_日期由主办方提供给旅游局；远途前往之前请先查看活动官网。_" }],
  [/🚪 \*\*Exit ([^*\n]+)\*\* at ([^\n—]+?) — /g, { ko: "🚪 **$2 $1번 출구** — ", ja: "🚪 **$2 $1番出口** — ", zh: "🚪 **$2 $1号出口** — " }],
  [/(?<=^_Themes: [^\n]*)(?<![a-z])family(?![a-z])(?=[^\n]*_$)/gm, { ko: "가족", ja: "家族", zh: "家庭" }],
  [/(?<=^_Themes: [^\n]*)(?<![a-z])history(?![a-z])(?=[^\n]*_$)/gm, { ko: "역사", ja: "歴史", zh: "历史" }],
  [/(?<=^_Themes: [^\n]*)(?<![a-z])nature(?![a-z])(?=[^\n]*_$)/gm, { ko: "자연", ja: "自然", zh: "自然" }],
  [/(?<=^_Themes: [^\n]*)(?<![a-z])hanbok(?![a-z])(?=[^\n]*_$)/gm, { ko: "한복", ja: "韓服", zh: "韩服" }],
  [/(?<=^_Themes: [^\n]*)(?<![a-z])view(?![a-z])(?=[^\n]*_$)/gm, { ko: "전망", ja: "眺望", zh: "景观" }],
  [/(?<=^_Themes: [^\n]*)(?<![a-z])photo(?![a-z])(?=[^\n]*_$)/gm, { ko: "사진", ja: "写真", zh: "拍照" }],
  [/(?<=^_Themes: [^\n]*)(?<![a-z])food(?![a-z])(?=[^\n]*_$)/gm, { ko: "먹거리", ja: "グルメ", zh: "美食" }],
  [/(?<=^_Themes: [^\n]*)(?<![a-z])market(?![a-z])(?=[^\n]*_$)/gm, { ko: "시장", ja: "市場", zh: "市场" }],
  [/(?<=^_Themes: [^\n]*)(?<![a-z])shopping(?![a-z])(?=[^\n]*_$)/gm, { ko: "쇼핑", ja: "ショッピング", zh: "购物" }],
  [/(?<=^_Themes: [^\n]*)(?<![a-z])cafe(?![a-z])(?=[^\n]*_$)/gm, { ko: "카페", ja: "カフェ", zh: "咖啡" }],
  [/(?<=^_Themes: [^\n]*)(?<![a-z])nightlife(?![a-z])(?=[^\n]*_$)/gm, { ko: "밤 문화", ja: "ナイトライフ", zh: "夜生活" }],
  [/(?<=^_Themes: [^\n]*)(?<![a-z])experience(?![a-z])(?=[^\n]*_$)/gm, { ko: "체험", ja: "体験", zh: "体验" }],
  [/(?<=^_Themes: [^\n]*)(?<![a-z])beauty(?![a-z])(?=[^\n]*_$)/gm, { ko: "뷰티", ja: "美容", zh: "美容" }],
  [/(?<=^_Themes: [^\n]*)(?<![a-z])kpop(?![a-z])(?=[^\n]*_$)/gm, { ko: "K-pop", ja: "K-POP", zh: "K-pop" }],
  [/^_Themes: /gm, { ko: "_테마: ", ja: "_テーマ：", zh: "_主题：" }],
  [/(?<=course — for a [^\n]*)K-beauty \& photo(?=[^\n]*\*\*$)/gm, { ko: "뷰티·사진", ja: "美容・写真", zh: "美容·拍照" }],
  [/(?<=course — for a [^\n]*)Family(?=[^\n]*\*\*$)/gm, { ko: "가족", ja: "家族", zh: "家庭" }],
  [/(?<=course — for a [^\n]*)Couple(?=[^\n]*\*\*$)/gm, { ko: "커플", ja: "カップル", zh: "情侣" }],
  [/(?<=course — for a [^\n]*)K-pop fan(?=[^\n]*\*\*$)/gm, { ko: "K-pop 팬", ja: "K-POPファン", zh: "K-pop粉丝" }],
  [/(?<=course — for a [^\n]*)Foodie(?=[^\n]*\*\*$)/gm, { ko: "미식가", ja: "グルメ", zh: "美食爱好者" }],
  [/(?<=course — for a [^\n]*)Culture \& history(?=[^\n]*\*\*$)/gm, { ko: "문화·역사", ja: "文化・歴史", zh: "文化·历史" }],
  [/(?<=course — for a [^\n]*)Nightlife(?=[^\n]*\*\*$)/gm, { ko: "밤 문화", ja: "ナイトライフ", zh: "夜生活" }],
  [/(?<=course — for a [^\n]*)Nature \& healing(?=[^\n]*\*\*$)/gm, { ko: "자연·힐링", ja: "自然・癒し", zh: "自然·疗愈" }],
  [/(?<=course — for a [^\n]*)Solo traveler(?=[^\n]*\*\*$)/gm, { ko: "혼자 여행", ja: "一人旅", zh: "独自旅行" }],
  [/(?<=course — for a [^\n]*)Budget(?=[^\n]*\*\*$)/gm, { ko: "알뜰 여행", ja: "節約旅", zh: "省钱" }],
  [/(?<=course — for a [^\n]*)first-timer(?=[^\n]*\*\*$)/gm, { ko: "첫 방문", ja: "初めての方", zh: "初次到访" }],
  [/\*\*(\d)-day Seoul course — for a ([^\n]*)\*\*$/gm, { ko: "**서울 $1일 코스 — $2**", ja: "**ソウル$1日コース — $2**", zh: "**首尔$1日行程 — $2**" }],
  [/\*\*(\d)-day Busan course — for a ([^\n]*)\*\*$/gm, { ko: "**부산 $1일 코스 — $2**", ja: "**釜山$1日コース — $2**", zh: "**釜山$1日行程 — $2**" }],
  [/\*\*(\d)-day Jeju course — for a ([^\n]*)\*\*$/gm, { ko: "**제주 $1일 코스 — $2**", ja: "**済州$1日コース — $2**", zh: "**济州$1日行程 — $2**" }],
  [/\*\*(\d)-day Gyeongju course — for a ([^\n]*)\*\*$/gm, { ko: "**경주 $1일 코스 — $2**", ja: "**慶州$1日コース — $2**", zh: "**庆州$1日行程 — $2**" }],
  [/\*\*(?:Half-day) Seoul course — for a ([^\n]*)\*\*$/gm, { ko: "**서울 반나절 코스 — $1**", ja: "**ソウル半日コース — $1**", zh: "**首尔半日行程 — $1**" }],
  [/\*\*(?:Half-day) Busan course — for a ([^\n]*)\*\*$/gm, { ko: "**부산 반나절 코스 — $1**", ja: "**釜山半日コース — $1**", zh: "**釜山半日行程 — $1**" }],
  [/\*\*(?:Half-day) Jeju course — for a ([^\n]*)\*\*$/gm, { ko: "**제주 반나절 코스 — $1**", ja: "**済州半日コース — $1**", zh: "**济州半日行程 — $1**" }],
  [/\*\*(?:Half-day) Gyeongju course — for a ([^\n]*)\*\*$/gm, { ko: "**경주 반나절 코스 — $1**", ja: "**慶州半日コース — $1**", zh: "**庆州半日行程 — $1**" }],
  [/\*\*(?:Evening) Seoul course — for a ([^\n]*)\*\*$/gm, { ko: "**서울 저녁 코스 — $1**", ja: "**ソウルの夜コース — $1**", zh: "**首尔夜晚行程 — $1**" }],
  [/\*\*(?:Evening) Busan course — for a ([^\n]*)\*\*$/gm, { ko: "**부산 저녁 코스 — $1**", ja: "**釜山の夜コース — $1**", zh: "**釜山夜晚行程 — $1**" }],
  [/\*\*(?:Evening) Jeju course — for a ([^\n]*)\*\*$/gm, { ko: "**제주 저녁 코스 — $1**", ja: "**済州の夜コース — $1**", zh: "**济州夜晚行程 — $1**" }],
  [/\*\*(?:Evening) Gyeongju course — for a ([^\n]*)\*\*$/gm, { ko: "**경주 저녁 코스 — $1**", ja: "**慶州の夜コース — $1**", zh: "**庆州夜晚行程 — $1**" }],
  [/^\*\*1-day\*\*$/gm, { ko: "**하루**", ja: "**1日**", zh: "**一天**" }],
  [/^\*\*Day (\d)\*\*$/gm, { ko: "**$1일차**", ja: "**$1日目**", zh: "**第$1天**" }],
  [/_\((?:Anywhere|anywhere)\)_/g, { ko: "_(어디서나)_", ja: "_(どこでも)_", zh: "_(任意地点)_" }],
  [/🚇 \*\*Getting between them:\*\*/g, { ko: "🚇 **이동:**", ja: "🚇 **移動:**", zh: "🚇 **交通：**" }],
  [/(?<!🚶) (\d+) ?min walk(?=[ ·\n]|$)/gm, { ko: " 걸어서 $1분", ja: " 徒歩$1分", zh: " 步行$1分钟" }],
  [/ ([\d.]+)km, about (\d+)min/g, { ko: " $1km, 약 $2분", ja: " $1km、約$2分", zh: " $1km，约$2分钟" }],
  [/ (\d+)min(?= ·|$)/gm, { ko: " $1분", ja: " $1分", zh: " $1分钟" }],
  [/_About (\d+) min of walking between stops — no transit fare needed for this day\._/g, { ko: "_장소 사이 걷는 시간은 모두 약 $1분이고 교통비는 들지 않아요._", ja: "_移動は徒歩で合計約$1分、交通費はかかりません。_", zh: "_各站之间步行共约$1分钟，当天无需交通费。_" }],
  [/_About (\d+) min and (₩[\d,]+) of transit across the day, before entry fees\._/g, { ko: "_하루 이동은 약 $1분, 교통비 $2이에요(입장료 별도)._", ja: "_一日の移動は約$1分、交通費$2です（入場料別）。_", zh: "_全天交通约$1分钟、$2（门票另计）。_" }],
  [/_🧭 The day spans about \*\*([\d.]+ km)\*\* — one short subway hop end to end\._/g, { ko: "_🧭 하루 동선은 약 **$1** — 끝에서 끝까지 지하철로 잠깐이에요._", ja: "_🧭 一日の範囲は約**$1** — 端から端まで地下鉄ですぐです。_", zh: "_🧭 全天范围约**$1** — 坐地铁很快就到。_" }],
  [/☔ \*\*Indoors in Seoul\*\* — it's ([\d:]+), \*\*(\d+) worth going to now\*\*/g, { ko: "☔ **서울 실내 명소** — 지금 $1, **지금 가기 좋은 곳 $2곳**", ja: "☔ **ソウルの屋内スポット** — 現在$1、**今行けるところ$2か所**", zh: "☔ **首尔室内好去处** — 现在$1，**现在适合去的有$2处**" }],
  [/☔ \*\*Indoors in Seoul\*\* — it's ([\d:]+), and the ones below are shut for now/g, { ko: "☔ **서울 실내 명소** — 지금 $1, 아래는 지금 닫혀 있어요", ja: "☔ **ソウルの屋内スポット** — 現在$1、以下は今閉まっています", zh: "☔ **首尔室内好去处** — 现在$1，以下目前都已关门" }],
  [/☔ \*\*Indoors in ([^*\n]+)\*\* — it's ([\d:]+), (?:\*\*(\d+) worth going to now\*\*)?/g, { ko: "☔ **$1 실내 명소** — 지금 $2 · ", ja: "☔ **$1の屋内スポット** — 現在$2 · ", zh: "☔ **$1室内好去处** — 现在$2 · " }],
  [/🕒 \*\*(\d+) of (\d+) you can go to right now\*\* — it's ([\d:]+) in Korea/g, { ko: "🕒 **$2곳 중 $1곳이 지금 갈 수 있어요** — 한국 시각 $3", ja: "🕒 **$2か所のうち$1か所に今行けます** — 韓国時間$3", zh: "🕒 **$2处中有$1处现在可以去** — 韩国时间$3" }],
  [/🕒 \*\*None of these are open right now\*\* — it's ([\d:]+) in Korea/g, { ko: "🕒 **지금 연 곳이 없어요** — 한국 시각 $1", ja: "🕒 **今開いているところはありません** — 韓国時間$1", zh: "🕒 **现在都没有开门** — 韩国时间$1" }],
  [/_Seoul right now: ([^\n]*?) \(Korea Meteorological Administration\)_/g, { ko: "_서울 지금: $1 (기상청)_", ja: "_ソウルの現在の天気: $1（韓国気象庁）_", zh: "_首尔当前天气：$1（韩国气象厅）_" }],
  [/(?<=°C · )Clear\b/g, { ko: "맑음", ja: "晴れ", zh: "晴" }],
  [/(?<=°C · )Partly cloudy\b/g, { ko: "구름 많음", ja: "雲が多い", zh: "多云" }],
  [/(?<=°C · )Cloudy\b/g, { ko: "흐림", ja: "曇り", zh: "阴" }],
  [/rain chance (\d+)%/g, { ko: "비 올 확률 $1%", ja: "降水確率$1%", zh: "降水概率$1%" }],
  [/\*\*AREX \(Airport Railroad\)\*\*/g, { ko: "**공항철도**", ja: "**空港鉄道(AREX)**", zh: "**机场铁路(AREX)**" }],
  [/\*\*Sinbundang Line\*\*/g, { ko: "**신분당선**", ja: "**新盆唐線**", zh: "**新盆唐线**" }],
  [/\*\*Suin-Bundang Line\*\*/g, { ko: "**수인분당선**", ja: "**水仁・盆唐線**", zh: "**水仁盆唐线**" }],
  [/\*\*Gyeongui-Jungang Line\*\*/g, { ko: "**경의중앙선**", ja: "**京義・中央線**", zh: "**京义中央线**" }],
  [/\*\*Gyeongchun Line\*\*/g, { ko: "**경춘선**", ja: "**京春線**", zh: "**京春线**" }],
  [/\*\*Gyeonggang Line\*\*/g, { ko: "**경강선**", ja: "**京江線**", zh: "**京江线**" }],
  [/\*\*Seohae Line\*\*/g, { ko: "**서해선**", ja: "**西海線**", zh: "**西海线**" }],
  [/\*\*Ui-Sinseol Line\*\*/g, { ko: "**우이신설선**", ja: "**牛耳新設線**", zh: "**牛耳新设线**" }],
  [/\*\*Sillim Line\*\*/g, { ko: "**신림선**", ja: "**新林線**", zh: "**新林线**" }],
  [/\*\*Gimpo Goldline\*\*/g, { ko: "**김포골드라인**", ja: "**金浦ゴールドライン**", zh: "**金浦黄金线**" }],
  [/\*\*Donghae Line\*\*/g, { ko: "**동해선**", ja: "**東海線**", zh: "**东海线**" }],
  [/\*\*Line (\d)\*\*/g, { ko: "**$1호선**", ja: "**$1号線**", zh: "**$1号线**" }],
  [/\*\*(?:Busan|Daegu|Gwangju|Daejeon|Incheon) Line (\d)\*\*/g, { ko: "**$1호선**", ja: "**$1号線**", zh: "**$1号线**" }],
  [/ — by subway$/gm, { ko: " — 지하철", ja: " — 地下鉄", zh: " — 地铁" }],
  [/ — by bus, no transfer$/gm, { ko: " — 버스, 환승 없음", ja: " — バス、乗り換えなし", zh: " — 公交直达" }],
  [/ — one bus, no transfer$/gm, { ko: " — 버스 한 번, 환승 없음", ja: " — バス1本、乗り換えなし", zh: " — 一趟公交直达" }],
  [/ — subway, then one bus$/gm, { ko: " — 지하철 타고 버스 한 번", ja: " — 地下鉄のあとバス1本", zh: " — 先地铁再公交" }],
  [/ — two buses, one change$/gm, { ko: " — 버스 두 번, 환승 한 번", ja: " — バス2本、乗り換え1回", zh: " — 两趟公交，换乘一次" }],
  [/ — it's a walk$/gm, { ko: " — 걸어가면 돼요", ja: " — 歩いて行けます", zh: " — 走路就到" }],
  [/about \*\*(\d+) min\*\* on foot \((\d+) m\)/g, { ko: "걸어서 약 **$1분** ($2 m)", ja: "徒歩約**$1分**（$2 m）", zh: "步行约**$1分钟**（$2米）" }],
  [/about \*\*(\d+) min\*\*( door to door| on the bus)?/g, { ko: "약 **$1분**", ja: "約**$1分**", zh: "约**$1分钟**" }],
  [/(\d+) transfers?(?= ·)/g, { ko: "환승 $1번", ja: "乗り換え$1回", zh: "换乘$1次" }],
  [/_\((\d+) stops?\)_/g, { ko: "_($1개 역)_", ja: "_($1駅)_", zh: "_($1站)_" }],
  [/(?<=· )(\d+) stops(?= ·|$)/gm, { ko: "$1개 정거장", ja: "$1駅", zh: "$1站" }],
  [/💳 around (\*\*₩[\d,]+\*\*)/g, { ko: "💳 약 $1", ja: "💳 約$1", zh: "💳 约$1" }],
  [/\*\*The subway isn't running right now\*\* \(roughly 05:30–24:00\)\. Until first train, take a night bus \(N-routes\) or a taxi — Kakao T works with a foreign card\./g, { ko: "**지금은 지하철이 다니지 않아요** (약 05:30–24:00 운행). 첫차까지는 심야버스(N으로 시작하는 번호)나 택시를 이용하세요. 카카오 T는 해외 카드로도 결제돼요.", ja: "**今は地下鉄が動いていません**（運行は約05:30〜24:00）。始発までは深夜バス（Nで始まる番号）かタクシーを使ってください。Kakao Tは海外カードでも払えます。", zh: "**现在地铁已停运**（运行时间约05:30–24:00）。首班车之前请坐夜班公交（N开头）或出租车，Kakao T可用外国卡付款。" }],
  [/🚶 Walk about \*\*(\d+) min on foot\*\* \(([\d.]+ k?m)\) to (.+)$/gm, { ko: "🚶 $3까지 걸어서 약 **$1분** ($2)", ja: "🚶 $3まで徒歩約**$1分**（$2）", zh: "🚶 步行约**$1分钟**（$2）到$3" }],
  [/🚶 From (.+?), about \*\*(\d+) min on foot\*\* \(([\d.]+ k?m)\) to (.+)$/gm, { ko: "🚶 $1에서 $4까지 걸어서 약 **$2분** ($3)", ja: "🚶 $1から$4まで徒歩約**$2分**（$3）", zh: "🚶 从$1步行约**$2分钟**（$3）到$4" }],
  [/\*\*Or one bus, no transfer —\*\* (\*\*.+?\*\*) from (.+?) to (.+?) _\((\d+) stops, about (\d+) min door to door\)_/g, { ko: "**환승 없이 버스로도 가요 —** $1번, $2 승차 → $3 하차 _($4개 정류장, 약 $5분)_", ja: "**バス1本でも行けます —** $1番、$2 → $3 _(停留所$4か所、約$5分)_", zh: "**也可以坐一趟公交直达 —** $1路，$2 → $3 _($4站，约$5分钟)_" }],
  [/🟢 \*\*Live at (.+?) now:\*\*/g, { ko: "🟢 **지금 $1 도착 정보:**", ja: "🟢 **$1の現在の到着情報:**", zh: "🟢 **$1实时到站：**" }],
  [/_Routes from Seoul subway & bus open data \(ⓒ서울특별시\); times are typical\._/g, { ko: "_서울 지하철·버스 공공데이터 기준(ⓒ서울특별시), 평소 소요 시간이에요._", ja: "_ソウル市の地下鉄・バス公共データに基づく目安です（ⓒ서울특별시）。_", zh: "_根据首尔地铁·公交公共数据（ⓒ서울특별시），时间为通常所需。_" }],
  [/_Routes from city subway open data; times are typical, fares are the card fare\._/g, { ko: "_도시철도 공공데이터 기준, 평소 소요 시간과 교통카드 요금이에요._", ja: "_都市鉄道の公共データに基づく目安で、料金は交通カードの場合です。_", zh: "_根据城市地铁公共数据，时间为通常所需，票价为交通卡价格。_" }],
  [/_Stops and arrivals from Seoul bus open data \(ⓒ서울특별시\); ride times are typical\._/g, { ko: "_서울 버스 공공데이터 기준(ⓒ서울특별시), 평소 소요 시간이에요._", ja: "_ソウル市のバス公共データに基づく目安です（ⓒ서울특별시）。_", zh: "_根据首尔公交公共数据（ⓒ서울특별시），时间为通常所需。_" }],
  [/\*\*🚌 Bus (.+?) — about (\d+) min door to door\*\*/g, { ko: "**🚌 $1번 버스 — 약 $2분**", ja: "**🚌 バス$1番 — 約$2分**", zh: "**🚌 $1路公交 — 约$2分钟**" }],
  [/🚶 (\d+) min walk \((.+?)\) from (.+)$/gm, { ko: "🚶 $3에서 걸어서 $1분 ($2)", ja: "🚶 $3から徒歩$1分（$2）", zh: "🚶 从$3步行$1分钟（$2）" }],
  [/🚶 (\d+) min walk \((.+?)\) to (.+)$/gm, { ko: "🚶 $3까지 걸어서 $1분 ($2)", ja: "🚶 $3まで徒歩$1分（$2）", zh: "🚶 步行$1分钟（$2）到$3" }],
  [/🚏 Board at \*\*(.+?)\*\* · stop no\. (\d+), heading for (.+)$/gm, { ko: "🚏 **$1**에서 승차 · 정류장 번호 $2, $3 방면", ja: "🚏 **$1**で乗車 · 停留所番号 $2、$3方面", zh: "🚏 在**$1**上车 · 站牌编号 $2，开往$3方向" }],
  [/🚏 Board at \*\*(.+?)\*\*, heading for (.+)$/gm, { ko: "🚏 **$1**에서 승차, $2 방면", ja: "🚏 **$1**で乗車、$2方面", zh: "🚏 在**$1**上车，开往$2方向" }],
  [/🔔 Ride (\d+) stops? \(about (\d+) min\), get off at \*\*(.+?)\*\*$/gm, { ko: "🔔 $1개 정류장(약 $2분) 뒤 **$3**에서 하차", ja: "🔔 停留所$1か所（約$2分）乗って**$3**で下車", zh: "🔔 坐$1站（约$2分钟），在**$3**下车" }],
  [/🟢 Next: /g, { ko: "🟢 곧 도착: ", ja: "🟢 次のバス: ", zh: "🟢 下一班：" }],
  [/\*\* in (\d+) min\b/g, { ko: "** $1분 뒤", ja: "** あと$1分", zh: "** $1分钟后" }],
  [/\*\* arriving now/g, { ko: "** 곧 도착", ja: "** まもなく到着", zh: "** 即将到站" }],
  [/\*\*These buses aren't running right now\.\*\*/g, { ko: "**지금은 이 버스들이 다니지 않아요.**", ja: "**今はこれらのバスは運行していません。**", zh: "**这些公交现在已停运。**" }],
  [/The ([\w-]+) runs about ([\d:]+)–([\d:]+)\./g, { ko: "$1번은 약 $2–$3에 다녀요.", ja: "$1番の運行は約$2〜$3です。", zh: "$1路运行时间约$2–$3。" }],
  [/A taxi is the way at this hour — Kakao T works with a foreign card\./g, { ko: "이 시간에는 택시가 좋아요. 카카오 T는 해외 카드로도 결제돼요.", ja: "この時間はタクシーが確実です。Kakao Tは海外カードでも払えます。", zh: "这个时间请坐出租车，Kakao T可用外国卡付款。" }],
  [/Around (\*\*₩[\d,]+\*\*) by transit card\. Tap when you board \*\*and again when you get off\*\* — the transfer to another bus or the subway is then free or discounted\./g, { ko: "교통카드로 약 $1이에요. 탈 때와 **내릴 때 모두** 카드를 찍어야 다른 버스나 지하철 환승이 무료이거나 할인돼요.", ja: "交通カードで約$1です。乗るときと**降りるときの両方**でタッチすると、ほかのバスや地下鉄への乗り換えが無料または割引になります。", zh: "用交通卡约$1。上车和**下车都要刷卡**，换乘其他公交或地铁才会免费或优惠。" }],
  [/\*\*No single bus runs from (.+?) to (.+?)\*\* — every way by bus needs a change\. This is quicker:/g, { ko: "**$1에서 $2까지 한 번에 가는 버스는 없어요.** 버스로는 갈아타야 해서 이 길이 더 빨라요:", ja: "**$1から$2まで1本で行けるバスはありません。** バスだと乗り換えが必要なので、こちらのほうが早いです：", zh: "**从$1到$2没有直达公交。** 坐公交需要换乘，这样走更快：" }],
  [/\bDirections:/g, { ko: "길찾기:", ja: "ルート案内：", zh: "路线：" }],
  [/_Planned for: ([^\n]*?)\.?_$/gm, { ko: "_맞춘 조건: $1_", ja: "_反映した条件：$1_", zh: "_已考虑：$1_" }],
  [/(?<=^_[^\n]*)unhurried(?=[^\n]*_$)/gm, { ko: "여유롭게", ja: "ゆったり", zh: "悠闲" }],
  [/(?<=^_[^\n]*)a\ full\ day(?=[^\n]*_$)/gm, { ko: "알차게", ja: "盛りだくさん", zh: "充实" }],
  [/(?<=^_[^\n]*)on\ a\ budget(?=[^\n]*_$)/gm, { ko: "저예산", ja: "予算控えめ", zh: "省钱" }],
  [/(?<=^_[^\n]*)less\ walking(?=[^\n]*_$)/gm, { ko: "적게 걷기", ja: "歩く距離は短め", zh: "少走路" }],
  [/(?<=^_[^\n]*)with\ children(?=[^\n]*_$)/gm, { ko: "아이와 함께", ja: "子ども連れ", zh: "带孩子" }],
  [/(?<=^_[^\n]*)vegetarian(?=[^\n]*_$)/gm, { ko: "채식", ja: "ベジタリアン", zh: "素食" }],
  [/(?<=^_[^\n]*)vegan(?=[^\n]*_$)/gm, { ko: "비건", ja: "ヴィーガン", zh: "纯素" }],
  [/(?<=^_[^\n]*)halal(?=[^\n]*_$)/gm, { ko: "할랄", ja: "ハラル", zh: "清真" }],
  [/(?<=^_[^\n]*)no\-pork(?=[^\n]*_$)/gm, { ko: "돼지고기 제외", ja: "豚肉なし", zh: "不吃猪肉" }],
  [/(?<=^_[^\n]*)skipping\ (?=[^\n]*_$)/gm, { ko: "제외: ", ja: "除外: ", zh: "避开：" }],
  [/_🧭 Every stop is within \*\*([\d.]+ km)\*\* of the others — the whole day is walkable(, no climbs)?\._/g, { ko: "_🧭 모든 장소가 서로 **$1** 안에 있어 하루 종일 걸어 다닐 수 있어요._", ja: "_🧭 すべての場所が互いに**$1**以内にあり、一日歩いて回れます。_", zh: "_🧭 所有地点彼此都在**$1**以内，全天可步行。_" }],
  [/^🌅 Morning/gm, { ko: "🌅 오전", ja: "🌅 午前", zh: "🌅 上午" }],
  [/^🍜 Lunch \/ market/gim, { ko: "🍜 점심 / 시장", ja: "🍜 昼食 / 市場", zh: "🍜 午餐 / 市场" }],
  // Pharmacies and their hours.
  [/^💊 \*\*Pharmacy in ([^*\n]+)\*\*$/gmu, { ko: "💊 **$1 약국**", ja: "💊 **$1の薬局**", zh: "💊 **$1的药店**" }],
  [/^(\p{Extended_Pictographic}\uFE0F? )\*\*(Currency exchange|Foreign-card ATM|Pharmacy|Convenience store|Tourist information center|Foreign-card-friendly food|Emergency & medical help|Luggage storage|Laundry|Vegan & vegetarian food|Prayer room & halal|Post & shipping home) in ([^*\n]+)\*\*$/gmu, { ko: "$1**$3 · $2**", ja: "$1**$3 · $2**", zh: "$1**$3 · $2**" }],
  [/🟢 \*\*Open now\*\* · until ([\d:]+)/gu, { ko: "🟢 **지금 영업 중** · $1까지", ja: "🟢 **営業中** · $1まで", zh: "🟢 **营业中** · 至$1" }],
  [/🟢 \*\*Open at ([\d:]+)\*\* · until ([\d:]+)/gu, { ko: "🟢 **$1에 영업** · $2까지", ja: "🟢 **$1も営業** · $2まで", zh: "🟢 **$1营业** · 至$2" }],
  [/🟢 \*\*Open that day\*\* · 24h/gu, { ko: "🟢 **그날 24시간 영업**", ja: "🟢 **その日は24時間営業**", zh: "🟢 **当天24小时营业**" }],
  [/🟢 \*\*Open that day\*\* · ([\d:–]+)/gu, { ko: "🟢 **그날 영업** · $1", ja: "🟢 **その日は営業** · $1", zh: "🟢 **当天营业** · $1" }],
  [/🟢 \*\*Open 24 hours today\*\*/gu, { ko: "🟢 **오늘 24시간 영업**", ja: "🟢 **本日24時間営業**", zh: "🟢 **今天24小时营业**" }],
  [/🔴 Closed that day/gu, { ko: "🔴 그날 휴무", ja: "🔴 その日は休み", zh: "🔴 当天休息" }],
  [/🔴 Closed · opens ([\d:]+) \(a later day\)/gu, { ko: "🔴 영업 종료 · 다음 영업일 $1에 열어요", ja: "🔴 営業時間外 · 次の営業日の$1から", zh: "🔴 已打烊 · 下个营业日$1开门" }],
  [/🔴 Closed · opens ([\d:]+)/gu, { ko: "🔴 아직 닫힘 · $1에 열어요", ja: "🔴 営業時間外 · $1から", zh: "🔴 尚未开门 · $1开门" }],
  [/(?<=(?:🟢|🔴)[^\n]* · )([\d.]+ k?m) from ([^·\n]+?)(?= ·|$)/gmu, { ko: "$2에서 $1", ja: "$2から$1", zh: "距$2 $1" }],
  // The need is already in the reader's language by the time it gets here: "약국 in 홍대".
  [/^(\p{Extended_Pictographic}\uFE0F? )\*\*([^*\nA-Za-z]+) in ([^*\n]+)\*\*$/gmu, { ko: "$1**$3 $2**", ja: "$1**$3の$2**", zh: "$1**$3的$2**" }],
  [/^\*\*Open now first:\*\*$/gm, { ko: "**지금 여는 곳부터:**", ja: "**営業中のところから：**", zh: "**先列正在营业的：**" }],
  [/^\*\*On ([\d-]+)( \(public holiday\))?(?:, ([\d:]+))?, open ones first:\*\*$/gm, { ko: "**$1 $3 기준, 여는 곳부터:**", ja: "**$1 $3 時点、営業しているところから：**", zh: "**$1 $3 的情况，先列营业的：**" }],
  [/_Hours: National Medical Center pharmacy data \(ⓒ국립중앙의료원\)\. Call before you go late at night or on a holiday\._/g, { ko: "_영업시간: 국립중앙의료원 약국 정보(ⓒ국립중앙의료원). 늦은 밤이나 공휴일에는 가기 전에 전화해 보세요._", ja: "_営業時間：国立中央医療院の薬局情報（ⓒ국립중앙의료원）。深夜や祝日は行く前に電話で確認してください。_", zh: "_营业时间：韩国国立中央医疗院药店信息（ⓒ국립중앙의료원）。深夜或节假日前往前请先打电话确认。_" }],
  // The train board.
  [/_(\d+) stops? away_/g, { ko: "_$1정거장 전_", ja: "_$1駅前_", zh: "_还有$1站_" }],
  [/: _approaching_/g, { ko: ": _곧 도착_", ja: ": _まもなく到着_", zh: ": _即将到站_" }],
  [/: _arrived_/g, { ko: ": _지금 승강장에 있음_", ja: ": _ホームに到着_", zh: ": _已到站_" }],
  [/: _departed previous stop_/g, { ko: ": _전 역 출발_", ja: ": _前の駅を出発_", zh: ": _已从上一站发车_" }],
  [/: _(?:approaching|arrived) previous stop_/g, { ko: ": _전 역 도착_", ja: ": _前の駅に到着_", zh: ": _到达上一站_" }],
  // The same hours of the day under other pictures: "👘 Then", "☕ Afternoon", "🏺 Evening".
  [/^(\p{Extended_Pictographic}\uFE0F?) Then$/gmu, { ko: "$1 이어서", ja: "$1 続いて", zh: "$1 接着" }],
  [/^(\p{Extended_Pictographic}\uFE0F?) Afternoon$/gmu, { ko: "$1 오후", ja: "$1 午後", zh: "$1 下午" }],
  [/^(\p{Extended_Pictographic}\uFE0F?) Evening$/gmu, { ko: "$1 저녁", ja: "$1 夜", zh: "$1 晚上" }],
  [/^(\p{Extended_Pictographic}\uFE0F?) Morning(?: \/ market)?$/gmu, { ko: "$1 오전", ja: "$1 午前", zh: "$1 上午" }],
  [/^(\p{Extended_Pictographic}\uFE0F?) Lunch$/gmu, { ko: "$1 점심", ja: "$1 昼食", zh: "$1 午餐" }],
  [/^(\p{Extended_Pictographic}\uFE0F?) Eat$/gmu, { ko: "$1 식사", ja: "$1 食事", zh: "$1 用餐" }],
  [/^(\p{Extended_Pictographic}\uFE0F?) Photo$/gmu, { ko: "$1 사진", ja: "$1 写真", zh: "$1 拍照" }],
  [/(?:\bSubway |지하철 |地下鉄 ?|地铁 ?)?\bLine (\d)(?= [^\n]*(?:\bExit|출구|出口))/g, { ko: "지하철 $1호선", ja: "地下鉄$1号線", zh: "地铁$1号线" }],
  [/^☀️ Afternoon/gm, { ko: "☀️ 오후", ja: "☀️ 午後", zh: "☀️ 下午" }],
  [/^🌃 Evening/gm, { ko: "🌃 저녁", ja: "🌃 夜", zh: "🌃 晚上" }],
  [/↔ _or:_/g, { ko: "↔ _또는:_", ja: "↔ _または:_", zh: "↔ _或:_" }],
  [/_Tap any stop and I'll do hours, directions, the area, menus, or getting past a Korean-only app\. These are popular patterns, not ads\._/g, { ko: "_장소를 말해 주면 영업시간, 가는 길, 주변 정보, 메뉴를 알려 드려요. 광고가 아닌 인기 코스예요._", ja: "_場所を言っていただければ、営業時間・行き方・周辺情報・メニューをご案内します。広告ではなく定番の回り方です。_", zh: "_告诉我任何一站，我可以介绍营业时间、怎么去、周边和菜单。这些是热门走法，不是广告。_" }],
  [/Where are you starting from\?/g, { ko: "어디에서 출발하세요?", ja: "どこから出発しますか？", zh: "您从哪里出发？" }],
  [
    /I can route you to (\*\*.+?\*\*) — tap a common starting point, or tell me a station\/landmark\/address\./g,
    {
      ko: "$1까지 가는 길을 찾아 드려요. 아래에서 출발지를 고르거나 역·장소·주소를 알려 주세요.",
      ja: "$1までのルートを調べます。下から出発地を選ぶか、駅・場所・住所を教えてください。",
      zh: "我来查到$1的路线。请在下面选择出发地，或告诉我车站、地点或地址。",
    },
  ],
  [/Buses that stop at (\*\*.+?\*\*):/g, { ko: "$1에 서는 버스:", ja: "$1に停まるバス：", zh: "停靠$1的公交：" }],
  [/Which one to take depends on where you are\./g, { ko: "어떤 버스를 탈지는 출발지에 따라 달라요.", ja: "どのバスに乗るかは出発地によって変わります。", zh: "坐哪一路取决于您的出发地。" }],
  [/Open now \(until (~?[\d:]+)\)/g, { ko: "지금 영업 중 ($1까지)", ja: "現在営業中（$1まで）", zh: "现在营业中（至$1）" }],
  [/Open now — open 24 hours/g, { ko: "지금 영업 중 — 24시간", ja: "現在営業中 — 24時間", zh: "现在营业中 — 24小时" }],
  [/Closed now — opens (~?[\d:]+)/g, { ko: "지금 영업 종료 — $1에 열어요", ja: "現在は閉まっています — $1に開きます", zh: "现在已关门 — $1开门" }],
  [/\(last entry ([\d:]+)\)/g, { ko: "(입장 마감 $1)", ja: "（最終入場 $1）", zh: "（最晚入场 $1）" }],
  [/Not now — already shut, or about to close:/g, { ko: "지금은 닫았거나 곧 닫는 곳:", ja: "今は閉まっている、またはまもなく閉まるところ：", zh: "现在已关门或即将关门：" }],
  ...EN_DAYS.map((d, i): [RegExp, Record<Target, string>] => [
    new RegExp(`\\b(?:closed |Closed: )${d}s\\b`, "g"),
    { ko: `${DAY.ko[i]} 휴무`, ja: `${DAY.ja[i]}休み`, zh: `${DAY.zh[i]}休息` },
  ]),
  [/_Korean Restaurant_/g, { ko: "_한식당_", ja: "_韓国料理店_", zh: "_韩餐厅_" }],
  [/_Restaurant_/g, { ko: "_식당_", ja: "_飲食店_", zh: "_餐厅_" }],
  [/_Caf[eé]_/g, { ko: "_카페_", ja: "_カフェ_", zh: "_咖啡馆_" }],
];

/** Weekday abbreviations we print next to Korea time, e.g. "Sun 19:07 KST". */
const WEEKDAYS: Record<string, Record<Target, string>> = {
  Mon: { ko: "월", ja: "月", zh: "周一" },
  Tue: { ko: "화", ja: "火", zh: "周二" },
  Wed: { ko: "수", ja: "水", zh: "周三" },
  Thu: { ko: "목", ja: "木", zh: "周四" },
  Fri: { ko: "금", ja: "金", zh: "周五" },
  Sat: { ko: "토", ja: "土", zh: "周六" },
  Sun: { ko: "일", ja: "日", zh: "周日" },
};

/**
 * Replace our own English chrome with the target language, leaving everything
 * else — place names, links, live data — untouched.
 */
export function localizeLabels(text: string, lang: Lang): string {
  if (lang === "en" || !text) return text;
  const target = lang as Target;
  let out = text;
  // Whole sentences first: the single words below would break them up.
  for (const [re, tr] of PHRASES) out = out.replace(re, tr[target]);

  // We print names as "Romanized (한글)" so a visitor can both say the name and
  // match it against the sign. A Korean reader needs neither half explained, and
  // on a phone the romanization doubles the length of every entry in a list — so
  // it comes off. Only when the parenthetical is pure Hangul and what precedes it
  // is pure Latin, which leaves hanja readings and "(2+1 seats)" alone.
  if (target === "ko") {
    out = out.replace(/\b[A-Za-z][A-Za-z0-9''.\- ]*\(([가-힣][가-힣0-9\s.\-]*)\)/g, "$1");
  }
  // "Sun 19:07 KST" → "일 19:07 KST": the day name is the only English left in it.
  out = out.replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b(?=\s+\d{1,2}:\d{2})/g, (d) => WEEKDAYS[d][target]);

  // "about **25 min**" → "약 **25 분**"; the bare word in prose is left alone.
  const APPROX: Record<Target, string> = { ko: "약", ja: "約", zh: "约" };
  out = out.replace(/\babout\b(?=\s+\**\d)/g, APPROX[target]);

  for (const [re, tr] of LABELS) out = out.replace(re, tr[target]);

  return out;
}

/**
 * Our zh strings are written in Simplified; this converts the handful of
 * characters they use for a reader who wrote to us in Traditional. It is not a
 * general converter and does not need to be — the vocabulary is ours.
 */
const TO_TRADITIONAL: Record<string, string> = {
  // places and directions
  韩: "韓", 国: "國", 尔: "爾", 区: "區", 汉: "漢", 济: "濟", 岛: "島",
  车: "車", 铁: "鐵", 线: "線", 换: "換", 乘: "乘", 转: "轉",
  过: "過", 达: "達", 进: "進", 边: "邊", 内: "內", 处: "處",
  远: "遠", 东: "東", 门: "門", 关: "關", 开: "開", 闭: "閉",
  // time and weather
  时: "時", 间: "間", 现: "現", 当: "當", 钟: "鐘", 约: "約", 后: "後",
  气: "氣", 云: "雲", 阴: "陰", 阳: "陽", 温: "溫", 风: "風", 雾: "霧",
  质: "質", 报: "報", 预: "預", 备: "備", 应: "應", 该: "該", 会: "會",
  // shops, food, money
  营: "營", 业: "業", 铺: "鋪", 馆: "館", 厅: "廳", 饭: "飯", 饺: "餃",
  汤: "湯", 鸡: "雞", 鱼: "魚", 虾: "蝦", 猪: "豬",
  锅: "鍋", 烧: "燒", 卖: "賣", 买: "買", 钱: "錢", 价: "價", 费: "費",
  币: "幣", 银: "銀", 单: "單", 点: "點", 尝: "嘗", 饮: "飲",
  // service words
  无: "無", 须: "須", 图: "圖", 说: "說", 请: "請", 问: "問", 题: "題",
  语: "語", 译: "譯", 学: "學", 乐: "樂", 电: "電", 话: "話", 网: "網",
  这: "這", 个: "個", 来: "來", 们: "們", 么: "麼", 周: "週", 发: "發",
  险: "險", 医: "醫", 药: "藥", 号: "號", 长: "長", 场: "場", 满: "滿",
  验: "驗", 证: "證", 记: "記", 录: "錄", 选: "選", 择: "擇", 项: "項",
  务: "務", 员: "員", 观: "觀", 览: "覽", 游: "遊", 历: "歷", 术: "術",
  艺: "藝", 园: "園", 剧: "劇", 华: "華", 丽: "麗", 传: "傳",
  统: "統", 众: "眾", 体: "體", 别: "別", 样: "樣", 种: "種", 类: "類",
  寻: "尋", 见: "見", 视: "視", 听: "聽", 读: "讀", 写: "寫",
  给: "給", 让: "讓", 从: "從", 对: "對", 还: "還",
  实: "實", 际: "際", 经: "經", 计: "計", 划: "劃", 议: "議",
  数: "數", 组: "組", 结: "結", 简: "簡", 复: "複", 杂: "雜", 难: "難",
  亚: "亞", 岁: "歲", 儿: "兒", 头: "頭", 贵: "貴", 卫: "衛", 兴: "興",
  联: "聯", 属: "屬", 归: "歸", 汇: "匯", 亲: "親", 声: "聲", 灵: "靈",
};

/**
 * Words whose character mapping depends on meaning: 面 is 麵 in noodles and stays
 * 面 in 方面, so it is handled here rather than character by character.
 */
const AMBIGUOUS: [RegExp, string][] = [
  [/面包/g, "麵包"],
  [/面馆/g, "麵館"],
  [/面条/g, "麵條"],
  [/于/g, "於"],
  [/建筑/g, "建築"],
  [/拉面/g, "拉麵"],
];

/** Rewrite Simplified output for a Traditional-script reader. */
export function toTraditional(text: string): string {
  let out = text ?? "";
  for (const [re, w] of AMBIGUOUS) out = out.replace(re, w);
  return out.replace(/[一-鿿]/g, (c) => TO_TRADITIONAL[c] ?? toTraditionalChar(c));
}
