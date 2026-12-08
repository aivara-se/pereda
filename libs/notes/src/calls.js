/**
 * The three calls both surfaces answer: the log, the save and the search. The
 * checks, the refusals and their sentences live here once, so the desktop's
 * backend and the web app's worker cannot answer the same question two ways.
 * The store and the day are the caller's: a surface passes the store it opened,
 * and the day its clock says.
 */

import {
  addDays,
  assertWritableDay,
  dayQuery,
  today,
  validDay,
} from "./day.js";

/** One page of the log, and the first page of a jump. */
const PAGE = 30;

/**
 * One page of the log above `upper`, newest first, and whether an older day is
 * left. When `first` is given, that day is the page's first entry whatever its
 * body: the stored row, or an empty one with counter 0 when nothing was ever
 * written there. A day that is already on the page is not repeated, so the
 * caller does not have to filter it out.
 */
function page(notes, upper, first) {
  const rows = notes.page(upper, PAGE + 1);
  const more = rows.length > PAGE;
  let days = rows.slice(0, PAGE);
  if (first !== undefined) {
    const row = notes.day(first);
    const top = row
      ? { day: first, body: row.body, seq: row.seq }
      : { day: first, body: "", seq: 0 };
    days = [top, ...days.filter((entry) => entry.day !== first)];
  }
  return { days, more };
}

/**
 * One page of the log: today on the first page, then the days before the oldest
 * one loaded, newest first. A day with nothing written is skipped, except today,
 * which is the first entry even when it is empty. `from` opens the log at a day
 * instead of at today, which is how a search result and a date jump are read.
 */
export function openLog(notes, params, current = today()) {
  const before = params?.before;
  const from = params?.from;
  if (before !== undefined && !validDay(before))
    throw new Error("That is not a date.");
  if (from !== undefined && !validDay(from))
    throw new Error("That is not a date.");
  const upper =
    from === undefined ? (before ?? addDays(current, 1)) : addDays(from, 1);
  const first =
    before === undefined && from === undefined ? current : undefined;
  const { days, more } = page(notes, upper, first);
  return { today: current, days, more };
}

/**
 * The status line for a day that was asked for and is not at the top of the page
 * it opened: nothing when the page starts at the day, the days before it when
 * the day is empty, and the day it landed on otherwise. The same sentence in
 * both surfaces, so a jump reads the same on the desktop and in the page.
 */
export function jumpNotice(day, days, format = (value) => value) {
  if (days.length === 0) return `No note on or before ${format(day)}.`;
  if (days[0].day !== day)
    return `No note on ${format(day)} — showing ${format(days[0].day)}.`;
  return "";
}

/**
 * Save a whole body with the page's counter. An older counter loses the
 * comparison in the store and is reported instead of pretending to save.
 */
export function saveDay(notes, params, current = today()) {
  const day = params?.day;
  assertWritableDay(day, current);
  if (typeof params?.body !== "string")
    throw new Error("A note is plain text.");
  if (!Number.isSafeInteger(params?.seq) || params.seq < 1) {
    throw new Error("A save needs a counter.");
  }
  const saved = notes.save(day, params.body, params.seq);
  if (!saved.applied) {
    throw new Error("This note was written somewhere else.");
  }
  return { day, seq: saved.row.seq, today: current };
}

/**
 * Search the notes by their words: every word, in any order, each as a prefix,
 * newest first. A result is a day and the text around the match. An exact date
 * is answered before that rule: the page of the log bounded by the day after
 * it, so a result is the log at that day. Today is in the log even when nothing
 * is written, so a jump to it lands there and the next keystroke is saved to
 * that date, not the newest older one.
 */
export function searchNotes(notes, params, current = today()) {
  if (typeof params?.query !== "string")
    throw new Error("A search needs words.");
  let jump;
  try {
    jump = dayQuery(params.query, current);
  } catch (error) {
    return { refused: error.message };
  }
  if (jump !== null) {
    const first = jump.day === current ? current : undefined;
    const { days, more } = page(notes, jump.upper, first);
    return { jump: { day: jump.day, days, more } };
  }
  return { days: notes.search(params.query, current) };
}
