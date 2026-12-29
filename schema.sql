CREATE TABLE IF NOT EXISTS samples (
  capture TEXT PRIMARY KEY,
  recorded_day TEXT NOT NULL DEFAULT (date('now')),
  submission TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','excluded'))
);
CREATE TABLE IF NOT EXISTS totals (
  singleton INTEGER PRIMARY KEY CHECK(singleton=1),
  pending INTEGER NOT NULL, accepted INTEGER NOT NULL, excluded INTEGER NOT NULL
);
INSERT OR IGNORE INTO totals VALUES(1,0,0,0);
CREATE TRIGGER IF NOT EXISTS on_new AFTER INSERT ON samples BEGIN
  UPDATE totals SET pending=pending+(NEW.status='pending'),
   accepted=accepted+(NEW.status='accepted'), excluded=excluded+(NEW.status='excluded');
END;
CREATE TRIGGER IF NOT EXISTS on_review AFTER UPDATE OF status ON samples BEGIN
  UPDATE totals SET pending=pending+(NEW.status='pending')-(OLD.status='pending'),
   accepted=accepted+(NEW.status='accepted')-(OLD.status='accepted'),
   excluded=excluded+(NEW.status='excluded')-(OLD.status='excluded');
END;
CREATE TRIGGER IF NOT EXISTS on_removal AFTER DELETE ON samples BEGIN
  UPDATE totals SET pending=pending-(OLD.status='pending'),
   accepted=accepted-(OLD.status='accepted'), excluded=excluded-(OLD.status='excluded');
END;

-- Owner-only field reports are separate from submissions and their totals.
CREATE TABLE IF NOT EXISTS owner_lab_reports (
  id TEXT PRIMARY KEY,
  report TEXT NOT NULL
);
