-- For the test database made before these columns existed. New databases only need schema.sql.
ALTER TABLE posts ADD COLUMN people TEXT NOT NULL DEFAULT '[]';
ALTER TABLE posts ADD COLUMN solo INTEGER NOT NULL DEFAULT 0;
ALTER TABLE posts ADD COLUMN repeat TEXT;
UPDATE posts SET people = json_array(json_object('id', owner, 'name', owner_name));
