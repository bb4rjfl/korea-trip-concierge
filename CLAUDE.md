# CLAUDE.md — Korea Trip Concierge (프로젝트 헌법)

> 이 파일은 Claude Code가 **매 세션 자동으로 읽는** 최상위 컨텍스트다.
> 작업 시작 전 반드시 이 파일과 `docs/` 의 관련 문서를 먼저 읽고, **맥락을 잃지 않도록** 한다.
> 규칙이 바뀌면 이 파일과 `docs/`를 **그 즉시 갱신**한다. (R-DOC 참조)

---

## 0. 이 프로젝트가 뭔가 (한 문단)

**Korea Trip Concierge** 는 방한 외국인이 한국에서 막히는 지점(교통·결제·인증·장소탐색)을 한 번에 해결하는 **MCP 서버**다. 카카오 **Agentic Player 10** 공모전 출품작이며, **PlayMCP**에 등록되어 카카오톡/Kakao Tools 사용자에게 노출된다. **목표는 본선 진출 후 대상(1등) 수상.**

핵심 차별점: 외국인이 못 푸는 "한국 특수 맥락"(T머니, 환승, 해외카드 결제 가능 매장, 실시간 버스 위치)을 **영어로 구조화**해 제공하고, **사용자가 텍스트를 매번 길게 안 써도 버튼/선택지를 눌러 이어가도록** 설계한다.

---

## 1. 작업 시작 전 필독 순서 (매 세션)

1. **이 파일(CLAUDE.md)** — 전체 맥락·규칙 진입점
2. `docs/00_service_overview.md` — 🟢 서비스 총정리 + MCP 작동원리 + 11개 도구 흐름 (전체 그림이 필요할 때)
3. `docs/01_kakao_playmcp_rules.md` — ⭐ 카카오 PlayMCP 개발가이드 + 심사정책 (반려 방지, 절대 규칙)
4. `docs/02_product_spec.md` — 제품 정의 + 통합 툴 스펙 (무엇을 만드나)
5. `docs/03_tool_contracts.md` — 각 툴의 입출력 계약 (JSON, 구현 기준)
6. `docs/04_ux_interaction.md` — "버튼/선택지로 이어가기" 응답 패턴 (UX 핵심)
7. `docs/05_working_agreement.md` — 작업 방식·코딩 규칙·정의(DoD)
8. `docs/06_decision_log.md` — 결정 이력 (왜 이렇게 했나)
9. `docs/07_progress.md` — 진행 상황·다음 할 일 (세션 간 연속성)

> 관련 없는 단순 작업이면 1·7만 읽어도 되지만, **기능을 추가/변경할 때는 1~6을 모두** 확인한다. 전체 그림이 필요하면 `docs/00`.

---

## 2. 절대 어기면 안 되는 규칙 (요약 — 전문은 docs/01)

- ❌ 서버명·툴명에 `kakao` 금지 (대소문자·위치 불문)
- ✅ MCP 버전 `2025-03-26` ~ `2025-11-25`, **Streamable HTTP**, **Remote**, **Stateless 권장**
- ✅ 툴 **3~10개** (최대 20), 이름 `A-Z a-z 0-9 _ -` 1~128자, 대소문자 구분
- ✅ 모든 툴 `name / description / inputSchema / annotations(5종 전부)` 채움
- ✅ description **영문**, 1,024자 이내, 서비스명(Korea Trip Concierge) 포함
- ✅ 응답은 **Markdown TextContent**, **24k 초과 금지**, API JSON 원문 금지(정제)
- ✅ 성능 **평균 100ms / p99 3,000ms**, 외부 API는 타임아웃·캐싱
- ❌ 광고 유도·상업적 링크 과다·리워드 금지
- ❌ 개인정보 6종(주민/면허/여권/외국인등록/카드/계좌) 수집·전송 금지
- ❌ "LLM이 웹검색만으로 가능한 기능"만 제공 금지 → **실시간/연동/구조화 가치 필수**
- ❌ Zapier 등 자동생성 MCP·제3자 서비스 인증정보 사용 금지
- 🛑 **푸시 알림 불가**: MCP는 요청-응답만. 서버가 먼저 못 부른다 → 모든 "알림"은 **사용자 조회(또는 버튼 재호출)**로 설계 (docs/04)

---

## 3. 핵심 워크플로우 규칙

- **R-LOCAL**: 모든 기능은 로컬에서 **MCP Inspector 통과** 후에만 KC 배포.
- **R-AMD64**: Docker 이미지는 `linux/amd64`로 빌드 (`docker build --platform linux/amd64`). arm64 = 활성화 실패.
- **R-DEPLOY**: 배포는 **Git 소스 빌드**(public repo + 루트 Dockerfile) 기본.
- **R-DOC**: 규칙/스펙/결정이 바뀌면 **같은 PR에서** 해당 docs와 `06_decision_log`·`07_progress`를 갱신. 문서 갱신 없는 기능 변경 금지.
- **R-TIMELINE**: 일정은 "7/7 심사요청 마감"에서 역산. 6월 말 1차 배포+심사요청 목표.

---

## 4. 슬래시 커맨드 (Claude Code)

- `/sync` — 세션 시작 시 docs 전체를 빠르게 재확인하고 progress를 요약
- `/check` — 응모 전 카카오 규칙 준수 체크리스트 점검 (docs/01 §9)
- `/newtool` — 새 툴 추가 시 스펙·계약·문서·테스트를 일관되게 생성
- `/handoff` — 세션 종료 시 progress·decision_log 갱신 후 다음 할 일 정리

(정의는 `.claude/commands/` 참조)

---

## 5. 기술 스택 (확정 — D-004/D-005)

- 언어/런타임: **TypeScript + Node.js 22**, MCP 공식 SDK `@modelcontextprotocol/sdk` v1.29 (확정 D-004)
- 전송: **Streamable HTTP, Stateless** (요청마다 server+transport 생성, 세션 없음). 엔트리 `src/server.ts`(express 5, `POST /mcp`).
- 공통 인프라: `src/lib/` — 24k 가드·칩 푸터·네이밍 린트·timeout fetch·TTL 캐시.
- 데이터 전략: **모든 툴 공공 API 실연동 지향**(확정 D-005). 키 미발급 시 graceful "미연동" 응답, 지식툴 3종은 큐레이션 실동작.
- 배포: Dockerfile(`linux/amd64`, 루트) → GitHub(public) → PlayMCP in KC Git 소스 빌드
- 데이터 소스: 서울 실시간 버스(TOPIS/data.go.kr), 한국관광공사 TourAPI(영문), 경로 ODsay — 키 발급 TODO

---

## 6. 현재 상태

- [x] 공모전 규칙·심사정책 정독 및 문서화
- [x] 아이디어 통합 확정 (Concierge + K-Pass Finder + K-Bus Companion → 단일 서버)
- [x] 런타임/데이터전략 확정 (D-004/D-005) + **TS MCP 서버 구축** — **11툴**(D-006, 권장10 초과→유지), 지식툴 3종 즉시동작 + **API툴 8종 실데이터 검증**, **다국어 en/ja/zh/ko**(D-008), UI/UX·구조 하드닝(로마자화·날씨통합·타이틀정제), build/**87 tests**/서버 end-to-end 통과
- [x] **public GitHub repo**: https://github.com/bb4rjfl/korea-trip-concierge
- [x] 대화 예시 3개(docs/09) + API 키 발급 가이드(docs/08) + 핸드오프(docs/10) 작성
- [x] **API 키 발급·저장**(.env)+실연동 검증 — TourAPI다국어/TAGO/ODsay/VisitJeju/날씨/지하철/**POI(네이버+Foursquare 영문변환)**. 99 tests.
- [x] **KC 배포 Active + 키 주입 완료(B2)** — 컨테이너 이미지(ghcr 비공개), ID 638, `https://korea-trip-concierge.playmcp-endpoint.kakaocloud.io/mcp`. sources 전부 true.
- [x] **대규모 강화(2026-06-26)**: 시나리오 107개 점검→수정(C1~C9) + `fuzzy.ts`(did-you-mean·인천공항) + `intercity.ts`(도시간 그라운딩) + `landmarks.ts`(명소 영업시간 D-014) + 기상특보·국문 TourAPI 커버리지 + findStore 재정의(D-013) + 지하철 3모드(D-012) + 동네 8→21. **117 tests, 라이브검증 12/12 PASS.**
- [x] **VisitSeoul 통합(2026-06-26, D-015)**: 키 발급 → `src/lib/sources/visitseoul.ts`. **searchPlaceForeigner 서울 메인 소스**(비식음=VisitSeoul 공식 영어 큐레이션, 식음=POI, 빈 곳=TourAPI 그라운딩) + **getNowInfo 서울 임의장소 영업시간/지하철 폴백**(C7 확장). **129 tests, 라이브 e2e 7/7 PASS.**
- [x] **UI/UX 240시나리오 테스트→수정(2026-06-26)**: R1~R8 must-fix + Y1~Y22 should-fix 대부분(docs/17). fuzzy 가드·matchAreaName 등.
- [x] **페인포인트 리서치→신툴+강화(2026-06-26, D-016)**: 4 에이전트 리서치(docs/18) → **`explainKoreanService`(12번째 툴)**=한국 본인인증/시스템 장벽 내비(택시/배달/예약/결제/가입/SIM/세금환급/입국/응급/키오스크, twin 패턴+1330) + explainPayment 대확장 + getNowInfo 공휴일(`holidays.ts`) + 메뉴 채식/findStore 응급/교통 네이버팁.
- [x] **UI/UX 테스트 v2·v3 → 전부 수정·배포검증(2026-06-27)**: v2(docs/19) N1~N10(KakaoTalk오매칭·ATM성인업소·language enum·브릿지칩·채식 소/닭 등) + v3(docs/20) **F1**(병원결제)·**F2**(Lotte 후보칩) + **build-SHA 신선도 신호**(헬스 `build`=커밋SHA). **~190 tests, 라이브 6/6 PASS, `build:2429b18` 배포확인.**
- [x] **v4 폴리시 마무리 + 콘텐츠 확대(2026-06-27, D-017)**: docs/20 잔여 폴리시(P2 explainPayment 상황별 브릿지칩·Hallasan 야간 오라벨·P7 메뉴 vegan egg/dairy·P5/P6 explainKoreanService·N12 not-found 검색칩·N11 이미지 노이즈 제거) + **콘텐츠**(메뉴 +13 부산/제주/명물, 명소 27→36 +CJK, 동네 21→26, 제주 대표명소 시딩). **N8=라이브 정상**. **커밋 `ad37b6b` 배포·라이브검증 27/0 PASS**(프로토콜 컴플라이언스 포함=Inspector 필요분 충족).
- [x] **콘텐츠 라운드①(D-018) + UI/UX v4 테스트→수정(D-019) (2026-06-27)**: ① explainKoreanService **+티켓팅**(11서비스, K-pop), 메뉴 +6, 명소 36→43, 동네 26→29. ② v4 테스트(docs/22, 백그라운드 에이전트)="**submission-ready, fix one bug**"(회귀 전부 유지·안전 클린·D-017 12/13 라이브) → **수정 4종**: P-V1🔴(콩국수 broth 오플래그→bone), P-V2(이벤트 강등 + Seoul must-see 시딩), P-V3(비서울 지오코딩+findPlaceInText), P-V4(필수시설 노이즈필터). **206 tests green.** **배포·라이브검증 완료: `7e1b0c8` 18/0 + `ce630d0`(P-V2 시딩) 확인.**
- [x] **완성도 라운드(2026-06-27, D-020)**: 저우선 잔여(P3 temple-stay 라우팅·Jamsil 면책·P4 특정업소 투명안내) + 콘텐츠(explainKoreanService **+은행/송금**=12서비스, explainPayment +찜질방, 메뉴 +6, 명소 43→50, 동네 29→32). 부수: 가입 매처 bare `account` 충돌 제거. **212 tests green.** **배포·라이브검증 완료: `3660698` 14/0 PASS.**
- [x] **콘텐츠 라운드②(2026-06-27, D-021)**: **다도시 must-see 시딩**(Seoul→Busan/Jeju/Gyeongju), 명소 50→55, 동네 32→35, 메뉴 +3. 배포·검증 `9d35679` 11/0.
- [x] **UI/UX v5 테스트→수정(2026-06-28, D-022)**: v5(docs/23, 에이전트, 9d35679)="**PASS, ship-ready**"(🔴0/🟡3/🟢4, 회귀0, 안전클린, P-V1 수정확인) → **수정 5종**: V1(online 자기칩 라우팅)·V2(콜드 타임아웃 시드유지)·V3(CJK/가나 도시)·V4(도시개요 Busan/Seoul)·V5(한글 노선명). **219 tests green.** **배포·라이브검증 완료: `d1aadaf` 10/0 PASS.**
- [x] **v6 최종게이트→GO(2026-06-28, D-023/D-024)**: 제출 전 300시나리오 테스트(docs/24). 1차 partial 발견 V6-1(냉면 채식)·V6-2(简济州/繁观光 CJK)·V6-3(getJejuInfo limit 클램프) 수정→재배포→**재실행 = "GO for submission"**(🔴0, v1~v6 회귀 유지, 안전 클린, 버킷 A150·C60 완성). 잔여 마이너 마무리: N13(findStore area optional=**12툴 전부 -32602 무누출**)·N14(getNowInfo 에코 slice=PII위생)·🟢(시딩 동의어). **224 tests green.** **배포·검증 완료: `11bdba8` + 인라인 ~297시나리오 GO(실발견 0, N13 클리어, 안전 클린, 회귀 0).** 🎯 **빌드 제출준비 완료(GO).** (심사요청은 사용자 결정 대기.)
- [x] **실환경 MCP 테스트(2026-06-29)**: 도구함+커넥터 연결 → 이 세션에 `koreatrip-*` 13툴 → **프로덕션 경로(도구함 프록시→KC)로 18콜 전부 PASS**(직접 테스트와 100% 동일). 가장 현실적인 테스트 surface 확보. (메모리=시나리오 테스트 전 허용요청 규칙.)
- [x] **신툴 페르소나 코스(대폭 강화) + BM 분석(2026-06-29, D-025)**: **`recommendTripCourse`(13번째 툴)** + **`src/lib/courses.ts`**(조합엔진+시그니처). **조합 페르소나**("20s woman, foodie")·**기간**(반나절/1일/2일)·테마·위치 → 태깅 서울스팟 35·7페르소나 테마맵 기반 일자/시간블록 동선 + 스왑대안 + 기존툴 칩연결. **1-day 시그니처 골든코스 5**(하이브리드). 데이터=빌드타임 큐레이션(D-009 안전). 시술/의료 info-only(의료법). **Phase 2 완료**: 부산10·제주11 스팟 + 도시인식 엔진(Seoul/Busan/Jeju) + 3-day(4+→3day) + couple 시그니처(총6); 3대도시 외만 steer. **240 tests green.** **BM 분석**: MCP 내 직접 광고·예약커미션=규칙위반(§3-5/§4)+의료법, BM은 별도 트랙(docs/07 수익화 로드맵). ✅ **배포·검증 완료**(라이브 `build:7fd81c2`, Busan 2-day 조합 페르소나 라이브 확인).
- [x] 🚌 **서울버스 키 해금 + 구현 + 배포·검증 완료(2026-06-29, D-026)**: ws.bus.go.kr headerCd=0(몇 주 error30 전파지연 해소) → `src/lib/sources/seoul.ts`(getBusRouteList→getStaionByRoute→getLowArrInfoByStId arrmsg1) + trackBusArrival 서울분기 + 빈-itemList 3회 재시도. **247 tests green.** ✅ **라이브 `build:7fd81c2` 배포 + KC 프로덕션 경로 검증 완료**: `koreatrip-trackBusArrival {Seoul,143,신사역}`→"Arriving now" 실시간 동작(로컬IP throttle과 달리 KC egress 정상). 키 미재잠금 재확인.
- [x] **A+B+C+TourAPI 완료(2026-06-29, D-027~D-030)**: **A** 서울버스↔여정 통합(route→track 원탭, dropOffStop optional+서울 노선위치 모드). **B** 코스 Phase3(경주 4번째 도시 11스팟+부산/제주 추가=총 76·페르소나 10). **C** 템플스테이 프라이머. **TourAPI(D-027)** 법정동공지=영향 없음. ✅ 배포·라이브검증 완료.
- [x] **칩 렌더링 대발견 + UX/콘텐츠 강화(2026-06-30, D-031~D-037)**: 🟢 **카카오 AI채팅 실측(Chrome MCP로 playmcp 직접구동)**: 호스트 LLM이 응답 paraphrase하며 "Tap to continue" 칩 누락 입증 → **footer에 조합 LLM 명시 지시문(D-033)** 추가 → **칩 라이브 생존**(전 도구). **맵링크 네이버+카카오(카카오 우선, D-032)**. **맥락 칩 통일**(getAreaGuide/searchPlaceForeigner/getNowInfo 동네·장소명 박기, D-031/D-035/D-037). **서울 도보해설관광 무료 다국어 프라이머+🚶칩(D-034)**. **콜드스타트 예열 warmup.ts(D-036)**. **메뉴 +6=81(D-037)**. 부수: 카카오맵 MCP는 외국인쿼리=우리/일반=카카오맵(올바른 특화, 대회는 단독제출). **266 tests green, 라이브 검증 완료.** ⏳ getNowInfo칩·메뉴는 재배포 후 라이브 반영.
- [x] **종합검토 + 운영 하드닝 + 대표이미지(2026-07-03, D-038)**: 최종 심사 전 서비스 전반 검토(목적적합성·가치·심사기준·1등경쟁력·리스크) + 구조/데이터플로우 도식. **하드닝**: getTransitRoute 전 경로에 **카카오/네이버맵 길찾기 딥링크**(ODsay egress-IP 의존 완충) + **`/egress-ip` 진단**. **코스 원클릭 길찾기**(route칩 첫 2스톱명). 서울스팟+3. 대표이미지 v1 확정 + 콘솔 설명·예시 갱신(사용자 완료). **270 tests green, 라이브 `build:e9613f2` 검증**(egress=210.109.82.101 ODsay일치, 코스 route칩·directions링크 라이브). 최종 시나리오 테스트 진행.
- [ ] **🔥 다음: ① 최종 시나리오 테스트 결과 반영 ② (사용자 결정 시) PlayMCP 심사요청→전체공개→비즈폼(사업자번호 png) ③ 본선 대비 Kakao Tools Widget(진짜 버튼)·데모 스토리 ④ 저우선: 영업시간 인라인·다국어 코스·getArrInfoByRoute, 2번째 슬롯**. (심사요청=사용자 결정 대기, 재촉 금지. 노출키 재발급=스킵.) 상세 **docs/25 §0.5·§10**.
- [ ] 대기: 카카오Local 승인 / 저우선 잔여 P3·P4·Jamsil(docs/21 §8) / 노출키 재발급(사용자 스킵)

- [x] **웹 챗 클라이언트(web/)**: 동일 13툴을 모바일 웹 챗으로 노출하는 별도 서버(`web/server`, :8790)+SPA(`web/client`, Vite+Preact). 규칙 라우터(4개 국어)+선택적 LLM 레이어, 칩=진짜 버튼. `npm run build:web`/`dev:web`, `Dockerfile.web`. MCP 서버·KC 배포와 완전 독립(루트 Dockerfile 불변). **서울 교통 자립(2026-08-31, D-039)**: ODsay는 폴백으로 강등하고 지하철=자체 그래프(`subwayGraph.ts`, 위상 정정·노선별 표정속도), 버스=TOPIS 직통 플래너(`busRoute.ts`, 양쪽 후보 정류장 노선집합 교차). 몇 번 출구(`exits.ts`)·요일별 영업시간·내일 예보·번체중국어·카드 라벨 결정적 번역까지 반영. **본선급 품질 라운드(2026-08-31, D-040)**: 실제 여행 시나리오 스윕 기반 — 역명 이중표기(로마자+한글), 경로 옵션 빠른/쉬운/싼, 공항철도 실요금, 도시별 이동안내·에티켓·무장애·시즌 카드, **TourAPI 축제(searchFestival2) 신규 연동**, ja/zh 음식 의도·프랜차이즈 강등, **2단계 스트리밍(비영어 체감 9.1s→2.5s)**, **PWA 오프라인**. **369 tests, 프로덕션 https://180-210-78-148.sslip.io 배포·검증**. ⚠️ bash 히어독은 `\`를 한 겹 먹으므로 정규식 생성 시 Python `chr(92)` 사용(안 그러면 `\b`가 백스페이스로 박혀 조용히 무력화 — `test/source_hygiene.test.ts`가 감시).
- [x] **웹 챗 품질 = 숫자로 관리(2026-09-08 기준, D-048~D-052)**: 하이브리드 검색(BM25+임베딩·RRF, CJK 바이그램)→질의이해→**리랭커**(순서만 되돌려줌, lite·1.5s·실패 시 융합 순서 유지)→도구 실행→**작문 레이어**(사실에 없는 주장·빠뜨린 핵심을 기계적으로 검사해 위반이면 카드로 폴백). 하네스 4종: **`npm run eval`**(대화 17시나리오, 골든셋+심판+결정론 가드+칩 따라가기) / **`npm run eval:rank`**(랭킹 32케이스, 리랭킹만 켜고 끄는 A/B) / **`npm run eval:rank:lang`**(+ko·ja·zh 45케이스, 언어별 분해) / **`npm run eval:route`**(어느 도구가 도는가 38케이스, 판정 아닌 계수). 현재 **프로덕션 93%**, 랭킹 top-1 **en 97·ko 93·ja 93·zh 93**, 라우팅 **38/38**, 첫 카드 1.0~1.4초, **511 tests**, `2e12db0` 배포(https://ktc.tacita.cloud). ⚠️ **대화 하네스는 ±7포인트로 흔들린다** — 이 크기 이하의 변화는 랭킹 하네스나 결정론 가드로 재고, 점수만 보고 채택/기각하지 말 것. ⚠️ **작문 레이어는 표현을 다시 쓴다** — 우리 렌더링의 문구를 정규식으로 읽어 무언가를 판단하는 코드는 조용히 죽는다(제목·`Planned for`·코스 카운트로 세 번 겪음). 형태(시간 블록·굵은 이름)로 판정하거나 복원할 것.
- [x] **위치는 휴대폰에서만 — 위치정보법 비신고 구조(2026-09-11, D-057)**: 웹 챗 서버는 **좌표도, 좌표에서 계산된 것(가까운 역·동네·주변 목록)도 받지 않는다.** 서버는 질문을 이해해 **디바이스 작업**(`src/lib/deviceTask.ts`: 주변 가게/관광지/경로/근처 열차)을 돌려주고, 휴대폰이 자기 GPS로 실행한다 — 카카오맵 JS SDK 직접 호출, TourAPI 언어별 목록 한 파일(`/api/sights/:lang`), 서버와 같은 지하철 플래너(`src/lib/subwayPlan.ts`), 서울 전역 열차 도착 한 벌(`/api/trains`). 휴대폰이 그린 카드는 서버 기록에 자리표시만 남는다. ⚠️ **새 코드는 요청에 위치나 위치에서 계산된 값을 절대 싣지 않는다** — `test/on_device.test.ts`가 소스 수준에서 감시. 카카오 JS 키는 `.env`의 `KAKAO_JS_KEY`(도메인 제한, 공개 가능 — REST 키는 서버 전용·비공개).
- [x] **실측 빈틈 메우기(2026-09-11~12, D-058)**: 작문 레이어에 **운행상태 날조 검사**(지연·정시·운휴 단정은 카드에 없으면 폐기 — "KTX 지연 없음"을 지어낸 실측 사례), **`src/lib/access.ts`**(언덕·해안·섬 목적지의 관문역+마지막 구간: 남산은 걷기가 아니라 01A 버스·케이블카), **약국 영업시간**(`src/lib/sources/pharmacyIndex.ts`, 국립중앙의료원 — 2026-12-30 활용신청 승인, 전국 25,420곳), **부산·대구·광주·대전 지하철 그래프**(`scripts/build-regional-subway.ts` → `src/lib/data/regionalSubway.json`, 휴대폰·서버 공용). ⚠️ **ODsay 일일 한도는 작다(실측 소진)** — 스크립트는 디스크 캐시로 재실행 비용 0, 운영 코드는 우리 그래프를 먼저 쓴다.

- [x] **전국 버스 자립 — 오디세이는 마지막 수단(2026-09-12, D-059)**: 서울 밖 직통버스를 **국토부 TAGO**로 우리가 계획한다(`src/lib/sources/busNational.ts`). ⚠️ **전국 정류소 조회는 약 500 m 안에서만 답한다** — 점 조회가 비면 두 겹 링으로 다시 묻고, 도보 한도는 1.5 km. ⚠️ **노선 경로는 왕복이 한 줄이라 정류소가 두 번 나온다** — 첫 등장만 보면 수원역→화성행궁이 99정거장이 된다(모든 등장 조합 중 최단을 쓸 것). ⚠️ **정거장 수만으로 시간을 재지 말 것**(제주 급행 111번이 29분으로 나왔다 — 실제 1시간 반, 거리도 재서 긴 쪽을 쓴다). 부수 교정: `places.ts`에서 **"수원역"이 화성행궁, "전주역"이 한옥마을과 같은 좌표**였다(역이라고 말하면 역 색인을 먼저 본다). **강원도는 전국 버스 데이터가 비어 있어** 정동진·설악산·남이섬은 `access.ts` 지식으로 답한다.

- [x] **원인별 일괄 수정(2026-09-14, D-060)**: 경로·장소 수정의 기준은 **`npm run eval:trips`**(전국 118구간, 오디세이 끔 — 고치기 전과 후를 숫자로). ⚠️ **공공데이터포털은 키당 동시 30세션** — 넘으면 429이거나 **HTTP 200에 "가용한 세션 없음" 헤더**가 온다. 반드시 `src/lib/sources/dataGoKr.ts`(`portalJson`)로 호출하고, **실패를 빈 목록으로 캐시하지 말 것**(6시간 동안 "정류소 없음"이 됐다). ⚠️ **지하철 역 코드는 연속이 아니다** — 코드 순서로 이웃을 만들면 노선이 조각난다(1호선 5조각·에버라인 고립). 노선 데이터를 바꾸면 `test/subway_topology.test.ts`가 모든 노선이 한 덩어리인지 확인한다. ⚠️ **근사 이름 매칭은 입력의 모든 단어를 보존해야 채택**("Boseong Bus Terminal"이 보성녹차밭으로 갔다). 강릉·속초·동해·삼척·보성은 전국 버스 데이터에 **없다** — 지어내지 말고 "데이터에 없음"으로 안내.

- [ ] **재심사 대비(2026-12-26, D-063)**: 기준은 **`npm run accept`**(제출한 설명서의 약속 × 4개 언어). AI는 비즈라우터(`llmClient.ts`, 하루 한도 `LLM_DAILY_KRW`). ⚠️ **우리가 쓴 문장을 바꾸면 `npx tsx scripts/build-fixed-text.ts`를 돌리고 번역을 읽어 볼 것** — 빠지면 `test/fixed_text.test.ts`가 실패한다. 심사 기간(2027-01-04~02-26)에는 서비스가 멈추면 안 된다.

- [x] **질문에 직접 답하는 에이전트(2026-12-28, D-065)**: `web/server/agent.ts`(여러 번 찾아보고 답함) + `src/lib/facts.ts`(공식 페이지에서 읽은 날짜 있는 사실). ⚠️ **`accept`가 다 통과해도 처음 보는 질문은 틀릴 수 있다** — 답변을 바꾸면 `npm run unseen -- <주소> --set=a`(b)를 돌려 **직접 읽을 것**. ⚠️ 사실에는 확인일이 있다 — 날짜가 지났으면 출처에서 다시 확인하고 `checked`를 고칠 것. AI 비용은 답 하나에 약 9원, 하루 한도를 넘으면 규칙 경로로만 답한다.

> 상세 진행은 `docs/07_progress.md`(SSOT). **새 세션 진입점: `docs/25_handoff.md`**(아주 풍부한 최신 맥락판 — v4/v5/v6 테스트→GO, 페르소나 코스 신툴+Phase2, 서울버스 해금·구현, 실환경 MCP 테스트, BM 분석 전부 포함. docs/21은 D-016까지의 이전판).
