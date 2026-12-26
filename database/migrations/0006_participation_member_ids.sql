-- Capture the short reference at submission time. A NULL reference means
-- there was no unique eligible match, or this row predates the feature.
ALTER TABLE volunteers ADD COLUMN member_id TEXT REFERENCES member_cards(member_ref);
ALTER TABLE event_rsvps ADD COLUMN member_id TEXT REFERENCES member_cards(member_ref);
ALTER TABLE contribution_pledges ADD COLUMN member_id TEXT REFERENCES member_cards(member_ref);

DROP VIEW volunteer_roster;
CREATE VIEW volunteer_roster AS
SELECT g.event_id, e.event_year, v.event_volunteer_group_id, g.name AS group_name,
       v.user_id, u.first_name, u.last_name, u.phone, u.email, v.comments, v.member_id
FROM volunteers AS v
JOIN event_volunteer_groups AS g ON g.id = v.event_volunteer_group_id
JOIN events AS e ON e.id = g.event_id
JOIN users AS u ON u.id = v.user_id;

DROP VIEW rsvp_roster;
CREATE VIEW rsvp_roster AS
SELECT r.event_id, e.event_year, r.user_id, u.first_name, u.last_name,
       u.phone, u.email, r.bringing_bathukamma, r.attendee_count, r.comments, r.member_id
FROM event_rsvps AS r
JOIN events AS e ON e.id = r.event_id
JOIN users AS u ON u.id = r.user_id;
