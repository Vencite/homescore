DROP INDEX users_active_role;
CREATE UNIQUE INDEX users_active_owner ON users(role) WHERE role='owner' AND active=1;
