# Mavela — Customer authentication foundation (draft patch)

This patch prepares the first customer-account foundation:

- customer registration by mobile number + password;
- password login by mobile number;
- existing admin email/password login remains supported;
- OTP request/verification endpoints and a customer OTP login UI;
- customer profile fields: province, city, full address, postal code;
- order shipping-address snapshots;
- Checkout requires the complete customer profile;
- prices and all price calculations are untouched.

## Important SMS status

The OTP persistence, verification, expiry, attempt limit and API/UI are prepared. Actual FaraPayamak delivery is intentionally disabled in `backend/app/services/sms_service.py` until the approved `bodyId` and the account-specific template endpoint/transport are confirmed. The adapter currently fails closed and will not claim that an SMS was sent. Do not add API credentials to source files or send them in chat.

## Migration

Adds Alembic revision `0008_customer_auth_profile` after `0007_notification_categories`.
It makes `users.email` nullable for phone-only customers, adds phone verification and address fields, creates `otp_challenges`, and adds shipping address snapshot columns to orders. Existing users and admin email login are preserved.

## Install

Extract this archive into `/opt/mavela` so that `apply-auth-foundation.sh` and the `backend/` and `frontend/` directories are visible, then run:

```bash
cd /opt/mavela/mavela-auth-patch
bash apply-auth-foundation.sh /opt/mavela
```

The installer backs up every overwritten file under `/opt/mavela/backups/` before copying. It does not run a migration, build images, or restart services.

Then validate/build with the project Compose file. Do not deploy until the migration and smoke tests are reviewed.
