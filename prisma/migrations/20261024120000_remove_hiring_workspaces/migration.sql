-- Removes the hiring workspaces and pipeline (PRs #30 and #31), which were reverted.
-- Their migrations stay in history so databases that applied them stay consistent;
-- IF EXISTS keeps this safe on databases that never had them. All their data is deleted.

-- DropTable (dependents first)
DROP TABLE IF EXISTS "Activity";
DROP TABLE IF EXISTS "Note";
DROP TABLE IF EXISTS "Application";
DROP TABLE IF EXISTS "Candidate";
DROP TABLE IF EXISTS "Job";
DROP TABLE IF EXISTS "Invite";
DROP TABLE IF EXISTS "Membership";
DROP TABLE IF EXISTS "Organization";

-- DropEnum
DROP TYPE IF EXISTS "ApplicationStage";
DROP TYPE IF EXISTS "JobStatus";
DROP TYPE IF EXISTS "JobType";
DROP TYPE IF EXISTS "WorkspaceRole";
