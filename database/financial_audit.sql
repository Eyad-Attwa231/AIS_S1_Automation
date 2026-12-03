-- Hotel Management System — Module 5 financial audit
-- READ ONLY: this file contains SELECT statements only.
-- Sources and semantics verified in Shared Contract v1:
-- rooms(id, room_type, price_per_night)
-- bookings(id, room_id, check_in, check_out, total_price, status, created_at)
-- check_out is exclusive. Booking totals are set by HOTEL_M1_BOOKING_PROCESS
-- from stay nights × room price at booking time. There is no payment/expense data.

-- 1. Room pricing totals and quality.
SELECT
  COUNT(*) AS total_rooms,
  COUNT(*) FILTER (WHERE price_per_night IS NULL) AS rooms_missing_price,
  COUNT(*) FILTER (WHERE price_per_night = 0) AS rooms_zero_price,
  COUNT(*) FILTER (WHERE price_per_night < 0) AS rooms_negative_price,
  MIN(price_per_night) AS minimum_recorded_price_per_night,
  MAX(price_per_night) AS maximum_recorded_price_per_night,
  AVG(price_per_night) AS average_recorded_price_per_night,
  MIN(price_per_night) FILTER (WHERE price_per_night > 0) AS minimum_positive_price_per_night,
  MAX(price_per_night) FILTER (WHERE price_per_night > 0) AS maximum_positive_price_per_night,
  AVG(price_per_night) FILTER (WHERE price_per_night > 0) AS average_positive_price_per_night
FROM public.rooms;

-- 2. Current room price distribution by room type.
SELECT
  room_type,
  COUNT(*) AS total_rooms,
  COUNT(*) FILTER (WHERE price_per_night IS NULL) AS rooms_missing_price,
  COUNT(*) FILTER (WHERE price_per_night = 0) AS rooms_zero_price,
  COUNT(*) FILTER (WHERE price_per_night < 0) AS rooms_negative_price,
  MIN(price_per_night) AS minimum_recorded_price_per_night,
  MAX(price_per_night) AS maximum_recorded_price_per_night,
  AVG(price_per_night) AS average_recorded_price_per_night,
  MIN(price_per_night) FILTER (WHERE price_per_night > 0) AS minimum_positive_price_per_night,
  MAX(price_per_night) FILTER (WHERE price_per_night > 0) AS maximum_positive_price_per_night,
  AVG(price_per_night) FILTER (WHERE price_per_night > 0) AS average_positive_price_per_night
FROM public.rooms
GROUP BY room_type
ORDER BY room_type;

-- 3. Booking counts and stored total_price classification by current status.
SELECT
  status,
  COUNT(*) AS booking_count,
  COUNT(*) FILTER (WHERE total_price IS NULL) AS null_total_price_count,
  COUNT(*) FILTER (WHERE total_price = 0) AS zero_total_price_count,
  COUNT(*) FILTER (WHERE total_price > 0) AS positive_total_price_count,
  COUNT(*) FILTER (WHERE total_price < 0) AS negative_total_price_count,
  SUM(total_price) AS sum_of_stored_total_price,
  SUM(total_price) FILTER (WHERE total_price > 0) AS sum_of_positive_total_price
FROM public.bookings
GROUP BY status
ORDER BY status;

-- 4. Stored booking values grouped by booking creation date.
SELECT
  created_at::date AS booking_created_date,
  COUNT(*) AS booking_count,
  COUNT(*) FILTER (WHERE total_price IS NULL) AS null_total_price_count,
  COUNT(*) FILTER (WHERE total_price = 0) AS zero_total_price_count,
  SUM(total_price) AS sum_of_stored_total_price,
  SUM(total_price) FILTER (WHERE total_price > 0) AS sum_of_positive_total_price
FROM public.bookings
GROUP BY created_at::date
ORDER BY booking_created_date;

-- 5. Candidate calculation differences against the CURRENT room rate.
-- A difference is not proof of an incorrect booking price: rooms.price_per_night
-- has no history, so the current rate may differ from the rate at booking time.
-- Exclude pending/cancelled records and rows with unusable inputs from this check.
SELECT
  b.id AS booking_id,
  b.status,
  b.room_id,
  b.check_in,
  b.check_out,
  (b.check_out::date - b.check_in::date) AS stay_nights,
  b.total_price AS stored_total_price,
  r.price_per_night AS current_room_price_per_night,
  r.price_per_night * (b.check_out::date - b.check_in::date) AS expected_total_at_current_rate,
  b.total_price - (r.price_per_night * (b.check_out::date - b.check_in::date)) AS difference_from_current_rate
FROM public.bookings AS b
JOIN public.rooms AS r ON r.id = b.room_id
WHERE b.status NOT IN ('pending', 'cancelled')
  AND b.total_price > 0
  AND r.price_per_night > 0
  AND b.check_out::date > b.check_in::date
  AND ABS(b.total_price - (r.price_per_night * (b.check_out::date - b.check_in::date))) > 0.01
ORDER BY b.created_at, b.id;

-- 6. Bookings whose referenced room row is absent (integrity check).
SELECT
  b.id AS booking_id,
  b.room_id,
  b.status,
  b.created_at
FROM public.bookings AS b
LEFT JOIN public.rooms AS r ON r.id = b.room_id
WHERE r.id IS NULL
ORDER BY b.created_at, b.id;

-- 7. Bookings with unusable financial inputs or dates for a room-price comparison.
SELECT
  b.id AS booking_id,
  b.status,
  b.room_id,
  b.check_in,
  b.check_out,
  b.total_price,
  r.id AS matched_room_id,
  r.price_per_night
FROM public.bookings AS b
LEFT JOIN public.rooms AS r ON r.id = b.room_id
WHERE b.total_price IS NULL
   OR b.total_price <= 0
   OR r.id IS NULL
   OR r.price_per_night IS NULL
   OR r.price_per_night <= 0
   OR b.check_out::date <= b.check_in::date
ORDER BY b.created_at, b.id;

-- 8. Aggregate indicators of missing sources that limit reliable revenue reporting.
-- These report only booking/room source completeness; they do not imply cash flow.
SELECT
  (SELECT COUNT(*) FROM public.bookings) AS booking_rows,
  (SELECT COUNT(*) FROM public.bookings WHERE total_price IS NULL) AS bookings_missing_total_price,
  (SELECT COUNT(*) FROM public.bookings WHERE total_price = 0) AS bookings_zero_total_price,
  (SELECT COUNT(*) FROM public.bookings WHERE total_price < 0) AS bookings_negative_total_price,
  (SELECT COUNT(*) FROM public.rooms WHERE price_per_night IS NULL) AS rooms_missing_price_per_night,
  (SELECT COUNT(*) FROM public.rooms WHERE price_per_night <= 0) AS rooms_nonpositive_price_per_night;
