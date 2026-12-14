-- Owner-approved ticket/report read access for operational roles.
-- Existing ticket scope predicates still limit each account's data.
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT role_row."id", permission_row."id"
FROM "roles" AS role_row
JOIN "permissions" AS permission_row ON permission_row."code" = 'tickets.read'
WHERE role_row."code" IN ('team_leader', 'helpdesk', 'officer')
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
