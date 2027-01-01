-- Test fixture: the small fixed data set the test suite relies on (ids are asserted in tests).
-- The demo data shown in the app is drizzle/seed.sql.
INSERT INTO users (email, password_hash, full_name, role) VALUES
-- BCrypt hashes for the documented local-only test passwords.
('court.manager@shuttleflow.com', '$2a$10$cLUH.RnpLXYLEKUD88ZgROj7nCcTAorHLMAPckntZH1LKazW7fusi', 'Court Manager', 'PROVIDER'),
('coach.kim@shuttleflow.com',     '$2a$10$.gQObBoo78jf2kTIM/4J3eVMh9U9CnyUog27duZ.I51uOUOixybO2', 'Coach Kim',     'PROVIDER'),
('alex@shuttleflow.com',          '$2a$10$YpmeOR7gkPQzLu0kyP5IPeCz4.S/gc/GVtMeTONXWShK15TKLyJye', 'Alex Nguyen',   'CUSTOMER'),
('jamie@shuttleflow.com',         '$2a$10$2tjL5OyS8g/93gxTR4CEFOvcem92OIUbFFoWGqDSOfA6QudRPrRPG', 'Jamie Lee',     'CUSTOMER');

-- One test gym; both providers belong to it. The court manager (user 1) manages the gym.
INSERT INTO gyms (name, area, address, city, zip, phone, email, website, total_courts, open_play_info, reservation_policy, lesson_info, manager_user_id) VALUES
('ShuttleFlow Arena', 'Test area', '1 Test Way', 'Testville', '00000', '555-0100', 'arena@shuttleflow.com', 'https://example.com', 3,
 'Drop-in is $10, paid at the front desk.', 'Reserve by the hour. Cancel before the start time.', 'Private lessons are arranged with the front desk.', 1);
INSERT INTO gym_hours (gym_id, days, hours, sort_order) VALUES (1, 'Mon-Fri', '7:00 AM - 10:00 PM', 1), (1, 'Sat-Sun', '8:00 AM - 8:00 PM', 2);
INSERT INTO gym_classes (gym_id, level, ages, schedule, price, description, sort_order) VALUES
(1, 'Beginner', '6-19', 'Mon 4:00-6:00 PM', '$100 per month', 'For new players.', 1);
INSERT INTO gym_coaches (gym_id, name, focus, sort_order) VALUES (1, 'Demo Coach One', 'Singles', 1);

INSERT INTO providers (user_id, name, type, location, gym_id) VALUES
(1, 'Court 3',   'COURT', 'ShuttleFlow Arena - Building A', 1),
(2, 'Coach Kim', 'COACH', 'ShuttleFlow Arena - Training Room 1', 1);

INSERT INTO services (provider_id, name, duration_min, max_players, price) VALUES
(1, 'Singles Court Rental',      60, 2, 20.00),
(1, 'Doubles Court Rental',      60, 4, 20.00),
(2, 'Private Coaching Session',  60, 1, 40.00);

-- Slots are relative to the boot date so the demo data is always in the future.
-- Standard SQL interval arithmetic keeps this portable across PostgreSQL and H2.
INSERT INTO availability_slots (provider_id, service_id, start_time, end_time, status) VALUES
(1, 1, CAST(CURRENT_DATE AS TIMESTAMP) + INTERVAL '1' DAY + INTERVAL '9' HOUR,  CAST(CURRENT_DATE AS TIMESTAMP) + INTERVAL '1' DAY + INTERVAL '10' HOUR, 'OPEN'),
(1, 2, CAST(CURRENT_DATE AS TIMESTAMP) + INTERVAL '1' DAY + INTERVAL '18' HOUR, CAST(CURRENT_DATE AS TIMESTAMP) + INTERVAL '1' DAY + INTERVAL '19' HOUR, 'OPEN'),
(1, 2, CAST(CURRENT_DATE AS TIMESTAMP) + INTERVAL '2' DAY + INTERVAL '10' HOUR, CAST(CURRENT_DATE AS TIMESTAMP) + INTERVAL '2' DAY + INTERVAL '11' HOUR, 'OPEN'),
(1, 1, CAST(CURRENT_DATE AS TIMESTAMP) + INTERVAL '3' DAY + INTERVAL '19' HOUR, CAST(CURRENT_DATE AS TIMESTAMP) + INTERVAL '3' DAY + INTERVAL '20' HOUR, 'OPEN'),
(2, 3, CAST(CURRENT_DATE AS TIMESTAMP) + INTERVAL '1' DAY + INTERVAL '16' HOUR, CAST(CURRENT_DATE AS TIMESTAMP) + INTERVAL '1' DAY + INTERVAL '17' HOUR, 'OPEN'),
(2, 3, CAST(CURRENT_DATE AS TIMESTAMP) + INTERVAL '3' DAY + INTERVAL '15' HOUR, CAST(CURRENT_DATE AS TIMESTAMP) + INTERVAL '3' DAY + INTERVAL '16' HOUR, 'OPEN'),
(2, 3, CAST(CURRENT_DATE AS TIMESTAMP) + INTERVAL '5' DAY + INTERVAL '17' HOUR, CAST(CURRENT_DATE AS TIMESTAMP) + INTERVAL '5' DAY + INTERVAL '18' HOUR, 'OPEN');

-- M4 demo: one BOOKED appointment starting a few hours after boot, so the reminder agent
-- always has something due within 24h. Slot 8 is booked by Alex (user 3).
INSERT INTO availability_slots (provider_id, service_id, start_time, end_time, status) VALUES
(1, 1, LOCALTIMESTAMP(0) + INTERVAL '6' HOUR, LOCALTIMESTAMP(0) + INTERVAL '7' HOUR, 'BOOKED');
INSERT INTO appointments (slot_id, user_id, status, active_slot_id) VALUES (8, 3, 'BOOKED', 8);
