-- Grade names: الصف العاشر / الحادي عشر / الثاني عشر.
UPDATE "grades" SET "name" = 'الصف العاشر' WHERE "name" IN ('الأول الثانوي', 'الصف الأول الثانوي');--> statement-breakpoint
UPDATE "grades" SET "name" = 'الصف الحادي عشر' WHERE "name" IN ('الثاني الثانوي', 'الصف الثاني الثانوي');--> statement-breakpoint
UPDATE "grades" SET "name" = 'الصف الثاني عشر' WHERE "name" IN ('الثالث الثانوي', 'الصف الثالث الثانوي');
