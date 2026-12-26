/**
 * The days-ahead forecast shares a daily quota with another service, and was
 * refused every evening from 18:17 to midnight. The temperature must survive that.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { localizeLabels } from "../web/server/labels.js";

const item = (category: string, fcstDate: string, fcstTime: string, fcstValue: string) => ({ category, fcstDate, fcstTime, fcstValue });
const body = (rows: unknown[]) => new Response(JSON.stringify({ response: { body: { items: { item: rows } } } }));
const refused = () => new Response(JSON.stringify({ OpenAPI_ServiceResponse: { cmmMsgHeader: { errMsg: "LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR" } } }), { status: 429 });

const NEAR = [item("T1H", "20270110", "1900", "-10"), item("SKY", "20270110", "1900", "1"), item("PTY", "20270110", "1900", "3")];
const FAR = [
  item("TMP", "20270110", "1500", "-4"),
  item("TMP", "20270110", "1900", "-8"),
  item("POP", "20270110", "1900", "30"),
  item("TMN", "20270111", "0600", "-12"),
  item("TMX", "20270111", "1500", "-3"),
  item("SKY", "20270111", "1200", "1"),
];

let quotaLeft = true;
beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-10T16:20:00+09:00"));
  quotaLeft = true;
  vi.stubGlobal("fetch", async (url: unknown) => (String(url).includes("getUltraSrtFcst") ? body(NEAR) : quotaLeft ? body(FAR) : refused()));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("weather when the shared quota is gone", () => {
  it("still says how cold it is", async () => {
    quotaLeft = false;
    const { getWeather, CITIES } = await import("../src/lib/sources/weatherair.js");
    const w = await getWeather(CITIES.seoul);
    expect(w.tempC).toBe(-10);
    expect(w.precip).toBe("Snow");
    expect(w.tomorrow).toBeUndefined();
  });

  it("keeps the afternoon's forecast for tonight and tomorrow", async () => {
    const { getWeather, warmForecasts, CITIES } = await import("../src/lib/sources/weatherair.js");
    await warmForecasts();
    quotaLeft = false;
    vi.setSystemTime(new Date("2027-01-10T19:05:00+09:00"));
    const w = await getWeather(CITIES.busan);
    expect(w.tempC).toBe(-10);
    expect(w.rainProb).toBe(30);
    expect(w.tomorrow).toMatchObject({ minC: -12, maxC: -3 });
  });

  it("is an error, not an empty forecast, when nothing answers", async () => {
    vi.stubGlobal("fetch", async () => refused());
    const { getWeather, CITIES } = await import("../src/lib/sources/weatherair.js");
    await expect(getWeather(CITIES.seoul)).rejects.toThrow();
  });
});

describe("live bus arrivals need no translator", () => {
  const card = "- toward **X (강남역)**: **arriving now**, then **13 min** (3 stops away)\n  🚏 stop **X (강남역)** · stop no. 23287";
  for (const lang of ["ko", "ja", "zh"] as const)
    it(lang, () => expect(localizeLabels(card, lang)).not.toMatch(/toward|arriving|then|\bmin\b|stops? away|stop no/));
});
