-- Owner-approved access for Senior Leader to ticket and operational report menus.
-- Existing ticket predicates continue to enforce each user's explicit data scope.
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT role_row."id", permission_row."id"
FROM "roles" AS role_row
JOIN "permissions" AS permission_row ON permission_row."code" = 'tickets.read'
WHERE role_row."code" = 'senior_leader'
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
