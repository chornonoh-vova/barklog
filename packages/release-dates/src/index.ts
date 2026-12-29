/** The only interpretation of release dates (ADR-0010); callers never compare them directly. */
export {
  ALERT_WINDOW_MINUTES,
  alertWindow,
  dueAlertRun,
  evaluateAlert,
  initialAlert,
  type AlertEvaluation,
  type AlertNotification,
  type AlertState,
} from "./alert.js";
export {
  addDays,
  dayStart,
  daysBetween,
  localDay,
  localMinutes,
  toCalendarDay,
  type CalendarDay,
} from "./day.js";
export {
  isUpcoming,
  passedWithin,
  releaseDisplay,
  storedReleaseDate,
  toReleaseDate,
  type ReleaseDate,
  type ReleaseDisplay,
  type VaguePrecision,
} from "./release.js";
export {
  alertablePlatforms,
  alertControl,
  alertRelease,
  alertReleaseDate,
  canTurnOnAlert,
  compareReleaseDates,
  gameReleaseDate,
  isOfferedSelection,
  platformDateBreakdown,
  platformReleaseDates,
  type AlertablePlatforms,
  type AlertControl,
  type AlertPlatforms,
  type AlertRelease,
  type GameReleases,
  type PlatformLike,
  type PlatformReleaseDate,
} from "./platform.js";
