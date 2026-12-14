/**
 * StudyForge is written in English, so its dates, times and numbers are too, whatever language
 * the browser is set to: "Mon 15 Dec" and "5:00 pm" rather than a mix of English text and,
 * say, Arabic dates. British English, to match the app's spelling ("practise").
 *
 * Use it for every toLocale*String / Intl call that shows something to the student. Times
 * also pass `hour12: true`, so they read "5:00 pm" rather than "17:00".
 */
export const LOCALE = "en-GB";
