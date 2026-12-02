-- Rename grades typed as 10th/11th/12th to the secondary-year names.
UPDATE "grades" SET "name" = 'الأول الثانوي' WHERE "name" ~ '(عاشر|(^|[^0-9])10([^0-9]|$))';--> statement-breakpoint
UPDATE "grades" SET "name" = 'الثاني الثانوي' WHERE "name" ~ '(حادي عشر|(^|[^0-9])11([^0-9]|$))';--> statement-breakpoint
UPDATE "grades" SET "name" = 'الثالث الثانوي' WHERE "name" ~ '(ثاني عشر|(^|[^0-9])12([^0-9]|$))';
