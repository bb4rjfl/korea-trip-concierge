/**
 * The day and hour someone asked about, when it is not now: "tonight at 11pm",
 * "on January 1st", "내일 아침 8시", "1月1日", "明晚11点".
 *
 * A pharmacy open at this minute is no answer to someone who will need one on
 * New Year's Day.
 */

const DAY = 86_400_000;
const KST = 9 * 3600_000;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const WEEKDAYS: RegExp[] = [
  /\bsun(?:day)?\b|일요일|日曜|(?:周|星期|週|礼拜)[日天]/i,
  /\bmon(?:day)?\b|월요일|月曜|(?:周|星期|週|礼拜)一/i,
  /\btue(?:s|sday)?\b|화요일|火曜|(?:周|星期|週|礼拜)二/i,
  /\bwed(?:nesday)?\b|수요일|水曜|(?:周|星期|週|礼拜)三/i,
  /\bthu(?:rs|rsday)?\b|목요일|木曜|(?:周|星期|週|礼拜)四/i,
  /\bfri(?:day)?\b|금요일|金曜|(?:周|星期|週|礼拜)五/i,
  /\bsat(?:urday)?\b|토요일|土曜|(?:周|星期|週|礼拜)六/i,
];

export interface Moment {
  /** YYYYMMDD in Korea. */
  ymd: string;
  /** Minutes past midnight, when an hour was named. */
  minute?: number;
}

const ymdOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10).replace(/-/g, "");

/** The hour they named, as minutes past midnight. "24 hours" and "3 hours" are not hours of the day. */
function minuteAsked(t: string): number | undefined {
  const en = /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)(?![a-z])/i.exec(t);
  if (en && Number(en[1]) >= 1 && Number(en[1]) <= 12) {
    return ((Number(en[1]) % 12) + (/^p/i.test(en[3]) ? 12 : 0)) * 60 + Number(en[2] ?? 0);
  }
  const clock = /(?<![\d:])([01]?\d|2[0-3]):([0-5]\d)(?![\d:])/.exec(t);
  const cjk = /(\d{1,2})\s*(?:시(?!간|청|장)|時(?!間)|点|點)(?:\s*(\d{1,2})\s*분|(半|반))?/.exec(t);
  const m = clock ?? cjk;
  if (m) {
    let h = Number(m[1]);
    if (h > 24) return undefined;
    // 밤 11시, 夜11時, 晚上11点 — but 새벽 1시 and 밤 12시 are the small hours.
    if (h < 12 && h >= 1 && /오후|저녁|밤|午後|夕方|夜|下午|晚|tonight|evening/i.test(t) && !/새벽|오전|아침|午前|朝|凌晨|早上|上午|深夜/.test(t)) h += 12;
    return (h % 24) * 60 + (/[반半]/.test(m[3] ?? "") ? 30 : Number(m[2] ?? 0));
  }
  if (/\bmidnight\b|자정|真夜中/i.test(t)) return 23 * 60 + 59;
  return undefined;
}

/** The day they named, as KST midnight in UTC fields. */
function dayAsked(t: string, today: number): number | undefined {
  const iso = /(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (iso) return Date.UTC(+iso[1], +iso[2] - 1, +iso[3]);
  const en = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b/i.exec(t);
  const en2 = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*/i.exec(t);
  const cjk = /(\d{1,2})\s*[월月]\s*(\d{1,2})\s*[일日号號]/.exec(t);
  const month = en ? MONTHS.indexOf(en[1].toLowerCase()) : en2 ? MONTHS.indexOf(en2[2].toLowerCase()) : cjk ? Number(cjk[1]) - 1 : /new year'?s day|새해\s*첫날|元日|元旦/i.test(t) ? 0 : -1;
  const date = en ? Number(en[2]) : en2 ? Number(en2[1]) : cjk ? Number(cjk[2]) : 1;
  if (month >= 0 && month < 12 && date >= 1 && date <= 31) {
    const y = new Date(today).getUTCFullYear();
    const this_ = Date.UTC(y, month, date);
    return this_ < today ? Date.UTC(y + 1, month, date) : this_;
  }
  if (/day after tomorrow|모레|明後日|后天|後天/i.test(t)) return today + 2 * DAY;
  if (/tomorrow|내일|明日|明天|明早|明晚/i.test(t)) return today + DAY;
  const wd = WEEKDAYS.findIndex((re) => re.test(t));
  if (wd >= 0) return today + ((wd - new Date(today).getUTCDay() + 7) % 7) * DAY;
  return undefined;
}

/** The moment asked about, or undefined when it is simply now. */
export function momentAsked(text: string, now = Date.now()): Moment | undefined {
  const t = String(text ?? "");
  const local = now + KST;
  const today = Math.floor(local / DAY) * DAY;
  const minute = minuteAsked(t);
  let day = dayAsked(t, today);
  if (day === undefined && minute === undefined) return undefined;
  if (day === today && minute === undefined) return undefined;
  // "At 1am", asked in the evening, is the night to come.
  if (day === undefined) day = minute! * 60_000 < local - today - 30 * 60_000 ? today + DAY : today;
  return { ymd: ymdOf(day), ...(minute === undefined ? {} : { minute }) };
}
