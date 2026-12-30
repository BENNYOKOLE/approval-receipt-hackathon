
## Form data trace, kept in docs after P0 copy sweep 30 Dec 2026

- Supplier form, create request form, change terms form: browser local storage only, bank details masked to last 4 digits in display and exports.
- Signup, onboarding: browser local storage only, password checked for length, never stored or sent.
- Checkout: test card pattern checked in browser, fields discarded, no provider, no charge.
- Meko remember, recall, forget: post to server route /api/meko. Route reads MEKO_API_KEY and MEKO_DATAPACK_ID from server environment variables, masks bank details to last 4 digits, calls Meko MCP endpoint. Key never reaches browser.
- Support: mailto link only.
