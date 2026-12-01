import { db } from '../database/db';
import { TimeService } from './timeService';

export interface GeneratedTokenResult {
  token: string;
  prefix: string;
  sequenceNumber: number;
  businessDate: string;
  canteenId?: string;
  collegeId?: string;
}

export class TokenService {
  /**
   * Determine prefix based on primary category in cart.
   * Priority:
   * Lunch -> 'L' (starts at 001)
   * Breakfast -> 'B' (starts at 001)
   * Snacks -> 'S' (starts at 001)
   * Drinks -> 'D' (starts at 001)
   * General -> 'C' (starts at 001)
   */
  public static getPrefixForCategories(categoryIds?: string[]): { prefix: string; startNumber: number } {
    const list = Array.isArray(categoryIds) ? categoryIds : [];
    if (list.includes('cat_lunch') || list.includes('cat_meals')) {
      return { prefix: 'L', startNumber: 1 };
    }
    if (list.includes('cat_breakfast')) {
      return { prefix: 'B', startNumber: 1 };
    }
    if (list.includes('cat_snacks')) {
      return { prefix: 'S', startNumber: 1 };
    }
    if (list.includes('cat_drinks')) {
      return { prefix: 'D', startNumber: 1 };
    }

    // Lookup custom prefix from database categories if custom
    for (const catId of list) {
      const cat = db.categories.find((c) => c.id === catId);
      if (cat && cat.prefix) {
        return { prefix: cat.prefix.toUpperCase(), startNumber: 1 };
      }
    }

    return { prefix: 'C', startNumber: 1 };
  }

  /**
   * Synchronously allocates the next sequential daily token inside an already-active db.runInTransaction lock.
   */
  public static allocateDailyTokenSync(
    categoryIds: string[],
    customBusinessDate?: string,
    canteenId?: string,
    collegeId?: string
  ): GeneratedTokenResult {
    const businessDate = customBusinessDate || TimeService.getBusinessDate();
    const targetCanteenId = canteenId || db.canteens[0]?.id || 'can_main';
    const targetCollegeId = collegeId || db.colleges[0]?.id || 'col_sngce';
    const { prefix, startNumber } = this.getPrefixForCategories(categoryIds);
    const effectivePrefix = prefix;

    // Find or create daily counter record for the specific canteen, business date & prefix
    let counter = db.dailyTokenCounters.find(
      (c) =>
        (c.canteenId === targetCanteenId || (!c.canteenId && targetCanteenId === 'can_main')) &&
        c.businessDate === businessDate &&
        (c.prefix === effectivePrefix || c.prefix === prefix)
    );

    let nextNumber: number;
    if (!counter) {
      nextNumber = startNumber; // 1 -> formatted as 001
      counter = {
        id: `counter_${targetCanteenId}_${businessDate}_${effectivePrefix}`,
        collegeId: targetCollegeId,
        canteenId: targetCanteenId,
        businessDate,
        prefix: effectivePrefix,
        currentNumber: nextNumber,
      };
      db.dailyTokenCounters.push(counter);
    } else {
      counter.currentNumber += 1;
      if (!counter.canteenId) counter.canteenId = targetCanteenId;
      if (!counter.collegeId) counter.collegeId = targetCollegeId;
      counter.prefix = effectivePrefix;
      nextNumber = counter.currentNumber;
    }

    // 3-digit zero-padded token representation (e.g. 001, 002, 010, 100)
    const paddedSequence = String(nextNumber).padStart(3, '0');
    const tokenString = `${effectivePrefix}-${paddedSequence}`;

    return {
      token: tokenString,
      prefix: effectivePrefix,
      sequenceNumber: nextNumber,
      businessDate,
      canteenId: targetCanteenId,
      collegeId: targetCollegeId,
    };
  }

  /**
   * Atomically generate a unique sequence token for the business day scoped to canteen.
   * Numbering starts from 001 and resets every next business day.
   * Token uniqueness is strictly scoped by: CanteenId + BusinessDate + Category + TokenNumber.
   * Transaction-safe with zero collision risk across canteens.
   */
  public static async generateDailyToken(
    categoryIds: string[],
    customBusinessDate?: string,
    canteenId?: string,
    collegeId?: string
  ): Promise<GeneratedTokenResult> {
    return db.runInTransaction(async () =>
      this.allocateDailyTokenSync(categoryIds, customBusinessDate, canteenId, collegeId)
    );
  }
}
