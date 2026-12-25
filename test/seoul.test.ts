/**
 * Seoul's buses: the stop someone means, the buses that call there, and what
 * to say when one does not.
 *
 * Pinned from a real conversation in October. Bus 143 does not stop at Sinsa
 * Station; the service matched a middle school with 신사 in its name and
 * reported on that. "Yongsan Station" became an apartment block.
 */
import { describe, it, expect, vi, afterEach } from "vitest";

process.env.BUS_API_KEY ??= "test";
const { parseArrmsg, stopIsCalled, trackSeoulBus, getSeoulBusPositions } = await import("../src/lib/sources/seoulBus.js");
const { pickBuses, lineRunning } = await import("../src/lib/busPick.js");
const { busStopLabel } = await import("../src/lib/stopLabel.js");

describe("parseArrmsg", () => {
  it("reads minutes, stops and the last bus", () => {
    expect(parseArrmsg("15분11초후[8번째 전]")).toEqual({ stops: 8, minutes: 15, soon: false, last: false });
    expect(parseArrmsg("[막차] 8분후[4번째 전]")).toEqual({ stops: 4, minutes: 8, soon: false, last: true });
    expect(parseArrmsg("곧 도착")).toEqual({ stops: 0, minutes: 0, soon: true, last: false });
  });
  it("returns null when no bus is on its way", () => {
    for (const m of ["출발대기", "운행종료", "회차대기", ""]) expect(parseArrmsg(m)).toBeNull();
  });
});

describe("which stop someone means", () => {
  it("matches a station to its own stops, in every language", () => {
    for (const said of ["Sinsa Station", "Sinsa station", "신사역", "新沙駅"]) {
      expect(stopIsCalled("신사역.푸른저축은행", said), said).toBe(true);
    }
    expect(stopIsCalled("고속터미널역1번출구", "고속터미널역")).toBe(true);
  });
  it("never matches a building that merely contains the name", () => {
    expect(stopIsCalled("신사중학교", "Sinsa Station")).toBe(false);
    expect(stopIsCalled("신사중학교", "Sinsa")).toBe(false);
    expect(stopIsCalled("용산한신아파트", "Yongsan Station")).toBe(false);
    expect(stopIsCalled("용산한신아파트", "Yongsan")).toBe(false);
    expect(stopIsCalled("강남역사거리", "Busan Station")).toBe(false);
  });
});

describe("a stop's name in English", () => {
  it("leads with the station a visitor has on their map", () => {
    expect(busStopLabel("신사역.푸른저축은행")).toBe("Sinsa Station (신사역.푸른저축은행)");
    expect(busStopLabel("지하철2호선강남역")).toMatch(/^Gangnam Station /);
    expect(busStopLabel("신사중학교")).toMatch(/^Sinsa Middle School /);
    expect(busStopLabel("용산역광장앞")).toMatch(/^Yongsan Station Plaza /);
  });
});

/* ------------------------------ with the feed ------------------------------ */

const json = (rows: unknown[], cd = "0") =>
  ({ ok: true, status: 200, json: async () => ({ msgHeader: { headerCd: cd }, msgBody: { itemList: rows.length ? rows : null } }) }) as unknown as Response;

const stop = (seq: number, stationNm: string, arsId: string, lat: number, lng: number, direction: string) => ({
  seq: String(seq), stationNm, arsId, station: `st${arsId}`, gpsY: String(lat), gpsX: String(lng), direction, beginTm: "04:10", lastTm: "22:30",
});
const STOPS = [
  stop(1, "정릉산장아파트", "08161", 37.612, 127.0, "개포동"),
  stop(32, "신반포르엘아파트", "22179", 37.5167, 127.0144, "개포동"),
  stop(40, "강남역", "23278", 37.4979, 127.0276, "개포동"),
  stop(70, "강남역", "23279", 37.498, 127.0278, "정릉"),
];

function install(arrivals: unknown[], positions: unknown[] = [], routeNo = "143") {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const u = String(url);
      if (u.includes("getBusRouteList")) return json([{ busRouteId: `r${routeNo}`, busRouteNm: routeNo }, { busRouteId: "r9", busRouteNm: `1${routeNo}` }]);
      if (u.includes("getStaionByRoute")) return json(STOPS);
      if (u.includes("getStationByUid")) return json(arrivals);
      if (u.includes("getBusPosByRtid")) return json(positions, positions.length ? "0" : "4");
      return json([], "4");
    }),
  );
}
afterEach(() => vi.unstubAllGlobals());

describe("when a bus comes", () => {
  it("answers for both directions", async () => {
    install([{ rtNm: "143", adirection: "개포동", arrmsg1: "6분2초후[2번째 전]", arrmsg2: "12분후[5번째 전]" }]);
    const r = await trackSeoulBus("143", "강남역");
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    expect(r.at.map((a) => a.stop.toward)).toEqual(["개포동", "정릉"]);
    expect(r.at[0].next.map((n) => n.minutes)).toEqual([6, 12]);
  });
  it("says finished when the feed says finished", async () => {
    install([{ rtNm: "144", adirection: "개포동", arrmsg1: "운행종료", arrmsg2: "운행종료" }], [], "144");
    const r = await trackSeoulBus("144", "강남역");
    expect(r.status === "ok" && r.at[0].state).toBe("ended");
  });
  it("says so when the bus does not stop there, with the nearest it comes", async () => {
    install([], [], "145");
    const r = await trackSeoulBus("145", "Sinsa Station", { lat: 37.5163, lng: 127.0203 });
    expect(r.status).toBe("not_served");
    if (r.status === "not_served") {
      expect(r.nearest?.stop.name).toBe("신반포르엘아파트");
      expect(r.nearest!.m).toBeGreaterThan(400);
    }
  });
  it("does not settle for a different route", async () => {
    install([], [], "146");
    const r = await trackSeoulBus("46", "강남역");
    expect(r).toMatchObject({ status: "route_not_found" });
  });
});

describe("where a route's buses are", () => {
  it("groups them by the way they are heading", async () => {
    install([], [{ lastStnId: "st23278" }, { lastStnId: "st08161" }, { lastStnId: "st23279" }], "147");
    const r = await getSeoulBusPositions("147");
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    expect(r.total).toBe(3);
    expect(r.byDirection.map((d) => [d.toward, d.at.length])).toEqual([["개포동", 2], ["정릉", 1]]);
  });
  it("gives the running hours when none are out", async () => {
    install([], [], "148");
    expect(await getSeoulBusPositions("148")).toMatchObject({ status: "no_buses", first: "04:10", last: "22:30" });
  });
});

/* ------------------------------ which to take ------------------------------ */

describe("picking a bus from where someone is", () => {
  const line = (no: string, first = "04:30", last = "23:30") => ({
    no, toward: "시청", walkFrom: 100, first, last,
    stops: [["강남역", 3749790, 12702760], ["중간", 3751500, 12700000], ["용산역", 3752990, 12696480]] as [string, number, number][],
  });
  const at = { lat: 37.4981, lng: 127.0278 };
  it("puts routes that do the same hop together", () => {
    const [o] = pickBuses({ lines: [line("400"), line("401")] }, at, { nowMin: 600 });
    expect(o.nos).toEqual(["400", "401"]);
    expect(o.board).toBe("강남역");
    expect(o.stops).toBe(2);
  });
  it("offers nothing from out of walking range", () => {
    expect(pickBuses({ lines: [line("400")] }, { lat: 37.6, lng: 127.1 }, { nowMin: 600 })).toEqual([]);
  });
  it("puts the night bus first at night, and marks the rest as asleep", () => {
    const night = { ...line("N16", "23:50", "03:40") };
    expect(pickBuses({ lines: [line("400"), night] }, at, { nowMin: 60 })[0].nos).toEqual(["N16"]);
    expect(pickBuses({ lines: [line("400")] }, at, { nowMin: 120 })[0].running).toBe(false);
  });
  it("reads a last bus after midnight", () => {
    expect(lineRunning({ first: "04:55", last: "00:55" }, 30)).toBe(true);
    expect(lineRunning({ first: "04:55", last: "24:20" }, 10)).toBe(true);
    expect(lineRunning({ first: "04:55", last: "00:55" }, 180)).toBe(false);
  });
});
