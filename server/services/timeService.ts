import { db } from '../database/db';
import { CanteenStatus } from '../types';

export class TimeService {
  /**
   * Get current authoritative business date and time,
   * applying any simulated offset configured by admin.
   */
  public static getCurrentDate(): Date {
    const now = new Date();
    const settings = db.systemSettings;
    if (settings && settings.enableTimeSimulation && settings.simulatedTimeOffsetMinutes) {
      return new Date(now.getTime() + settings.simulatedTimeOffsetMinutes * 60 * 1000);
    }
    return now;
  }

  /**
   * Returns "YYYY-MM-DD" in the specified timezone (default: Asia/Kolkata)
   */
  public static getBusinessDate(
    date: Date = TimeService.getCurrentDate(),
    timezone: string = 'Asia/Kolkata'
  ): string {
    const targetTz = timezone || db.systemSettings.operatingTimezone || 'Asia/Kolkata';
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: targetTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return formatter.format(date);
  }

  /**
   * Returns current time in "HH:mm:ss" format in specified timezone (default: Asia/Kolkata)
   */
  public static getCurrentTime(
    date: Date = TimeService.getCurrentDate(),
    timezone: string = 'Asia/Kolkata'
  ): string {
    const targetTz = timezone || db.systemSettings.operatingTimezone || 'Asia/Kolkata';
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: targetTz,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    return formatter.format(date);
  }

  /**
   * Returns current time in "HH:mm:ss" format in IST (backward compatibility alias)
   */
  public static getCurrentTimeIST(date: Date = TimeService.getCurrentDate()): string {
    return TimeService.getCurrentTime(date, 'Asia/Kolkata');
  }

  /**
   * Returns day of the week in target timezone: 0 = Sunday, 1 = Monday, ..., 6 = Saturday
   */
  public static getDayOfWeek(
    date: Date = TimeService.getCurrentDate(),
    timezone: string = 'Asia/Kolkata'
  ): number {
    const targetTz = timezone || db.systemSettings.operatingTimezone || 'Asia/Kolkata';
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: targetTz,
      weekday: 'short',
    });
    const weekday = formatter.format(date);
    const map: Record<string, number> = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
    };
    return map[weekday] !== undefined ? map[weekday] : date.getDay();
  }

  /**
   * Backward-compatible day of week in IST
   */
  public static getDayOfWeekIST(date: Date = TimeService.getCurrentDate()): number {
    return TimeService.getDayOfWeek(date, 'Asia/Kolkata');
  }

  /**
   * Returns full day name in target timezone (e.g., "Sunday", "Monday", "Saturday")
   */
  public static getDayName(
    date: Date = TimeService.getCurrentDate(),
    timezone: string = 'Asia/Kolkata'
  ): string {
    const targetTz = timezone || db.systemSettings.operatingTimezone || 'Asia/Kolkata';
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: targetTz,
      weekday: 'long',
    });
    return formatter.format(date);
  }

  /**
   * Backward-compatible day name in IST
   */
  public static getDayNameIST(date: Date = TimeService.getCurrentDate()): string {
    return TimeService.getDayName(date, 'Asia/Kolkata');
  }

  /**
   * Check if date falls on a weekend (Saturday or Sunday) in target timezone
   */
  public static isWeekend(
    date: Date = TimeService.getCurrentDate(),
    timezone: string = 'Asia/Kolkata'
  ): boolean {
    const day = TimeService.getDayOfWeek(date, timezone);
    return day === 0 || day === 6; // 0 = Sunday, 6 = Saturday
  }

  /**
   * Backward-compatible weekend check in IST
   */
  public static isWeekendIST(date: Date = TimeService.getCurrentDate()): boolean {
    return TimeService.isWeekend(date, 'Asia/Kolkata');
  }

  /**
   * Check if date is an active operating day (Monday through Friday, or weekend if override enabled)
   */
  public static isOperatingDay(
    date: Date = TimeService.getCurrentDate(),
    timezone: string = 'Asia/Kolkata'
  ): boolean {
    if (db.systemSettings.enableWeekendOperation) {
      return true; // Admin weekend operation override active for special events
    }
    const day = TimeService.getDayOfWeek(date, timezone);
    return day >= 1 && day <= 5; // Monday to Friday
  }

  /**
   * Returns current hour and minute as numbers in target timezone
   */
  public static getCurrentHoursAndMinutes(
    date: Date = TimeService.getCurrentDate(),
    timezone: string = 'Asia/Kolkata'
  ): {
    hour: number;
    minute: number;
    second: number;
    totalMinutes: number;
    totalSeconds: number;
  } {
    const timeStr = TimeService.getCurrentTime(date, timezone);
    const [hourStr, minStr, secStr] = timeStr.split(':');
    const hour = parseInt(hourStr, 10);
    const minute = parseInt(minStr, 10);
    const second = parseInt(secStr || '0', 10);
    return {
      hour,
      minute,
      second,
      totalMinutes: hour * 60 + minute,
      totalSeconds: hour * 3600 + minute * 60 + second,
    };
  }

  /**
   * Parse "HH:mm" to minutes from midnight
   */
  public static parseTimeToMinutes(timeStr: string): number {
    const [h, m] = timeStr.split(':').map((s) => parseInt(s, 10));
    return (h || 0) * 60 + (m || 0);
  }

  /**
   * Parse "HH:mm" to seconds from midnight
   */
  public static parseTimeToSeconds(timeStr: string): number {
    const [h, m] = timeStr.split(':').map((s) => parseInt(s, 10));
    return (h || 0) * 3600 + (m || 0) * 60;
  }

  /**
   * Calculate seconds remaining until cutoffTime ("HH:mm") on the current day in target timezone.
   * If current time is past cutoffTime, returns 0.
   */
  public static getSecondsRemainingUntil(
    cutoffTime: string,
    date: Date = TimeService.getCurrentDate(),
    timezone: string = 'Asia/Kolkata'
  ): number {
    const { totalSeconds } = TimeService.getCurrentHoursAndMinutes(date, timezone);
    const cutoffSeconds = TimeService.parseTimeToSeconds(cutoffTime);
    const diff = cutoffSeconds - totalSeconds;
    return diff > 0 ? diff : 0;
  }

  /**
   * Check if the canteen is currently open (Monday to Friday, or weekends if override enabled).
   * Authoritative backend source of truth. Checks CanteenSettings when canteenId is provided.
   */
  public static isCanteenOpen(
    date: Date = TimeService.getCurrentDate(),
    canteenId?: string
  ): boolean {
    const effectiveCanteenId = canteenId || db.canteens[0]?.id || 'can_main';
    const canteenSettings = db.getCanteenSettings(effectiveCanteenId);
    const timezone = canteenSettings?.timezone || 'Asia/Kolkata';

    if (!TimeService.isOperatingDay(date, timezone)) {
      return false;
    }

    const openTime = canteenSettings?.openingTime || '08:30';
    const closeTime = canteenSettings?.closingTime || '17:30';

    const { totalSeconds } = TimeService.getCurrentHoursAndMinutes(date, timezone);
    const openSeconds = TimeService.parseTimeToSeconds(openTime);
    const closeSeconds = TimeService.parseTimeToSeconds(closeTime);

    return totalSeconds >= openSeconds && totalSeconds <= closeSeconds;
  }

  /**
   * Authoritative Canteen Status with weekend awareness, countdowns, and messages.
   * Can evaluate status specifically for a given canteenId using CanteenSettings.
   */
  public static getCanteenStatus(
    date: Date = TimeService.getCurrentDate(),
    canteenId?: string
  ): CanteenStatus {
    const effectiveCanteenId = canteenId || db.canteens[0]?.id || 'can_main';
    const canteenSettings = db.getCanteenSettings(effectiveCanteenId);
    const timezone = canteenSettings?.timezone || 'Asia/Kolkata';

    const openTime = canteenSettings?.openingTime || '08:30';
    const closeTime = canteenSettings?.closingTime || '17:30';
    const lunchCutoffTime = canteenSettings?.lunchCutoffTime || '10:30';
    const enableWeekendOperation = Boolean(db.systemSettings.enableWeekendOperation);

    const { totalSeconds } = TimeService.getCurrentHoursAndMinutes(date, timezone);
    const openSeconds = TimeService.parseTimeToSeconds(openTime);
    const closeSeconds = TimeService.parseTimeToSeconds(closeTime);
    const currentTimeIST = TimeService.getCurrentTime(date, timezone);
    const businessDate = TimeService.getBusinessDate(date, timezone);
    const dayOfWeek = TimeService.getDayOfWeek(date, timezone);
    const dayName = TimeService.getDayName(date, timezone);
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    const isOperatingDay = TimeService.isOperatingDay(date, timezone);

    let isOpen = false;
    let message = '';
    let secondsUntilOpen = 0;
    let secondsUntilClose = 0;

    if (isWeekend && !enableWeekendOperation) {
      // Default: Saturday & Sunday are strictly closed
      if (dayOfWeek === 6) {
        // Saturday: Closed all day
        isOpen = false;
        message = `Canteen is closed on weekends (Saturday & Sunday). Opens Monday at ${openTime}.`;
        secondsUntilOpen = (86400 - totalSeconds) + 86400 + openSeconds;
        secondsUntilClose = 0;
      } else {
        // Sunday: Closed all day
        isOpen = false;
        message = `Canteen is closed on weekends (Saturday & Sunday). Opens tomorrow (Monday) at ${openTime}.`;
        secondsUntilOpen = (86400 - totalSeconds) + openSeconds;
        secondsUntilClose = 0;
      }
    } else if (isWeekend && enableWeekendOperation) {
      // Special Event Override: Weekend operation is enabled
      if (totalSeconds < openSeconds) {
        isOpen = false;
        message = `Weekend Special Event Operation Active. Opens today at ${openTime}.`;
        secondsUntilOpen = openSeconds - totalSeconds;
        secondsUntilClose = 0;
      } else if (totalSeconds <= closeSeconds) {
        isOpen = true;
        message = `Weekend Special Event Operation Active. Open until ${closeTime}.`;
        secondsUntilOpen = 0;
        secondsUntilClose = closeSeconds - totalSeconds;
      } else {
        isOpen = false;
        if (dayOfWeek === 6) {
          message = `Weekend Special Event: Closed for today. Opens tomorrow (Sunday) at ${openTime}.`;
        } else {
          message = `Weekend Special Event: Closed for today. Opens tomorrow (Monday) at ${openTime}.`;
        }
        secondsUntilOpen = (86400 - totalSeconds) + openSeconds;
        secondsUntilClose = 0;
      }
    } else {
      // Weekdays: Monday (1) through Friday (5)
      if (totalSeconds < openSeconds) {
        // Before opening
        isOpen = false;
        message = `Canteen is closed. Opens today at ${openTime}.`;
        secondsUntilOpen = openSeconds - totalSeconds;
        secondsUntilClose = 0;
      } else if (totalSeconds <= closeSeconds) {
        // Between opening and closing
        isOpen = true;
        message = `Canteen is open until ${closeTime}.`;
        secondsUntilOpen = 0;
        secondsUntilClose = closeSeconds - totalSeconds;
      } else {
        // After close
        isOpen = false;
        if (dayOfWeek === 5) {
          if (enableWeekendOperation) {
            message = `Canteen is closed for today. Opens tomorrow (Saturday - Special Event) at ${openTime}.`;
            secondsUntilOpen = (86400 - totalSeconds) + openSeconds;
          } else {
            message = `Canteen is closed for today and closed on weekends (Saturday & Sunday). Opens Monday at ${openTime}.`;
            secondsUntilOpen = (86400 - totalSeconds) + (2 * 86400) + openSeconds;
          }
        } else {
          // Mon-Thu after close -> Opens tomorrow
          message = `Canteen is closed for today. Opens tomorrow at ${openTime}.`;
          secondsUntilOpen = (86400 - totalSeconds) + openSeconds;
        }
        secondsUntilClose = 0;
      }
    }

    return {
      isOpen,
      status: isOpen ? 'OPEN' : 'CLOSED',
      openTime,
      closeTime,
      lunchCutoffTime,
      currentTimeIST,
      businessDate,
      dayOfWeekIST: dayName,
      isWeekend,
      isOperatingDay,
      enableWeekendOperation,
      message,
      secondsUntilOpen,
      secondsUntilClose,
    };
  }
}
