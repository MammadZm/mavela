MAVELA - Admin notifications UI patch

Files in this archive are ready to extract from /opt/mavela:
- frontend/src/app/admin/layout.tsx (updated)
- frontend/src/lib/config.ts (updated)
- frontend/src/components/admin/notifications/AdminNotificationBell.tsx (new)
- frontend/src/app/admin/notifications/page.tsx (new)

What this adds:
1. Notification bell in the admin header on desktop and mobile.
2. Unread notification badge and dropdown preview.
3. Polling every 15 seconds while the admin panel is open.
4. Optional browser-generated alert tone. The admin must click "فعال‌سازی صدا" once because browsers restrict autoplay.
5. Mark-as-read action using the existing POST /notifications/mark-read/{id} endpoint.
6. Full notification history at /admin/notifications, refreshed every 30 seconds.
7. A new navigation item in the admin sidebar.

No database migration or backend source changes are included. The UI uses the existing
GET /notifications/ and POST /notifications/mark-read/{id} endpoints and the existing
AppNotification response fields.

Before deployment, make a backup of the four destination files. Then, from /opt/mavela:

  tar -xzf /path/to/mavela-admin-notifications-ui.tar.gz

Validate and build the frontend image:

  docker compose --env-file .env.prod -f docker-compose.prod.yml config --quiet
  docker compose --env-file .env.prod -f docker-compose.prod.yml build frontend

Only after the build succeeds and after confirming deployment:

  docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --no-deps frontend

Then check:

  docker compose --env-file .env.prod -f docker-compose.prod.yml ps frontend
  docker compose --env-file .env.prod -f docker-compose.prod.yml logs --tail=100 frontend

The full Next.js production build has not been run in this preparation environment because
npm dependency installation did not complete. TypeScript/TSX syntax transpilation passed
for all four changed files. Run the Docker frontend build before deploying.
