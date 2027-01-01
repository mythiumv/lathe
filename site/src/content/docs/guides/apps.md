---
title: "Apps"
description: "Install, update and uninstall common apps with winget."
---

The **Apps** page under Tools lists 36 curated apps in six categories: browsers, chat, gaming, media, development and utilities. Lathe uses winget, the Windows package manager, to do the work.

## Batch actions

1. Select the apps you want. Search narrows the list.
2. Choose **Install**, **Update** or **Uninstall**. The whole batch runs with progress for each app.

Apps already on your PC show an **Installed** chip. Uninstall always asks first, and settings or data may stay behind.

Each result appears in the Activity log. If one app fails, the rest of the batch continues. An app that takes longer than 30 minutes is reported as "timed out".

If winget is missing, the page says so instead of failing.

## Updates

Apps with an update show both versions, and **Update all** updates them in one batch. The list comes from winget and appears a moment after the page.

## Profiles

A profile can include the curated apps installed when you save it. Switching to that profile installs the apps that are missing. Switching never uninstalls apps.

## Limits

Lathe runs elevated, so winget runs elevated too. A few installers that install per user (for example Spotify) refuse to run elevated; those apps fail with winget's exit code.
