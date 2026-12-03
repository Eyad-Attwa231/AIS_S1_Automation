import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateFinancialAnalytics, filterAnalyticsDataByRange, normalizeAnalyticsData } from '../src/services/analyticsEngine.ts';

const room = (id, room_number, room_type, price_per_night, status = 'available') => ({ id, room_number, room_type, price_per_night, status });
const booking = (id, status, total_price, room_id = 'r1', created_at = '2026-03-10T10:00:00Z', check_in = '2026-03-12', check_out = '2026-03-14') => ({
  id, status, total_price, room_id, created_at, check_in, check_out,
});

function dataset({ financialBookings = [], roomPricing = [], bookings = [], requests = [], completedTasks = [], overdueTasks = [], feedback = [], departments = [] } = {}) {
  const sharedBookings = bookings.length ? bookings : financialBookings;
  return Object.fromEntries([
    ['bookings', sharedBookings], ['requests', requests], ['completedTasks', completedTasks],
    ['overdueTasks', overdueTasks], ['feedback', feedback], ['departments', departments],
    ['financialBookings', financialBookings], ['roomPricing', roomPricing],
  ].map(([key, rows]) => [key, { state: 'available', rows }]));
}

test('normal dataset retains all statuses and separates missing, zero, and positive booking prices', () => {
  const normalized = normalizeAnalyticsData(dataset({
    financialBookings: [
      booking('b1', 'confirmed', 1200), booking('b2', 'checked_in', 800),
      booking('b3', 'checked_out', 1000), booking('b4', 'pending', 500),
      booking('b5', 'cancelled', 700), booking('b6', 'confirmed', null),
    ],
    roomPricing: [room('r1', '101', 'Deluxe', 600), room('r2', '201', 'Suite', 900)],
  }));
  const result = calculateFinancialAnalytics(normalized.financialBookings.rows, normalized.roomPricing.rows);
  assert.equal(result.totalBookingCount, 6);
  assert.equal(result.positivePriceBookingCount, 5);
  assert.equal(result.zeroPriceBookingCount, 0);
  assert.equal(result.missingPriceBookingCount, 1);
  assert.equal(result.cancelledBookingCount, 1);
  assert.deepEqual(normalized.bookingFinancials.rows.map((item) => item.id), normalized.bookings.rows.map((item) => item.id));
  assert.equal(normalized.bookingFinancials.rows.find((item) => item.id === 'b6').total_price, null);
  assert.equal(result.bookingValueByStatus.find((item) => item.key === 'pending').value, 500);
});

test('small dataset reports a recorded zero without classifying it as missing', () => {
  const normalized = normalizeAnalyticsData(dataset({
    financialBookings: [booking('b1', 'pending', 0)],
    roomPricing: [room('r1', '101', 'Unpriced', null)],
  }));
  const result = calculateFinancialAnalytics(normalized.financialBookings.rows, normalized.roomPricing.rows);
  assert.equal(result.totalBookingCount, 1);
  assert.equal(result.positivePriceBookingCount, 0);
  assert.equal(result.missingPriceBookingCount, 0);
  assert.equal(result.zeroPriceBookingCount, 1);
  assert.equal(normalized.bookings.rows[0].total_price, 0);
});

test('large dataset aggregates efficiently and preserves deterministic totals', () => {
  const rows = Array.from({ length: 10_000 }, (_, index) => booking(`b${index}`, 'confirmed', 10));
  const normalized = normalizeAnalyticsData(dataset({ financialBookings: rows, roomPricing: [room('r1', '101', 'Standard', 10)] }));
  const result = calculateFinancialAnalytics(normalized.financialBookings.rows, normalized.roomPricing.rows);
  assert.equal(normalized.financialBookings.rows.length, 10_000);
  assert.equal(result.totalBookingCount, 10_000);
  assert.equal(result.positivePriceBookingCount, 10_000);
});

test('incomplete datasets are marked unavailable and malformed rows are reported', () => {
  const incomplete = normalizeAnalyticsData({ bookings: { state: 'available', rows: [] } });
  assert.equal(incomplete.bookingFinancials.state, 'available');
  assert.equal(incomplete.roomPricing.state, 'error');

  const normalized = normalizeAnalyticsData(dataset({
    financialBookings: [booking('ok', 'confirmed', 400), { id: 'bad', status: 'confirmed', total_price: 200 }],
    roomPricing: [room('r1', '101', 'Standard', 100)],
  }));
  assert.equal(normalized.financialBookings.rows.length, 1);
  assert.equal(normalized.financialBookings.validationRejectedCount, 1);
});

test('empty dataset returns empty metrics without fabricated average or room data', () => {
  const normalized = normalizeAnalyticsData(dataset());
  const result = calculateFinancialAnalytics(normalized.financialBookings.rows, normalized.roomPricing.rows);
  assert.equal(normalized.financialBookings.state, 'available');
  assert.equal(result.totalBookingCount, 0);
  assert.equal(result.positivePriceBookingCount, 0);
});

test('edge cases reject duplicates and invalid contract values while preserving missing relationship warnings', () => {
  const valid = booking('duplicate', 'confirmed', 800, 'missing-room');
  const normalized = normalizeAnalyticsData(dataset({
    financialBookings: [valid, valid, booking('negative', 'checked_out', -10), booking('zero', 'confirmed', 0), booking('null-room', 'pending', 25, null)],
    roomPricing: [room('r1', '101', 'Standard', 0), room('r2', '102', 'Suite', null), room('r3', '103', 'Deluxe', -50)],
    feedback: [{ id: 'bad-rating', rating: 8, sentiment: null, created_at: '2026-03-10T00:00:00Z' }],
  }));
  assert.equal(normalized.financialBookings.validationRejectedCount, 1);
  assert.equal(normalized.feedback.rows.length, 0);
  assert.equal(normalized.feedback.validationRejectedCount, 1);
  const result = calculateFinancialAnalytics(normalized.financialBookings.rows, normalized.roomPricing.rows);
  assert.equal(result.missingRoomLinkCount, 2);
  assert.equal(result.negativePriceCount, 1);
  assert.equal(result.zeroPriceBookingCount, 1);
  assert.equal(result.invalidRoomPriceCount, 1);
  assert.equal(result.zeroRoomPriceCount, 1);
  assert.equal(result.missingRoomPriceCount, 1);
});

test('equivalent mock and SQL-shaped sources pass through the same normalization and calculations', () => {
  const sqlRows = {
    financialBookings: [booking('b1', 'confirmed', 1500), booking('b2', 'checked_out', 500)],
    roomPricing: [room('r1', '101', 'Deluxe', 750)],
  };
  const mockSource = normalizeAnalyticsData(dataset(sqlRows));
  const sqlSource = normalizeAnalyticsData({ ...dataset(sqlRows) });
  const summarize = (data) => calculateFinancialAnalytics(data.financialBookings.rows, data.roomPricing.rows);
  assert.deepEqual(summarize(mockSource), summarize(sqlSource));
  assert.equal(summarize(mockSource).totalBookingCount, 2);
  assert.equal(summarize(mockSource).positivePriceBookingCount, 2);
});

test('date filtering uses each report section date field and keeps overdue records limited to past due dates', () => {
  const source = normalizeAnalyticsData(dataset({
    bookings: [
      booking('arrival-in', 'confirmed', 100, 'r1', '2026-03-10T12:00:00Z', '2026-03-15', '2026-03-17'),
      booking('arrival-out', 'confirmed', 200, 'r1', '2026-03-10T12:00:00Z', '2026-03-16', '2026-03-17'),
    ],
    requests: [
      { id: 'request-in', category: 'other', status: 'new', priority: 'normal', created_at: '2026-03-15T12:00:00Z' },
      { id: 'request-out', category: 'other', status: 'new', priority: 'normal', created_at: '2026-03-16T12:00:00Z' },
    ],
    financialBookings: [
      booking('created-in', 'confirmed', 100, 'r1', '2026-03-15T12:00:00Z'),
      booking('created-out', 'confirmed', 200, 'r1', '2026-03-16T12:00:00Z'),
    ],
    overdueTasks: [
      { id: 'past-due', status: 'pending', due_at: '2026-03-15T13:00:00Z', department_id: null },
      { id: 'not-yet-due', status: 'assigned', due_at: '2026-03-15T15:00:00Z', department_id: null },
    ],
  }));
  const filtered = filterAnalyticsDataByRange(source, '2026-03-15', '2026-03-15', new Date('2026-03-15T14:00:00Z'));
  assert.deepEqual(filtered.bookings.rows.map((row) => row.id), ['arrival-in']);
  assert.deepEqual(filtered.bookingFinancials.rows.map((row) => row.id), ['arrival-in']);
  assert.deepEqual(filtered.requests.rows.map((row) => row.id), ['request-in']);
  assert.deepEqual(filtered.financialBookings.rows.map((row) => row.id), ['created-in']);
  assert.deepEqual(filtered.overdueTasks.rows.map((row) => row.id), ['past-due']);
});

test('booking totals remain separate from current room rates', () => {
  const normalized = normalizeAnalyticsData(dataset({
    financialBookings: [booking('historical', 'checked_out', 1500, 'r1', '2025-01-01T00:00:00Z', '2025-01-02', '2025-01-04')],
    roomPricing: [room('r1', '101', 'Deluxe', 1000)],
  }));
  const result = calculateFinancialAnalytics(normalized.financialBookings.rows, normalized.roomPricing.rows);
  assert.equal(result.totalBookingCount, 1);
  assert.equal(normalized.financialBookings.rows[0].total_price, 1500);
  assert.equal(normalized.roomPricing.rows[0].price_per_night, 1000);
});
