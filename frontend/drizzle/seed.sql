-- Demo data: four real Bay Area badminton gyms shown as example partners.
-- ShuttleFlow is not affiliated with them. Addresses, phones, hours, prices, policies and class
-- levels come from the gyms' public websites (bintangbadminton.org, baybadminton.com,
-- badmintonfoundation.org) and may be outdated. Coaches are invented: the gyms publish no coach names.
-- Court totals: Fremont 54 is the gym's own figure; Milpitas 13 is from a third-party directory;
-- Santa Clara 18 and Burlingame 24 were supplied by the project owner.
-- The test suite does not use this file: see tests/fixture.sql.

INSERT INTO users (email, password_hash, full_name, role) VALUES
-- BCrypt hashes for the documented local-only test passwords. The four managers share one password.
('manager.fremont@shuttleflow.com',     '$2a$10$cLUH.RnpLXYLEKUD88ZgROj7nCcTAorHLMAPckntZH1LKazW7fusi', 'Fremont Gym Manager',     'PROVIDER'),
('manager.santaclara@shuttleflow.com',  '$2a$10$cLUH.RnpLXYLEKUD88ZgROj7nCcTAorHLMAPckntZH1LKazW7fusi', 'Santa Clara Gym Manager', 'PROVIDER'),
('manager.burlingame@shuttleflow.com',  '$2a$10$cLUH.RnpLXYLEKUD88ZgROj7nCcTAorHLMAPckntZH1LKazW7fusi', 'Burlingame Gym Manager',  'PROVIDER'),
('manager.milpitas@shuttleflow.com',    '$2a$10$cLUH.RnpLXYLEKUD88ZgROj7nCcTAorHLMAPckntZH1LKazW7fusi', 'Milpitas Gym Manager',    'PROVIDER'),
('alex@shuttleflow.com',                '$2a$10$YpmeOR7gkPQzLu0kyP5IPeCz4.S/gc/GVtMeTONXWShK15TKLyJye', 'Alex Nguyen',             'CUSTOMER'),
('jamie@shuttleflow.com',               '$2a$10$2tjL5OyS8g/93gxTR4CEFOvcem92OIUbFFoWGqDSOfA6QudRPrRPG', 'Jamie Lee',               'CUSTOMER');

-- Gym ids 1-4 and manager user ids 1-4 line up in this order.
INSERT INTO gyms (name, area, address, city, zip, phone, email, website, total_courts, courts_approximate,
                  open_play_info, reservation_policy, lesson_info, manager_user_id) VALUES
('Bintang Badminton Fremont', 'San Jose area', '48900 Milmont Drive', 'Fremont', '94538', '(510) 270-8386',
 'info@bintangbadminton.org', 'https://bintangbadminton.org', 54, false,
 'Drop in any time during open hours; no reservation is needed. Non-members pay $21 per person at the front desk and members check in free. Open play cannot be paid online.',
 'Court reservations are $35 per hour, up to 6 players per court (the gym charges $30 per hour for 2 or more hours). Book morning slots (4 PM or earlier) by 8 AM the same day and evening slots (5 PM or later) by 3 PM the same day. Cancel at least 48 hours before the start. Non-members still pay the drop-in fee at check-in. Reserved courts are for recreational play only: no training or coaching.',
 'Private and semi-private lessons for all ages and levels, in singles or doubles skills. The schedule depends on coach availability. Prices are not published: contact the gym.', 1),
('Bintang Badminton Santa Clara', 'San Jose area', '2911 Mead Avenue', 'Santa Clara', '95051', '(408) 541-1837',
 'info@bintangbadminton.org', 'https://bintangbadminton.org', 18, false,
 'Drop in any time during open hours; no reservation is needed. Non-members pay $21 per person at the front desk and members check in free. Open play cannot be paid online.',
 'Court reservations are $35 per hour, up to 6 players per court (the gym charges $30 per hour for 2 or more hours). Book morning slots (4 PM or earlier) by 8 AM the same day and evening slots (5 PM or later) by 3 PM the same day. Cancel at least 48 hours before the start. Non-members still pay the drop-in fee at check-in. Reserved courts are for recreational play only: no training or coaching.',
 'Private and semi-private lessons for all ages and levels, in singles or doubles skills. The schedule depends on coach availability. Prices are not published: contact the gym.', 2),
('Bintang Badminton Burlingame', 'San Jose area', '1524 Rollins Road', 'Burlingame', '94010', '(650) 624-0002',
 'info@bintangbadminton.org', 'https://bintangbadminton.org', 24, true,
 'Drop in any time during open hours; no reservation is needed. Non-members pay $21 per person at the front desk and members check in free. Open play cannot be paid online.',
 'Court reservations are $35 per hour, up to 6 players per court (the gym charges $30 per hour for 2 or more hours). Book morning slots (4 PM or earlier) by 8 AM the same day and evening slots (5 PM or later) by 3 PM the same day. Cancel at least 48 hours before the start. Non-members still pay the drop-in fee at check-in. Reserved courts are for recreational play only: no training or coaching.',
 'Private and semi-private lessons for all ages and levels, in singles or doubles skills. The schedule depends on coach availability. Prices are not published: contact the gym.', 3),
('Bay Badminton Center Milpitas', 'San Jose area', '1191 West Montague Expressway', 'Milpitas', '95035', '408.942.2888',
 'info@baybadminton.com', 'https://www.baybadminton.com', 13, false,
 'Drop-ins are welcome during open hours; indoor court shoes are required. Pay at the front desk: open play cannot be paid online. The last published prices (2021) were $12 on weekdays before 2 PM and $14 on evenings and weekends, so call the gym for the current price.',
 'Court reservations are $33 per hour Monday to Friday 10 AM to 2 PM, and $55 per hour on weekday evenings and weekends. Up to 6 players per court; each additional player is $10 per hour. Reserve at least 24 hours ahead. Only designated courts can be reserved: Courts 12 and 13 on weekday mornings, Courts 6, 7 and 8 on weekday evenings and weekends. Check in no more than 5 minutes before the start. Email changes or cancellations at least 12 hours ahead; later ones incur a 15% fee. Recreational play only: no training lessons.',
 'One-on-one, one-hour private lessons through Bay Badminton Training Academy. Recommended rates vary by coach: $100 to $150 for 1 player, $55 to $80 per person for 2, $40 to $60 per person for 3, and $35 to $50 per person for 4. Arrange lessons by email or by phone.', 4);

INSERT INTO gym_hours (gym_id, days, hours, sort_order) VALUES
(1, 'Mon-Fri', '10:00 AM - 11:00 PM', 1), (1, 'Sat', '8:00 AM - 10:00 PM', 2), (1, 'Sun', '8:00 AM - 9:00 PM', 3),
(2, 'Mon-Fri', '11:00 AM - 2:00 PM, 6:00 PM - 11:00 PM', 1), (2, 'Sat', '7:30 AM - 10:00 PM', 2), (2, 'Sun', '9:00 AM - 9:00 PM', 3),
(3, 'Mon-Fri', '10:00 AM - 2:00 PM, 6:00 PM - 11:00 PM', 1), (3, 'Sat', '9:00 AM - 9:00 PM', 2), (3, 'Sun', '9:00 AM - 8:00 PM', 3),
(4, 'Mon-Fri', '10:00 AM - 2:00 PM', 1), (4, 'Mon, Wed, Thu evening', '4:00 PM - 10:30 PM', 2),
(4, 'Tue, Fri evening', '5:30 PM - 10:30 PM', 3), (4, 'Sat', '10:00 AM - 9:00 PM', 4), (4, 'Sun', '10:00 AM - 7:00 PM', 5);

-- Bintang publishes its class levels chain-wide, without days, times or tuition.
INSERT INTO gym_classes (gym_id, level, ages, schedule, price, description, sort_order)
SELECT g.gym_id, c.level, c.ages, c.schedule, c.price, c.description, c.sort_order
FROM gyms g CROSS JOIN (VALUES
  ('Beginner', 'Kids and adults', 'Monthly sessions; days and times are set by the gym', 'Contact the gym',
   'For anyone who has never had formal badminton training or is new to the sport.', 1),
  ('Intermediate', 'Kids and adults', 'Monthly sessions; days and times are set by the gym', 'Contact the gym',
   'For students with prior training who can do the basic footwork and shots.', 2),
  ('Team', 'By evaluation', 'At least three practices a week', 'Contact the gym',
   'Competition track. An evaluation is required and admission is at the coaches'' discretion.', 3)
) AS c(level, ages, schedule, price, description, sort_order)
WHERE g.gym_id IN (1, 2, 3);

INSERT INTO gym_classes (gym_id, level, ages, schedule, price, description, sort_order) VALUES
(1, 'Summer Camp', NULL, 'Weekly, Mon-Fri, June to August: morning 9 AM - 12 PM or afternoon 1 - 4 PM', '$295 per session per week', 'Registration is handled by the gym.', 4),
(2, 'Summer Camp', NULL, 'Weekly, Mon-Fri, June to August: morning 9 AM - 12 PM or afternoon 1 - 4 PM', '$360 per session per week', 'Registration is handled by the gym.', 4),
(3, 'Summer Camp', NULL, 'Weekly, Mon-Fri, June to August: morning 9 AM - 12 PM or afternoon 1 - 4 PM', '$295 per session per week', 'Registration is handled by the gym.', 4),
-- Bay Badminton Training Academy (BBTA) programme; schedule read from the academy's flyer, so confirm with the gym.
(4, 'Beginner', '6-19', 'Mon-Fri 4:10 - 6:10 PM; Sat 8 - 10 AM, 1 - 3 PM, 3 - 5 PM; Sun 12 - 2 PM, 2 - 4 PM, 4 - 6 PM',
 '$200 per month for 1 class a week, $340 for 2, $425 for 3', 'No prerequisite. A trial class is $55, credited if the student registers.', 1),
(4, 'Intermediate', '6-19', 'Mon-Fri 4:10 - 6:10 PM; Sat 1 - 3 PM, 3 - 5 PM; Sun 12 - 2 PM',
 '$200 per month for 1 class a week, $340 for 2, $425 for 3', 'Requires passing Beginner or a coach recommendation.', 2),
(4, 'Intermediate Competition', '7-19', 'Mon, Thu 4 - 6 PM; Sat, Sun 8 - 10 AM', 'Contact the gym', 'Yearly junior tournaments are required.', 3),
(4, 'High School', '13-19', 'Fri 6 - 8 PM; Sat 5 - 7 PM, 7 - 9 PM; Sun 2 - 4 PM',
 '$200 per month for 1 class a week, $340 for 2, $425 for 3', 'For high school players.', 4),
(4, 'Advanced', '10-19', 'Wed 6 - 8:30 PM; Fri 4 - 6 PM; Sat 7:30 - 10 AM; Sun 2 - 4 PM',
 '$425 per month for 3 classes a week, $480 for 4, $510 for 5', 'At least three classes a week.', 5),
(4, 'Elite Team', '10-19', 'Tue, Wed 6 - 8:30 PM; Fri 6 - 8 PM',
 '$425 per month for 3 classes a week, $480 for 4, $510 for 5', 'At least three classes a week.', 6),
(4, 'Rising Stars', NULL, 'Tue, Fri 4 - 6 PM; Sat 8 - 10 AM; Sun 4 - 6 PM', 'Contact the gym', NULL, 7),
(4, 'Adult Group Training', 'Adults', 'Mon and Thu (Beginner/Intermediate), Wed (Intermediate/Advanced), 8:30 - 10 PM',
 '$55 per session', 'Email the gym before attending.', 8);

-- Invented demo coaches (is_demo defaults to true).
INSERT INTO gym_coaches (gym_id, name, focus, sort_order) VALUES
(1, 'Coach Dana Whitlow', 'Beginner fundamentals, footwork', 1),
(1, 'Coach Marcus Oyelaran', 'Singles strategy', 2),
(1, 'Coach Priya Venkat', 'Doubles rotation and defence', 3),
(1, 'Coach Teo Lindqvist', 'Junior team training', 4),
(2, 'Coach Rosa Delgado', 'Beginner fundamentals', 1),
(2, 'Coach Kenji Arakaki', 'Singles, stroke mechanics', 2),
(2, 'Coach Amara Nwosu', 'Doubles and mixed doubles', 3),
(3, 'Coach Felix Brandt', 'Beginner and adult lessons', 1),
(3, 'Coach Noor Haddad', 'Footwork and conditioning', 2),
(3, 'Coach Silas Moreau', 'Doubles tactics', 3),
(4, 'Coach Ingrid Solberg', 'Beginner and intermediate juniors', 1),
(4, 'Coach Dev Raman', 'Competition singles', 2),
(4, 'Coach Mei Tanaka-Ross', 'Doubles, high school players', 3),
(4, 'Coach Owen Baptiste', 'Adult group and private training', 4),
(4, 'Coach Lucia Ferrante', 'Elite team, tournament preparation', 5);

-- Reservable courts. The Bintang gyms publish no reservable court numbers, so four demo courts each;
-- Bay Badminton's are its real designated rental courts. Every court belongs to its gym's manager.
INSERT INTO providers (user_id, name, type, location, gym_id)
SELECT g.manager_user_id, 'Court ' || n, 'COURT', g.name, g.gym_id
FROM gyms g CROSS JOIN generate_series(1, 4) AS n WHERE g.gym_id IN (1, 2, 3)
ORDER BY g.gym_id, n;
INSERT INTO providers (user_id, name, type, location, gym_id)
SELECT 4, 'Court ' || n, 'COURT', 'Bay Badminton Center Milpitas', 4 FROM unnest(ARRAY[6, 7, 8, 12, 13]) AS n ORDER BY n;

-- One service per court, priced by its gym.
INSERT INTO services (provider_id, name, duration_min, max_players, price)
SELECT p.provider_id,
       CASE WHEN p.gym_id <> 4 THEN 'Court Reservation'
            WHEN p.name IN ('Court 12', 'Court 13') THEN 'Court Reservation (weekday daytime)'
            ELSE 'Court Reservation (evenings and weekends)' END,
       60, 6,
       CASE WHEN p.gym_id <> 4 THEN 35.00 WHEN p.name IN ('Court 12', 'Court 13') THEN 33.00 ELSE 55.00 END
FROM providers p ORDER BY p.provider_id;

-- Open one-hour slots for the next 14 days, inside every gym's opening hours.
-- Bintang: weekdays 12, 6, 7, 8 PM; weekends 10 AM, 12, 2, 4 PM.
-- Bay Badminton: Courts 12/13 weekdays 10 AM - 2 PM; Courts 6/7/8 weekdays 6 - 10 PM, weekends 11 AM, 1, 3, 5 PM.
INSERT INTO availability_slots (provider_id, service_id, start_time, end_time, status)
SELECT p.provider_id, s.service_id, d.day + make_interval(hours => h), d.day + make_interval(hours => h + 1), 'OPEN'
FROM providers p
JOIN services s ON s.provider_id = p.provider_id
CROSS JOIN (SELECT CAST(CURRENT_DATE AS TIMESTAMP) + make_interval(days => n) AS day FROM generate_series(1, 14) AS n) AS d
CROSS JOIN LATERAL unnest(CASE
  WHEN p.gym_id <> 4 AND EXTRACT(ISODOW FROM d.day) < 6 THEN ARRAY[12, 18, 19, 20]
  WHEN p.gym_id <> 4 THEN ARRAY[10, 12, 14, 16]
  WHEN p.name IN ('Court 12', 'Court 13') AND EXTRACT(ISODOW FROM d.day) < 6 THEN ARRAY[10, 11, 12, 13]
  WHEN p.name IN ('Court 12', 'Court 13') THEN ARRAY[]::int[]
  WHEN EXTRACT(ISODOW FROM d.day) < 6 THEN ARRAY[18, 19, 20, 21]
  ELSE ARRAY[11, 13, 15, 17] END) AS h
ORDER BY d.day, h, p.provider_id;

-- One BOOKED appointment starting a few hours after seeding, so the reminder agent has something due.
-- Alex (user 5) has Court 6 at Bay Badminton. It is a demo row and may fall outside opening hours.
-- It cannot overlap a generated slot: those start tomorrow at 11 AM or later, and now + 6 hours is earlier.
WITH slot AS (
  INSERT INTO availability_slots (provider_id, service_id, start_time, end_time, status)
  SELECT p.provider_id, s.service_id, LOCALTIMESTAMP(0) + INTERVAL '6' HOUR, LOCALTIMESTAMP(0) + INTERVAL '7' HOUR, 'BOOKED'
  FROM providers p JOIN services s ON s.provider_id = p.provider_id
  WHERE p.gym_id = 4 AND p.name = 'Court 6'
  RETURNING slot_id
)
INSERT INTO appointments (slot_id, user_id, status, active_slot_id) SELECT slot_id, 5, 'BOOKED', slot_id FROM slot;
