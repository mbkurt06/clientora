# Google Calendar integration – developer setup

1. Keep the existing unpacked Chrome extension folder and ID; see Settings → Google Kalender or chrome://extensions. Do not remove the existing extension.
2. Create a dedicated Google Cloud project, enable Google Calendar API, configure Google Auth Platform Branding, Audience (External for a different personal Google account), and Data Access.
3. Request only https://www.googleapis.com/auth/calendar.app.created. Add the intended user's Google account as test user for development; review publication/verification requirements and testing-token expiration for ongoing use.
4. Create a Chrome Extension OAuth client for the actual extension ID. Development and future Web Store IDs may differ. No OAuth client secret or API key in the extension.
5. Add manifest.oauth2 = {"client_id":"ACTUAL_CLIENT_ID.apps.googleusercontent.com","scopes":["https://www.googleapis.com/auth/calendar.app.created"]}. Reload the extension. Never commit access tokens or client secrets. A Chrome extension OAuth client ID is public.
6. Open Settings → Google Kalender → Connect. Use the intended user's Chrome profile. Clientora creates one secondary calendar and remembers its ID locally; reconnection verifies the same calendar. No personal calendar access or Gmail access.
7. Test with a fictitious non-demo customer before using actual customer data. Export a selected appointment, modify date/title locally and remotely, sync, test conflicts, disconnect. Only basic single timed events are supported; 30-minute default duration. Google-side events can be listed and assigned explicitly. No auto-sync or auto-deletion yet.

Connection metadata is stored separately from client data and backups; OAuth tokens are handled by Chrome Identity. Local disconnection clears cached tokens; the user can revoke consent from Google Account settings. If the Google calendar is inaccessible, reconnect to the original account; no replacement calendar is silently created. Use a separate Chrome profile for a different user's account.
