/**
 * Facts with a date on them.
 *
 * Asked what a ticket costs or which night bus runs, a model answers from
 * memory, and the memory is a guidebook from another year. On 2026-12-28 ours
 * was no better: it sent people to reserve a slot at the Blue House, which had
 * been shut to visitors since August 2025, and up to an observatory about to
 * close for three months.
 *
 * So each of these was read on the operator's or a public body's own page on the
 * date it carries, says where, and stops being offered once it is over. What no
 * such page confirmed is not here: a missing price is worth more than a wrong one.
 */

export interface Fact {
  id: string;
  title: string;
  /** Short plain sentences, prices in won. */
  text: string;
  /** Words a traveller would use, in any language. */
  words: string;
  /** The page it was read on. */
  source: string;
  /** Who runs that page, as a reader would name it. */
  by: string;
  checked: string;
  /** Last day (Seoul) on which it is worth saying. */
  until?: string;
}

const CHECKED = "2026-12-28";

export const FACTS: Fact[] = [
  {
    id: "night-bus",
    title: "Late-night airport buses between Incheon Airport and Seoul",
    words: "night bus late arrival after midnight early morning flight airport bus Hongdae Myeongdong Seoul Station Gangnam Dongdaemun 심야버스 공항버스 새벽 비행기 深夜バス 早朝便 夜间巴士 凌晨航班",
    text: [
      "Four routes run through the night, each with a gap of about two hours in the middle. Tickets from the airport booths or machines.",
      "N6002, ₩17,000: Hongdae (45 min from T1), Gwanghwamun (Four Seasons Hotel), Dongdaemun (Heunginjimun), Cheongnyangni. From T1 at 00:00, 00:30, 01:00, 01:40, 04:00, 04:40; from T2 at 23:40, 00:10, 00:40, 01:20, 03:40, 04:20. To the airport, leaving Cheongnyangni at 22:20, 23:10, 01:40, 02:10, 02:40, 03:20.",
      "N6701, ₩18,000: Mapo, Seoul Station (60 min from T1), Euljiro Entrance next to Myeongdong (65 min), Dongdaemun Design Plaza. From T1 at 23:50, 00:40, 01:40, 03:45, 04:40; from T2 at 23:30, 00:20, 01:20, 03:25, 04:20. To the airport, leaving Dongdaemun Design Plaza at 23:00, 01:05, 01:55, 02:55, then Euljiro Entrance and Seoul Station a few minutes later; they reach T1 at about 02:15, 03:05 and 04:05.",
      "N6000, ₩17,000: Gangnam Express Bus Terminal (70 min from T1). From T1 at 00:10, 00:50, 01:30, 02:10, 03:40, 04:20; from T2 at 23:50, 00:30, 01:10, 01:50, 03:20, 04:00. To the airport, leaving the terminal at 23:20, 00:00, 01:40, 02:20, 03:00, 03:30.",
      "N6703, ₩18,000: COEX (65 min from T1), Jamsil Lotte World, Gwangnaru. From T1 at 23:40, 00:20, 01:05, 01:45, 03:50, 04:50; from T2 at 23:20, 00:00, 00:45, 01:25, 03:30, 04:30. To the airport, leaving Gwangnaru at 22:20, 23:00, 01:10, 01:50, 02:35, 03:15.",
      "There is no N6001 on the airport's list any more.",
    ].join("\n"),
    source: "https://www.airport.kr/ap_en/1507/subview.do",
    by: "Incheon Airport",
    checked: CHECKED,
  },
  {
    id: "arex",
    title: "Airport railroad (AREX): fares, first and last trains",
    words: "AREX airport train last train first train express all-stop Incheon Seoul Station Hongik Hongdae fare 공항철도 막차 첫차 空港鉄道 終電 始発 机场铁路 末班车 首班车",
    text: [
      "All-stop train with a transit card: Seoul Station to T1 ₩4,750, to T2 ₩5,350; Hongik Univ. (Hongdae) to T1 ₩4,650, to T2 ₩5,250.",
      "From the airport: first train from T1 05:14, from T2 05:08. Last train that reaches Hongik Univ. and Seoul Station: from T1 23:38, from T2 23:32. A later one (T1 23:56, T2 23:50) stops at Digital Media City and does not reach Hongdae.",
      "To the airport: first from Seoul Station 05:20, from Hongik Univ. 05:28. Last that goes all the way: Seoul Station 23:40, Hongik Univ. 23:48.",
      "Express, Seoul Station to the airport without stops: 43 min to T1, 51 min to T2, ₩13,000 bought in advance, reserved seats. From Seoul Station 06:00–23:00; from T1 05:24–22:48; from T2 05:16–22:40. Foreign cards accepted.",
      "Machines at both airport stations sell a T-money card for ₩15,000 (₩10,000 of it is credit) and take foreign credit cards.",
    ].join("\n"),
    source: "https://www.airportrailroad.com/train/normal/fare",
    by: "AREX",
    checked: CHECKED,
  },
  {
    id: "transit-card",
    title: "Transit cards: topping up T-money with a foreign card, and the Climate Card for visitors",
    words: "T-money tmoney top up recharge reload foreign credit card subway ticket machine Climate Card tourist pass unlimited 교통카드 충전 해외카드 기후동행카드 チャージ 海外カード 交通カード 気候同行カード 充值 外国信用卡 地铁买票 气候同行卡",
    text: [
      "Since 17 March 2026, 440 new ticket machines at 273 stations on Seoul subway Lines 1–8 take foreign Visa and Mastercard, to buy a ticket or a transit card and to top one up. Older machines and convenience stores may still want cash.",
      "Do not count on tapping a foreign contactless card on the gate or the bus reader: use a transit card.",
      "T-money card: ₩3,000–5,000, holds up to ₩500,000.",
      "Climate Card for visitors, unlimited Seoul subway and city buses: 1 day ₩5,000, 2 days ₩8,000, 3 days ₩10,000, 5 days ₩15,000, 7 days ₩20,000, plus ₩3,000 for the card. Not valid on the Sinbundang Line or GTX. Buy it at Seoul Metro station information centres, load it at a station machine. The 30-day version is no longer sold.",
    ].join("\n"),
    source: "https://www.korea.net/NewsFocus/Society/view?articleId=289001",
    by: "Korea.net",
    checked: CHECKED,
  },
  {
    id: "blue-house",
    title: "Blue House (Cheong Wa Dae): closed to visitors",
    words: "Blue House Cheong Wa Dae Cheongwadae presidential office tour reservation 청와대 관람 예약 青瓦台 観覧 参观",
    text: "The Blue House is the President's office again and public tours have been suspended since 1 August 2025. They had not resumed when this was checked, and no reopening date has been announced. Anyone selling a Blue House tour is not selling an official one. Nearby instead: Gyeongbokgung Palace, the National Folk Museum, the National Palace Museum, Tongin Market and Seochon.",
    source: "https://en.wikipedia.org/wiki/Cheong_Wa_Dae",
    by: "",
    checked: CHECKED,
  },
  {
    id: "n-seoul-tower",
    title: "N Seoul Tower: observatory closed January to March 2027",
    words: "N Seoul Tower Namsan Tower observatory renovation closed cable car price 남산타워 남산서울타워 전망대 휴관 케이블카 南山タワー ソウルタワー 休館 ケーブルカー 南山塔 首尔塔 闭馆 缆车",
    text: "The N Seoul Tower observatory is closed for renovation from January through March 2027; no reopening date has been announced. The restaurants and cafés in the plaza below stay open, and Namsan's own viewpoints are free. Namsan Cable Car: ₩15,000 return, ₩12,000 one way, children ₩11,500 and ₩9,000; 10:00–23:00, last ticket 30 min before. For a high view instead: Seoul Sky at Lotte World Tower.",
    source: "https://www.korea.net/NewsFocus/FoodTravel/view?articleId=304338",
    by: "Korea.net",
    checked: CHECKED,
    until: "2027-04-15",
  },
  {
    id: "lotte-world",
    title: "Lotte World Adventure: ticket prices",
    words: "Lotte World Adventure ticket price theme park indoor kids Jamsil 롯데월드 입장료 가격 ロッテワールド 料金 チケット 乐天世界 门票 价格",
    text: "One day, with the Folk Museum: adult ₩67,000, age 13–18 ₩58,000, child (36 months–12) ₩50,000, under 36 months ₩17,000. After 4 pm: ₩55,000, ₩47,000, ₩39,000, ₩17,000. Park only: one day ₩64,000 / ₩56,000 / ₩49,000; after 4 pm ₩52,000 / ₩45,000 / ₩38,000. Usually from 10:00; closing time is set day by day. Outdoor rides may stop at 0°C or below, the indoor half keeps running.",
    source: "https://adventure.lotteworld.com/price/price",
    by: "Lotte World",
    checked: CHECKED,
  },
  {
    id: "seoul-sky",
    title: "Seoul Sky (Lotte World Tower observatory): price and hours",
    words: "Seoul Sky Lotte World Tower observatory price view 서울스카이 롯데월드타워 전망대 입장료 ソウルスカイ 料金 展望台 首尔天空 门票 观景台",
    text: "Age 13 and over ₩33,000, child (36 months–12) ₩29,000. Together with Lotte World Aquarium on the same day ₩62,000 / ₩56,000. Usually 10:30–22:00, last entry an hour before closing.",
    source: "https://seoulsky.lotteworld.com/price/info/ticket",
    by: "Seoul Sky",
    checked: CHECKED,
  },
  {
    id: "coex-aquarium",
    title: "SEA LIFE COEX (COEX Aquarium): price and hours",
    words: "COEX Aquarium SEA LIFE price kids rain 코엑스 아쿠아리움 씨라이프 입장료 コエックス アクアリウム 水族館 料金 COEX水族馆 门票",
    text: "10:00–20:00, last entry 19:00. Age 13 and over ₩35,000, child (3–12) ₩31,000, under 36 months free with proof of age. The official online shop is often cheaper.",
    source: "https://www.visitsealife.com/coex-seoul/en/plan-your-visit/before-you-visit/opening-hours/",
    by: "SEA LIFE COEX",
    checked: CHECKED,
  },
  {
    id: "palaces",
    title: "Palace tickets and the Secret Garden",
    words: "palace ticket price entrance fee Gyeongbokgung Changdeokgung Deoksugung Changgyeonggung Secret Garden Huwon tour hanbok free 고궁 입장료 후원 관람 宮殿 入場料 秘苑 古宫 门票 后苑",
    text: [
      "Adult tickets: Gyeongbokgung ₩3,000, Changdeokgung ₩3,000, Changgyeonggung ₩1,000, Deoksugung ₩1,000. In hanbok, entry is free.",
      "Closing days: Gyeongbokgung Tuesdays; Changdeokgung Mondays.",
      "Changdeokgung Secret Garden: ₩5,000 (age 7–18 ₩2,500) on top of the palace ticket, guided tours only, 100 people each, half sold online and half at the gate. In winter English tours include 10:30 and 11:30; Japanese 13:30 on Wed, Fri, Sun; Chinese 12:30 on Tue, Thu, Sat. Closed Mondays.",
    ].join("\n"),
    source: "https://english.visitseoul.net/attractions/2024-cdggarden/ENPl8f5md",
    by: "Visit Seoul",
    checked: CHECKED,
  },
  {
    id: "national-museum",
    title: "National Museum of Korea and its Children's Museum",
    words: "National Museum of Korea Children's Museum kids free Yongsan Ichon hours reservation 국립중앙박물관 어린이박물관 예약 国立中央博物館 こども博物館 予約 国立中央博物馆 儿童博物馆",
    text: "Free. 09:30–17:30 (last entry 17:00); Wednesday and Saturday until 21:00 (last entry 20:30). Closed 1 January, Lunar New Year's Day and Chuseok, and the first Monday of March, June, September and December. Children's Museum: free, book online; five 80-minute sessions at 09:30, 11:00, 13:00, 14:30 and 16:00, best for ages 5–9, with a play area for under-threes. Ichon Station, Line 4 and Gyeongui–Jungang.",
    source: "https://www.museum.go.kr/ENG/contents/E0101010000.do",
    by: "National Museum of Korea",
    checked: CHECKED,
  },
  {
    id: "dmz",
    title: "Visiting the DMZ (Third Tunnel, Dora Observatory)",
    words: "DMZ tour Third Tunnel Dora Observatory Imjingak Paju JSA Panmunjom Monday passport 비무장지대 제3땅굴 도라전망대 임진각 판문점 非武装地帯 第3トンネル 板門店 非军事区 第三隧道 板门店",
    text: "The Third Tunnel and Dora Observatory are closed every Monday, on public holidays that fall on a weekday, on New Year's Day and on Chuseok, and can be cancelled at short notice. Bring your original passport: copies and photos are refused. On your own: buy tickets in person at Imjingak, 09:00–14:30, everyone in the group present; they often sell out early. Adult ₩12,200 with the monorail, ₩9,200 walking into the tunnel; age 13–18 ₩9,500 and ₩7,000. Or join a coach tour from Seoul. Imjingak park itself needs no permit. Do not count on a JSA (Panmunjom) visit: no regular public tours are running.",
    source: "https://dmz.paju.go.kr:8443/Eng/E20000/E20100/html",
    by: "Paju City DMZ tours",
    checked: CHECKED,
  },
  {
    id: "ski",
    title: "Skiing and snow within reach of Seoul, winter 2026/27",
    words: "ski snowboard resort sledding snow day trip Seoul Elysian Gangchon Vivaldi Park High1 Yongpyong Snowyland 스키장 눈썰매 눈 당일치기 スキー 雪 そり 日帰り 滑雪 雪场 玩雪 一日游",
    text: [
      "Elysian Gangchon, the one you can reach by subway: Gyeongchun Line to Baegyangni Station, inside the resort, with a resort shuttle. Open until March 2027. Lift for 4 hours: adult ₩75,000 weekdays, ₩91,000 weekends; child ₩61,000 / ₩73,000. Ski set ₩33,000, clothing ₩25,000, helmet (required) ₩5,000. Slopes pause 17:00–18:30.",
      "Vivaldi Park, Hongcheon, the biggest near Seoul: 5-hour lift ₩75,000 weekdays, ₩91,000 weekends; lift plus rental ₩109,000 / ₩134,000. Snowyland, its sledding park for people who do not ski, opens daily 09:00–18:00.",
      "High1, Jeongseon, higher and snowier but far: 4-hour lift ₩73,000; Snow World sledding area ₩40,000.",
      "Yongpyong and its Balwangsan cable car, near Jinbu KTX station, have the deepest snow and a summit walk without skiing.",
      "In the city it rarely lies for long: Seoul has ice skating and man-made sledding slopes instead.",
    ].join("\n"),
    source: "https://www.elysian.co.kr/about-gangchon/ski",
    by: "",
    checked: CHECKED,
    until: "2027-03-10",
  },
  {
    id: "seoul-ice",
    title: "Ice skating and sledding inside Seoul, winter 2026/27",
    words: "ice skating rink Seoul Plaza City Hall sledding Han River Ttukseom Yeouido kids cheap 스케이트장 서울광장 눈썰매장 한강 スケート ソウル広場 そり 滑冰 首尔广场 雪橇 汉江",
    text: "Seoul Plaza ice rink, at City Hall Station: until 9 February 2027, Sun–Thu 10:00–21:30, Fri–Sat 10:00–00:30. ₩1,000 for a one-hour session, skates and helmet included; some tickets are sold on the day. Han River sledding at Ttukseom and Yeouido: 31 December 2026 to 14 February 2027, daily 09:00–17:00 (pause 12:00–13:00), ₩6,000.",
    source: "https://mediahub.seoul.go.kr/archives/2020442",
    by: "Seoul City",
    checked: CHECKED,
    until: "2027-02-14",
  },
  {
    id: "new-year",
    title: "New Year's Eve and the first sunrise in Seoul, 31 December 2026 – 1 January 2027",
    words: "New Year's Eve countdown fireworks Bosingak bell December 31 last train first sunrise January 1 새해 카운트다운 보신각 타종 해돋이 해맞이 大晦日 カウントダウン 初日の出 年越し お正月 跨年 倒计时 新年 日出",
    text: [
      "Bosingak bell ringing: 23:15–00:25. From 23:00 Line 1 trains do not stop at Jonggak: use City Hall, Jongno 3-ga or Gwanghwamun.",
      "Free countdowns also at Gwanghwamun (21:30–00:30) and at Dongdaemun Design Plaza, with a concert and fireworks. Lotte World Tower has a light and firework show at midnight, best seen from Seokchon Lake.",
      "Subway Lines 1–9 run later that night: last trains arrive at 02:00.",
      "First sunrise on 1 January: 07:47 in Seoul. Popular hills: Achasan, Inwangsan, Eungbongsan, Haneul Park. In Busan people watch from Haeundae Beach, Gwangalli Beach and Haedong Yonggungsa Temple; go at least an hour before.",
      "On 1 January Gyeongbokgung is open as on any Friday; the National Museum and DMZ visits are closed, and many small shops take the day off, while department stores, malls and tourist districts mostly open.",
    ].join("\n"),
    source: "https://mediahub.seoul.go.kr/archives/2020492",
    by: "Seoul City",
    checked: CHECKED,
    until: "2027-01-01",
  },
  {
    id: "winter-lights",
    title: "Winter light festivals in Seoul",
    words: "light festival lantern Cheonggyecheon Gwanghwamun market free tonight evening winter illumination 서울빛초롱축제 광화문 마켓 무료 야경 イルミネーション ランタン 無料 夜 灯光节 灯会 免费 夜景",
    text: "Seoul Lantern Festival along Cheonggyecheon, from Cheonggye Plaza to Samilgyo: until 31 January 2027, lit 18:00–23:00, free. Seoul Light Gwanghwamun, with a light show on the palace gate every half hour 18:00–23:00, and the Gwanghwamun Market: until 10 January 2027, free.",
    source: "https://mediahub.seoul.go.kr/archives/2020167",
    by: "Seoul City",
    checked: CHECKED,
    until: "2027-01-31",
  },
  {
    id: "winter-festivals",
    title: "Winter festivals outside Seoul, 2027",
    words: "ice fishing festival Hwacheon Sancheoneo trout Taebaek snow festival January February 산천어축제 태백 눈축제 얼음낚시 氷祭り 氷上釣り 雪祭り 山鳟鱼 冰钓 雪花节",
    text: "Hwacheon Sancheoneo Ice Festival (ice fishing for mountain trout): 9–31 January 2027, 09:00–18:00, night fishing 18:00–21:00. Taebaeksan Snow Festival (giant snow sculptures): 30 January – 9 February 2027.",
    source: "https://english.visitkorea.or.kr/svc/contents/contentsView.do?vcontsId=97965",
    by: "Korea Tourism Organization",
    checked: CHECKED,
    until: "2027-02-09",
  },
  {
    id: "seollal",
    title: "Lunar New Year (Seollal) 2027",
    words: "Seollal Lunar New Year holiday closed shops trains sold out February 설날 연휴 旧正月 ソルラル 連休 春节 农历新年 假期",
    text: "Seollal is Sunday 7 February 2027 and the holiday runs from Saturday 6 to Tuesday 9 February. Trains and express buses out of Seoul sell out weeks ahead. Many family restaurants, small shops and markets close for the day itself or longer; convenience stores and the main tourist districts mostly stay open. The National Museum is closed on the day, DMZ visits on the weekday holidays.",
    source: "https://www.museum.go.kr/ENG/contents/E0101010000.do",
    by: "",
    checked: CHECKED,
    until: "2027-02-09",
  },
  {
    id: "sim",
    title: "Buying a SIM at Incheon Airport, day or night",
    words: "SIM card eSIM airport night 24 hours counter KT LG U+ phone data 유심 공항 야간 24시간 SIMカード 夜 空港 電話卡 SIM卡 晚上 机场",
    text: "In the arrivals hall, 1F. Terminal 1: KT near Hall F (opposite Exit 13) and LG U+ at Gate F are open 24 hours; the counters near Hall A close at 22:00. Terminal 2: KT near Hall A (opposite Exit 4) and LG U+ at Gate 3 are open 24 hours. Bring your passport. In the city at night no carrier shop is open: some convenience stores sell prepaid SIM packs, and an eSIM can be bought online and switched on at once.",
    source: "https://roaming.kt.com/eng/cs/center",
    by: "KT",
    checked: CHECKED,
  },
  {
    id: "tax-refund",
    title: "Tax refund for visitors",
    words: "tax refund tax free VAT duty Olive Young cosmetics airport kiosk passport 택스리펀 부가세 환급 면세 免税 タックスリファンド 還付 退税 免税店 化妆品",
    text: "From ₩15,000 in one shop marked Tax Free, for stays up to six months. In the shop: show your passport and the tax comes off at once, for purchases under ₩1,000,000 each and ₩5,000,000 in all. Otherwise keep the refund slip: at the airport show goods, slips and passport to customs before checking the bag (Terminal 1: 3F near counters E and J), then use the kiosk or refund counter. Goods must leave Korea unused within three months. A shop refund (Olive Young, department stores) is not the same as a duty-free shop, where prices already exclude tax and goods are often collected at the airport.",
    source: "https://english.visitkorea.or.kr/svc/contents/infoHtmlView.do?vcontsId=248765",
    by: "Korea Tourism Organization",
    checked: CHECKED,
  },
  {
    id: "jeju-flight",
    title: "Getting to Jeju from Seoul",
    words: "Jeju flight Gimpo ferry domestic ID passport 제주도 비행기 김포공항 신분증 済州島 飛行機 金浦空港 パスポート 济州岛 飞机 金浦机场 护照",
    text: "Fly from Gimpo Airport (Lines 5 and 9, AREX), about an hour and ten minutes in the air, flights every few minutes through the day; a few leave from Incheon. There is no bridge and no train. Foreigners need their original passport or residence card on domestic flights too: copies and photos are refused. The slow way is a KTX to Mokpo and a ferry of four to five hours.",
    source: "https://airport.kr/ap_en/6694/subview.do",
    by: "",
    checked: CHECKED,
  },
  {
    id: "kpop",
    title: "K-pop stops in Seoul: shops, streets and experiences",
    words: "K-pop kpop idol fan album goods merch BTS SM HYBE dance daughter teenager 케이팝 아이돌 앨범 굿즈 K-POP アイドル アルバム グッズ 推し活 娘 韩流 偶像 专辑 周边",
    text: [
      "Albums and goods: KWANGYA SEOUL (광야서울, SM Entertainment's store in Seongsu, Seoul Forest Station); Withmuu (위드뮤 AK플라자홍대) in Hongdae, above Hongik Univ. Station; Ktown4u (케이타운포유 코엑스점) by COEX; Music Korea (뮤직코리아 2호점) in Myeongdong; Makestar Space (메이크스타 스페이스 강남) in Gangnam.",
      "Free: HiKR Ground (하이커그라운드), the Korea Tourism Organization's hall at Cheonggyecheon with K-pop sets to film on; K-Star Road (Apgujeong Rodeo Station), a street of idol bear statues.",
      "Dance: buskers along Hongdae Street (홍대걷고싶은거리), busiest on weekend evenings.",
      "They group well: Seongsu and COEX on one day; Myeongdong, HiKR Ground and Hongdae on another.",
    ].join("\n"),
    source: "https://map.kakao.com",
    by: "",
    checked: CHECKED,
  },
  {
    id: "near-airport",
    title: "A few hours around Incheon Airport",
    words: "layover Incheon Airport before flight hours nearby transit beach spa 인천공항 근처 환승 경유 3시간 을왕리 仁川空港 近く 乗り継ぎ 転機 仁川机场 附近 转机",
    text: "With about three hours to spare: Paradise City (파라다이스시티), an art-filled resort with the Cimer spa (파라다이스시티 씨메르), next to Terminal 1; Inspire Resort (인스파이어 엔터테인먼트 리조트) with its media-art street; or Eulwangni Beach (을왕리해수욕장) and Masian Beach (마시안해변) for the sea and seafood, by bus or a short taxi. Leave luggage at the airport's storage counters first, and be back two to three hours before an international flight. Central Seoul is about an hour each way, so three hours is too tight for it.",
    source: "https://map.kakao.com",
    by: "",
    checked: CHECKED,
  },
  {
    id: "store-medicine",
    title: "Medicine at a convenience store",
    words: "child baby kid fever 아이 아기 해열제 子ども 赤ちゃん 发烧 孩子 medicine convenience store CU GS25 7-Eleven painkiller Tylenol ibuprofen fever cold digestive diarrhea headache pharmacy closed night 편의점 약 상비약 타이레놀 해열제 진통제 감기약 소화제 지사제 コンビニ 薬 解熱剤 鎮痛剤 風邪薬 胃薬 下痢止め 便利店 药 退烧药 止痛药 感冒药 肠胃药 止泻药",
    text: "Convenience stores sell only four kinds of medicine, eleven products in all: a fever and pain reliever (Tylenol, 타이레놀, which is acetaminophen), cold medicine (Pancol A 판콜에이, Panpyrin T 판피린티), digestives (Festal Gold 훼스탈골드, Dr. Bearse 닥터베아제) and pain patches (파스). Name no other product as sold there. The children's Tylenol tablets they used to carry are no longer made: for a child with a fever, go to a pharmacy or call 119 for medical advice (24 hours, interpreters). They do not sell diarrhoea medicine or antacids. For those, for ibuprofen, or for anything else, go to a pharmacy. Cold medicine often contains acetaminophen too, so do not take it together with Tylenol without asking.",
    source: "https://www.mt.co.kr/article/2026122314251057345",
    by: "Money Today (머니투데이)",
    checked: "2026-12-30",
    until: "2027-03-31",
  },
  {
    id: "duty-free",
    title: "Duty-free shops near Myeongdong",
    words: "duty free shop Myeongdong Lotte Shinsegae Shilla 명동 면세점 免税店 明洞 何時まで ロッテ免税店 新世界 新羅 免税店 乐天 新罗",
    text: "Lotte Duty Free Myeongdong (롯데면세점 명동본점) is in the Lotte Department Store building by Euljiro 1-ga Station; Shinsegae Duty Free (신세계면세점 명동점) is by Hoehyeon Station, a few minutes from Myeongdong's main street; Shilla Duty Free (신라면세점 서울점) is by Dongguk Univ. Station. Bring your passport and flight details. Hours change with the season: check the shop's own page the same day.",
    source: "https://map.kakao.com",
    by: "",
    checked: CHECKED,
  },
];

const today = (): string => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

/** Those still true today. */
export const currentFacts = (day = today()): Fact[] => FACTS.filter((f) => !f.until || f.until >= day);
