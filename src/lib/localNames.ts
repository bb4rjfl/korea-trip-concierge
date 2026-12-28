/**
 * What the places we answer about are called in Korean, Japanese and Chinese.
 *
 * A card in Japanese that says "National Museum of Korea" is half a
 * translation, and leaving names to a language model turned 목멱산방 into
 * 木멱산방. These are the names used on the places' own signs and maps, so they
 * are written here and swapped in before anything is translated.
 */

type Local = { ko: string; ja: string; zh: string };

/** English name exactly as our landmark list has it → the others. */
const NAMES: Record<string, Local> = {
  "Inwangsan Night Views": { ko: "인왕산 야경", ja: "仁王山の夜景", zh: "仁王山夜景" },
  "Korean Catholic Martyrs’ Museum": { ko: "한국천주교순교자박물관", ja: "韓国カトリック殉教者博物館", zh: "韩国天主教殉教者博物馆" },
  "KWANGYA@Seoul (SM K-pop store)": { ko: "광야@서울(SM 스토어)", ja: "KWANGYA@Seoul(SMストア)", zh: "KWANGYA@Seoul(SM周边店)" },
  "National Folk Museum of Korea": { ko: "국립민속박물관", ja: "国立民俗博物館", zh: "国立民俗博物馆" },
  "Seoul Museum of Craft Art": { ko: "서울공예박물관", ja: "ソウル工芸博物館", zh: "首尔工艺博物馆" },
  "MMCA Seoul": { ko: "국립현대미술관 서울", ja: "国立現代美術館ソウル館", zh: "国立现代美术馆首尔馆" },
  "Bank of Korea Museum": { ko: "한국은행 화폐박물관", ja: "韓国銀行貨幣博物館", zh: "韩国银行货币博物馆" },
  "Seoul Museum of Art": { ko: "서울시립미술관", ja: "ソウル市立美術館", zh: "首尔市立美术馆" },
  "Lotte Department Store food hall": { ko: "롯데백화점 본점 식품관", ja: "ロッテ百貨店本店フードホール", zh: "乐天百货总店美食馆" },
  "Shinsegae Main Store": { ko: "신세계백화점 본점", ja: "新世界百貨店本店", zh: "新世界百货总店" },
  "Yongsan I'Park Mall": { ko: "용산 아이파크몰", ja: "龍山アイパークモール", zh: "龙山I'Park购物中心" },
  "The Hyundai Seoul": { ko: "더현대 서울", ja: "ザ・現代ソウル", zh: "现代百货首尔店" },
  "Lotte World Mall": { ko: "롯데월드몰", ja: "ロッテワールドモール", zh: "乐天世界购物中心" },
  "Han River Parks (Hangang)": { ko: "한강공원", ja: "漢江公園", zh: "汉江公园" },
  "Cheonggyecheon Stream": { ko: "청계천", ja: "清渓川", zh: "清溪川" },
  "Myeongdong Shopping Street": { ko: "명동 쇼핑거리", ja: "明洞ショッピング街", zh: "明洞购物街" },
  "Hallasan": { ko: "한라산", ja: "漢拏山", zh: "汉拿山" },
  "Bukhansan National Park": { ko: "북한산국립공원", ja: "北漢山国立公園", zh: "北汉山国立公园" },
  "Everland": { ko: "에버랜드", ja: "エバーランド", zh: "爱宝乐园" },
  "Nami Island": { ko: "남이섬", ja: "南怡島", zh: "南怡岛" },
  "Banpo Bridge Moonlight Rainbow Fountain": { ko: "반포대교 달빛무지개분수", ja: "盤浦大橋 月光レインボー噴水", zh: "盘浦大桥月光彩虹喷泉" },
  "Ihwa Mural Village": { ko: "이화벽화마을", ja: "梨花壁画村", zh: "梨花壁画村" },
  "Seoullo 7017": { ko: "서울로 7017", ja: "ソウル路7017", zh: "首尔路7017" },
  "Olympic Park": { ko: "올림픽공원", ja: "オリンピック公園", zh: "奥林匹克公园" },
  "Taejongdae": { ko: "태종대", ja: "太宗台", zh: "太宗台" },
  "Udo (Cow Island, Jeju)": { ko: "우도(제주)", ja: "牛島(済州)", zh: "牛岛(济州)" },
  "Common Ground (Konkuk)": { ko: "커먼그라운드(건대)", ja: "コモングラウンド(建大)", zh: "Common Ground(建大)" },
  "Garden of Morning Calm": { ko: "아침고요수목원", ja: "アチムゴヨ樹木園", zh: "晨静树木园" },
  "Cheomseongdae": { ko: "첨성대", ja: "瞻星台", zh: "瞻星台" },
  "Hwaseong Fortress": { ko: "수원화성", ja: "水原華城", zh: "水原华城" },
  "Seoraksan": { ko: "설악산", ja: "雪岳山", zh: "雪岳山" },
  "Songdo Central Park": { ko: "송도센트럴파크", ja: "松島セントラルパーク", zh: "松岛中央公园" },
  "Seodaemun Prison History Hall": { ko: "서대문형무소역사관", ja: "西大門刑務所歴史館", zh: "西大门刑务所历史馆" },
  "Busan Tower (Diamond Tower, Yongdusan)": { ko: "부산타워(용두산)", ja: "釜山タワー(龍頭山)", zh: "釜山塔(龙头山)" },
  "Seokchon Lake": { ko: "석촌호수", ja: "石村湖", zh: "石村湖" },
  "Noryangjin Fisheries Market": { ko: "노량진수산시장", ja: "鷺梁津水産市場", zh: "鹭梁津水产市场" },
  "Seongsan Ilchulbong (Sunrise Peak, Jeju)": { ko: "성산일출봉(제주)", ja: "城山日出峰(済州)", zh: "城山日出峰(济州)" },
  "Lotte World": { ko: "롯데월드", ja: "ロッテワールド", zh: "乐天世界" },
  "Gyeongbokgung Palace": { ko: "경복궁", ja: "景福宮", zh: "景福宫" },
  "Changdeokgung Palace": { ko: "창덕궁", ja: "昌徳宮", zh: "昌德宫" },
  "Deoksugung Palace": { ko: "덕수궁", ja: "徳寿宮", zh: "德寿宫" },
  "Changgyeonggung Palace": { ko: "창경궁", ja: "昌慶宮", zh: "昌庆宫" },
  "Jongmyo Shrine": { ko: "종묘", ja: "宗廟", zh: "宗庙" },
  "N Seoul Tower": { ko: "N서울타워", ja: "Nソウルタワー", zh: "N首尔塔" },
  "Lotte World Adventure": { ko: "롯데월드 어드벤처", ja: "ロッテワールド", zh: "乐天世界" },
  "COEX Aquarium": { ko: "코엑스 아쿠아리움", ja: "COEXアクアリウム", zh: "COEX水族馆" },
  "Bukchon Hanok Village": { ko: "북촌한옥마을", ja: "北村韓屋村", zh: "北村韩屋村" },
  "Seochon Hanok Village": { ko: "서촌한옥마을", ja: "西村韓屋村", zh: "西村韩屋村" },
  "Seoul Forest": { ko: "서울숲", ja: "ソウルの森", zh: "首尔林" },
  "Dongdaemun Design Plaza (DDP)": { ko: "동대문디자인플라자(DDP)", ja: "東大門デザインプラザ(DDP)", zh: "东大门设计广场(DDP)" },
  "Dongdaemun Design Plaza": { ko: "동대문디자인플라자", ja: "東大門デザインプラザ", zh: "东大门设计广场" },
  "Gwangjang Market": { ko: "광장시장", ja: "広蔵市場", zh: "广藏市场" },
  "Namdaemun Market": { ko: "남대문시장", ja: "南大門市場", zh: "南大门市场" },
  "Tongin Market": { ko: "통인시장", ja: "通仁市場", zh: "通仁市场" },
  "Mangwon Market": { ko: "망원시장", ja: "望遠市場", zh: "望远市场" },
  "War Memorial of Korea": { ko: "전쟁기념관", ja: "戦争記念館", zh: "战争纪念馆" },
  "National Museum of Korea": { ko: "국립중앙박물관", ja: "国立中央博物館", zh: "国立中央博物馆" },
  "National Palace Museum of Korea": { ko: "국립고궁박물관", ja: "国立古宮博物館", zh: "国立古宫博物馆" },
  "MMCA Seoul (National Museum of Modern and Contemporary Art)": { ko: "국립현대미술관 서울", ja: "国立現代美術館ソウル館", zh: "国立现代美术馆首尔馆" },
  "Seoul Museum of Art (SeMA)": { ko: "서울시립미술관", ja: "ソウル市立美術館", zh: "首尔市立美术馆" },
  "Leeum Museum of Art": { ko: "리움미술관", ja: "リウム美術館", zh: "Leeum美术馆" },
  "Amorepacific Museum of Art (APMA)": { ko: "아모레퍼시픽미술관", ja: "アモーレパシフィック美術館", zh: "爱茉莉太平洋美术馆" },
  "The Hyundai Seoul (Yeouido)": { ko: "더현대 서울", ja: "ザ・現代ソウル", zh: "The Hyundai Seoul百货" },
  "Starfield Library (COEX)": { ko: "별마당도서관(코엑스)", ja: "ピョルマダン図書館(COEX)", zh: "星空图书馆(COEX)" },
  "Kukje Gallery": { ko: "국제갤러리", ja: "国際ギャラリー", zh: "国际画廊" },
  "Gallery Hyundai": { ko: "갤러리현대", ja: "ギャラリー現代", zh: "现代画廊" },
  "Horim Museum Sinsa": { ko: "호림박물관 신사분관", ja: "湖林博物館 新沙分館", zh: "湖林博物馆新沙分馆" },
  "Songeun Art Space": { ko: "송은", ja: "ソンウン(SONGEUN)", zh: "松隐(SONGEUN)" },
  "K Museum of Contemporary Art": { ko: "K현대미술관", ja: "K現代美術館", zh: "K现代美术馆" },
  "Jogyesa Temple": { ko: "조계사", ja: "曹渓寺", zh: "曹溪寺" },
  "Bongeunsa Temple": { ko: "봉은사", ja: "奉恩寺", zh: "奉恩寺" },
  "Gwanghwamun Square": { ko: "광화문광장", ja: "光化門広場", zh: "光化门广场" },
  "Myeongdong Cathedral": { ko: "명동성당", ja: "明洞聖堂", zh: "明洞圣堂" },
  "Haeundae Beach": { ko: "해운대해수욕장", ja: "海雲台ビーチ", zh: "海云台海水浴场" },
  "Gwangalli Beach": { ko: "광안리해수욕장", ja: "広安里ビーチ", zh: "广安里海水浴场" },
  "Gamcheon Culture Village": { ko: "감천문화마을", ja: "甘川文化村", zh: "甘川文化村" },
  "Jagalchi Market": { ko: "자갈치시장", ja: "チャガルチ市場", zh: "札嘎其市场" },
  "Haedong Yonggungsa Temple": { ko: "해동용궁사", ja: "海東龍宮寺", zh: "海东龙宫寺" },
  "Seongsan Ilchulbong": { ko: "성산일출봉", ja: "城山日出峰", zh: "城山日出峰" },
  "Bulguksa Temple": { ko: "불국사", ja: "仏国寺", zh: "佛国寺" },
  // The course builder's own stops, as it titles them.
  "Gyeongbokgung Palace (+ hanbok)": { ko: "경복궁(한복 체험)", ja: "景福宮(韓服体験)", zh: "景福宫(韩服体验)" },
  "Changdeokgung + Secret Garden": { ko: "창덕궁·후원", ja: "昌徳宮・後苑", zh: "昌德宫·后苑" },
  "Ikseon-dong hanok cafés": { ko: "익선동 한옥 카페", ja: "益善洞の韓屋カフェ", zh: "益善洞韩屋咖啡馆" },
  "Tongin Market (coin lunchbox)": { ko: "통인시장(엽전 도시락)", ja: "通仁市場(コイン弁当)", zh: "通仁市场(铜钱便当)" },
  "Gwangjang Market street food": { ko: "광장시장 먹거리", ja: "広蔵市場の屋台グルメ", zh: "广藏市场小吃" },
  "Cheong Wa Dae (Blue House)": { ko: "청와대", ja: "青瓦台", zh: "青瓦台" },
  "Cheong Wa Dae": { ko: "청와대", ja: "青瓦台", zh: "青瓦台" },
  "N Seoul Tower (Namsan)": { ko: "N서울타워(남산)", ja: "Nソウルタワー(南山)", zh: "N首尔塔(南山)" },
  "Myeongdong shopping + street food": { ko: "명동 쇼핑·길거리 음식", ja: "明洞ショッピングと屋台", zh: "明洞购物和街头小吃" },
  "Olive Young flagship (K-beauty haul)": { ko: "올리브영 플래그십", ja: "オリーブヤング旗艦店", zh: "Olive Young旗舰店" },
  "Namsangol Hanok Village": { ko: "남산골한옥마을", ja: "南山コル韓屋村", zh: "南山谷韩屋村" },
  "K-pop goods shops": { ko: "K-pop 굿즈숍", ja: "K-POPグッズショップ", zh: "K-pop周边店" },
  "인생네컷 / profile photo studio": { ko: "인생네컷·프로필 사진관", ja: "人生4カット・プロフィール写真館", zh: "人生四格·证件照馆" },
  "Nail art studio": { ko: "네일아트숍", ja: "ネイルアートサロン", zh: "美甲店" },
  "Hongdae shopping & busking street": { ko: "홍대 쇼핑·버스킹 거리", ja: "弘大ショッピングとバスキング通り", zh: "弘大购物与街头表演街" },
  "Yeonnam-dong café street": { ko: "연남동 카페거리", ja: "延南洞カフェ通り", zh: "延南洞咖啡街" },
  "Korean BBQ + somaek": { ko: "삼겹살과 소맥", ja: "韓国焼肉とソメク", zh: "韩式烤肉配烧啤" },
  "Hair & makeup salon": { ko: "헤어·메이크업숍", ja: "ヘアメイクサロン", zh: "美发化妆店" },
  "K-beauty derma/aesthetic (info only)": { ko: "K-뷰티 피부관리(정보만)", ja: "K-ビューティー皮膚ケア(情報のみ)", zh: "K-beauty皮肤管理(仅供参考)" },
  "Garosu-gil (Sinsa) boutiques & cafés": { ko: "가로수길 숍·카페", ja: "カロスキルのブティックとカフェ", zh: "林荫道精品店与咖啡馆" },
  "COEX Aquarium + Starfield Library": { ko: "코엑스 아쿠아리움·별마당도서관", ja: "COEXアクアリウムとピョルマダン図書館", zh: "COEX水族馆与星空图书馆" },
  "Lotte World theme park": { ko: "롯데월드", ja: "ロッテワールド", zh: "乐天世界" },
  "Lotte World Tower – Seoul Sky": { ko: "롯데월드타워 서울스카이", ja: "ロッテワールドタワー ソウルスカイ", zh: "乐天世界塔首尔天空" },
  "Seongsu café & concept-store street": { ko: "성수 카페·편집숍 거리", ja: "聖水カフェ・コンセプトストア通り", zh: "圣水咖啡与概念店街" },
  "Han River park (picnic + chimaek)": { ko: "한강공원(피크닉·치맥)", ja: "漢江公園(ピクニックとチメク)", zh: "汉江公园(野餐与炸鸡啤酒)" },
  "Han River park": { ko: "한강공원", ja: "漢江公園", zh: "汉江公园" },
  "HYBE / agency streets (Yongsan)": { ko: "하이브·기획사 거리(용산)", ja: "HYBE・芸能事務所通り(龍山)", zh: "HYBE·经纪公司街(龙山)" },
  "Dongdaemun (DDP + night malls)": { ko: "동대문(DDP·야간 쇼핑몰)", ja: "東大門(DDPと夜のファッションビル)", zh: "东大门(DDP与夜间商场)" },
  "Jjimjilbang (Korean spa)": { ko: "찜질방", ja: "チムジルバン(韓国式サウナ)", zh: "汗蒸幕" },
  "Chimaek (fried chicken + beer)": { ko: "치맥(치킨과 맥주)", ja: "チメク(チキンとビール)", zh: "炸鸡啤酒" },
  "Ihwa Mural Village + Naksan Wall": { ko: "이화벽화마을·낙산성곽", ja: "梨花壁画村と駱山城郭", zh: "梨花壁画村与骆山城墙" },
  "Cheonggyecheon Stream walk": { ko: "청계천 산책", ja: "清渓川の散歩", zh: "清溪川散步" },
  "Euljiro 'Hipjiro' bars": { ko: "을지로 힙지로 술집", ja: "乙支路「ヒップチロ」のバー", zh: "乙支路酒吧街" },
  "Gwangalli Beach & Gwangan Bridge": { ko: "광안리해수욕장·광안대교", ja: "広安里ビーチと広安大橋", zh: "广安里海滩与广安大桥" },
  "Jagalchi Market & Nampo (BIFF)": { ko: "자갈치시장·남포동(BIFF)", ja: "チャガルチ市場と南浦洞(BIFF)", zh: "札嘎其市场与南浦洞(BIFF)" },
  "Taejongdae cliffs + Danubi tram": { ko: "태종대·다누비열차", ja: "太宗台とタヌビ列車", zh: "太宗台与Danubi小火车" },
  "Oryukdo Skywalk": { ko: "오륙도 스카이워크", ja: "五六島スカイウォーク", zh: "五六岛天空步道" },
  "Seomyeon eats & nightlife": { ko: "서면 맛집·밤거리", ja: "西面グルメとナイトライフ", zh: "西面美食与夜生活" },
  "Dwaeji-gukbap (Busan pork soup)": { ko: "돼지국밥", ja: "テジクッパ(豚肉スープご飯)", zh: "猪肉汤饭" },
  "Milmyeon / fresh hoe by the bay": { ko: "밀면·바닷가 회", ja: "ミルミョンと海辺の刺身", zh: "小麦冷面与海边生鱼片" },
  "Huinnyeoul Culture Village": { ko: "흰여울문화마을", ja: "ヒンヨウル文化村", zh: "白滩文化村" },
  "Songdo Beach & Cloud Trails cable car": { ko: "송도해수욕장·해상케이블카", ja: "松島海水浴場と海上ケーブルカー", zh: "松岛海滩与海上缆车" },
  "Gukje Market & BIFF eats": { ko: "국제시장·BIFF 먹거리", ja: "国際市場とBIFFグルメ", zh: "国际市场与BIFF小吃" },
  "Spa Land Centum (jjimjilbang)": { ko: "스파랜드 센텀시티", ja: "スパランド センタムシティ", zh: "Spa Land Centum City汗蒸" },
  "Yongdusan Park & Diamond Tower": { ko: "용두산공원·부산타워", ja: "龍頭山公園と釜山タワー", zh: "龙头山公园与釜山塔" },
  "Seongsan Ilchulbong (Sunrise Peak)": { ko: "성산일출봉", ja: "城山日出峰", zh: "城山日出峰" },
  "Manjanggul Cave": { ko: "만장굴", ja: "万丈窟", zh: "万丈窟" },
  "Udo (Cow Island)": { ko: "우도", ja: "牛島", zh: "牛岛" },
  "Seopjikoji": { ko: "섭지코지", ja: "ソプチコジ", zh: "涉地可支" },
  "Cheonjiyeon Falls": { ko: "천지연폭포", ja: "天地淵瀑布", zh: "天地渊瀑布" },
  "Jusangjeolli Cliffs": { ko: "주상절리대", ja: "柱状節理帯", zh: "柱状节理带" },
  "O'sulloc Tea Museum": { ko: "오설록 티뮤지엄", ja: "オソルロクティーミュージアム", zh: "雪绿茶博物馆" },
  "Hyeopjae Beach": { ko: "협재해수욕장", ja: "挟才ビーチ", zh: "挟才海水浴场" },
  "Hallasan day hike": { ko: "한라산 등산", ja: "漢拏山登山", zh: "汉拿山登山" },
  "Dongmun Market + black-pork street": { ko: "동문시장·흑돼지거리", ja: "東門市場と黒豚通り", zh: "东门市场与黑猪肉街" },
  "Jeju black pork / galchi / abalone": { ko: "제주 흑돼지·갈치·전복", ja: "済州の黒豚・タチウオ・アワビ", zh: "济州黑猪肉·带鱼·鲍鱼" },
  "Camellia Hill garden": { ko: "카멜리아힐", ja: "カメリアヒル", zh: "山茶花之丘" },
  "Yongduam (Dragon Head Rock) & Iho Tewoo": { ko: "용두암·이호테우해변", ja: "龍頭岩とイホテウ海辺", zh: "龙头岩与梨湖海边" },
  "Saryeoni Forest trail": { ko: "사려니숲길", ja: "サリョニの森道", zh: "思连伊林荫路" },
  "Hamdeok Seowoo Beach": { ko: "함덕해수욕장", ja: "咸徳ビーチ", zh: "咸德海水浴场" },
  "Seokguram Grotto": { ko: "석굴암", ja: "石窟庵", zh: "石窟庵" },
  "Daereungwon Tomb Complex (Cheonmachong)": { ko: "대릉원(천마총)", ja: "大陵苑(天馬塚)", zh: "大陵苑(天马冢)" },
  "Cheomseongdae Observatory": { ko: "첨성대", ja: "瞻星台", zh: "瞻星台" },
  "Donggung Palace & Wolji Pond": { ko: "동궁과 월지", ja: "東宮と月池", zh: "东宫与月池" },
  "Woljeonggyo Bridge": { ko: "월정교", ja: "月精橋", zh: "月精桥" },
  "Hwangnidan-gil café street": { ko: "황리단길 카페거리", ja: "皇理団通りカフェ街", zh: "皇理团路咖啡街" },
  "Gyeongju National Museum": { ko: "국립경주박물관", ja: "国立慶州博物館", zh: "国立庆州博物馆" },
  "Bomun Lake resort & cherry road": { ko: "보문호·벚꽃길", ja: "普門湖と桜並木", zh: "普门湖与樱花路" },
  "Yangdong Folk Village": { ko: "양동마을", ja: "良洞民俗村", zh: "良洞民俗村" },
  "Gyeongju ssambap & hwangnam-bread": { ko: "경주 쌈밥·황남빵", ja: "慶州サムパプと皇南パン", zh: "庆州包饭与皇南饼" },
  "Gwanghwamun": { ko: "광화문", ja: "光化門", zh: "光化门" },
  "Namsan": { ko: "남산", ja: "南山", zh: "南山" },
  "Ikseon": { ko: "익선동", ja: "益善洞", zh: "益善洞" },
  "Ihwa-dong": { ko: "이화동", ja: "梨花洞", zh: "梨花洞" },
  "Hannam": { ko: "한남", ja: "漢南", zh: "汉南" },
  "Yongsan": { ko: "용산", ja: "龍山", zh: "龙山" },
  "Euljiro": { ko: "을지로", ja: "乙支路", zh: "乙支路" },
  "Sinsa": { ko: "신사", ja: "新沙", zh: "新沙" },
  "Seochon": { ko: "서촌", ja: "西村", zh: "西村" },
  "Gwangalli": { ko: "광안리", ja: "広安里", zh: "广安里" },
  "Seomyeon": { ko: "서면", ja: "西面", zh: "西面" },
  "Nampo": { ko: "남포동", ja: "南浦洞", zh: "南浦洞" },
  Myeongdong: { ko: "명동", ja: "明洞", zh: "明洞" },
  Hongdae: { ko: "홍대", ja: "弘大", zh: "弘大" },
  Gangnam: { ko: "강남", ja: "江南", zh: "江南" },
  Itaewon: { ko: "이태원", ja: "梨泰院", zh: "梨泰院" },
  Insadong: { ko: "인사동", ja: "仁寺洞", zh: "仁寺洞" },
  "Ikseon-dong": { ko: "익선동", ja: "益善洞", zh: "益善洞" },
  Seongsu: { ko: "성수", ja: "聖水", zh: "圣水" },
  Yeouido: { ko: "여의도", ja: "汝矣島", zh: "汝矣岛" },
  Jamsil: { ko: "잠실", ja: "蚕室", zh: "蚕室" },
  Dongdaemun: { ko: "동대문", ja: "東大門", zh: "东大门" },
  Jongno: { ko: "종로", ja: "鍾路", zh: "钟路" },
  "Seoul Station": { ko: "서울역", ja: "ソウル駅", zh: "首尔站" },
  "Incheon Airport": { ko: "인천공항", ja: "仁川空港", zh: "仁川机场" },
  Haeundae: { ko: "해운대", ja: "海雲台", zh: "海云台" },
  Cheonggyecheon: { ko: "청계천", ja: "清渓川", zh: "清溪川" },
  Changdeokgung: { ko: "창덕궁", ja: "昌徳宮", zh: "昌德宫" },
  Gyeongbokgung: { ko: "경복궁", ja: "景福宮", zh: "景福宫" },
  Bukchon: { ko: "북촌", ja: "北村", zh: "北村" },
};

const ORDERED = Object.keys(NAMES).sort((a, b) => b.length - a.length);
/** Whole names only: "Gangnamdaero" is a road, not 강남 with a tail. */
const ANY = new RegExp(`(?<![A-Za-z])(?:${ORDERED.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![A-Za-z])`, "g");
const BACK = new Map<string, string>();
const plain = (s: string): string => s.toLowerCase().replace(/[\s·・()（）]/g, "");
for (const [en, l] of Object.entries(NAMES)) {
  for (const n of [l.ko, l.ja, l.zh]) {
    BACK.set(plain(n), en);
    BACK.set(plain(n.replace(/[(（].*$/, "")), en);
  }
}

/** The English name for one of ours, so a button we labelled in Japanese finds its place again. */
export function englishNameOf(name: string): string | undefined {
  return BACK.get(plain(name ?? ""));
}

/** What to type into a Korean service for one of our places, whatever language it was named in. */
export function koreanNameOf(name: string): string | undefined {
  const bare = (name ?? "").trim();
  const en = NAMES[bare] ? bare : (englishNameOf(bare) ?? ORDERED.find((n) => plain(n) === plain(bare) || plain(n.replace(/\s*\(.*$/, "")) === plain(bare)));
  return en ? NAMES[en]?.ko.replace(/\s*\(.*$/, "") : undefined;
}

const CITY: Record<string, Local> = {
  Seoul: { ko: "서울", ja: "ソウル", zh: "首尔" },
  Busan: { ko: "부산", ja: "釜山", zh: "釜山" },
  Jeju: { ko: "제주", ja: "済州", zh: "济州" },
  Gyeongju: { ko: "경주", ja: "慶州", zh: "庆州" },
  Incheon: { ko: "인천", ja: "仁川", zh: "仁川" },
  Suwon: { ko: "수원", ja: "水原", zh: "水原" },
  Sokcho: { ko: "속초", ja: "束草", zh: "束草" },
  Yongin: { ko: "용인", ja: "龍仁", zh: "龙仁" },
  Gapyeong: { ko: "가평", ja: "加平", zh: "加平" },
};

export const cityName = (en: string, lang: "ko" | "ja" | "zh"): string | undefined => CITY[en]?.[lang];

/** Our places' names in the reader's language. Links are left alone. */
export function withLocalNames(text: string, lang: string): string {
  if (lang !== "ko" && lang !== "ja" && lang !== "zh") return text;
  let out = text
    // Links, and address lines: "Junggu 明洞 9-gil 12" is an address in no language.
    .split(/(\]\([^)\s]+\)|^[ \t]*📍 (?!\*)[^\n]*\d[^\n]*$)/m)
    .map((part, i) => (i % 2 ? part : part.replace(ANY, (en) => NAMES[en]?.[lang] ?? en)))
    .join("");
  // "釜山" beside a name already in the reader's script.
  out = out.replace(/(?<=[가-힣一-鿿ぁ-ヿ]) \((Seoul|Busan|Jeju|Gyeongju|Incheon|Suwon|Sokcho|Yongin|Gapyeong)\)/g, (_, c: string) => `(${CITY[c][lang]})`);
  out = out.replace(/(?<=[가-힣一-鿿ぁ-ヿ]), (Seoul|Busan|Jeju|Gyeongju|Incheon|Suwon|Sokcho)(?=\*\*)/g, (_, c: string) => ` (${CITY[c][lang]})`);
  // The city in a heading of ours: "🎉 **On around Seoul 12/28–01/04**", "no festival in Busan for".
  out = out.replace(/(?<=🎉 \*\*On around |lists no festival in )(Seoul|Busan|Jeju|Gyeongju|Incheon|Suwon|Sokcho)(?= )/g, (_, c: string) => CITY[c][lang]);
  // "Myeongdong (명동)" needs no gloss for someone reading Korean.
  return out.replace(/([가-힣一-鿿ぁ-ヿ]{2,}) \(\1\)/g, "$1");
}
