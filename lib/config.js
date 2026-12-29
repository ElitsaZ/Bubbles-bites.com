/*
 * Bubbles & Bites order settings.
 * One file for both the order page (browser) and the checkout scripts (server),
 * so prices, delivery days and the delivery area are always the same in both places.
 * Change prices here, push, and both sides update together.
 */
(function (root) {
  const CONFIG = {
    currency: 'EUR',

    // Price per box, including VAT and delivery.
    plans: {
      single:  { price: 169.99, boxes: 1,  paidBoxes: 1,  hubspot: 'Single',   jotform: 'Single' },
      three:   { price: 139.99, boxes: 3,  paidBoxes: 3,  hubspot: '3 months', jotform: '3 Months' },
      yearly:  { price: 119.99, boxes: 12, paidBoxes: 11, hubspot: 'Yearly',   jotform: 'Yearly' } // 12th box free
    },

    // Price changes per box.
    alcoholFree: {
      none:    { delta: 0,   hubspot: 'None',    jotform: 'None' },
      replace: { delta: -20, hubspot: 'Replace', jotform: 'Replace' },
      extra:   { delta: 30,  hubspot: 'Extra',   jotform: 'Extra' }
    },
    extraBites: 30,

    // Delivery days: 5 = Friday, 6 = Saturday.
    deliveryDays: [5, 6],
    // Orders up to Tuesday 23:59 (Amsterdam time) can still get that week's box.
    weeksAhead: 6,
    // Earliest possible first delivery (YYYY-MM-DD), or null for no limit.
    firstDeliveryFrom: '2027-01-15',
    // Days we do not deliver (holidays), YYYY-MM-DD.
    closedDates: ['2026-12-25', '2026-12-26', '2027-01-01'],

    // Same postcode list as the waiting list.
    deliveryPostcodes: '2011-2037, 2040-2042, 2060-2061, 2101-2106, 2130-2149, 2156-2159, 2165, 1161, 1117-1119, 1435-1438',

    // Delivery slots, chosen together with the date.
    slots: {
      morning: { nl: '8.00-12.30', en: '8.00-12.30' },
      afternoon: { nl: '12.30-17.00', en: '12.30-17.00' },
      evening: { nl: 'Na 17.00', en: 'After 17.00' }
    },

    // Friends offer: only visible to people with the voucher code.
    // The code itself is NOT in this file (it is public): set FRIENDS_CODE in Vercel.
    // No FRIENDS_CODE in Vercel = offer switched off.
    friends: {
      dates: ['2026-12-31', '2027-01-02'], // each can be ordered until 23:59 the day before
      lastOrderDay: '2027-01-01', // orders until 23:59 on this day
      limit: 10,                  // boxes in total
      // Dutch Alcohol Act, article 2a: never more than 25% off drinks above 0.5% alcohol.
      discount: { withAlcohol: 25, alcoholFree: 50 }
    },

    jotformId: '263154744937062',

    hubspot: {
      pipeline: 'default',
      stages: {
        awaitingPayment: 'appointmentscheduled',
        paid: '6457783525',
        active: '6458530029',
        completed: '6457783526',
        canceled: '6457783527'
      }
    }
  };

  const round2 = n => Math.round(n * 100) / 100;

  // Prices. The chosen extras stay the same for every box in a package until the customer changes them.
  // percent = voucher discount on the box, 0 for none.
  CONFIG.price = function (plan, alcoholFree, extraBites, percent) {
    const p = CONFIG.plans[plan];
    const a = CONFIG.alcoholFree[alcoholFree] || CONFIG.alcoholFree.none;
    if (!p) return null;
    const extras = a.delta + (extraBites ? CONFIG.extraBites : 0);
    const full = Math.round((p.price + extras) * 100);
    const discount = Math.floor(full * (percent || 0) / 100) / 100; // rounded down: never above the maximum
    const firstBox = round2(full / 100 - discount);
    const nextBox = full / 100;
    const freeBox = Math.max(0, extras); // the free 12th box: only extras are paid
    const packageValue = round2(firstBox + nextBox * (p.paidBoxes - 1) + freeBox * (p.boxes - p.paidBoxes));
    return { firstBox, nextBox, freeBox, discount, packageValue, perBox: p.price };
  };

  // Voucher discount in percent for this choice of bottle.
  CONFIG.friendsPercent = alcoholFree =>
    alcoholFree === 'replace' ? CONFIG.friends.discount.alcoholFree : CONFIG.friends.discount.withAlcohol;
  // Friends delivery days that can still be ordered: until the day before.
  CONFIG.friendsDates = now => CONFIG.friends.dates.filter(d => CONFIG.todayAmsterdam(now) < d);
  CONFIG.friendsOpen = now => CONFIG.todayAmsterdam(now) <= CONFIG.friends.lastOrderDay;

  CONFIG.inArea = function (postcode) {
    const n = parseInt(String(postcode || '').replace(/\s/g, '').slice(0, 4), 10);
    if (isNaN(n)) return false;
    return CONFIG.deliveryPostcodes.split(',').some(r => {
      const [a, b] = r.trim().split('-').map(x => parseInt(x, 10));
      return !isNaN(a) && n >= a && n <= (isNaN(b) ? a : b);
    });
  };

  // Today's date in Amsterdam as YYYY-MM-DD.
  CONFIG.todayAmsterdam = function (now) {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now || new Date());
    return parts; // en-CA formats as YYYY-MM-DD
  };

  const addDays = (iso, n) => {
    const d = new Date(iso + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const weekday = iso => new Date(iso + 'T12:00:00Z').getUTCDay();

  // Delivery dates someone can choose today.
  CONFIG.availableDates = function (now) {
    const today = CONFIG.todayAmsterdam(now);
    const out = [];
    for (let i = 0; i <= CONFIG.weeksAhead * 7 + 6 && out.length < CONFIG.weeksAhead * CONFIG.deliveryDays.length; i++) {
      const d = addDays(today, i);
      const wd = weekday(d);
      if (!CONFIG.deliveryDays.includes(wd)) continue;
      const tuesday = addDays(d, -((wd - 2 + 7) % 7)); // Tuesday of that week
      if (today > tuesday) continue;
      if (CONFIG.firstDeliveryFrom && d < CONFIG.firstDeliveryFrom) continue;
      if (CONFIG.closedDates.includes(d)) continue;
      out.push(d);
    }
    return out;
  };

  CONFIG.weekdayName = iso => ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][weekday(iso)];
  CONFIG.addDays = addDays;

  // Last day to withdraw: 14 days after delivery. When that is a weekend day or public holiday, the next working day.
  function holidays(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
    const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
    const easter = new Date(Date.UTC(y, Math.floor(n / 31) - 1, n % 31 + 1)).toISOString().slice(0, 10);
    return [y + '-01-01', addDays(easter, -2), addDays(easter, 1), y + '-04-27', y + '-05-05', addDays(easter, 39), addDays(easter, 50), y + '-12-25', y + '-12-26'];
  }
  CONFIG.withdrawUntil = function (delivery) {
    let d = addDays(delivery, 14);
    while ([0, 6].includes(weekday(d)) || holidays(Number(d.slice(0, 4))).includes(d)) d = addDays(d, 1);
    return d;
  };

  // The monthly rhythm around one delivery (all dates YYYY-MM-DD).
  //   check-in email : Friday, two weeks before the delivery week
  //   pause deadline : Tuesday of the week before (10 days before a Friday delivery)
  //   charge         : Friday, one week before
  //   payment cutoff : Tuesday of the delivery week
  CONFIG.schedule = function (delivery) {
    const tuesday = addDays(delivery, -((weekday(delivery) - 2 + 7) % 7));
    return { checkin: addDays(tuesday, -11), pauseDeadline: addDays(tuesday, -7), charge: addDays(tuesday, -4), cutoff: tuesday };
  };

  // Next monthly delivery after `current`: the same weekday, closest to the day of the month of the first box.
  // Counting from the first box keeps the rhythm at exactly 12 boxes a year, also after a pause.
  CONFIG.nextDelivery = function (first, current) {
    const [y, m, d] = first.split('-').map(Number);
    const wd = weekday(current);
    for (let k = 1; k < 40; k++) {
      const last = new Date(Date.UTC(y, m - 1 + k + 1, 0)).getUTCDate();
      const target = new Date(Date.UTC(y, m - 1 + k, Math.min(d, last))).toISOString().slice(0, 10);
      let shift = (wd - weekday(target) + 7) % 7;
      if (shift > 3) shift -= 7;
      let date = addDays(target, shift);
      while (CONFIG.closedDates.includes(date)) date = addDays(date, 7);
      if (date >= addDays(current, 21)) return date;
    }
    throw new Error('No next delivery found');
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = CONFIG;
  else root.BNB_CONFIG = CONFIG;
})(typeof window !== 'undefined' ? window : this);
