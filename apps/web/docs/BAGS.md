# Bag studio accounts and sync

Page: `/bag-studio` (the old `/bags` and `/app/bag-studio` addresses redirect there and keep `#bag` and `#open` links). Share `/bag-studio`, never `/bags`: Facebook saved a wrong preview of `/bags` that opens the homepage from Messenger.

## Who gets in

- People sign in through a separate Firebase app session named `bags`, so an invitation opens nothing else on the site. Administrators already signed in to `/app` walk straight in.
- Every request goes through `/api/bags`, which verifies a non-revoked Google token with a verified email. It must belong to an administrator, or be on the invited list.
- The list is the Firestore document `bagStudio/access`. Only the owner (`MONOSYTH_PROJECT_OWNER_EMAIL`) can see or change it, from Account > People in the studio. No addresses are kept in this repository.
- Removing someone stops their access at the next request. Their bags stay until they are invited again.

## Where bags live

- `bagStudioUsers/{uid}` holds a sequence counter, with `bags`, `thumbs` and `photos` beneath it. The uid always comes from the verified token. Firestore rules deny all direct client access.
- The browser's own storage is written first and works offline. `src/lib/bags/sync.ts` then exchanges changes through a revisioned feed.
- Changes to different parts of a bag combine. If two devices redesign the same bag, the second becomes "(other version)". A deletion is only sent when someone asked for it, and never removes work done elsewhere since.
- Signing out of the bags-only session clears that browser, but only after everything on it has reached the account.

## Checks

`npm run audit:bags` covers access, merging and 250 random three-device histories. `npm run audit:bag-studio` covers the math, layouts and sewing steps.

## Before opening to the public

It is invitation-only on purpose. Opening it needs the owner's review and at least: an access setting in `requireBagUser`, a privacy page and a way to delete an account and its bags, abuse limits across accounts, the owner's decision on naming "Shannon's method", and a decision on indexing and analytics.
