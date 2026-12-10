ALTER TABLE "tasks" ADD COLUMN "is_quiz" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "tasks" SET "is_quiz" = true WHERE "lesson_id" IS NOT NULL;--> statement-breakpoint
UPDATE "tasks" SET "lesson_id" = NULL WHERE "lesson_id" IN (SELECT l."id" FROM "lessons" l WHERE l."title" = 'الاختبار الشامل للوحدة' AND NOT EXISTS (SELECT 1 FROM "lesson_files" f WHERE f."lesson_id" = l."id"));--> statement-breakpoint
DELETE FROM "lessons" WHERE "title" = 'الاختبار الشامل للوحدة' AND NOT EXISTS (SELECT 1 FROM "lesson_files" f WHERE f."lesson_id" = "lessons"."id") AND NOT EXISTS (SELECT 1 FROM "tasks" t WHERE t."lesson_id" = "lessons"."id");
